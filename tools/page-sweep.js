// Every page by its pixels, in the simulator: opens each app, scrolls it to
// its end, taps every control on it (each tap from a fresh start), holds what
// can be held, and does the same with what that opens. Every screen gets a
// layout check: nothing past the page's sides, no text cut through its
// letters, no control lying over another. --pixels adds the pixel audit
// (tools/pixel-audit.js). The page has the Kindle's size, and a font placed in
// its line as the Kindle's is (tools/kindle-font.js), so the ups and downs
// count too.
//   node tools/page-sweep.js [--apps=notes,todo] [--scale=1.4] [--big] [--serif]
//                            [--theme=ink] [--contrast=1..5] [--data=some|none|long|lots]
//                            [--offline] [--depth=2] [--jobs=5] [--max=60]
//                            [--out=DIR] [--book=FILE] [--pixels] [--keep]
//                            [--set='{"scrollMode":"pages"}'] (any other setting)
//                            [--css="…"] (planted styles: does a fault get caught?)
// --data: what the apps hold (tools/sweep-data.js). --offline: nothing outside
// answers. The screens are shared out over --jobs simulators, each with a port
// and a throwaway copy of the data of its own, put back before every path: the
// project's data is never touched.
// Prints each fault once, with the picture it shows in; the pictures with a
// fault stay in --out, all of them with --keep (tools/contact-sheet.js lays
// them side by side), and list.json there names every screen seen, for
// docs/SWEEP.md (tools/sweep-table.js).
// The simulator's browser isn't the Kindle's: what this finds is real, what
// it doesn't find still has to be looked at on the Kindle.
'use strict';
const { spawn, spawnSync, execFile } = require('child_process'), { WIDTH, HEIGHT, dress, misses } = require('./kindle-font.js');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const opt = {}; process.argv.slice(2).forEach((a) => { const m = /^--([a-z]+)(?:=(.*))?$/.exec(a); if (m) opt[m[1]] = m[2] === undefined ? true : m[2]; });
const known = 'keep apps scale big serif theme contrast data offline depth jobs max out book pixels css set help'.split(' '), odd = Object.keys(opt).filter((k) => known.indexOf(k) < 0);
if (odd.length || process.argv.slice(2).some((a) => !/^--[a-z]+(=|$)/.test(a))) { console.error('page-sweep: unknown option ' + (odd.map((k) => '--' + k).join(' ') || process.argv.slice(2).join(' ')) + ' (known: ' + known.join(', ') + ')'); process.exit(2); }
if (opt.help) { console.log(fs.readFileSync(__filename, 'utf8').split("'use strict'")[0]); process.exit(0); }
const OUT = path.resolve(opt.out || path.join(os.tmpdir(), 'kindleos-page-sweep')), DEPTH = +(opt.depth || 2), MAX = +(opt.max || 60);
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WAITS = "(function () { var l = document.querySelectorAll('#view .page'), p = l[l.length - 1], b = p && p.querySelector('.body'); if (!b || document.querySelector('#overlay .dialog, #overlay .sheet')) return false; var t = (b.innerText || '').replace(/^\\s+|\\s+$/g, ''); return !t && ![].some.call(b.querySelectorAll('canvas, img, svg, iframe, input, textarea'), function (e) { return !e.closest('.pager'); }) || /^(Opening|Loading|Getting|Searching)[^\\n]*\\u2026$/.test(t); })()";
const freePort = require('./free-port.js');
const collect = fs.readFileSync(path.join(__dirname, 'pixel-audit-collect.js'), 'utf8');

// "The forecast comes with Wi…": what the owner writes may end in "…", what the
// system says may not. Its words are what stands between quotes in its pages.
const flat = (s) => s.replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1').replace(/\u2011/g, '-').replace(/\u2019/g, "'").replace(/[\s\u00a0]+/g, ' ').trim();
const WORDS = {}, PIECES = [], MADE = flat(fs.readFileSync(path.join(__dirname, 'sweep-data.js'), 'utf8'));
['ui/js', 'ui/js/apps', 'ui/sdk'].concat(fs.readdirSync(path.join(ROOT, 'store/apps')).map((d) => 'store/apps/' + d)).forEach((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.js$/.test(f)).forEach((f) => {
  for (const m of fs.readFileSync(path.join(ROOT, d, f), 'utf8').matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
    const w = flat(m[1] || m[2] || ''); if (!/[A-Za-z]{2}/.test(w) || /[<>{}=]|^[.#]/.test(w) || w.length > 11 && MADE.indexOf(w) > -1) continue;
    WORDS[w] = 1; if (w.length > 11 && / /.test(w)) PIECES.push(w);
  }
}));
const ownWords = (t) => { const w = flat(t); return WORDS[w] === 1 || PIECES.some((p) => w.indexOf(p) > -1) ? 'its own words cut short: "' + w.slice(0, 60) + '"' : ''; };

// runs in the page
const HELP = `(function () {
  @reach@
  function vis(e) { var r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return null; var x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, t = document.elementFromPoint(x, y); if (!t || !(e === t || e.contains(t) || t.contains(e))) return null;
    // half of it lies under its box's edge and its middle is empty paper: the part that shows is tapped (Home's last row at 140%: 24 Dec 2026)
    if (e !== t && !e.contains(t)) { var a = r.top, b = r.bottom; for (var p = e.parentNode; p && p !== document.body; p = p.parentNode) if (getComputedStyle(p).overflowY !== 'visible') { var q = p.getBoundingClientRect(); a = Math.max(a, q.top); b = Math.min(b, q.bottom); }
      if (b < r.bottom - 1 || a > r.top + 1) { if (b - a < 12) return null; y = (a + b) / 2; t = document.elementFromPoint(x, y); if (!t || !(e === t || e.contains(t))) return null; } }
    return { x: x, y: y }; }
  function name(e) { return (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 50); }
  var TOGETHER = /(Wi|E)[-\u2011](Fi|Ink)|\\d (min|h|[KMG]B|km|kg|cm|mm)\\b/;
  // where the words and pictures of a cell stand; nothing for a cell with boxes of its own in it
  function inked(e) {
    var o = null, l = e.querySelectorAll('*'), i, w, n, g, q, k;
    function add(b) { if (b.width < 0.5 || b.height < 0.5) return; o = o || { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 }; o.left = Math.min(o.left, b.left); o.right = Math.max(o.right, b.right); o.top = Math.min(o.top, b.top); o.bottom = Math.max(o.bottom, b.bottom); }
    for (i = 0; i < l.length; i++) { if (/^(BUTTON|INPUT|TEXTAREA|SELECT|CANVAS|IMG)$/.test(l[i].tagName) || !l[i].closest('svg') && parseFloat(getComputedStyle(l[i]).borderLeftWidth) > 0) return null; if (l[i].tagName === 'svg') add(l[i].getBoundingClientRect()); }
    w = document.createTreeWalker(e, 4, null, false);
    while ((n = w.nextNode())) if (/\\S/.test(n.nodeValue) && !n.parentNode.closest('svg')) { g = document.createRange(); g.selectNodeContents(n); q = g.getClientRects();
      // (what is cut with "…" ends at its box)
      for (var L = -1e9, R = 1e9, u = n.parentNode; u; u = u === e ? null : u.parentNode) if (getComputedStyle(u).overflowX !== 'visible') { var ub = u.getBoundingClientRect(); L = Math.max(L, ub.left); R = Math.min(R, ub.right); }
      for (k = 0; k < q.length && k < 30; k++) { var a = Math.max(q[k].left, L), b = Math.min(q[k].right, R); if (b > a) add({ left: a, right: b, top: q[k].top, bottom: q[k].bottom, width: b - a, height: q[k].height }); } }
    return o;
  }
  // what is seen of it: a key half under the foot of what scrolls ends there (a chat's keys and the field below it, 30 Dec 2026)
  function shown(e, r) { var o = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; for (var u = e.parentNode; u && u !== document.body && u.nodeType === 1; u = u.parentNode) { if (getComputedStyle(u).overflowY === 'visible') continue; var q = u.getBoundingClientRect(); if (o.top < q.top) o.top = Math.min(o.bottom, q.top); if (o.bottom > q.bottom) o.bottom = Math.max(o.top, q.bottom); } return o; }
  function vis2(e, r) { var x = r.left + r.width / 2, y = Math.min(Math.max((r.top + r.bottom) / 2, 1), innerHeight - 2), t = document.elementFromPoint(x, y); return t && (e === t || e.contains(t) || t.contains(e)); }
  function path(e) { var s = []; for (; e && e !== document.body; e = e.parentNode) s.unshift(Array.prototype.indexOf.call(e.parentNode.children, e)); return s.join('.'); }
  // (the bar's line over a page scrolled under it: whatever is there is by chance)
  function moved(a, b) { for (; b && b !== document.body; b = b.parentNode) if (b.scrollTop > 0 && !b.contains(a)) return true; return false; }
  // how much a text stands out from what is behind it (1 to 21, as WCAG counts); 0: over a picture, can't be told
  function rgba(c) { var m = /rgba?\\(([^)]+)\\)/.exec(c || ''); if (!m) return null; var v = m[1].split(',').map(parseFloat); if (v.length < 4) v.push(1); return v; }
  function over(a, b) { return [0, 1, 2].map(function (i) { return a[i] * a[3] + b[i] * (1 - a[3]); }).concat(1); }
  function lum(c) { var v = c.slice(0, 3).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722; }
  function stands(e, cs) { var f = rgba(e.closest('svg') && e.tagName !== 'svg' ? cs.fill : cs.color), chain = [], op = 1; if (!f) return 0;
    for (var u = e; u && u.nodeType === 1; u = u.parentNode) { var s = getComputedStyle(u); if (s.backgroundImage !== 'none' && !/gradient/.test(s.backgroundImage)) return 0; op *= parseFloat(s.opacity); var b = rgba(s.backgroundColor); if (b && b[3] > 0) { chain.push(b); if (b[3] === 1) break; } }
    var bg = [255, 255, 255, 1]; while (chain.length) bg = over(chain.pop(), bg); f = over([f[0], f[1], f[2], f[3] * op], bg); var x = lum(f), y = lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  window.__sw = {
    targets: function () { var out = [], seen = {}; [].forEach.call(document.querySelectorAll('button,.btn,.btn-ic,.row,.menu-item,.chip,.st-ic,.sto-tile,.widget,.app,.bar-tab,[role=button],.tap,.seg > button,input,textarea'), function (e) {
      if (e.closest('#silk') || e.closest('iframe') || /\\bkb-k\\b/.test(e.className) || e.closest('.keys') || e.closest('.kb')) return; var v = vis(e); if (!v) return; var n = e.className + '|' + name(e); if (seen[n]) return; seen[n] = 1; out.push({ x: v.x, y: v.y, n: name(e) || e.getAttribute('placeholder') || '', c: String(e.className) || e.tagName }); if (e.kosHold && !seen['h' + e.className]) { seen['h' + e.className] = 1; out.push({ x: v.x, y: v.y, n: 'hold ' + name(e), c: String(e.className), hold: 1 }); } }); return out; },
    sig: function () { var t = document.querySelectorAll('.bar-t'), o = document.querySelector('#overlay'); return [(t.length ? t[t.length - 1].textContent : ''), document.body.innerText.replace(/\\d\\d:\\d\\d/g, '').slice(0, 4000), o ? o.children.length : 0].join('~'); },
    title: function () { var t = document.querySelectorAll('.bar-t'), o = document.querySelector('#overlay .title, #overlay .sheet, #overlay .dialog'); return (t.length ? t[t.length - 1].textContent : '') + (o ? ' › ' + name(o).slice(0, 30) : ''); },
    scroll: function () { var best = null; [].forEach.call(document.querySelectorAll('*'), function (e) { var s = getComputedStyle(e); if (/auto|scroll|hidden/.test(s.overflowY) && !/TEXTAREA/.test(e.tagName) && !/\\d/.test(s.webkitLineClamp) && e.scrollHeight > e.clientHeight + 20 && !e.closest('.rd-view') && e.clientHeight > 150 && vis(e)) best = e; }); if (!best) return false; var b = best.scrollTop, p = [].filter.call([].concat([].slice.call(best.children), /home-apps/.test(best.className) ? [].slice.call(best.parentNode.children) : []), function (c) { return /(^| )pager( |$)/.test(c.className) && vis(c); })[0]; if (p) p.querySelector('[aria-label="Next page"]').click(); else best.scrollTop = b + best.clientHeight - 60; return best.scrollTop > b + 2; }, // (page by page: as the button turns it)
    layout: function () { var bad = [], W = innerWidth, c = [], lines = [], em = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // two lines across the page with nothing between them
      [].forEach.call(document.querySelectorAll('.page *, .sheet *, .dialog *'), function (e) { var r = e.getBoundingClientRect(); if (e.tagName === 'A' || r.width < W * 0.6 || r.bottom <= 0 || r.top >= innerHeight || !vis2(e, r)) return; var cs = getComputedStyle(e); if (parseFloat(cs.borderLeftWidth) > 0) return; if (parseFloat(cs.borderTopWidth) > 0) lines.push([r.top, e]); if (parseFloat(cs.borderBottomWidth) > 0) lines.push([r.bottom, e]); });
      lines.sort(function (a, b) { return a[0] - b[0]; });
      for (var li = 1; li < lines.length; li++) { var gap = lines[li][0] - lines[li - 1][0]; if (gap > 3 && gap < em * 1.7 && lines[li][1] !== lines[li - 1][1] && !/rule/.test(lines[li][1].className) && !moved(lines[li - 1][1], lines[li][1]) && !moved(lines[li][1], lines[li - 1][1])) bad.push('two lines, ' + Math.round(gap) + ' px apart: ' + (lines[li - 1][1].className || lines[li - 1][1].tagName) + ' / ' + (lines[li][1].className || lines[li][1].tagName) + ' "' + name(lines[li][1]).slice(0, 30) + '"'); }
      // what no finger can get to (ui/js/selftest/00-reach.js, the self-test's own check)
      if (window.KOS_REACH) bad = bad.concat(window.KOS_REACH());
      // the page buttons still say how many pages there are, though the page has grown since
      var pgr = window.KOS && KOS.shell && KOS.shell.pager && KOS.shell.pager(); if (pgr && pgr.now && pgr.bar && !document.querySelector('#overlay .sheet, #overlay .dialog')) { var said = pgr.bar.textContent; pgr.now(); if (pgr.bar.textContent !== said) bad.push('the page buttons said ' + said + ' and there are ' + pgr.bar.textContent); }
      // the last word of what the system says, alone on a line of its own (ui.lastTwo)
      [].forEach.call(document.querySelectorAll('.muted, .small, .wrap, .r-sub, .sto-cap, .menu-item small, .dialog p, .dialog h2, .empty div, .empty h3, .manual p, #toast, .toast-msg, .sb-says, .pt-line span, .m-body, .pq-ask, .pq-said, .ptk-note, .ptk-q'), function (e) {
        var n = e.lastChild, m = n && n.nodeType === 3 && /(?:^|\\s)(\\S{1,12})\\s+(\\S{1,8})\\s*$/.exec(n.nodeValue); if (!m || m[1].length + m[2].length > 15 || n.nodeValue.length < 20 || !vis2(e, e.getBoundingClientRect())) return;
        var g = document.createRange(), at = n.nodeValue.lastIndexOf(m[2]); g.setStart(n, at); g.setEnd(n, at + 1); var last = g.getBoundingClientRect(); var m1 = m.index + m[0].indexOf(m[1]); g.setStart(n, m1); g.setEnd(n, m1 + 1); var prev = g.getBoundingClientRect();
        if (last.top > prev.top + 4 && last.width) bad.push('its last word alone on a line: "' + m[0] + '" of "' + n.nodeValue.slice(0, 30) + '"');
      });
      [].forEach.call(document.querySelectorAll('body *'), function (e) {
        var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight) return;
        var x = Math.min(Math.max((r.left + r.right) / 2, 1), W - 2), y = Math.min(Math.max((r.top + r.bottom) / 2, 1), innerHeight - 2), t = document.elementFromPoint(x, y);
        // (what no finger meets, a writing box's hint over its field, is looked at too when its own box is what lies there:
        // "Message your compute…" at 140 % Mono went unseen, 27 Dec 2026)
        if (!t || !(e === t || e.contains(t) || t.contains(e) || getComputedStyle(e).pointerEvents === 'none' && e.parentNode.contains(t))) return;
        var cs = getComputedStyle(e), own = ''; for (var n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) own += n.nodeValue; own = own.trim();
        // (what is not drawn is behind nothing: the reader lays the next chapter out ahead, hidden, where this one stands, and its
        // lines were said to lie under this one's wherever its middle met white paper. 27 Dec 2026)
        if (cs.visibility === 'hidden') return;
        if ((r.right > W + 1 || r.left < -1) && !e.closest('svg') && !e.closest('.h-scroll') && !e.closest('[data-piece]') && own && !(function (u) { for (; u && u.nodeType === 1; u = u.parentNode) if (getComputedStyle(u).textOverflow === 'ellipsis') return true; return false; })(e)) bad.push('past the side: "' + own.slice(0, 40) + '" ' + Math.round(r.left) + '..' + Math.round(r.right));
        // words with their beginning or end behind something else
        if (own && !e.closest('svg') && cs.pointerEvents !== 'none') { var wr = document.createRange(); wr.selectNodeContents(e); var wl = wr.getClientRects(), wt = {}; for (var wi = 0; wi < wl.length && wi < 40; wi++) { var wb = wl[wi]; if (wt[Math.round(wb.top)]) continue; wt[Math.round(wb.top)] = 1; for (var cb = e, cl = r.left, cr = r.right, ct = 0, cd = innerHeight, my = (wb.top + wb.bottom) / 2; cb && cb !== document.body; cb = cb.parentNode) if (getComputedStyle(cb).overflowX !== 'visible') { var cq = cb.getBoundingClientRect(); cl = Math.max(cl, cq.left); cr = Math.min(cr, cq.right); ct = Math.max(ct, cq.top); cd = Math.min(cd, cq.bottom); } if (wb.width > 8 && wb.top > 0 && wb.bottom < innerHeight && my > ct + 2 && my < cd - 2) [Math.max(wb.left, cl) + 3, Math.min(wb.right, cr) - 3].forEach(function (px) { var q = document.elementFromPoint(px, my); if (q && px > 0 && px < W && q !== e && !e.contains(q) && !q.contains(e) && !q.closest('.pager') && !(q.closest('.toast,#toast,#overlay') && !e.closest('#overlay,#toast')) && !(q.closest('.rd-foot,.rd-hide') && e.closest('.rd-clip')) /* (a book's own menu lies over its page: reader.js cover()) */ && !moved(q, e)) bad.push('behind something: "' + own.slice(0, 40) + '" is under ' + (q.className || q.tagName)); }); } }
        if (own && cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 + Math.max(0, -parseFloat(cs.textIndent) || 0) /* (ui.leftInk's shift: Chrome counts it as width) */ && cs.textOverflow !== 'ellipsis' && !/INPUT|TEXTAREA/.test(e.tagName) && !/auto|scroll/.test(cs.overflowX)) bad.push('cut at the side: "' + own.slice(0, 40) + '" ' + e.scrollWidth + ' in ' + e.clientWidth);
        // a line that begins with the dot between two things
        if (own && own.indexOf('\u00B7') > 0) for (var dn = e.firstChild; dn; dn = dn.nextSibling) if (dn.nodeType === 3) for (var di = dn.nodeValue.indexOf('\u00B7', 1); di > 0; di = dn.nodeValue.indexOf('\u00B7', di + 1)) {
          var dp = di - 1; while (dp > 0 && !/\\S/.test(dn.nodeValue.charAt(dp))) dp--;
          var dr = document.createRange(); dr.setStart(dn, di); dr.setEnd(dn, di + 1); var dd = dr.getBoundingClientRect(); dr.setStart(dn, dp); dr.setEnd(dn, dp + 1); var de = dr.getBoundingClientRect();
          if (dd.height && de.height && dd.top > de.bottom - 2) { bad.push('a line begins with a dot: "' + own.slice(0, 50) + '"'); break; }
        }
        // a line that begins with a space that doesn't break: its words stand to the right of the others'
        if (own && own.indexOf('\u00A0') >= 0 || own && /^(LI|P|TD|TH|DIV)$/.test(e.tagName)) for (var sn = e.firstChild, sk = 0; sn; sn = sn.nextSibling) if (sn.nodeType === 3) for (var si = sn.nodeValue.indexOf('\u00A0'); si >= 0 && sk < 60; si = sn.nodeValue.indexOf('\u00A0', si + 1)) {
          if (!sn.nodeValue.charAt(si + 1).trim()) continue;
          sk++; var sr = document.createRange(); sr.setStart(sn, si + 1); sr.setEnd(sn, si + 2); var sa = sr.getBoundingClientRect(), sb = null;
          if (si) { sr.setStart(sn, si - 1); sr.setEnd(sn, si); sb = sr.getBoundingClientRect(); }
          if (sa.height && (sb ? sb.height && sa.top > sb.bottom - 2 : sn === e.firstChild && /^(LI|P|TD|TH)$/.test(e.tagName))) { bad.push('a line begins with a space: "' + own.slice(0, 50) + '"'); break; }
        }
        // one word in two lines ("Wi-" and "Fi"), a number away from its unit
        if (own && TOGETHER.test(own)) for (var hn = e.firstChild; hn; hn = hn.nextSibling) if (hn.nodeType === 3) { var hm = TOGETHER.exec(hn.nodeValue); if (hm) {
          var hr = document.createRange(); hr.setStart(hn, hm.index); hr.setEnd(hn, hm.index + 1); var ha = hr.getBoundingClientRect(); hr.setStart(hn, hm.index + hm[0].length - 1); hr.setEnd(hn, hm.index + hm[0].length); var hb = hr.getBoundingClientRect();
          if (ha.height && hb.height && hb.top > ha.bottom - 2) bad.push('a word in two lines: "' + hm[0] + '" in "' + own.slice(0, 40) + '"');
        } }
        // a time whose colon was not lifted to the figures' middle (ui.times): written past ui.put
        if (own && /\d:\d\d(?!\d)/.test(own) && !/^(INPUT|TEXTAREA|OPTION|CODE|PRE)$/.test(e.tagName) && !e.closest('pre,code,.md,.rd-page,.wb-page,.nts-page')) bad.push('a colon not lifted: "' + own.slice(0, 50) + '"');
        // a word cut in the middle where its line ends ("AndryTheBeast/Kin", "dleOS": 24 Dec 2026);
        // reading texts may part a word with a hyphen
        if (own && own.length < 400 && cs.webkitHyphens !== 'auto' && cs.hyphens !== 'auto' && !/^(INPUT|TEXTAREA|OPTION|CODE|PRE)$/.test(e.tagName) && !e.closest('pre,code')) for (var wn = e.firstChild; wn; wn = wn.nextSibling) if (wn.nodeType === 3) {
          var wre = /[A-Za-z0-9\u00C0-\u024F]{4,}/g, wm; while ((wm = wre.exec(wn.nodeValue))) { if (wm[0].length > 24) continue;
            var wr = document.createRange(); wr.setStart(wn, wm.index); wr.setEnd(wn, wm.index + 1); var wa = wr.getBoundingClientRect(); wr.setStart(wn, wm.index + wm[0].length - 1); wr.setEnd(wn, wm.index + wm[0].length); var wb = wr.getBoundingClientRect();
            if (wa.height && wb.height && wb.top > wa.bottom - 2) { bad.push('a word cut in the middle: "' + wm[0] + '" in "' + own.slice(0, 50) + '"'); break; } }
        }
        // (what is cut with "…": kept below only when the words are the system's own)
        if (own && cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !/INPUT|TEXTAREA/.test(e.tagName)) bad.push('CUT ' + own);
        // the same of a page's title: its box is the tab around it ("Recently delet…", Mono at 140%: 25 Dec 2026)
        if (own && /(^| )bar-t( |$)/.test(e.className) && e.parentNode.scrollWidth > e.parentNode.clientWidth + 1) { var ts = e.querySelector('small'); bad.push('CUT ' + (ts && ts.offsetWidth ? ts.textContent.trim() : own)); }
        // an empty field's hint, whole in its field (Mono at 140%: "A site’s address, like na", 25 Dec 2026)
        if (e.tagName === 'INPUT' && !e.value && e.placeholder && e.clientWidth) { var pc = document.createElement('canvas').getContext('2d'); pc.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; var pw = pc.measureText(e.placeholder).width, room = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (pw > room + 1) bad.push('a hint cut short: "' + e.placeholder + '" ' + Math.round(pw) + ' in ' + Math.round(room)); }
        // what explains a setting is read whole (names are the owner's, and may be long)
        if (own && window.KOS && KOS.shell.current === 'settings' && cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !/r-end/.test(e.className) && !/lamp|Grandmother|https?:|file:/.test(own)) bad.push('an explanation cut short: "' + own.slice(0, 60) + '"');
        if (/^(BUTTON|INPUT|TEXTAREA)$/.test(e.tagName) || /\\b(btn|chip|switch|stepper)\\b/.test(e.className)) c.push([e, shown(e, r)]);
        if ((own || e.tagName === 'BUTTON') && !e.closest('svg')) for (var up = e.parentNode; up && up !== document.body; up = up.parentNode) { var us = getComputedStyle(up); if (us.overflowX === 'visible') continue; var ur = up.getBoundingClientRect(); if ((r.right > ur.right + 1.5 || r.left < ur.left - 1.5) && us.textOverflow !== 'ellipsis') bad.push('runs out of its box: "' + name(e).slice(0, 40) + '" ' + Math.round(r.left) + '..' + Math.round(r.right) + ' in ' + Math.round(ur.left) + '..' + Math.round(ur.right)); break; }
        if (own && !e.closest('[data-piece]') && !/^(INPUT|TEXTAREA|OPTION)$/.test(e.tagName)) { var st = stands(e, cs); if (st && st < 4.4) bad.push('hard to see: "' + own.slice(0, 40) + '" ' + st.toFixed(1) + ' to 1');
          // High contrast: every word is bold (a headline that was read, a missing link and what is off stay thin: it says so)
          if (/(^| )c5( |$)/.test(document.body.className) && (cs.fontWeight === '400' || cs.fontWeight === 'normal') && /[a-z0-9]/i.test(own) && !e.closest('.bar,[disabled],.other,.off,.na,.seen,.missing,.scrim,.pick.none,.c-hint')) bad.push('thin in High contrast: ' + e.tagName.toLowerCase() + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').trim().replace(/\\s+/g, '.') + ' < ' + String(e.parentNode.className || '').trim().replace(/\\s+/g, '.') + '  "' + own.slice(0, 24) + '"');
          // High contrast has no grey words (what can't be used, and days of other months, stay grey)
          else if (st && st < 12 && /(^| )c5( |$)/.test(document.body.className) && !e.closest('[disabled],.off,.other,.fut,.past,.scrim,.pick.none,.c-hint,.clv-hint')) bad.push('grey in High contrast: ' + e.tagName.toLowerCase() + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').split(' ').join('.') + ' < ' + String(e.parentNode.className || '').split(' ').join('.') + ' "' + own.slice(0, 24) + '"'); }
        if (e.tagName === 'BUTTON' && own && !/ellipsis/.test(cs.textOverflow) && e.scrollWidth > e.clientWidth + 2) bad.push('wider than its button: "' + own.slice(0, 40) + '"');
      });
      // words that all but touch the next column or the line between two
      // ("Tomorrow" stood 10 px from its cloud, "Good" 5 px from its dots: 24 Dec 2026)
      [].forEach.call(document.querySelectorAll('.page *, .sheet *, .dialog *'), function (e) {
        var cs = getComputedStyle(e); if (cs.display !== 'table-cell' || e.closest('.scrim')) return;
        var a = inked(e); if (!a || !vis2(e, e.getBoundingClientRect())) return;
        var r = e.getBoundingClientRect(), n = e.nextElementSibling, p = e.previousElementSibling, b = n && getComputedStyle(n).display === 'table-cell' ? inked(n) : null, say = e.textContent.trim().slice(0, 30);
        var lineR = parseFloat(cs.borderRightWidth) || (n ? parseFloat(getComputedStyle(n).borderLeftWidth) : 0), lineL = parseFloat(cs.borderLeftWidth) || (p ? parseFloat(getComputedStyle(p).borderRightWidth) : 0);
        if (lineR && r.right - a.right < em * 0.2 || lineL && a.left - r.left < em * 0.2) bad.push('close to the line beside it: "' + say + '" ' + Math.round((lineR ? r.right - a.right : a.left - r.left) * 10) / 10 + ' px');
        else if (b && !lineR && b.left > a.left && b.left - a.right < em * 0.3 && b.top < a.bottom && b.bottom > a.top) bad.push('close to the next column: "' + say + '" ' + Math.round((b.left - a.right) * 10) / 10 + ' px');
      });
      // words that all but touch the frame they stand in ("BEST STREAK", 7 px from it: 24 Dec 2026)
      [].forEach.call(document.querySelectorAll('.page *, .sheet *, .dialog *'), function (e) {
        var cs = getComputedStyle(e); if (!(parseFloat(cs.borderLeftWidth) > 0 && parseFloat(cs.borderRightWidth) > 0) || cs.display === 'table-cell' || e.closest('.scrim,.keys,svg') || /^(INPUT|TEXTAREA)$/.test(e.tagName)) return;
        var r = e.getBoundingClientRect(); if (r.width < em * 1.5 || r.bottom <= 0 || r.top >= innerHeight || !vis2(e, r)) return;
        var w = document.createTreeWalker(e, 4, null, false), n; while ((n = w.nextNode())) { if (!/\\S/.test(n.nodeValue) || n.parentNode.closest('svg')) continue;
          for (var u = n.parentNode; u !== e && !(parseFloat(getComputedStyle(u).borderLeftWidth) > 0) && getComputedStyle(u).position !== 'absolute'; ) u = u.parentNode; if (u !== e) continue;
          var g = document.createRange(); g.selectNodeContents(n); var q = g.getClientRects(); for (var k = 0; k < q.length && k < 20; k++) { if (q[k].width < 2 || getComputedStyle(n.parentNode).textOverflow === 'ellipsis' && n.parentNode.scrollWidth > n.parentNode.clientWidth || cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth) continue; var near = Math.min(q[k].left - r.left, r.right - q[k].right) - parseFloat(cs.borderLeftWidth); if (near < em * 0.2 && near > -em * 3) { bad.push('close to its frame: "' + n.nodeValue.trim().slice(0, 30) + '" ' + Math.round(near * 10) / 10 + ' px'); return; } } }
      });
      for (var i = 0; i < c.length; i++) for (var j = i + 1; j < c.length; j++) { var a = c[i], b = c[j]; if (a[0].closest('.pager') || b[0].closest('.pager')) continue; if (a[0].contains(b[0]) || b[0].contains(a[0]) || !!a[0].closest('#silk,.bar,.foot') !== !!b[0].closest('#silk,.bar,.foot') || !!a[0].closest('#toast') !== !!b[0].closest('#toast')) continue; var w = Math.min(a[1].right, b[1].right) - Math.max(a[1].left, b[1].left), hh = Math.min(a[1].bottom, b[1].bottom) - Math.max(a[1].top, b[1].top); if (w > 12 && hh <= 1.5 && hh > -4 && /\\bbtn\\b/.test(a[0].className) && /\\bbtn\\b/.test(b[0].className) && !a[0].closest('.seg,.keys')) bad.push('two buttons touch: "' + name(a[0]) + '" and "' + name(b[0]) + '", ' + Math.round(-hh) + ' px apart'); if (w > 1.5 && hh > 1.5) bad.push('one over another: "' + name(a[0]) + '" and "' + name(b[0]) + '" by ' + Math.round(w) + 'x' + Math.round(hh)); }
      return bad; }
  }; return true; })()`.replace('@reach@', () => fs.readFileSync(path.join(__dirname, '../ui/js/selftest/00-reach.js'), 'utf8'));

const faults = {}, list = {}; let screens = 0, shotNo = 0, controls = 0;
const DATA = opt.data || 'some', sets = require('./sweep-data.js');
if (sets.KINDS.indexOf(DATA) < 0) { console.error('page-sweep: --data is one of ' + sets.KINDS.join(', ')); process.exit(2); }
const SET = JSON.parse(opt.set || '{}');
const LOOK = [opt.scale ? Math.round(opt.scale * 100) + '%' + (opt.big ? ' large targets' : '') : '100%', opt.serif && 'serif', opt.theme && opt.theme !== 'paper' && opt.theme, opt.contrast && 'contrast ' + opt.contrast, DATA !== 'some' && { none: 'no data', long: 'long names', lots: 'lots of data' }[DATA], opt.offline && 'offline', SET.scrollMode === 'pages' && 'page by page', SET.oneHand && 'one hand', SET.font === 'mono' && 'mono'].filter(Boolean).join(', ');
// the Browser's bookmarks and recent pages, on a small site of its own
const site = require('./web-pages.js')();
// everything as it is now, copied once: editing the shell while this runs
// changes nothing here
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-sweep-base-')), KV = {};
// (nothing writes into it again, and temp-clean.js takes a folder nobody touched for hours for left behind:
// a sweep that long says every ten minutes that this one is in use)
setInterval(() => { try { const n = new Date(); fs.utimesSync(BASE, n, n); } catch (e) {} }, 600000).unref();
const SETTINGS = () => Object.assign({
  setupDone: true, deviceName: DATA === 'long' ? 'The Kindle in the living room beside the lamp' : 'Kindle', textScale: +(opt.scale || 1), bigTargets: !!opt.big, font: opt.serif ? 'serif' : 'sans', theme: opt.theme || 'paper', contrast: +(opt.contrast || 2),
  location: { lat: 37.98, lon: 23.73, name: 'Athens' }, homeWidgetIds: ['weather', 'agenda', 'tasks'],
  store: { registry: 'file://' + path.join(BASE, 'store/registry.json').replace(/\\/g, '/') }, dict: { catalog: 'file://' + path.join(BASE, 'packs/dict/dictionaries.json').replace(/\\/g, '/') },
  ai: { catalog: 'file://' + path.join(BASE, 'packs/ai-offers/models.json').replace(/\\/g, '/') }
}, SET);
async function prepare() {
  const s = await site, at = (t, p) => ({ title: t, url: s.url + p });
  for (const d of ['ui', 'store', 'apps']) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(BASE, d), { recursive: true });
  sets.write(BASE, DATA, opt.book || '');
  if (DATA !== 'none') {
    fs.mkdirSync(path.join(BASE, 'data/web'), { recursive: true });
    fs.writeFileSync(path.join(BASE, 'data/web/marks.json'), JSON.stringify([at('Harbour Gazette', '/'), at('The storm - Harbour Gazette', '/story')]));
    fs.writeFileSync(path.join(BASE, 'data/web/recent.json'), JSON.stringify([at('Sign in', '/form'), at('A page long enough for more than one part, with a long title too', '/long')]));
    sets.news(BASE, DATA, s.url);
    // the self-test's small dictionaries, and the list that offers them
    spawnSync(path.join(ROOT, 'kernel/kosd.exe'), ['dictpack', '-type', 'sample', '-out', path.join(BASE, 'packs/dict')], { stdio: 'inherit' });
    // a made-up model of meanings on the Kindle, and the list that offers more
    spawnSync(path.join(ROOT, 'kernel/kosd.exe'), ['-ai', 'sample', BASE], { stdio: 'inherit' });
  }
  for (const app of fs.readdirSync(path.join(BASE, 'data'))) for (const f of fs.readdirSync(path.join(BASE, 'data', app))) KV[app + '/' + f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(BASE, 'data', app, f), 'utf8'));
  // the Store as it is here, not as it was published
  fs.mkdirSync(path.join(BASE, 'config'), { recursive: true });
  fs.writeFileSync(path.join(BASE, 'config/settings.json'), JSON.stringify(SETTINGS()));
  dress(BASE);
}
process.on('exit', () => { try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (e) { /* the next run's */ } });
// what the last path changed goes back: the data, the settings it can reach, and
// what it added is taken away (24 Dec 2026: the Browser's "Pictures in pages",
// once tapped off, stayed off: every page after it was measured without its
// pictures). Left alone: what came from the network, and the reader's first hint.
const STAYS = /^(weather\/last|wiki\/today|library\/readerHint)$/;
function added(dir) {
  const o = [], data = path.join(dir, 'data');
  for (const app of fs.readdirSync(data)) if (fs.statSync(path.join(data, app)).isDirectory()) for (const f of fs.readdirSync(path.join(data, app))) {
    const k = app + '/' + f.replace(/\.json$/, '');
    if (/\.json$/.test(f) && !(k in KV) && !STAYS.test(k)) o.push(k);
  }
  return o;
}
const BACK = (dir) => `(function () { var kv = ${JSON.stringify(KV)}, more = ${JSON.stringify(added(dir))}, n = 0; return new Promise(function (done) {
  function gone(k) { n++; var p = k.split('/'); KOS.kv(p[0]).del(p[1], one); }
  function one() { if (!--n) done(1); } n = 1; setTimeout(function () { done(0); }, 12000);
  for (var k in kv) { n++; var p = k.split('/'); KOS.kv(p[0]).put(p[1], kv[k], one); }
  more.forEach(gone);
  /* all settings, the ones a tap added too (Home's category) */
  n++; KOS.post('/api/settings/reset', {}, function () { KOS.settings.set(window.__kept, one); }); one(); }); })()`;

// the settings this sweep is about, as the page has them
const DRESSED = `(function () { var want = ${JSON.stringify(SETTINGS())}, k;
  function same(a, b) { if (!b || typeof b !== 'object' || b instanceof Array) return JSON.stringify(a) === JSON.stringify(b); for (var x in b) if (!a || !same(a[x], b[x])) return false; return true; }
  for (k in want) if (!same(KOS.settings.get(k), want[k])) return false; return !document.querySelector('.welcome'); })()`;
let undressed = 0;

// the screens still to visit, an app's own first: [app, steps]
const queue = [], seen = {}, taps = {}, left = {}, gone = {}; let busy = 0;
async function worker(n) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-sweep-' + n + '-')), port = await freePort(), dbg = await freePort();
  fs.cpSync(BASE, dir, { recursive: true });
  const env = Object.assign({}, process.env, { KOS_WEB_LOCAL: '1', KOS_DROP_ADDR: '127.0.0.1:' + (await freePort()) }, opt.offline ? { KOS_OFFLINE: '1', HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' } : {});
  const sim = spawn(path.join(ROOT, 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: 'ignore', env });
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs = null;
    // (a busy computer: four sweeps side by side had the browser take longer than 16 s to answer)
    for (let i = 0; i < 300 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
    if (!tabs) throw new Error('the browser of job ' + n + ' did not answer within a minute');
    const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const wait = new Map(), errors = [];
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
      if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; errors.push('script error: ' + String((x.exception && x.exception.description) || x.text).split('\n').slice(0, 2).join(' ').slice(0, 160)); }
    });
    const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); setTimeout(() => { if (wait.delete(k)) r({}); }, 15000); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    const boot = async () => {
      await send('Page.navigate', { url: 'http://localhost:' + port + '/' }); await sleep(200);
      for (let i = 0; i < 100 && !(await js("document.readyState === 'complete' && !!window.KOS && !!KOS.shell && !!KOS.settings && !!document.querySelector('#silk .sk-btn')")); i++) await sleep(80);
      await sleep(300); await js(HELP); if (opt.css) await js(`(function () { var s = document.createElement('style'); s.textContent = ${JSON.stringify(opt.css)}; document.head.appendChild(s); })()`);
    };
    const settle = async () => { let a = await js('__sw.sig()'); for (let i = 0; i < 25 && !(await js('Array.prototype.every.call(document.images, function (m) { return m.complete || !m.getAttribute("src"); })')); i++) await sleep(100); for (let i = 0; i < 8; i++) { await sleep(160); const b = await js('__sw.sig()'); if (a === b && i > 0) break; a = b; }
      // (a page whose text is still on its way is waited for: blank ones were measured and kept)
      for (let i = 0; i < 25 && (await js(WAITS)); i++) await sleep(250); };
    await boot();
    // (the pet's own clock at noon, whatever the hour of the sweep: see sweep-data.js)
    await js("fetch('/api/pet/clock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reset: true, at: '12:00', feasts: false }) }).then(function (r) { return r.status; })");
    const kept = JSON.stringify(await js("fetch('/api/settings').then(function (r) { return r.json(); }).then(function (v) { return v.settings || v; })"));
    const look = async (app, where, more) => {
      const next = [], had = {}, rec = { where, pics: 0, controls: 0, faults: [] }; (list[app] = list[app] || []).push(rec);
      for (let part = 0; part < 6; part++) {
        // the page as it was measured is the page in the picture: a keyboard
        // still opening, or an article that came meanwhile, gave false numbers
        let j, lay, shot;
        for (let go = 0; go < 5; go++) {
          if (go) await sleep(400);
          j = await js('(function () {' + collect + '})()'); lay = (await js('__sw.layout()')) || []; shot = await send('Page.captureScreenshot', { format: 'png' });
          if (!j || j === await js('(function () {' + collect + '})()')) break;
        }
        if (!j || !shot.result) return next;
        if (more) for (const t of (await js('__sw.targets()')) || []) if (!had[t.c + t.n]) { had[t.c + t.n] = 1; t.part = part; next.push(t); }
        const f = path.join(OUT, app + '-' + String(++shotNo).padStart(4, '0')); screens++; rec.pics++; (rec.files = rec.files || []).push(path.basename(f) + '.png');
        fs.writeFileSync(f + '.png', Buffer.from(shot.result.data, 'base64')); fs.writeFileSync(f + '.json', j);
        let res = ''; if (opt.pixels) res = await new Promise((r) => execFile(process.execPath, [path.join(__dirname, 'pixel-audit.js'), f + '.png', f + '.json'], { encoding: 'utf8', timeout: 20000 }, (e, o) => r(String(o || ''))));
        const n = +(/(\d+) controls/.exec(res) || [0, 0])[1]; rec.controls += n; controls += n;
        lay = lay.map((l) => /^CUT /.test(l) ? ownWords(l.slice(4)) : l).filter(Boolean);
        const found = res.split('\n').filter((l) => /^OFF/.test(l) && misses(l)).map((l) => l.replace(/ at \d+,\d+ /, ' ')).concat(lay, errors.splice(0));
        let fresh = false;
        for (const l of found) { rec.faults.push(l); if (!faults[l]) { faults[l] = { at: where + (part ? ' (part ' + (part + 1) + ')' : ''), pic: path.basename(f) + '.png', n: 0 }; fresh = true; } faults[l].n++; }
        if (!fresh && !opt.keep) fs.unlinkSync(f + '.png');
        fs.unlinkSync(f + '.json');
        if (!(await js("(function () { var t = document.getElementById('toast'); if (t) t.style.display = 'none'; return __sw.scroll(); })()"))) break; // the toast is in the first picture
        await sleep(200);
      }
      return next;
    };
    let last = { x: -99, y: -99, at: 0 };
    const tap = async (t) => {
      const at = { x: t.x, y: t.y, button: 'left', clickCount: 1 };
      // where the last tap was, the kit takes a quick second one for a double
      // tap and drops it (a new note's ⋯ stands where the list's + was: its
      // menu had been missing from the sweeps, 24 Dec 2026)
      if (Math.abs(last.x - t.x) < 80 && Math.abs(last.y - t.y) < 80) await sleep(Math.max(0, last.at + 520 - Date.now()));
      last = { x: t.x, y: t.y, at: Date.now() };
      await send('Input.dispatchMouseEvent', Object.assign({ type: 'mousePressed' }, at)); if (t.hold) await sleep(700);
      await send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseReleased' }, at)); await settle();
    };
    // of a long list, three rows that differ only by their number
    const alike = {}, enough = (steps, t) => { const m = steps.map((x) => x.n).join('>') + '>' + t.c + '>' + String(t.n).replace(/\d+/g, '#'); return /\d/.test(t.n) && (alike[m] = (alike[m] || 0) + 1) > 3; };
    const BLUE = (wishes, then) => `new Promise(function (r) { var l = ${JSON.stringify(wishes)}, n = 0;
      function rest(cb) { KOS.bluetooth.ask(function (s) { if (s && s.busy && n++ < 200) setTimeout(function () { rest(cb); }, 60); else cb(); }); }
      function next() { var w = l.shift(); if (!w) { ${then}; return setTimeout(function () { r(1); }, 300); } KOS.post('/api/bluetooth', w, function () { rest(next); }); }
      KOS.post('/api/sim/bluetooth', { how: '', factor: 0.02 }, function () { rest(next); }); })`;
    // (aikindle: the page of the Kindle's own AI lies three taps deep in Settings: it gets a start of its own)
    const OPEN = { backgrounds: "KOS.apps.register({ id: 'bgpage', name: 'Backgrounds', icon: 'image', hidden: true, open: function (ctx) { KOS.backgrounds.page(ctx); } }); KOS.shell.launch('bgpage'); 1", home: '1', quick: 'KOS.shell.quickSettings(); 1', find: 'KOS.shell.openFind(); 1', aikindle: "KOS.shell.launch('settings', { section: 'aikindle', only: true }); 1", aiset: "KOS.shell.launch('settings', { section: 'ai', only: true }); 1",
      // (the Companion's new pages lie behind its picture and its line: each a start of its own)
      pettalk: "KOS.shell.launch('pet', { page: 'talk' }); 1", petknows: "KOS.shell.launch('pet', { page: 'knows' }); 1", petstory: "KOS.shell.launch('pet', { page: 'story' }); 1",
      petset: "KOS.shell.launch('settings', { section: 'companion', only: true }); 1", petbeside: "KOS.standby.show('pet'); 1",
      // (Bluetooth's page off, and on with something near and the headphones connected; the tile alike)
      btoff: BLUE([{ on: false }], 'KOS.bluetooth.open()'), bton: BLUE([{ on: true }, { look: true }, { connect: '02:00:5E:10:00:01' }], 'KOS.bluetooth.open()'),
      btquick: BLUE([{ on: true }, { connect: '02:00:5E:10:00:01' }], 'KOS.shell.quickSettings()') };
    while (true) {
      const job = queue.shift();
      if (!job) { if (!busy) break; await sleep(100); continue; } // the others may still find more
      busy++;
      try {
        const [app, steps] = job;
        if ((taps[app] = (taps[app] || 0) + 1) > MAX) { left[app] = (left[app] || 0) + 1; continue; }
        await js('window.__kept = ' + kept + '; 1'); await js(BACK(dir)); await boot();
        // on a busy computer the page came back before its settings: such a
        // picture showed the 100% look and the default data, under another name
        // (24 Dec 2026: Home in Ink was the Welcome page in Paper; so every setting is compared)
        let dressed = false;
        for (let i = 0; i < 6 && !(dressed = await js(DRESSED)); i++) { await js('window.__kept = ' + kept + '; 1'); await js(BACK(dir)); await boot(); }
        if (!dressed) { console.log('(' + app + steps.map((x) => ' › ' + (x.n || x.c)).join('') + ': its settings never came back, not looked at)'); undressed++; continue; }
        errors.length = 0;
        if (OPEN[app]) await js(OPEN[app]);
        else { // the app's own page has to be there: the first tap of a run went to Home
          let on = false;
          const there = () => js(`KOS.shell.current === ${JSON.stringify(app)} || !!document.querySelector('.welcome')`);
          // (and still there a moment later: the start's own Home had come on top of it)
          for (let i = 0; i < 4 && !on; i++) { await js(`KOS.shell.launch(${JSON.stringify(app)}); 1`); for (let k = 0; k < 15 && !(on = await there()); k++) await sleep(100); if (on) { await settle(); on = await there(); } }
          if (!on) { console.log('(' + app + ' never opened)'); continue; }
        }
        await settle();
        // what a step tapped is looked for by its name, nearest to where it
        // was: by its place alone a tap landed on whatever had moved there
        let lost = false;
        for (const t of steps) {
          for (let i = 0; i < (t.part || 0); i++) { await js('__sw.scroll()'); await sleep(150); }
          const now = ((await js('__sw.targets()')) || []).filter((q) => q.n === t.n && !!q.hold === !!t.hold).sort((a, b) => Math.abs(a.y - t.y) + Math.abs(a.x - t.x) - Math.abs(b.y - t.y) - Math.abs(b.x - t.x))[0];
          if (!now) { lost = true; break; }
          await tap(Object.assign({}, t, { x: now.x, y: now.y }));
        }
        if (lost) { (gone[app] = gone[app] || []).push(steps.map((x) => x.n || x.c).join(' › ')); continue; }
        const sig = await js('__sw.sig()'); if (sig === undefined || seen[app + sig]) continue; seen[app + sig] = 1;
        const where = app + steps.map((x) => ' › ' + (x.n || x.c)).join(''), next = await look(app, where, steps.length < DEPTH);
        for (const t of next) if (!(steps.length && steps.some((x) => x.n === t.n && x.c === t.c)) && !/bar-tab/.test(t.c) && !enough([{ n: app }].concat(steps), t)) queue.push([app, steps.concat(t)]);
      } finally { busy--; }
    }
    ws.close();
  } finally { spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F']); sim.kill(); await sleep(800); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { console.log('(left behind: ' + dir + ')'); } }
}
(async () => {
  const apps = opt.apps ? opt.apps.split(',') : ['home', 'quick', 'find', 'settings', 'claude', 'store', 'notes', 'clock', 'todo', 'calendar', 'cook', 'wallet', 'cards', 'journal', 'wall', 'habits', 'files', 'sketch', 'weather', 'library', 'highlights', 'gemini', 'wiki', 'dict', 'web', 'news', 'receive', 'today', 'focus', 'calculator', 'pet', 'selftest', 'welcome'];
  const jobs = +(opt.jobs || 5), t0 = Date.now(); await prepare();
  for (const a of apps) queue.push([a, []]);
  await Promise.all(Array.from({ length: jobs }, (_, i) => sleep(i * 150).then(() => worker(i))));
  const keys = Object.keys(faults).sort((a, b) => faults[a].at < faults[b].at ? -1 : 1);
  const rep = keys.map((l) => faults[l].at + ' | ' + faults[l].pic + ' | x' + faults[l].n + ' | ' + l).join('\n');
  fs.writeFileSync(path.join(OUT, 'report.txt'), rep + '\n');
  fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify({ look: LOOK, at: new Date().toISOString(), apps: list, left, gone }, null, 1));
  for (const a of apps) console.log(a + ': ' + (list[a] || []).length + ' screens' + (left[a] ? ', ' + left[a] + ' taps left out (--max)' : '') + (gone[a] ? ', ' + gone[a].length + ' not found again' : ''));
  console.log(rep + '\n' + LOOK + ': ' + screens + ' pictures, ' + controls + ' controls measured, ' + keys.length + ' faults, ' + (undressed ? undressed + ' pages without their settings, ' : '') + Math.round((Date.now() - t0) / 1000) + ' s; pictures and report.txt in ' + OUT);
  // An app whose own first page led nowhere was not looked at: something lay over it (the sample alarm's sunrise did,
  // 29 Dec 2026: 13 pictures in place of 217, and "0 faults").
  const shut = apps.filter((a) => (gone[a] || []).length > 3 && (list[a] || []).length <= 2);
  if (shut.length) console.log('NOT WALKED: ' + shut.join(', ') + ' (something lies over the page? the first way lost: ' + gone[shut[0]][0] + ')');
  process.exit(keys.length || shut.length ? 1 : 0);
})();

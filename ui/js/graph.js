/*
 * KindleOS graphs: curves as one inline SVG, as sharp on the Kindle as the
 * icons (a canvas is drawn gray there). Used by the Calculator, by the solver
 * and by the assistants' chats.
 *
 *   KOS.graph.fit(fns, {x0, x1})          → a window {x0, x1, y0, y1} that shows what matters
 *   KOS.graph.draw(spec, w, h, rem)       → {html, X, Y, atX, box}
 *        spec = {fns: ['sin(x)/x', …], win, marks: [{x, y, text}], area: {of, a, b}}
 *   KOS.graph.sample(i)                   → a short piece of line i, for a legend
 *   KOS.graph.block(text)                 → the card for a ```graph block in a chat:
 *        one function a line, and optionally "x: -5 to 5" and "y: 0 to 10"
 *   KOS.graph.reply('solve x^2 = 9')      → a chat answer in markdown, or null
 *   KOS.graph.points(fns, win)            → the points worth knowing, in words
 *
 * Four curves at most, told apart by their line: solid, dashed, dotted, thick.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, M = KOS.maths;
  var LINES = [
    { name: 'solid', w: 2.4, dash: '' }, { name: 'dashed', w: 2.4, dash: '10 6' },
    { name: 'dotted', w: 3, dash: '3 5' }, { name: 'thick', w: 5, dash: '' }
  ];

  function injectCss() {
    if (document.getElementById('gr-css')) return;
    var s = document.createElement('style');
    s.id = 'gr-css';
    s.appendChild(document.createTextNode([
      '.gr-svg { display: block; }',
      '.gr-svg .gr-grid { stroke: #aaa; stroke-width: 1; stroke-dasharray: 1 4; }',
      '.gr-svg .gr-axis { stroke: #777; stroke-width: 1.5; }',
      '.gr-svg .gr-edge { stroke: #000; stroke-width: 2; fill: none; }',
      '.gr-svg .gr-line { stroke: #000; fill: none; stroke-linejoin: round; }',
      '.gr-svg .gr-area { fill: #ddd; }',
      '.gr-svg .gr-mark { stroke: #000; stroke-width: 2; fill: #fff; }',
      '.gr-svg text { fill: #000; font-family: inherit; }',
      '.gr-svg text.gr-num { fill: #444; }',
      '.gr-svg .gr-back { fill: #fff; }',
      '.gr-card { border: 2px solid #000; border-radius: 0.55rem; overflow: hidden; margin: 0.6rem 0; }',
      '.gr-card .gr-key { padding: 0.5rem 0.9rem; font-size: 0.9rem; }',
      '.gr-card .gr-key div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.5rem; }',
      '.gr-card .gr-fig { position: relative; }',
      '.gr-card .gr-open { display: block; width: 100%; border-top: 2px solid #000; padding: 0.6rem 0.9rem; font-weight: bold; font-size: 0.85rem; text-align: center; }',
      '.gr-card .gr-open .ic { width: 1.2rem; height: 1.35em; margin-right: 0.3rem; vertical-align: top; }',
      '.gr-card .gr-open:active { background: #000; color: #fff; }',
      '.gr-key-line { display: inline-block; width: 1.7rem; height: 1.35em; vertical-align: top; margin-right: 0.4rem; }', // (on the text's line: "middle" sat 3.5 px low)
      '.gr-card .gr-key .gr-key-line { height: 1.5rem; }',
      '.gr-key-line svg { display: block; width: 100%; height: 100%; }',
      '.gr-key-line line { stroke: #000; }',
      '.f-serif .btn .gr-key-line { position: relative; top: 0.06rem; }', // (as a button's icon in os.css)
      'body.t-ink .gr-svg .gr-grid { stroke: #777; }',
      'body.t-ink .gr-svg .gr-axis { stroke: #aaa; }',
      'body.t-ink .gr-svg .gr-edge, body.t-ink .gr-svg .gr-line, body.t-ink .gr-key-line line { stroke: #fff; }',
      'body.t-ink .gr-svg .gr-area { fill: #444; }',
      'body.t-ink .gr-svg .gr-mark { stroke: #fff; fill: #000; }',
      'body.t-ink .gr-svg text { fill: #fff; }',
      'body.t-ink .gr-svg text.gr-num { fill: #bbb; }',
      'body.t-ink .gr-svg .gr-back { fill: #000; }',
      'body.t-contrast .gr-svg text.gr-num { fill: #000; }',
      'body.t-ink .gr-card, body.t-ink .gr-card .gr-open { border-color: #fff; }',
      'body.t-ink .gr-card .gr-open:active { background: #fff; color: #000; }'
    ].join('\n')));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function r1(v) { return Math.round(v * 10) / 10; }
  function compile(fns) { return fns.map(function (s) { return M.fn(M.parse(s)); }); }
  function allTrig(fns) { return fns.length > 0 && fns.every(function (s) { return M.hasTrig(M.parse(s)); }); }

  // ------------------------------------------------------------ the window

  function heights(fs, x0, x1) {
    var ys = [];
    fs.forEach(function (f) { for (var i = 0; i <= 240; i++) { var y = f(x0 + (x1 - x0) * i / 240); if (isFinite(y)) ys.push(y); } });
    return ys.sort(function (a, b) { return a - b; });
  }
  // Heights that show the curves: everything, unless a few points shoot off
  // (a pole, a high power): then the middle of them, and the marked points.
  function fitY(fs, x0, x1, keep) {
    var ys = heights(fs, x0, x1), lo, hi;
    if (!ys.length) return [-5, 5];
    lo = ys[0]; hi = ys[ys.length - 1];
    var a = ys[Math.floor(ys.length * 0.12)], b = ys[Math.floor(ys.length * 0.88)], mid = b - a;
    if (mid > 0) { if (hi - b > 2.2 * mid) hi = b + mid * 0.6; if (a - lo > 2.2 * mid) lo = a - mid * 0.6; }
    var k = (keep || []).filter(function (y) { return isFinite(y) && Math.abs(y) < 1e6; });
    if (k.length) {
      // the marked points and the axis take a good part of the height: a
      // parabola's far ends would press its vertex flat
      var k0 = Math.min.apply(null, k.concat(0)), k1 = Math.max.apply(null, k.concat(0)), room = (k1 - k0) * 0.8;
      if (room > 0) { lo = Math.max(lo, k0 - room); hi = Math.min(hi, k1 + room); }
      lo = Math.min(lo, k0); hi = Math.max(hi, k1);
    }
    // the x axis, when it is near
    if (lo > 0 && lo < (hi - lo) * 1.2) lo = 0;
    if (hi < 0 && -hi < (hi - lo) * 1.2) hi = 0;
    if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { lo -= Math.max(1, Math.abs(lo)); hi += Math.max(1, Math.abs(hi)); if (lo > 0) lo = 0; }
    var pad = (hi - lo) * 0.1;
    return [lo - pad, hi + pad];
  }
  function fit(fns, range) {
    var fs = compile(fns), x0, x1, keep = [];
    if (range && isFinite(range.x0) && isFinite(range.x1) && range.x1 > range.x0) { x0 = range.x0; x1 = range.x1; }
    else if (allTrig(fns)) { x0 = -2 * Math.PI; x1 = 2 * Math.PI; }
    else {
      x0 = -10; x1 = 10;
      // a few points near the middle say more than ten either way
      // (a wave has points everywhere: the other curves choose the place)
      var calm = compile(fns.filter(function (s) { return !M.hasTrig(M.parse(s)); }));
      var pts = M.features(calm.length ? calm : fs, -10, 10).filter(function (p) { return p.kind !== 'y'; });
      if (pts.length && pts.length <= 12) {
        var a = 0, b = 0;
        pts.forEach(function (p) { a = Math.min(a, p.x); b = Math.max(b, p.x); });
        var span = Math.max(b - a, 2);
        x0 = a - span * 0.5; x1 = b + span * 0.5;
        pts.forEach(function (p) { keep.push(p.y); });
      }
      // nothing left of 0 (√x, ln x): start just before it
      if (!heights(fs, x0, 0 - (x1 - x0) * 0.01).length && x1 > 0) x0 = -(x1 / 10);
    }
    var y = fitY(fs, x0, x1, keep);
    return { x0: x0, x1: x1, y0: y[0], y1: y[1] };
  }

  // ------------------------------------------------------------ ticks

  function ticks(a, b, most, pi) {
    var span = b - a, step, out = [], unit = 1;
    if (pi && span > 2 && span < 60) {
      unit = Math.PI;
      step = [0.25, 0.5, 1, 2, 4, 8].filter(function (s) { return span / (s * Math.PI) <= most; })[0] || 8;
    } else {
      var raw = span / most, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p;
      step = (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * p;
    }
    for (var i = Math.ceil(a / unit / step - 1e-9); i * step * unit <= b + span * 1e-9 && out.length < 40; i++) {
      out.push({ v: i * step * unit, text: unit === 1 ? tickText(i * step, step) : piText(i * step) });
    }
    return out;
  }
  function tickText(v, step) {
    if (Math.abs(v) < step / 1e6) return '0';
    if (Math.abs(v) >= 1e5 || step < 1e-4) return M.fmt(v, 3).replace(/^(−?[\d.]+)$/, function (s) { return s.length > 6 ? parseFloat(v.toPrecision(3)).toExponential().replace('e+', 'E').replace('e-', 'E−').replace(/^-/, '−') : s; });
    return M.fmt(parseFloat(v.toFixed(Math.max(0, Math.ceil(-Math.log(step) / Math.LN10 - 1e-9)))));
  }
  function piText(k) {
    if (!k) return '0';
    var q = M.fraction(String(Math.abs(k))), n = q[0] === 1 ? '' : q[0];
    return (k < 0 ? '−' : '') + n + 'π' + (q[1] === 1 ? '' : '/' + q[1]);
  }

  // ------------------------------------------------------------ drawing

  // A jump (1/x at 0, tan, floor) is not a line: halve the gap where the jump
  // stays; a curve gets smaller each time, a jump doesn't.
  function jumps(f, a, b, ya, yb) {
    var first = Math.abs(yb - ya);
    for (var i = 0; i < 14; i++) {
      var m = (a + b) / 2, ym = f(m);
      if (!isFinite(ym)) return true;
      if (Math.abs(ym - ya) > Math.abs(yb - ym)) { b = m; yb = ym; } else { a = m; ya = ym; }
    }
    return Math.abs(yb - ya) > first * 0.4;
  }
  function curve(f, box, win) {
    var d = '', pen = false, px = null, py = null, ph = box.b - box.t, sy = ph / (win.y1 - win.y0), sx = (box.r - box.l) / (win.x1 - win.x0);
    var lo = box.t - ph, hi = box.b + ph;
    function Y(v) { return Math.max(lo, Math.min(hi, box.b - (v - win.y0) * sy)); }
    for (var c = box.l; c <= box.r + 0.01; c += 1) {
      var x = win.x0 + (c - box.l) / sx, v = f(x);
      if (!isFinite(v)) {
        // up to the very edge of where it exists: √x starts at 0
        if (pen && px !== null) { var e = edge(f, px, x); d += 'L' + r1(box.l + (e - win.x0) * sx) + ' ' + r1(Y(f(e))); }
        pen = false; px = x; py = NaN;
        continue;
      }
      if (!pen) {
        if (px !== null && !isFinite(py)) { var s = edge(f, x, px); d += 'M' + r1(box.l + (s - win.x0) * sx) + ' ' + r1(Y(f(s))) + 'L' + r1(c) + ' ' + r1(Y(v)); } else d += 'M' + r1(c) + ' ' + r1(Y(v));
        pen = true;
      } else {
        var y0 = Y(py), y1 = Y(v);
        if (Math.abs(y1 - y0) > ph / 12 && jumps(f, px, x, py, v)) d += 'M' + r1(c) + ' ' + r1(y1);
        else d += 'L' + r1(c) + ' ' + r1(y1);
      }
      px = x; py = v;
    }
    return d;
  }
  // the last x where f still has a value, between good and bad
  function edge(f, good, bad) {
    for (var i = 0; i < 24; i++) { var m = (good + bad) / 2; if (isFinite(f(m))) good = m; else bad = m; }
    return good;
  }

  // a label's width in its own type size: brackets, commas and points are narrow
  function wide(s) { return s.replace(/[^(),. ]/g, '').length * 0.32 + s.replace(/[(),. ]/g, '').length * 0.58; }

  function draw(spec, w, h, rem) {
    injectCss();
    rem = rem || 16;
    var win = spec.win || fit(spec.fns), fs = compile(spec.fns), num = Math.round(rem * 0.72), out = [], i;
    var pi = allTrig(spec.fns);
    var yt = ticks(win.y0, win.y1, Math.max(3, Math.floor(h / (rem * 1.9))));
    // the frame keeps the same margin left and right (the owner's catch,
    // 2026-12-22): the heights are written inside it, not in a strip beside it
    var g0 = (spec.gutter || 0.9) * rem, box = { l: Math.round(g0), t: Math.round(rem * 0.2), r: w - Math.round(g0), b: Math.round(h - rem * 1.5) };
    var sx = (box.r - box.l) / (win.x1 - win.x0), sy = (box.b - box.t) / (win.y1 - win.y0);
    function X(x) { return box.l + (x - win.x0) * sx; }
    function Y(y) { return box.b - (y - win.y0) * sy; }
    var xt = ticks(win.x0, win.x1, Math.max(3, Math.floor((box.r - box.l) / (rem * 3))), pi);
    var id = 'gr' + (++draw.n);
    out.push('<svg class="gr-svg" xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">');
    out.push('<defs><clipPath id="' + id + '"><rect x="' + box.l + '" y="' + box.t + '" width="' + (box.r - box.l) + '" height="' + (box.b - box.t) + '"/></clipPath></defs>');
    // the area first, everything else over it
    if (spec.area && fs[spec.area.of]) {
      var f = fs[spec.area.of], a = Math.max(win.x0, Math.min(spec.area.a, spec.area.b)), b = Math.min(win.x1, Math.max(spec.area.a, spec.area.b)), d = 'M' + r1(X(a)) + ' ' + r1(Y(0));
      for (i = 0; i <= 160 && b > a; i++) { var ax = a + (b - a) * i / 160, ay = f(ax); if (isFinite(ay)) d += 'L' + r1(X(ax)) + ' ' + r1(Math.max(-h, Math.min(2 * h, Y(ay)))); }
      if (b > a) out.push('<g clip-path="url(#' + id + ')"><path class="gr-area" d="' + d + 'L' + r1(X(b)) + ' ' + r1(Y(0)) + 'Z"/></g>');
    }
    function line(cls, x0, y0, x1, y1) { out.push('<line class="' + cls + '" x1="' + x0 + '" y1="' + y0 + '" x2="' + x1 + '" y2="' + y1 + '"/>'); }
    // whole pixels and a half: a 1 px line stays one sharp pixel
    function half(v) { return Math.round(v) + 0.5; }
    // does a curve run through this box?
    function onCurve(q) {
      return fs.some(function (g) {
        for (var i = 0, was = 0; i <= 24; i++) {
          var gy = Y(g(win.x0 + (q[0] + (q[2] - q[0]) * i / 24 - box.l) / sx)), now = !isFinite(gy) ? 0 : gy < q[1] ? -1 : 1;
          if (gy > q[1] - 2 && gy < q[3] + 2 || now * was < 0) return true;
          was = now;
        }
        return false;
      });
    }
    // the heights stand on the side where fewer curves pass, and one a curve
    // would run through is left out: its paper cut a piece off the curve
    function upX(l, right) { return right ? box.r - rem * 0.4 - l.tw : box.l + rem * 0.4; }
    function sides(list) {
      var all = list.map(function (t) { return { text: t.text, y: half(Y(t.v)), tw: wide(t.text) * num, zero: Math.abs(t.v) < 1e-12 * (win.y1 - win.y0) }; })
        .filter(function (l) { return l.y >= box.t + num * 0.8 && l.y <= box.b - num * 0.8; }); // clear of the frame
      function free(right) { return all.filter(function (l) { var x = upX(l, right); return !onCurve([x - 4, l.y - num * 0.5, x + l.tw + 4, l.y + num * 0.5]); }); }
      var onLeft = free(false), onRight = free(true);
      return { right: onRight.length > onLeft.length, stay: onRight.length > onLeft.length ? onRight : onLeft, all: all };
    }
    var up = sides(yt), more = Math.max(3, Math.floor(h / (rem * 1.9))), finer;
    // one height alone is no scale (a small graph in large figures): the next
    // smaller steps, when their figures still stand apart
    for (i = more + 1; up.stay.length < 2 && i <= more * 2 + 2; i++) {
      finer = ticks(win.y0, win.y1, i);
      if (finer.length < 2 || Math.abs(finer[1].v - finer[0].v) * sy < num * 1.25) break;
      if (finer.length > yt.length && sides(finer).stay.length > 1) { yt = finer; up = sides(finer); }
    }
    var ups = up.stay.length ? up.stay : up.all, right = up.right;
    var lastEnd = -1e9;
    xt.forEach(function (t) {
      var x = half(X(t.v)), tw = wide(t.text) * num;
      if (Math.abs(t.v) > 1e-12 * (win.x1 - win.x0)) line('gr-grid', x, box.t, x, box.b);
      var at = Math.max(box.l + tw / 2, Math.min(box.r - tw / 2, x));
      if (at - tw / 2 > lastEnd + num * 0.5) { out.push('<text class="gr-num" x="' + r1(at) + '" y="' + r1(box.b + rem * 0.4 + num * 0.72) + '" font-size="' + num + '" text-anchor="middle">' + t.text + '</text>'); lastEnd = at + tw / 2; }
    });
    yt.forEach(function (t) {
      var y = half(Y(t.v));
      if (Math.abs(t.v) > 1e-12 * (win.y1 - win.y0)) line('gr-grid', box.l, y, box.r, y);
    });
    if (win.x0 < 0 && win.x1 > 0) line('gr-axis', half(X(0)), box.t, half(X(0)), box.b);
    if (win.y0 < 0 && win.y1 > 0) {
      // it stops short of its own "0": a bit of line before it read as "-0"
      var y0 = half(Y(0)), nil = ups.filter(function (l) { return l.zero; })[0];
      line('gr-axis', nil && !right ? r1(upX(nil) + nil.tw + 4) : box.l, y0, nil && right ? r1(upX(nil, true) - 4) : box.r, y0);
    }
    out.push('<g clip-path="url(#' + id + ')">');
    fs.forEach(function (g, k) {
      var s = LINES[k % 4];
      out.push('<path class="gr-line" stroke-width="' + s.w + '"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + ' d="' + curve(g, box, win) + '"/>');
    });
    out.push('</g>');
    out.push('<rect class="gr-edge" x="' + (box.l + 1) + '" y="' + (box.t + 1) + '" width="' + (box.r - box.l - 2) + '" height="' + (box.b - box.t - 2) + '"/>');
    // marked points, with their numbers where there is room
    var used = [];
    // paper under a label, so no line runs through its numbers
    function back(x, y, bw, bh) { return '<rect class="gr-back" x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(bw) + '" height="' + r1(bh) + '"/>'; }
    ups.forEach(function (l) {
      var x = upX(l, right);
      out.push(back(x - 2, l.y - num * 0.5, l.tw + 4, num) + '<text class="gr-num" x="' + r1(x) + '" y="' + r1(l.y + num * 0.35) + '" font-size="' + num + '">' + l.text + '</text>');
      used.push([x - 4, l.y - num * 0.6, x + l.tw + 4, l.y + num * 0.6]);
    });
    var marks = (spec.marks || []).filter(function (m) { return m.x >= win.x0 && m.x <= win.x1 && m.y >= win.y0 && m.y <= win.y1; });
    marks.forEach(function (m) { used.push([X(m.x) - 6, Y(m.y) - 6, X(m.x) + 6, Y(m.y) + 6]); });
    marks.forEach(function (m) {
      var x = X(m.x), y = Y(m.y);
      out.push('<circle class="gr-mark" cx="' + r1(x) + '" cy="' + r1(y) + '" r="4.5"/>');
      if (!m.text) return;
      var tw = wide(m.text) * num, spots = [[x + 9, y - 7], [x - 9 - tw, y - 7], [x + 9, y + 7 + num * 0.72], [x - 9 - tw, y + 7 + num * 0.72], [x - tw / 2, y - 9 - num * 0.25], [x - tw / 2, y + 9 + num * 0.85], [x + 14, y + num * 0.35], [x - 14 - tw, y + num * 0.35]];
      // where no curve runs and nothing else is written. No such place: only
      // the dot (Points lists its numbers); a label over a curve cut it in two
      for (var s = 0; s < spots.length; s++) {
        var sp = spots[s], q = [sp[0], sp[1] - num * 0.85, sp[0] + tw, sp[1] + num * 0.25]; // the paper under it: never over the frame
        if (q[0] < box.l + 4 || q[2] > box.r - 4 || q[1] < box.t + 4 || q[3] > box.b - 4) continue;
        if (used.some(function (o) { return q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]; })) continue;
        if (onCurve(q)) continue;
        used.push(q);
        var t = ' x="' + r1(q[0]) + '" y="' + r1(sp[1]) + '" font-size="' + num + '" font-weight="bold">' + U.esc(m.text) + '</text>';
        out.push(back(q[0] - 2, sp[1] - num * 0.85, tw + 4, num * 1.1) + '<text' + t);
        break;
      }
    });
    out.push('</svg>');
    return { html: out.join(''), X: X, Y: Y, atX: function (px) { return win.x0 + (px - box.l) / sx; }, box: box, win: win, fs: fs, scale: { x: sx, y: sy } };
  }
  draw.n = 0;

  function sample(i) {
    var s = LINES[i % 4], p = s.dash.split(' ');
    injectCss();
    // dashes that end on a dash: the words after them stand as far off as they
    // do after a whole line
    var d = +p[0], g = +p[1], n = Math.round((32 + g) / (d + g)), f = 32 / (n * (d + g) - g);
    return '<span class="gr-key-line"><svg viewBox="0 0 34 14" xmlns="http://www.w3.org/2000/svg"><line x1="1" y1="7" x2="33" y2="7" stroke-width="' + s.w + '"' + (s.dash ? ' stroke-dasharray="' + Math.round(d * f * 100) / 100 + ' ' + Math.round(g * f * 100) / 100 + '"' : '') + '/></svg></span>';
  }

  // ------------------------------------------------------------ points, in words

  function pt(p) { return '(' + M.fmt(p.x, 4) + ', ' + M.fmt(p.y, 4) + ')'; }
  var KIND = { zero: 'Crosses 0', max: 'Highest nearby', min: 'Lowest nearby', cross: 'Curves meet', y: 'At x = 0' };
  function points(fns, win) {
    return M.features(compile(fns), win.x0, win.x1).map(function (p) { p.name = KIND[p.kind]; p.text = pt(p); return p; });
  }
  // the ones to mark on the drawing: a dot each, numbers while they are few
  function marksOf(list) {
    var l = [], seen = {};
    list.forEach(function (p) {
      var k = p.x.toPrecision(6) + '|' + p.y.toPrecision(6);
      if (p.kind === 'y' || seen[k]) return;
      seen[k] = 1;
      l.push({ x: p.x, y: p.y, text: p.text });
    });
    if (l.length > 8) l.forEach(function (m) { m.text = ''; });
    return l.length > 40 ? [] : l;
  }

  // ------------------------------------------------------------ a card in a chat

  function range(s) {
    var m = /^\s*(.+?)\s*(?:to|\.\.+|,|…)\s*(.+?)\s*$/.exec(s), a, b;
    if (!m) return null;
    try { a = M.value(m[1]); b = M.value(m[2]); } catch (e) { return null; }
    return b > a ? [a, b] : null;
  }
  function read(text) {
    var spec = { fns: [] }, x = null, y = null;
    U.each(String(text).split('\n'), function (l) {
      var m;
      l = l.replace(/^\s+|\s+$/g, '');
      if (!l) return;
      if ((m = /^([xy])\s*:\s*(.+)$/i.exec(l))) { if (m[1].toLowerCase() === 'x') x = range(m[2]); else y = range(m[2]); return; }
      if (spec.fns.length < 4) spec.fns.push(M.drawable(l, true));
    });
    if (!spec.fns.length) throw new Error('No function');
    spec.win = fit(spec.fns, x && { x0: x[0], x1: x[1] });
    if (y) { spec.win.y0 = y[0]; spec.win.y1 = y[1]; spec.typed = true; }
    return spec;
  }
  // A question the Calculator can answer by itself, as a chat reply in markdown
  // (null: an ordinary message). Used by the chats, so it works with no key,
  // no computer and no Wi-Fi.
  function reply(text) {
    var a = M.ask(text);
    if (!a) return null;
    if (a.kind === 'plot') return '```graph\n' + a.fns.join('\n') + '\n```';
    if (a.kind === 'value') return '**' + a.expr + ' = ' + a.text + '**' + (a.degrees ? '\n\nThe angle is in degrees.' : '');
    if (a.kind === 'convert') return '**' + a.from + ' = ' + a.text + '**';
    if (a.kind === 'integral') return 'The integral of ' + a.of + ' from ' + M.fmt(a.a) + ' to ' + M.fmt(a.b) + ' is **' + a.text + '**.\n```graph\n' + a.src + '\n```';
    if (a.kind === 'derivative') return 'The derivative of ' + a.of + ' is **' + a.text + '**' + (a.value ? ', and at x = ' + M.fmt(a.at) + ' that is **' + a.value + '**' : '') + '.\n```graph\n' + a.src + (/x/.test(a.text) ? '\n' + a.text : '') + '\n```';
    return solution(a.result);
  }
  // a solved equation in markdown: its answer, steps and graph
  function solution(r) {
    var t = '**' + r.answer + '**';
    var about = r.roots.filter(function (o) { return o.about; }).map(function (o) { return o.about; });
    if (about.length) t += '\n\n' + about.join(' or ');
    if (r.note) t += '\n\n' + r.note;
    t += '\n\n' + r.steps.map(function (s, i) { return (i + 1) + '. ' + s; }).join('\n');
    if (r.fns.length) t += '\n```graph\n' + r.fns.join('\n') + around(r) + '\n```';
    return t;
  }
  // a line for a ```graph block that keeps every answer in the picture
  function around(r) {
    if (!r.roots.length) return '';
    var xs = r.roots.map(function (o) { return o.x; }).concat(0), a = Math.min.apply(null, xs), b = Math.max.apply(null, xs), s = Math.max(b - a, 2) * 0.5;
    return '\nx: ' + M.fmt(a - s) + ' to ' + M.fmt(b + s);
  }
  var made = {}, madeN = 0;
  // text (raw, not escaped) → html; null when it isn't a graph after all
  // a small drawing: room for a line of numbers over the highest marked point
  // and under the lowest, whatever share of the height that is
  function roomy(win, marks, h, rem) {
    var ys = marks.filter(function (m) { return m.text; }).map(function (m) { return m.y; }), need = (rem * 0.8 + 16) / (h - rem * 1.7);
    if (!ys.length || need > 0.3) return;
    var hi = Math.max.apply(null, ys), lo = Math.min.apply(null, ys);
    for (var i = 0; i < 6; i++) {
      var room = (win.y1 - win.y0) * need;
      win.y1 = Math.max(win.y1, hi + room);
      win.y0 = Math.min(win.y0, lo - room);
    }
  }
  function block(text) {
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16, wide = Math.min(document.documentElement.clientWidth || 536, 900);
    // the bubble's inside: the page less its paddings and the card's borders
    var w = Math.round(wide - rem * 4.4), key = w + '|' + rem + '|' + text;
    if (made[key] !== undefined) return made[key];
    var html = null;
    try {
      var spec = read(text), h = Math.round(Math.min(w * 0.6, rem * 15));
      spec.marks = marksOf(points(spec.fns, spec.win));
      if (!spec.typed) roomy(spec.win, spec.marks, h, rem);
      html = '<div class="gr-card" data-graph="' + U.esc(JSON.stringify({ fns: spec.fns, win: spec.win })) + '"><div class="gr-key">' +
        spec.fns.map(function (s, i) { return '<div>' + (spec.fns.length > 1 ? sample(i) : '') + 'y = ' + U.esc(M.show(M.parse(s))) + '</div>'; }).join('') +
        '</div><div class="gr-fig" style="height:' + h + 'px">' + draw(spec, w, h, rem).html.replace('width="' + w + '"', 'width="100%"') + '</div>' +
        '<button class="gr-open">' + KOS.icon('graph') + 'Open in the Calculator</button></div>';
    } catch (e) { html = null; }
    if (++madeN > 30) { made = {}; madeN = 0; }
    made[key] = html;
    return html;
  }
  // one listener for every card in every chat (the bubbles are rewritten often)
  document.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== document && !U.hasClass(el, 'gr-open')) el = el.parentNode;
    if (!el || el === document) return;
    var card = el.parentNode, spec;
    try { spec = JSON.parse(card.getAttribute('data-graph')); } catch (err) { return; }
    KOS.shell.launch('calculator', { plot: spec }, { stack: true });
  }, false);

  KOS.graph = { fit: fit, draw: draw, sample: sample, points: points, marksOf: marksOf, read: read, block: block, reply: reply, solution: solution, around: around, range: range, LINES: LINES };
})(window.KOS);

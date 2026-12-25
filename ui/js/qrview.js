/*
 * KOS.qrView(ctx, opts): a QR code as big as the screen allows, for a phone
 * to scan: a note or a link from Notes, the Wi-Fi from Settings.
 *
 * opts: { title, sub, caption (under the code),
 *         text (encoded by POST /api/qr) or load(cb(err, {rows})) (the
 *         kernel makes the code itself: the Wi-Fi's, so its password never
 *         reaches the shell), actions (the page's) }
 * Returns the page. The code is drawn as boxes on whole pixels with a 4-module
 * quiet zone, black on white in every theme, then the screen is flashed clean.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h;

  // rows: ["1010…"] (1 = dark); side: the most CSS px it may take.
  // Boxes on whole pixels, not a canvas: the Kindle backs a canvas at 1.8×
  // and shrinks it onto the screen, which greys every module's edge (as
  // Wallet's codes, 2026-12-21). Each row's dark runs are one box.
  function draw(box, rows, side) {
    var n = rows.length, quiet = 4, total = n + 2 * quiet, r = KOS.ui.canvasRatio();
    var unit = Math.max(1, Math.floor(side / total)), w = unit * total, html = '';
    // centred on the screen: what's left of the screen's width splits evenly
    // on both sides only when it is even, so one more pixel of quiet zone if
    // not (as Wallet's)
    var sw = document.documentElement.clientWidth || window.innerWidth;
    if ((sw - w) % 2) w += 1;
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (rows[y].charAt(x) !== '1') continue;
        var x0 = x;
        while (x + 1 < n && rows[y].charAt(x + 1) === '1') x++;
        html += '<i style="left:' + (x0 + quiet) * unit + 'px;top:' + (y + quiet) * unit + 'px;width:' + (x - x0 + 1) * unit + 'px;height:' + unit + 'px"></i>';
      }
    }
    var el = h('div', { cls: 'qr-code', 'data-unit': unit, 'data-quiet': quiet });
    el.style.width = w + 'px';
    el.style.height = unit * total + 'px';
    el.innerHTML = html;
    box.appendChild(el);
    // in the middle of the screen, on whole device pixels, wherever the
    // layout put it (a box a pixel off centre showed: 46 / 45, 2026-12-21)
    var b = el.getBoundingClientRect(), want = (sw - w) / 2;
    var dx = Math.round(want * r) / r - b.left, dy = Math.round(b.top * r) / r - b.top;
    if (Math.abs(dx) < 0.01) dx = 0;
    if (Math.abs(dy) < 0.01) dy = 0;
    if (dx || dy) { el.style.left = dx + 'px'; el.style.top = dy + 'px'; }
    return el;
  }

  KOS.qrView = function (ctx, opts) {
    var p = ui.page({ title: opts.title || 'QR code', subtitle: opts.sub, actions: opts.actions });
    var box = h('div', { cls: 'qr-box' });
    var cap = h('p', { cls: 'qr-cap muted', text: opts.caption || '' });
    var wrap = h('div', { cls: 'qr-view' }, [h('div', { cls: 'qr-cell' }, [box, cap])]);
    p.body.appendChild(wrap);
    ctx.show(p);

    function fail(msg) {
      ui.clear(p.body);
      p.body.appendChild(ui.empty('qr', 'No QR code', msg));
      p.refreshPager();
    }
    function paint(res) {
      if (!res || !res.rows || !res.rows.length) return fail('Nothing to show.');
      // the room the page has: its width, and its height less the caption's.
      // The page's padding is less at the top than at the bottom; the code
      // goes in the middle of the screen, so it keeps the larger one on both
      // sides (the gap above moves down by the difference)
      var cs = getComputedStyle(p.body), w = wrap.clientWidth;
      var pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
      var hgt = p.scroller.clientHeight - 2 * Math.max(pt, pb);
      wrap.style.marginTop = Math.max(0, pb - pt) + 'px';
      wrap.style.height = hgt + 'px';
      var side = Math.min(w, hgt - cap.offsetHeight - (parseFloat(getComputedStyle(cap).marginTop) || 0));
      draw(box, res.rows, Math.max(120, side));
      KOS.screen.clean();
    }
    var load = opts.load || function (cb) { KOS.post('/api/qr', { text: opts.text }, cb); };
    setTimeout(function () {
      load(function (err, res) {
        if (err) {
          return fail(/too long/i.test(err.message) ?
            'A QR code holds about 200 characters; this is longer. Send it with Beam, or save it as a text file, instead.' : err.message);
        }
        paint(res);
      });
    }, 0);
    return p;
  };
  KOS.qrView.draw = draw;
})(window.KOS);

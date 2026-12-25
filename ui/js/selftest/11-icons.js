/* Icons: every icon's drawn ink sits on the centre of its 24×24 grid (to a
 * twentieth of a unit), and none is cut off at the edge. Each is drawn 10×
 * on a canvas and its ink measured.
 *
 * The Kindle's WebKit marks a canvas as tainted once an SVG image is drawn on
 * it, and getImageData then throws SECURITY_ERR (seen 2026-12-21; before that
 * the throw inside onload left the test waiting its whole 600 s, which looked
 * like an onload that never came). There the test is skipped: the icons on
 * the Kindle are measured on the E-Ink framebuffer instead (lab screenshots
 * and tools/ink-measure).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  // can this browser read back a canvas an SVG image was drawn on?
  // undefined until known; true, or the reason it can't
  var svgReadable;
  (function () {
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = c.height = 4;
        var g = c.getContext('2d');
        g.drawImage(img, 0, 0, 4, 4);
        g.getImageData(0, 0, 1, 1);
        svgReadable = true;
      } catch (e) { svgReadable = 'this browser won\'t let a page read back a canvas an SVG was drawn on (' + (e.message || e.name) + '): the icons are measured on the E-Ink framebuffer instead'; }
    };
    img.onerror = function () { svgReadable = 'this browser can\'t load an SVG as an image'; };
    ST.keep(img).src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>');
  })();
  ST.test('Icons', 'Every icon is centred on its grid, none cut off', function (t) {
    if (typeof svgReadable === 'string') return t.skip(svgReadable);
    t.step('measure every icon', function (done) {
      var names = KOS.iconNames(), bad = [], i = 0, S = 240;
      var c = document.createElement('canvas');
      c.width = c.height = S;
      var g = c.getContext('2d');
      (function next() {
        if (i >= names.length) return done(bad.length ? bad.join('; ') : null);
        var name = names[i++];
        var svg = KOS.icon(name).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S + '"').replace(/currentColor/g, '#000')
          // a filled dot has no outline on the page (os.css .ic .f): with one, the
          // icons with dots were centred on a drawing nobody saw (2026-12-22)
          .replace(/class="f"/g, 'fill="#000" stroke="none"');
        var img = new Image();
        var waited = setTimeout(function () { img.onload = img.onerror = null; bad.push(name + ': not loaded in 10 s'); next(); }, 10000);
        img.onload = function () {
          clearTimeout(waited);
          // a throw here would leave the test waiting for its time limit
          try { measure(); } catch (e) { bad.push(name + ': ' + (e.message || e.name)); }
          next();
        };
        img.onerror = function () { clearTimeout(waited); bad.push(name + ': not an image'); next(); };
        ST.keep(img).src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        function measure() {
          g.clearRect(0, 0, S, S);
          g.drawImage(img, 0, 0, S, S);
          // read as it comes (1.8× on the Kindle), the ink's box scaled back
          var id = KOS.ui.imageData(g, 0, 0, S, S, true), d = id.data, W = id.width, H = id.height, k = id.scale;
          var x0 = W, y0 = H, x1 = -1, y1 = -1;
          for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
            if (d[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          }
          if (x1 >= 0) { x0 /= k; y0 /= k; x1 = (x1 + 1) / k - 1; y1 = (y1 + 1) / k - 1; }
          var cx = (x0 + x1 + 1) / 20, cy = (y0 + y1 + 1) / 20;
          if (x1 < 0) bad.push(name + ': no ink');
          else if (Math.abs(cx - 12) > 0.06 || Math.abs(cy - 12) > 0.06) bad.push(name + ' at ' + cx.toFixed(2) + ', ' + cy.toFixed(2));
          else if (x0 < 0.5 || y0 < 0.5 || x1 > S - 1.5 || y1 > S - 1.5) bad.push(name + ': cut off');
        }
      })();
    });
  }, { timeout: 300000 });

  // KOS.ui.imageData: the pixels asked for, also where the Kindle's WebKit
  // answers getImageData at the screen's pixel ratio (1.8)
  ST.test('Icons', 'Reading a canvas back: the pixels asked for, at their places', function (t) {
    t.ok(function () {
      var c = document.createElement('canvas'), g;
      c.width = c.height = 100;
      g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 100, 100);
      g.fillStyle = '#000'; g.fillRect(40, 40, 10, 10);
      var d = KOS.ui.imageData(g, 0, 0, 100, 100), dark = [], i;
      if (d.width !== 100 || d.height !== 100 || d.data.length !== 40000) return 'size ' + d.width + '×' + d.height + ', ' + d.data.length + ' values';
      for (i = 0; i < 10000; i++) if (d.data[i * 4] < 128) dark.push(i);
      if (dark.length !== 100 || dark[0] !== 40 * 100 + 40 || dark[99] !== 49 * 100 + 49) return dark.length + ' dark, from ' + dark[0] + ' to ' + dark[dark.length - 1];
      var one = KOS.ui.imageData(g, 45, 45, 1, 1).data, row = KOS.ui.imageData(g, 0, 45, 100, 1).data, rd = [];
      if (one[0] !== 0 || one[3] !== 255) return '45,45 alone: ' + [one[0], one[3]];
      for (i = 0; i < 100; i++) if (row[i * 4] < 128) rd.push(i);
      return rd.length === 10 && rd[0] === 40 && rd[9] === 49 || 'row 45 dark at ' + rd.join(',');
    }, 'a 10 px square at 40,40 of 100×100: the whole, one pixel and one row')
      .ok(function () {
        // the browser's own canvas scale times ours is the screen's ratio:
        // never both (the Kindle scales canvases itself, Chrome doesn't)
        var c = document.createElement('canvas');
        c.width = c.height = 10;
        var own = KOS.ui.imageData(c.getContext('2d'), 0, 0, 10, 10, true).scale, dpr = window.devicePixelRatio || 1, r = KOS.ui.canvasRatio();
        return Math.abs(own * r - dpr) < 0.06 || Math.max(own, r) === 1 && dpr < 1.06 || 'own ' + own + ' × ours ' + r + ' vs ' + dpr;
      }, 'a canvas is scaled to the screen once: by the browser or by us');
  });
})();

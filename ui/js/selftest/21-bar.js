/* Bottom bar (shell.js buildStatusBar, refreshFavs, updateStatus): Home,
 * Find, the dock favourites, the status (clock, Wi-Fi, battery; opens quick
 * settings), how the bar fits big text, and one-hand mode's Back, Previous
 * page and Next page for either hand.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Bottom bar', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  ST.alike('notes', /^(First|Second|Third)$/, 'a line of this test\u2019s own menu');
  var DOCK = ['notes', 'todo', 'calendar', 'store'];

  function silk() { return document.getElementById('silk'); }
  function favs() {
    var out = [], b = silk().querySelectorAll('.sk-favs .sk-btn');
    for (var i = 0; i < b.length; i++) out.push(b[i].getAttribute('aria-label'));
    return out;
  }
  function inBar(label) { return { text: label, 'in': '#silk' }; }
  // nothing in the bar is cut off or pushed past its edge
  function fits() {
    var bar = silk(), w = bar.getBoundingClientRect().right;
    var all = bar.querySelectorAll('.sk-btn, .sk-clock, .sk-item');
    for (var i = 0; i < all.length; i++) {
      var r = all[i].getBoundingClientRect();
      if (r.width && r.right > w + 1) return false;
    }
    return bar.scrollWidth <= bar.clientWidth + 1;
  }

  T('Home and Find', function (t) {
    t.launch('notes')
      .tap(inBar('Home'))
      .until(function () { return KOS.shell.current === null && !!A.home(); }, 'Home is shown')
      .tap(inBar('Find'))
      .until(function () { return KOS.shell.current === '__find'; }, 'Find opens')
      .see('Find anything')
      .ok(function () { return document.activeElement && document.activeElement.tagName === 'INPUT'; }, 'the search field has the focus')
      // Find's own tab goes back Home
      .tap('Back')
      .until(function () { return KOS.shell.current === null && !!A.home(); }, 'Back from Find goes Home')
      // Find from inside an app replaces the app
      .launch('calculator')
      .tap(inBar('Find'))
      .until(function () { return KOS.shell.current === '__find'; }, 'Find opens over an app')
      // Find opens with the keyboard, which hides the bar; hiding it brings the bar back
      .ok(function () { return !A.look(inBar('Home')); }, 'the keyboard hides the bar')
      .tap({ text: 'Hide the keyboard', 'in': '#kbd' })
      .tap(inBar('Home'))
      .until(function () { return !!A.home(); }, 'Home again');
  });

  T('The dock favourites open their apps, and follow the dock setting', function (t) {
    A.set(t, 'dock', DOCK).home()
      .ok(function () { return A.same(favs(), ['Notes', 'To-Do', 'Calendar', 'Store']); }, 'the four default favourites');
    U.each([['Notes', 'notes'], ['To-Do', 'todo'], ['Calendar', 'calendar'], ['Store', 'store']], function (f) {
      t.tap(inBar(f[0])).until(function () { return KOS.shell.current === f[1]; }, f[0] + ' opens');
    });
    // a new dock: at most four, unknown apps left out, redrawn at once
    A.set(t, 'dock', ['calculator', 'nope', 'clock', 'journal', 'focus', 'habits'])
      .until(function () { return A.same(favs(), ['Calculator', 'Clock', 'Journal']); }, 'the first four of the dock (an unknown app left out)');
    U.each([['Calculator', 'calculator'], ['Clock', 'clock'], ['Journal', 'journal']], function (f) {
      t.tap(inBar(f[0])).until(function () { return KOS.shell.current === f[1]; }, f[0] + ' opens');
    });
    A.set(t, 'dock', DOCK)
      .until(function () { return A.same(favs(), ['Notes', 'To-Do', 'Calendar', 'Store']); }, 'the default dock is back')
      .ok(fits, 'nothing in the bar is cut off');
  });

  T('Big text and big targets: favourites that don’t fit are left out, the rest fits whole', function (t) {
    A.set(t, 'dock', DOCK);
    A.set(t, 'textScale', 1.4);
    A.set(t, 'bigTargets', true).do('the text as large as on the whole screen', ST.fullText)
      // on the Kindle's screen (536 px) not all four fit any more; on a wider
      // window they may, and then the bar must simply still fit
      .until(function () { return innerWidth > 600 ? fits() : favs().length < 4; }, innerWidth > 600 ? 'the bar fits' : 'fewer favourites fit')
      .ok(fits, 'nothing in the bar is cut off')
      .ok(function () { return A.same(favs(), ['Notes', 'To-Do', 'Calendar', 'Store'].slice(0, favs().length)); }, 'the first ones stay, in order')
      // a favourite that's shown is a whole button, not one squeezed into a
      // sliver (on the Kindle at 140% one was 1 px wide), and with none, no
      // separators around an empty middle
      .ok(function () {
        var home = silk().querySelector('.sk-sys .sk-btn').offsetWidth, b = silk().querySelectorAll('.sk-fav .sk-btn');
        for (var i = 0; i < b.length; i++) if (b[i].offsetWidth < 0.84 * home) return false;
        return b.length > 0 || /nofavs/.test(silk().className);
      }, 'every favourite shown is a whole button')
      // the status stays on the screen: it gives up the battery percentage,
      // then Wi-Fi (at 160%, while there was one, on the Kindle the battery went past the edge)
      .ok(function () {
        var items = silk().querySelectorAll('.sk-item'), edge = Math.min(innerWidth, document.documentElement.clientWidth);
        for (var i = 0; i < items.length; i++) if (items[i].offsetWidth && items[i].getBoundingClientRect().right > edge + 0.5) return 'past the edge: ' + items[i].className;
        return true;
      }, 'the clock, Wi-Fi and battery are all on the screen')
      // Home's widgets: one whole line each, nothing cut off at the side
      // (three side by side read "AT…" and "Par…")
      .do('go Home', function () { KOS.shell.home(); })
      .until(function () { var w = document.querySelector('#view .page.home .widgets'); return !w || /wlist/.test(w.className); }, 'the widgets are lines')
      .ok(function () {
        var w = document.querySelectorAll('#view .page.home .widgets .widget');
        for (var i = 0; i < w.length; i++) {
          var r = w[i].getBoundingClientRect(), v = w[i].querySelector('.w-value');
          if (r.right > innerWidth + 0.5) return 'widget ' + i + ' goes past the screen';
          if (v && v.getBoundingClientRect().right > r.right) return 'widget ' + i + '\u2019s value is cut';
        }
        return true;
      }, 'each widget line is whole on the screen');
    A.set(t, 'textScale', 1);
    A.set(t, 'bigTargets', false)
      .until(function () { return favs().length === 4; }, 'all four favourites are back')
      .ok(function () { return !/nofavs|tight/.test(silk().className); }, 'the bar is back to normal')
      .do('go Home', function () { KOS.shell.home(); })
      .until(function () { var w = document.querySelector('#view .page.home .widgets'); return !w || !/wlist/.test(w.className); }, 'the widgets are a row again');
  });

  T('A notification’s dot that comes while the keyboard hides the bar: the bar fits when it is back', function (t) {
    var was = null;
    function whole() {
      var home = silk().querySelector('.sk-sys .sk-btn').offsetWidth, b = silk().querySelectorAll('.sk-fav .sk-btn');
      for (var i = 0; i < b.length; i++) if (b[i].offsetWidth < 0.84 * home) return b.length + ' favourites, one ' + b[i].offsetWidth + ' px wide beside Home’s ' + home;
      return true;
    }
    A.set(t, 'dock', DOCK);
    A.set(t, 'textScale', 1.4);
    A.set(t, 'bigTargets', true)['do']('the text as large as on the whole screen', ST.fullText)
      ['do']('open Find', function () { KOS.shell.openFind(); })
      .until(function () { return KOS.keyboard.shown() && !silk().offsetWidth; }, 'the keyboard, and no bar')
      ['do']('the dot comes, and goes, and comes', function () { was = KOS.shell.dotShown(); KOS.shell.setDot(!was); KOS.shell.setDot(was); KOS.shell.setDot(true); KOS.shell.refreshFavs(); })
      ['do']('the keyboard goes', function () { KOS.keyboard.hide(); })
      .until(function () { return silk().offsetWidth > 0; }, 'the bar')
      .ok(whole, 'every favourite is a whole button')
      // and the check that looks after every step sees such a bar
      .ok(function () {
        var row = silk().querySelector('.sk-row'), had = row.innerHTML, b = silk().querySelector('.sk-sys .sk-cell, .sk-sys .sk-btn'), l, i;
        row.innerHTML = '';
        for (i = 0; i < 6; i++) { l = document.createElement('div'); l.className = 'sk-fav'; l.innerHTML = b.outerHTML; row.appendChild(l); }
        var said = window.KOS_REACH ? window.KOS_REACH().join(' ') : 'its button only';
        row.innerHTML = had;
        KOS.shell.refreshFavs();
        return /its button only/.test(said) || 'nothing said about six buttons in the place of one: ' + said;
      }, 'icons over one another are found')
      ['do']('the dot as it was', function () { KOS.shell.setDot(was); });
    A.set(t, 'textScale', 1);
    A.set(t, 'bigTargets', false);
  });

  // Found by the sweep of 28 Dec 2026 at 140 %: with Wi-Fi switched off and on again, "Notes" stood
  // 69 px wide with an icon of 77 px, 14 px from one separator and 6 from the other. The bar was
  // fitted anew only when the battery's figure changed, not when the Wi-Fi sign came or went.
  T('Wi-Fi off and on again at the largest text: the bar is fitted anew each time, and no favourite is narrower than its icon', function (t) {
    var dot = null, n = 0;
    function whole() {
      var b = silk().querySelectorAll('.sk-fav .sk-btn'), i, ic, r, q;
      for (i = 0; i < b.length; i++) {
        ic = b[i].querySelector('.ic, img'); r = b[i].getBoundingClientRect(); q = ic && ic.getBoundingClientRect();
        if (q && q.width > r.width + 0.5) return 'the icon of ' + b[i].getAttribute('aria-label') + ' is ' + Math.round(q.width) + ' px wide, its button ' + Math.round(r.width);
      }
      return fits() || 'something in the bar is cut off';
    }
    // as many favourites as a fresh fit shows: the bar was fitted when the status changed its width
    function fresh(what) {
      return t['do']('count them', function () { n = favs().length; })
        ['do']('fit the bar by hand', function () { KOS.shell.refreshFavs(); })
        .ok(function () { return favs().length === n || what + ': ' + n + ' favourites stood there, a fresh fit shows ' + favs().length; }, what + ': the bar was fitted anew')
        .ok(whole, what + ': every favourite has room for its icon');
    }
    function wifi(on) {
      return t.api('POST', '/api/system/wifi', { on: on }, function () { return true; }, 'Wi-Fi ' + (on ? 'on' : 'off'))
        ['do']('the status is asked for', function () { KOS.shell.refreshStatus(); })
        .until(function () { return (KOS.shell.status.wifiOn !== false) === on && !!document.querySelector('#silk .sk-wifi svg') === on || 'wifiOn ' + KOS.shell.status.wifiOn; }, 'the bar ' + (on ? 'shows' : 'drops') + ' the Wi-Fi sign', 8000)
        .ok(whole, 'Wi-Fi ' + (on ? 'on' : 'off') + ': no favourite is narrower than its icon');
    }
    A.set(t, 'dock', DOCK);
    A.set(t, 'textScale', 1.4)['do']('the text as large as on the whole screen', ST.fullText)
      ['do']('remember the dot', function () { dot = KOS.shell.dotShown(); });
    U.each([true, false], function (on) {
      t['do']('the dot ' + (on ? 'on' : 'off'), function () { KOS.shell.setDot(on); }).wait(120);
      fresh('before');
      wifi(false);
      fresh('Wi-Fi off, the dot ' + (on ? 'on' : 'off'));
      wifi(true);
      fresh('Wi-Fi on again, the dot ' + (on ? 'on' : 'off'));
    });
    t['do']('the dot as it was', function () { KOS.shell.setDot(dot); });
    A.set(t, 'textScale', 1);
  }, { after: function () { KOS.post('/api/system/wifi', { on: true }, function () { KOS.shell.refreshStatus(); }); } });

  T('The status shows the time, Wi-Fi and battery, and opens quick settings', function (t) {
    var st = null;
    t.home()
      .api('GET', '/api/system', null, function (s) { st = s; return !!s; })
      // until, not ok: read in the second the minute turns, the bar still showed
      // the old one (it failed once in a full run, 2026-12-21)
      .until(function () { return silk().querySelector('.sk-clock').textContent === KOS.time.clock(); }, 'the bar shows the clock', 5000)
      .until(function () { return silk().querySelector('.sk-pct') && silk().querySelector('.sk-pct').textContent === st.battery + '%'; }, 'the bar shows the battery')
      .ok(function () { return !!silk().querySelector('.sk-bat'); }, 'with a battery icon')
      .ok(function () {
        // full, the fill leaves the same gap to the body's inside on every
        // side (it touched the right at 100% on the Kindle, 2026-12-19)
        var d = document.createElement('div'), bad = [];
        U.each([100, 50, 5], function (pct) {
          d.innerHTML = KOS.shell.batteryIcon(pct, false);
          var r = d.getElementsByTagName('rect'), body = r[0], fill = r[2];
          var n = function (el, a) { return parseFloat(el.getAttribute(a)); }, sw = n(body, 'stroke-width');
          var inL = n(body, 'x') + sw / 2, inR = n(body, 'x') + n(body, 'width') - sw / 2;
          var inT = n(body, 'y') + sw / 2, inB = n(body, 'y') + n(body, 'height') - sw / 2;
          var l = n(fill, 'x') - inL, top = n(fill, 'y') - inT, bot = inB - n(fill, 'y') - n(fill, 'height');
          var right = inR - n(fill, 'x') - n(fill, 'width');
          if (Math.abs(top - bot) > 0.01 || Math.abs(l - top) > 0.01) bad.push(pct + '%: left ' + l + ', top ' + top + ', bottom ' + bot);
          if (pct === 100 && Math.abs(right - l) > 0.01) bad.push('100%: left ' + l + ', right ' + right);
          if (pct < 100 && right <= l) bad.push(pct + '%: as full as 100%');
        });
        return bad.length ? bad.join('; ') : true;
      }, 'the fill is centred in the battery: the same gap on every side when full')
      .ok(function () {
        // charging: the bolt must show over the fill and over the empty part. A
        // white line did not, below half full (seen at 17%, 2026-12-22)
        var d = document.createElement('div'), bad = [];
        U.each([100, 50, 17, 1], function (pct) {
          function count(on) {
            d.innerHTML = KOS.shell.batteryIcon(pct, on);
            var p = d.getElementsByTagName('path'), solid = 0, gap = 0;
            for (var i = 0; i < p.length; i++) { if (p[i].getAttribute('fill') === 'currentColor') solid++; if (p[i].getAttribute('stroke') === '#fff') gap++; }
            return solid + '/' + gap;
          }
          if (count(true) !== '1/1' || count(false) !== '0/0') bad.push(pct + '%: ' + count(true) + ', off ' + count(false));
        });
        return bad.length ? bad.join('; ') : true;
      }, 'charging, the bolt is solid with a gap round it, at any level')
      .ok(function () { return !!silk().querySelector('.sk-wifi svg'); }, 'and the Wi-Fi icon')
      .tap(A.stat)
      .until(function () { return !!ST.layer().querySelector('.qs-grid'); }, 'quick settings open')
      .tap('$#overlay .scrim')
      .noOverlay();
  });

  // On the Kindle a canvas is drawn 1.8 times as large as asked, and the shell
  // has to know it even when every letter's ink is remembered from the last
  // start: the Wi-Fi, the antenna and the battery sank to the screen's edge
  // (25 Dec 2026). A second shell, with such a canvas and a full memory.
  T('A second start, with every ink remembered: the figures\u2019 rows are right on a canvas like the Kindle\u2019s', function (t) {
    var FONT = 'normal bold 38px sans-serif', f = null, w = null;
    t.do('a page of its own, the ink remembered', function () {
      KOS.ui.inkOf(FONT, '0'); KOS.ui.inkOf(FONT, ':'); KOS.ui.saveInk();
      f = document.createElement('iframe'); f.style.cssText = 'position:absolute;left:0;top:0;width:300px;height:200px;visibility:hidden';
      document.body.appendChild(f); w = f.contentWindow;
      w.document.open(); w.document.write('<!DOCTYPE html><html><head></head><body></body></html>'); w.document.close();
      var P = w.CanvasRenderingContext2D.prototype, real = P.getImageData, c = w.document.createElement('canvas');
      c.width = c.height = 10;
      // (the Kindle's own canvas is like that already)
      if (real.call(c.getContext('2d'), 0, 0, 10, 10).data.length === 400) P.getImageData = function (x, y, iw, ih) {
        var big = w.document.createElement('canvas'), g;
        big.width = 2 * iw; big.height = 2 * ih; g = big.getContext('2d');
        g.drawImage(this.canvas, x, y, iw, ih, 0, 0, 2 * iw, 2 * ih);
        return real.call(g, 0, 0, 2 * iw, 2 * ih);
      };
      // nor does the Kindle's draw letters under 20 px on a canvas: it takes 20
      var set = Object.getOwnPropertyDescriptor && Object.getOwnPropertyDescriptor(P, 'font');
      if (set && set.set && set.configurable) Object.defineProperty(P, 'font', { configurable: true, get: set.get,
        set: function (v) { set.set.call(this, v.replace(/([\d.]+)px/, function (a, n) { return Math.max(20, n) + 'px'; })); } });
      U.each(['js/kos.js', 'js/icons.js', 'sdk/kos-words.js', 'js/ui.js'], function (src) { var s = w.document.createElement('script'); s.async = false; s.src = src; w.document.body.appendChild(s); });
    })
      .until(function () { return !!(w.KOS && w.KOS.ui && w.KOS.ui.rowsOf); }, 'the second shell is there')
      .ok(function () {
        var bad = [];
        U.each(['0', ':'], function (s) {
          var rows = w.KOS.ui.rowsOf(FONT, s), ink = KOS.ui.inkOf(FONT, s);
          if (!rows || Math.abs(rows.up - ink.above) > 3 || Math.abs(rows.down - ink.below) > 3) bad.push(s + ' ' + JSON.stringify([rows, ink]));
        });
        return !bad.length || bad.join('; ');
      }, 'the rows its figures are drawn in');
    rowsRight(t, function () { return w.KOS.ui; }, 'and at every size')
      .do('away with it', function () { document.body.removeChild(f); });
  });

  // the rows a letter fills are its ink, to the pixel, whatever its size: the
  // Kindle said 25 for each from 22 to 36 (25 Dec 2026). Two rows of play: letters
  // are fitted to whole pixels, the PC's Mono by almost two
  // A turn for each font and sign: all 126 in one took the Kindle 11 and 13 seconds, and its
  // browser ends a script after ten (both tests fell so in the night's run of 28 Dec 2026).
  function rowsRight(t, ui, what) {
    U.each(['"Amazon Ember", Arial, sans-serif', 'Bookerly, Georgia, serif', '"Courier New", Courier, monospace'], function (f) {
      U.each(['H', '0'], function (c) {
        t.ok(function () {
          var bad = [], u = ui();
          for (var s = 20; s <= 60; s += 2) {
            var font = 'normal bold ' + s + 'px ' + f, r = u.rowsOf(font, c), k = u.inkOf(font, c);
            if (!r || Math.abs(r.up - k.above) > 2.1 || Math.abs(r.down - k.below) > 1.6) bad.push(s + ': ' + JSON.stringify([r, k]));
          }
          return !bad.length || bad.length + ' wrong: ' + bad.slice(0, 3).join('; ');
        }, what + ': ' + c + ' in ' + f.split(',')[0].replace(/"/g, ''));
      });
    });
    return t;
  }
  T('The rows a letter fills, at every size', function (t) {
    rowsRight(t, function () { return KOS.ui; }, 'they are its ink');
  });

  // Seen by the user, 24 Dec 2026: the colon stood 5.5 px below the middle of
  // its figures, the battery's fill had a blurred edge above and a sharp one
  // below, and dot, Wi-Fi and battery were up to 1.5 px off the figures.
  T('The colon on the middle of its figures, and dot, Wi-Fi and battery with them, in every size and font', function (t) {
    function font(el) { var c = window.getComputedStyle(el); return c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily; }
    // how far a time's colon is off the middle of its figures
    function off(el) {
      var tc = el.querySelector('.tc'), d = KOS.ui.rowsOf(font(el), '0'), c = KOS.ui.rowsOf(font(el), ':');
      if (!tc) return 'the colon of ' + el.textContent + ' is not lifted';
      var up = -parseFloat(window.getComputedStyle(tc).top);
      return Math.abs((c.up - c.down) / 2 + up - (d.up - d.down) / 2);
    }
    function level() {
      var f = KOS.shell.figures(), bad = [];
      if (!f) return 'no figures in the bar';
      function mid(el, what) {
        var r = el.getBoundingClientRect(), by = (r.top + r.bottom) / 2 - f.mid;
        if (Math.abs(by) > ST.near(0.6)) bad.push(what + ' ' + Math.round(by * 10) / 10 + ' px off');
      }
      mid(silk().querySelector('.sk-bat'), 'battery');
      mid(silk().querySelector('.sk-wifi svg'), 'Wi-Fi');
      mid(silk().querySelector('.sk-dot i'), 'dot');
      var o = off(silk().querySelector('.sk-clock'));
      if (!(o <= 1.1)) bad.push('colon ' + o); // (counted in whole rows: half a pixel on the screen)
      // the battery's lines lie on whole pixels: no edge is blurred
      U.each(silk().querySelectorAll('.sk-bat rect'), function (r, i) {
        var half = i ? 0 : r.getAttribute('stroke-width') / 2;
        U.each(['x', 'y', 'width', 'height'], function (a, j) {
          var v = +r.getAttribute(a) + (j < 2 ? -half : 2 * half);
          if (v !== Math.round(v)) bad.push('battery part ' + (i + 1) + ': ' + a + ' ' + v);
        });
      });
      // Home's clock and the bar's own stand by the figures that have no tail (the Kindle's Mono has a
      // 3, 4, 5, 7 and 9 that hang below the line: by all ten the clock stood 4 px high, 30 Dec 2026)
      U.each([[A.home() && A.home().querySelector('.bar-t'), 'Home\u2019s clock', '.bar-tab'], [silk().querySelector('.sk-clock'), 'the bar\u2019s clock', '']], function (c) {
        var el = c[0], d = el && KOS.ui.rowsOf(font(el), '0'), p = document.createElement('span'), r, by;
        if (!d) return bad.push(c[1] + ' isn\u2019t there');
        p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        el.appendChild(p);
        by = Math.round(p.getBoundingClientRect().top) - (d.up - d.down) / 2;
        el.removeChild(p);
        r = (c[2] ? el.parentNode : silk()).getBoundingClientRect();
        by -= (r.top + (c[2] ? 0 : silk().clientTop) + r.bottom) / 2; // (the bar without the line above it)
        if (Math.abs(by) > ST.near(1.6)) bad.push(c[1] + ' ' + Math.round(by * 10) / 10 + ' px off its middle');
      });
      return bad.length ? bad.join('; ') : true;
    }
    t.home().step('the dot shows', function (done) { t.dotWas = KOS.shell.dotShown(); KOS.shell.setDot(true); done(); });
    U.each([['sans', 1], ['serif', 1], ['mono', 1], ['sans', 0.8], ['serif', 1.2], ['sans', 1.4], ['serif', 1.4], ['mono', 1.4]], function (l) {
      A.set(t, 'font', l[0]);
      A.set(t, 'textScale', l[1]).until(level, l[0] + ' at ' + l[1] * 100 + '%');
    });
    t.step('the dot as before', function (done) { KOS.shell.setDot(t.dotWas); done(); });
  });

  // A book font's letters stand lower on their line: 3 px at 140%, in every row,
  // table, title and number badge, while the icons beside them were centred
  // (24 Dec 2026, found by a measure that looks into every box).
  T('Words, arrows and numbers stand on the middle of their row, cell, strip and bubble, in every size and font', function (t) {
    var ui = KOS.ui, h = ui.h, close = null, SK = ST.storeKit, up = { up: true };
    function all(list) {
      return function () {
        var bad = [];
        U.each(list, function (x) { var r = SK.inMiddle(x[0], x[1])(document); if (r !== true) bad.push(x[0] + ': ' + r); });
        return bad.length ? bad.join('; ') : true;
      };
    }
    U.each([['sans', 1], ['serif', 1], ['mono', 1], ['serif', 0.8], ['sans', 1.4], ['serif', 1.4], ['mono', 1.4]], function (l) {
      var look = l[0] + ' at ' + l[1] * 100 + '%';
      A.set(t, 'font', l[0]);
      A.set(t, 'textScale', l[1]).wait(200)
        .step('a sheet with one of each, ' + look, function (done) {
          close = ui.sheet('Harbour', function (el) {
            el.appendChild(h('div', { cls: 'list' }, [
              ui.row({ icon: 'flag', title: 'Aurora', end: 'Hourly', chevron: true, onclick: function () {} }),
              ui.row({ left: h('span', { cls: 'badge', text: '3' }), title: 'Boats', chevron: true, onclick: function () {} })
            ]));
            el.appendChild(h('table', { cls: 'st-mid', style: 'width:100%;border-collapse:collapse' }, h('tr', null, [
              h('td', { style: 'text-align:center;vertical-align:middle;height:3rem;border:2px solid #000' }, ui.mid('Out')),
              h('td', { style: 'text-align:center;vertical-align:middle;height:3rem;border:2px solid #000' }, ui.mid('In', true))])));
            el.appendChild(h('div', { cls: 'wb-page' }, h('table', null, h('tr', null, [h('td', { text: 'Bow' }), h('td', { text: 'Stern' })]))));
            el.appendChild(h('div', { cls: 'msg user' }, h('div', { cls: 'm-body', text: 'A name for the boat' })));
          });
          setTimeout(done, 200);
        })
        .until(all([['#overlay .sheet h2', up], ['#overlay .r-main', up], ['#overlay .r-end.chev', up], ['#overlay .badge'], ['#overlay .st-mid td'], ['#overlay .wb-page td', up], ['#overlay .msg .m-body', up]]), 'all on their middle, ' + look)
        // a value and its arrow: the word on the row's middle, the arrow beside it
        .until(function () { var e = document.querySelector('#overlay .r-end .mid'), a = ST.icBox(e.querySelector('svg')), r = e.parentNode.getBoundingClientRect(), by = (a.top + a.bottom - r.top - r.bottom) / 2; return Math.abs(by) <= 2.5 || 'the arrow after a value is ' + Math.round(by * 10) / 10 + ' px off'; }, 'the arrow after a value too, ' + look)
        .step('the sheet closed, a dialog', function (done) { close(); ui.alert('Harbour', 'The boats are in.'); setTimeout(done, 200); })
        .until(SK.inMiddle && function () { return SK.inMiddle('#overlay .dialog h2', { up: true, over: 3 })(document); }, 'its title on the middle of the black strip, ' + look)
        .tap('OK').noOverlay()
        // from side to side too, by its ink (a “?” fills less of its room than an A)
        .do('a question', function () { ui.confirm('Add a task?', 'The boats are in.', 'Add', function () {}); })
        .ok(function () {
          var e = document.querySelector('#overlay .dialog h2'), cs = window.getComputedStyle(e), r = document.createRange(), b = e.getBoundingClientRect(), w, o;
          r.selectNodeContents(e); w = r.getBoundingClientRect();
          o = (w.left + w.right - b.left - b.right) / 2 - ui.inkShift(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, 'Add a task?');
          return Math.abs(o) <= 1 || o.toFixed(1) + ' px off the middle';
        }, 'its title from side to side, ' + look)
        .tap('Cancel').noOverlay();
    });
  });

  // (Mono's letters stand high in their line, the serif's low: each control
  // makes up for it at its own size of letters. Nobody had measured Mono's
  // until 25 Dec 2026: its words stood 3 to 8 px high)
  T('A button, a choice, a chip, a date, a stepper and the keys have their words on their middle, in every size and font', function (t) {
    var ui = KOS.ui, h = ui.h, close = null, SK = ST.storeKit, up = { up: true };
    U.each([['sans', 1], ['serif', 1], ['mono', 1], ['mono', 0.8], ['serif', 0.8], ['sans', 1.4], ['serif', 1.4], ['mono', 1.4]], function (l) {
      var look = l[0] + ' at ' + l[1] * 100 + '%';
      A.set(t, 'font', l[0]);
      A.set(t, 'bigTargets', l[1] > 1);
      A.set(t, 'textScale', l[1]).wait(200)
        .step('a sheet with one of each, ' + look, function (done) {
          close = ui.sheet('Harbour', function (el) {
            el.appendChild(h('div', { cls: 'st-ctl' }, [
              h('button', { cls: 'btn', style: 'margin-right:0.5rem', text: 'Hoist' }), h('button', { cls: 'btn small', text: 'Moor' }), h('span', { cls: 'chip', text: 'Net' }),
              ui.seg([{ value: 'a', label: 'Ebb' }, { value: 'b', label: 'Flood' }], 'a', function () {}),
              ui.stepper(3, { min: 1, max: 9 }, function () {}),
              h('button', { cls: 'input pick', text: 'Tide' }),
              h('input', { cls: 'input', 'aria-label': 'Boat' }),
              h('div', { cls: 'list' }, ui.row({ title: 'Aurora', end: '00:40' }))
            ]));
          });
          setTimeout(done, 200);
        })
        .until(function () {
          var bad = [];
          U.each(['.st-ctl > .btn', '.chip', '.seg > button', '.st-val', '.input.pick', '.r-main', '.r-end'], function (x) { var r = SK.inMiddle('#overlay ' + x, up)(document); if (r !== true) bad.push(x + ': ' + r); });
          return bad.length ? bad.join('; ') : true;
        }, 'all on their middle, ' + look)
        .step('the keyboard', function (done) { document.querySelector('#overlay input[aria-label="Boat"]').focus(); setTimeout(done, 300); })
        .until(function () { return KOS.keyboard.shown() && document.querySelector('.kb-keys .kb-k').offsetWidth > 20; }, 'the keyboard is up')
        .until(function () { return SK.inMiddle('#kbd .kb-keys .kb-k:not(.kb-ic)', up)(document); }, 'every key’s letter on its middle, ' + look)
        .step('both closed', function (done) { document.activeElement.blur(); KOS.keyboard.hide(); close(); setTimeout(done, 200); })
        .noOverlay();
    });
  }, { timeout: 240000 });

  // ("(1)" had slid under the icon in Mono at 140%, 25 Dec 2026)
  // two lines were not enough at a large text (25 Dec 2026)
  T('A long name on the black card is whole at the largest text, in every font, and one without end stops with “…”', function (t) {
    function card(title, fn) {
      var v = document.getElementById('view'), c = KOS.ui.action({ eyebrow: 'Self-test', title: title, sub: 'A card', icon: 'wiki', onclick: function () {} });
      v.appendChild(c);
      try { return fn(c.querySelector('h2')); } finally { v.removeChild(c); }
    }
    U.each([0.8, 1, 1.4], function (z) {
      ST.sa.set(t, 'textScale', z);
      U.each(['sans', 'serif', 'mono'], function (f) {
        ST.sa.set(t, 'font', f);
        t.ok(function () {
          return card('Unser Mund sei voll Lachens, BWV 110', function (e) { return !KOS.ui.hidesLine(e) || f + ' ' + z + ': ' + e.scrollHeight + ' in ' + e.clientHeight; });
        }, 'whole: ' + f + ' ' + z)
          .ok(function () {
            return card(new Array(9).join('The Strange Case of Doctor Jekyll '), function (e) {
              var n = e.clientHeight / parseFloat(window.getComputedStyle(e).lineHeight), want = U.hasClass(document.body, 'big-text') ? 3 : 2;
              return Math.abs(n - want) < 0.1 && e.scrollHeight > e.clientHeight || f + ' ' + z + ': ' + n.toFixed(2) + ' lines';
            });
          }, 'a name without end: ' + f + ' ' + z);
      });
    });
  });

  T('A menu line too long for one line goes on under its own words, its icon on the row’s middle, in every font', function (t) {
    var ui = KOS.ui, close = null;
    function rect(e) { return e.getBoundingClientRect(); }
    U.each(['sans', 'serif', 'mono'], function (f) {
      A.set(t, 'font', f);
      A.set(t, 'bigTargets', true);
      A.set(t, 'textScale', 1.4).wait(200)
        .step('a menu, ' + f, function (done) {
          close = ui.menu('Harbour', [{ icon: 'link', label: 'Every boat that lay in the harbour on the first of May' }, { icon: 'edit', label: 'Moor' }, { label: 'Leave' }]);
          setTimeout(done, 200);
        })
        .until(function () {
          var m = document.querySelectorAll('#overlay .menu-item'), bad = [], first;
          if (m.length !== 3) return m.length + ' lines';
          U.each(m, function (b, i) {
            var r = document.createRange(), ic = b.querySelector('.ic'), lines, j, k;
            r.selectNodeContents(b.lastChild); lines = r.getClientRects();
            for (j = 0; j < lines.length; j++) {
              if (first === undefined) first = lines[j].left;
              if (Math.abs(lines[j].left - first) > 0.6) bad.push('line ' + (j + 1) + ' of “' + b.textContent.slice(0, 12) + '” begins ' + Math.round(lines[j].left - first) + ' px further in');
            }
            if (!i && lines.length < 2) bad.push('the long one is on one line');
            k = rect(ic); r = rect(b);
            if (Math.abs((k.top + k.bottom) / 2 - (r.top + r.bottom - 1) / 2) > 1.2) bad.push('the icon of “' + b.textContent.slice(0, 12) + '” is ' + Math.round((k.top + k.bottom - r.top - r.bottom + 1) / 2) + ' px off the middle');
          });
          return !bad.length || bad.join('; ');
        }, 'every line under the words, every icon on the middle, ' + f)
        .step('closed', function (done) { close(); setTimeout(done, 200); }).noOverlay();
    });
  });

  // (Mono at 140%: “Search apps, notes, tasks,” and no more, 25 Dec 2026)
  T('Find’s gray hint is whole in the widest letters', function (t) {
    A.set(t, 'font', 'mono');
    A.set(t, 'textScale', 1.4).wait(200)
      .do('Find', function () { KOS.shell.openFind(); })
      .until(function () {
        var q = ST.layer().querySelector('.search input'), c, cs;
        if (!q) return 'no field yet';
        cs = window.getComputedStyle(q); c = document.createElement('canvas').getContext('2d'); c.font = cs.fontSize + ' ' + cs.fontFamily;
        var w = c.measureText(q.getAttribute('placeholder')).width, room = q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return w <= room || Math.round(w) + ' px of hint in ' + Math.round(room);
      }, 'the hint fits its field')
      .back();
  });

  T('A time has its colon lifted wherever it is written; other texts stay as they are', function (t) {
    var ui = KOS.ui, L = '<span class="tc">:</span>';
    U.each([['18:38', '18' + L + '38'], ['1:02:45', '1' + L + '02' + L + '45'], ['Ends at 9:05 AM', 'Ends at 9' + L + '05 AM'],
      ['127.0.0.1:8019', '127.0.0.1:8019'], ['Next: 7', 'Next: 7'], ['12:34:56:78:9a:bc', '12:34:56:78:9a:bc'], ['a<b 1:00', 'a&lt;b 1' + L + '00'], ['', '']], function (p) {
      t.ok(function () { var v = ui.times(p[0]); return v === p[1] || (p[0] || 'nothing') + ' gives ' + v + '|'; }, '“' + p[0] + '”');
    });
    t.ok(function () {
      var d = ui.put(document.createElement('div'), 'Alarm at 7:30');
      return d.textContent === 'Alarm at 7:30' && d.querySelectorAll('.tc').length === 1 && ui.h('b', { text: '7:30' }).querySelectorAll('.tc').length === 1;
    }, 'and it reads as before');
    // on 24 Dec 2026 the converter's style sheet, written with text:, got "&gt;"
    // for every ">" and lost the rules that had one: number under unit
    t.ok(function () {
      var css = '.a > b { top: 1px; }', s = ui.h('style', { text: css }), f = ui.h('textarea', { text: 'at 7:30 > 6' }), d = ui.h('div', { text: 'a > b: yes' });
      return s.textContent === css && f.value === 'at 7:30 > 6' && d.textContent === 'a > b: yes' || [s.textContent, f.value, d.textContent].join(' | ');
    }, 'a style sheet, a field and a text without a time stay letter for letter');
  });

  // "Saved at 20:05" while writing, a notification's minutes and Night light's
  // hours were written into their line past the kit: the colon stood low again
  T('A line that changes while its page is open is written as it was at first', function (t) {
    var ui = KOS.ui, el = ui.h('div', { cls: 'r-sub' });
    var texts = ['20:00 \u2013 22:00  \u00b7  in 50 min', '6-day streak  \u00b7  3/7 this week', 'A QR code a phone scans to join', 'Saved at 20:05', 'Set. Tap to change it.'];
    U.each(texts, function (x) {
      t.ok(function () {
        ui.line(el, 'Something else, at 7:30');
        ui.line(el, x);
        var first = ui.row({ title: 'x', sub: x }).querySelector('.r-sub').innerHTML;
        return el.innerHTML === first || el.innerHTML + ' and at first ' + first;
      }, '“' + x + '”');
    });
    t.ok(function () {
      ui.line(el, 'Saved at 20:05');
      var was = el.firstChild;
      ui.line(el, 'Saved at 20:05');
      if (el.firstChild !== was) return 'drawn again with nothing new';
      el.textContent = 'Editing\u2026';
      ui.line(el, 'Saved at 20:05');
      if (el.textContent !== 'Saved at 20:05') return 'not written over: ' + el.textContent;
      ui.line(el, '');
      return el.textContent === '' || 'not emptied: ' + el.textContent;
    }, 'only when there is something new, and whatever stood there meanwhile');
    ST.daily.put(t, 'journal', 'entries', {});
    t.launch('journal').type('$textarea', 'ST The sea was quiet')
      .until(function () { return /^Saved at /.test(ST.layer().querySelector('.jr-status').textContent); }, 'saved while writing', 6000)
      .ok(function () { var s = ST.layer().querySelector('.jr-status'); return !!s.querySelector('.tc') || s.innerHTML; }, 'its colon is lifted there too');
  });

  T('Every page’s style sheet is whole: no rule lost to the way it was written', function (t) {
    t.home().step('every app is opened once', function (done) {
      var ids = [], i = 0;
      U.each(KOS.apps.list(), function (a) { if (!a.frame && !a.url) ids.push(a.id); });
      (function next() {
        if (i >= ids.length) { KOS.shell.home(true); return done(); }
        try { KOS.shell.launch(ids[i++], {}, { sure: true }); } catch (e) { return done(e); }
        setTimeout(next, 60);
      })();
    });
    t.launch('calculator').tap('Units').until(function () { return !!document.querySelector('.cvt-l'); }, 'the converter');
    t.ok(function () {
      var bad = [], n = 0;
      U.each(document.querySelectorAll('style'), function (s) {
        var text = s.textContent.replace(/\/\*[\s\S]*?\*\//g, ''), want = 0, depth = 0, i;
        n++;
        if (/&(gt|lt|amp|quot);/.test(text)) bad.push((s.id || n) + ': ' + /.{0,30}&(gt|lt|amp|quot);.{0,20}/.exec(text)[0]);
        for (i = 0; i < text.length; i++) { if (text.charAt(i) === '{') { if (!depth++) want++; } else if (text.charAt(i) === '}') depth--; }
        if (depth) bad.push((s.id || n) + ': a bracket too ' + (depth > 0 ? 'few' : 'many'));
        if (s.sheet && s.sheet.cssRules.length !== want) bad.push((s.id || n) + ': ' + s.sheet.cssRules.length + ' rules of ' + want);
      });
      return n > 5 && !bad.length ? true : n + ' sheets; ' + bad.slice(0, 5).join('; ');
    }, 'each rule that was written is there');
  });

  T('One-hand mode (left hand): Back, Previous page and Next page', function (t) {
    function homeBody() { return document.querySelector('#view .page.home .home-apps'); }
    function topBody() { var p = document.querySelectorAll('#view > .page'); return p.length && p[p.length - 1].querySelector('.body'); }
    function back() { return silk().querySelector('button[aria-label="Back"]'); }
    A.set(t, 'oneHand', 'left')
      .until(function () { return /one-hand/.test(document.body.className); }, 'the one-hand look is on')
      .until(function () { return A.same(favs(), ['Back', 'Previous page', 'Next page']); }, 'the middle of the bar has Back, Previous page and Next page')
      .ok(function () { var c = silk().children; return /sk-sys/.test(c[0].className) && /sk-stat/.test(c[c.length - 1].className); }, 'Home and Find on the left, the status on the right')
      .ok(fits, 'nothing in the bar is cut off');
    // Home: nothing to go back to; the page buttons scroll the app list
    A.set(t, 'homeLayout', 'list').home()
      .ok(function () { return back().disabled; }, 'Back is greyed out on Home')
      .tap(inBar('Next page'))
      .until(function () { return homeBody().scrollTop > 0; }, 'Next page scrolls Home down')
      .tap(inBar('Previous page'))
      .until(function () { return homeBody().scrollTop === 0; }, 'Previous page scrolls Home back up');
    A.set(t, 'homeLayout', 'grid').home()
      // a dialog: Back closes it
      .tap(A.stat)
      .until(function () { return !back().disabled; }, 'Back is on while a dialog is open')
      .tap(inBar('Back'))
      .noOverlay()
      .ok(function () { return back().disabled; }, 'Back is greyed out again')
      // an app opened over another: Back returns to it, then Home
      .launch('today')
      .launch('settings', null, true)
      .ok(function () { return !back().disabled; }, 'Back is on in an app')
      .tap(inBar('Next page'))
      .until(function () { return topBody() && topBody().scrollTop > 0; }, 'Next page scrolls the app’s page')
      .tap(inBar('Previous page'))
      .until(function () { return topBody().scrollTop === 0; }, 'Previous page scrolls it back')
      .tap(inBar('Back'))
      .until(function () { return KOS.shell.current === 'today'; }, 'Back returns to Today')
      .tap(inBar('Back'))
      .until(function () { return KOS.shell.current === null && !!A.home(); }, 'Back from the first app goes Home');
    // page by page: the bar's buttons turn the pages
    A.set(t, 'scrollMode', 'pages');
    A.set(t, 'homeLayout', 'list').home()
      .tap(inBar('Next page'))
      .until(function () { return /^2 \//.test(document.querySelector('#view .page.home .pg-n').textContent); }, 'Next page turns Home to page 2')
      .tap(inBar('Previous page'))
      .until(function () { return /^1 \//.test(document.querySelector('#view .page.home .pg-n').textContent); }, 'Previous page turns back to page 1');
    A.set(t, 'scrollMode', 'finger');
    A.set(t, 'homeLayout', 'grid');
    A.set(t, 'oneHand', 'off')
      .until(function () { return A.same(favs(), ['Notes', 'To-Do', 'Calendar', 'Store']); }, 'the favourites are back')
      .ok(function () { return !/one-hand/.test(document.body.className); }, 'the one-hand look is off');
  }, { timeout: 150000 });

  T('One-hand mode (right hand): the bar is mirrored', function (t) {
    A.set(t, 'oneHand', 'right')
      .until(function () { return /mirror/.test(silk().children[0].className) && /sk-stat/.test(silk().children[0].className); }, 'the status moves to the left')
      .ok(function () { var c = silk().children; return /sk-sys/.test(c[c.length - 1].className); }, 'Home and Find move to the right')
      .ok(function () {
        var b = silk().querySelectorAll('.sk-sys .sk-btn');
        return b[0].getAttribute('aria-label') === 'Find' && b[1].getAttribute('aria-label') === 'Home';
      }, 'Home sits at the right edge, by the thumb')
      .ok(function () { return A.same(favs(), ['Back', 'Previous page', 'Next page']); }, 'Back and the page buttons in the middle')
      .ok(fits, 'nothing in the bar is cut off')
      .launch('today')
      .launch('notes', null, true)
      .tap(inBar('Back'))
      .until(function () { return KOS.shell.current === 'today'; }, 'Back works for the right hand too')
      .tap(inBar('Home'))
      .until(function () { return !!A.home(); }, 'Home works')
      .tap(inBar('Find'))
      .until(function () { return KOS.shell.current === '__find'; }, 'Find works')
      .tap({ text: 'Hide the keyboard', 'in': '#kbd' })
      .tap(inBar('Home'))
      .until(function () { return !!A.home(); }, 'Home again')
      .tap(A.stat)
      .until(function () { return !!ST.layer().querySelector('.qs-grid'); }, 'the status opens quick settings')
      .tap('$#overlay .scrim')
      .noOverlay();
    A.set(t, 'oneHand', 'off')
      .until(function () { return !/mirror/.test(silk().children[0].className) && A.same(favs(), ['Notes', 'To-Do', 'Calendar', 'Store']); }, 'the usual bar is back');
  });

  // ui.inkOf, which centres the bar's clock and battery by their ink: each
  // font measured once and kept (at 160% the old measurement stopped the
  // Kindle's shell for minutes, 2026-12-21)
  T('A font\u2019s ink is measured once, kept, and the digits sit on the baseline', function (t) {
    var font = 'normal 700 37.3px "Amazon Ember", "Helvetica Neue", Helvetica, Arial, sans-serif', first = null, ms = 0;
    t.ok(function () {
      var t0 = Date.now();
      first = KOS.ui.inkOf(font, '0123456789');
      ms = Date.now() - t0;
      return !!first || 'no ink measured';
    }, 'measured')
      .ok(function () { return first.above > 37.3 * 0.6 && first.above < 37.3 * 0.85 && Math.abs(first.below) < 37.3 * 0.1 || JSON.stringify(first); }, 'digits: about 0.7 of the size above the baseline, nothing much below')
      .ok(function () { return KOS.ui.inkOf(font, '0123456789') === first; }, 'the second time it is the kept answer')
      .until(function () { var k = JSON.parse(localStorage.getItem('kos.ink') || '{}')[font + '|0123456789']; return !!k && k.above === first.above; }, 'kept for the next start too')
      .ok(function () { return ms < 3000 || 'took ' + ms + ' ms'; }, 'measured in under 3 s');
  });

  // Its canvas is as wide as its words, not a letter's size for every sign:
  // ten signs at 100 px were 17.5 MB of pixels on the Kindle, most of them
  // white (27 Dec 2026). And nothing of the last letter is cut off by it.
  T('A font\u2019s ink is measured on a canvas no wider than its words, and the last letter is whole', function (t) {
    var fam = '"Amazon Ember", "Helvetica Neue", Helvetica, Arial, sans-serif', font = 'normal 700 100px ' + fam, slant = 'italic 700 100px ' + fam;
    var P = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype, real = P && P.getImageData, asked = [], own = 1, m = {};
    function near(a, b) { return Math.abs(a - b) < 0.3; }
    t.ok(function () {
      if (!real) return 'no canvas here';
      var c = document.createElement('canvas'); c.width = c.height = 10;
      own = Math.sqrt(c.getContext('2d').getImageData(0, 0, 10, 10).data.length / 400) || 1;
      P.getImageData = function (x, y, w, h) { asked.push(w * h); return real.apply(this, arguments); };
      try {
        m.thin = KOS.ui.inkOf(font, 'il1.,:;!|i', true); m.wide = KOS.ui.inkOf(font, 'MMMMMMMMMM', true);
      } finally { P.getImageData = real; }
      m.g = KOS.ui.inkOf(font, 'g', true); m.endG = KOS.ui.inkOf(font, 'xxxxxxxxxxxxg', true);
      m.d = KOS.ui.inkOf(font, 'd', true); m.endD = KOS.ui.inkOf(font, 'xxxxxxxxxxxxd', true);
      m.f = KOS.ui.inkOf(slant, 'f', true); m.endF = KOS.ui.inkOf(slant, 'xxxxxxxxxxxxf', true);
      for (var k in { thin: 1, wide: 1, g: 1, endG: 1, d: 1, endD: 1, f: 1, endF: 1 }) if (!m[k]) return 'nothing measured for ' + k;
      return true;
    }, 'measured, each anew')
      .ok(function () {
        var size = 100 * 4 / own, old = Math.ceil(size * 11) * Math.ceil(size * 2.6);
        return asked.length === 2 && asked[0] < old * 0.6 && asked[1] <= old || 'asked for ' + asked.join(' and ') + ' pixels; a letter\u2019s size for every sign is ' + old;
      }, 'ten thin signs ask for far fewer pixels than a letter\u2019s size each, ten wide ones for no more')
      .ok(function () { return KOS.ui.inkOf(font, 'il1.,:;!|i', true) !== m.thin && !JSON.parse(localStorage.getItem('kos.ink') || '{}')[font + '|xxxxxxxxxxxxg'] || 'kept'; }, 'a measure made anew is not kept')
      .ok(function () { return near(m.endG.below, m.g.below) && m.g.below > 10 || 'g alone ' + m.g.below + ', at the end ' + m.endG.below; }, 'a g at the end of thirteen letters hangs as low as one alone')
      .ok(function () { return near(m.endD.above, m.d.above) && m.d.above > m.endG.above + 5 || 'd alone ' + m.d.above + ', at the end ' + m.endD.above + ', x ' + m.endG.above; }, 'a d at the end stands as high as one alone')
      .ok(function () { return near(m.endF.above, m.f.above) || 'f alone ' + m.f.above + ', at the end ' + m.endF.above; }, 'and a slanted f, which leans out of its own width');
  });

  // where the capitals of an element's words have their middle, on the screen
  function wordsMiddle(e) {
    var cs = window.getComputedStyle(e), p = document.createElement('i');
    p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    e.appendChild(p);
    var base = p.getBoundingClientRect().top;
    e.removeChild(p);
    return base - KOS.ui.inkOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, 'H').above / 2;
  }
  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16; }

  // The sweep of 2026-12-22: a menu's icons sat 4 px low beside their words,
  // and a title 2.5 px low once its subtitle was left out for want of room.
  // (and in the serif font its words were 2.5 px low: its capitals sit lower)
  U.each([[1, 'sans'], [1.4, 'sans'], [1, 'serif']], function (x) {
    var scale = x[0], font = x[1];
    T('Menu icons and page titles stand in the middle, at ' + Math.round(scale * 100) + '% text' + (font === 'sans' ? '' : ', ' + font), function (t) {
      A.set(t, 'textScale', scale);
      A.set(t, 'font', font);
      t.launch('notes')
        .do('open a menu', function () { function none() {} KOS.ui.menu('Icons and words', [{ icon: 'link', label: 'First', onclick: none }, { icon: 'edit', label: 'Second', onclick: none }, { icon: 'trash', label: 'Third', onclick: none }]); })
        .see('Icons and words')
        .ok(function () {
          var rows = ST.layer().querySelectorAll('.menu-item'), bad = [];
          for (var i = 0; i < rows.length; i++) {
            var r = rows[i].getBoundingClientRect(), q = ST.icBox(rows[i].querySelector('.ic')), w = wordsMiddle(rows[i]);
            var line = parseFloat(window.getComputedStyle(rows[i]).borderBottomWidth) || 0;
            if (Math.abs((q.top + q.bottom) / 2 - w) > 0.055 * rem()) bad.push('icon ' + (i + 1) + ': ' + ((q.top + q.bottom) / 2 - w).toFixed(1) + ' px from its words');
            if (Math.abs((r.top + r.bottom - line) / 2 - w) > 0.055 * rem()) bad.push('words ' + (i + 1) + ': ' + ((r.top + r.bottom - line) / 2 - w).toFixed(1) + ' px from the middle');
          }
          return rows.length === 3 && !bad.length || rows.length + ' rows; ' + bad.join('; ');
        }, 'each icon beside the middle of its words, and both in the middle of the row')
        .tap('First')
        .noOverlay()
        .ok(function () {
          var bad = [], long = 'a subtitle far too long for the room that there is beside this title';
          U.each([['Tomato soup', ''], ['Tomato soup', 'short'], ['Tomato soup for the whole week', long]], function (x) {
            var p = KOS.ui.page({ title: x[0], subtitle: x[1], actions: [{ icon: 'edit', label: 'Edit', onclick: function () {} }] });
            document.getElementById('view').appendChild(p.el);
            p.setTitle('Another');
            p.setTitle(x[0], x[1]);
            var b = p.el.querySelector('.bar-tab').getBoundingClientRect(), s = p.el.querySelector('.bar-t small');
            var gone = !!s && s.style.display === 'none', off = wordsMiddle(p.el.querySelector('.bar-t')) - (b.top + b.bottom) / 2;
            p.el.parentNode.removeChild(p.el);
            if (x[1] === long && !gone) bad.push('the long subtitle still shows');
            if (Math.abs(off) > 0.055 * rem()) bad.push('\u201c' + x[0] + (x[1] ? ' / ' + x[1].slice(0, 12) : '') + '\u201d ' + off.toFixed(1) + ' px off');
          });
          return !bad.length || bad.join('; ');
        }, 'a title in the middle of its tab: alone, with a subtitle, and with one left out');
      A.set(t, 'font', 'sans');
    });
  });
  // An accent stands over the letters and a "ç" hangs under them: neither moves
  // the word. "Radek Dlouhý" stood 5 px high in its tab (2026-12-24).
  T('A title with accents, or in another alphabet, stands like a plain one', function (t) {
    t.launch('notes').ok(function () {
      var bad = [], at = {};
      function where(s) {
        var p = KOS.ui.page({ title: s });
        document.getElementById('view').appendChild(p.el);
        p.setTitle('Another'); p.setTitle(s);
        var e = p.el.querySelector('.bar-t'), i = document.createElement('i');
        i.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        e.appendChild(i);
        var y = i.getBoundingClientRect().top - p.el.querySelector('.bar-tab').getBoundingClientRect().top;
        p.el.parentNode.removeChild(p.el);
        return y;
      }
      U.each([['Hxd', 'Dlouh\u00FD d'], ['Hxd', '\u00C1gua d'], ['Hxd', 'Gar\u00E7on d'], ['Hxd', '\u0391\u03B8\u03AE\u03BD\u03B1'], ['Hxd', '\u0411\u0435\u043B\u0433\u043E\u0440\u043E\u0434']], function (x) {
        var a = at[x[0]] === undefined ? at[x[0]] = where(x[0]) : at[x[0]], b = where(x[1]);
        if (Math.abs(a - b) > 1.05) bad.push(x[1] + ' ' + (b - a).toFixed(1) + ' px from where ' + x[0] + ' stands');
      });
      return !bad.length || bad.join('; ');
    }, 'accents and other alphabets move no title')
      .ok(function () { return KOS.ui.plainLetters('\u00DDgp\u00E9\u0431\u03B1') === 'Hxdx' || KOS.ui.plainLetters('\u00DDgp\u00E9\u0431\u03B1'); }, 'each letter counts as a plain one of its height');
  });

  // Words and letters stand in the middle by their ink, not by the room the
  // font gives them (the Kindle at 140%, 2026-12-22: "Clock" and the keyboard's
  // R, P, F, K and L were 2 px to one side).
  function across(el) {
    var cs = window.getComputedStyle(el), rg = document.createRange(), b = el.getBoundingClientRect();
    rg.selectNodeContents(el);
    var q = rg.getBoundingClientRect(), l = parseFloat(cs.borderLeftWidth) || 0, r = parseFloat(cs.borderRightWidth) || 0;
    var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    return (q.left + q.right) / 2 - KOS.ui.inkShift(font, el.textContent) - (b.left + l + b.right - r) / 2;
  }
  // A button of two lines: each in the middle across, and the room above the
  // first one's capitals the same as under the last one's letters (the review's
  // grades were 5 to 8 px low on the Kindle, 2026-12-22). True, or what is off.
  ST.twoLines = function (btn) {
    var bad = [], r = btn.getBoundingClientRect(), cs = window.getComputedStyle(btn), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
    function font(e) { var f = window.getComputedStyle(e); return f.fontStyle + ' ' + f.fontWeight + ' ' + f.fontSize + ' ' + f.fontFamily; }
    function base(e) {
      var i = document.createElement('i');
      i.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      e.insertBefore(i, e.firstChild);
      var y = i.getBoundingClientRect().top;
      e.removeChild(i);
      return y;
    }
    U.each(btn.children, function (l) { var d = across(l); if (Math.abs(d) > 1.05) bad.push(l.textContent + ' ' + d.toFixed(1) + ' px across'); });
    var up = base(btn.firstElementChild) - KOS.ui.inkOf(font(btn.firstElementChild), 'H').above - r.top - parseFloat(cs.borderTopWidth);
    var dn = r.bottom - parseFloat(cs.borderBottomWidth) - base(btn.lastElementChild);
    // (0.13 was the fault; another font sits a little otherwise in its line)
    if (Math.abs(up - dn) > 0.12 * rem) bad.push(btn.textContent + ': ' + up.toFixed(1) + ' above, ' + dn.toFixed(1) + ' below');
    return !bad.length || bad.join('; ');
  };
  U.each([[1, 'sans'], [1.4, 'sans'], [1, 'serif']], function (x) {
    var scale = x[0], font = x[1];
    T('Tabs and keyboard keys: each word in the middle by its ink, at ' + Math.round(scale * 100) + '% text' + (font === 'sans' ? '' : ', ' + font), function (t) {
      A.set(t, 'textScale', scale);
      A.set(t, 'font', font);
      t.launch('clock')
        .until(function () { return ST.layer().querySelectorAll('.seg > button').length === 5; }, 'the Clock and its tabs')
        .wait(100)
        .ok(function () {
          var b = ST.layer().querySelectorAll('.seg > button'), bad = [];
          for (var i = 0; i < b.length; i++) if (Math.abs(across(b[i])) > 1.6) bad.push(b[i].textContent + ' ' + across(b[i]).toFixed(1));
          return !bad.length || bad.join(', ');
        }, 'each tab\u2019s word within a pixel and a half')
        .do('ask for a name', function () { KOS.ui.prompt('A name', '', function () {}); })
        .until(function () { return KOS.keyboard.shown() && document.querySelector('.kb-keys .kb-k').offsetWidth > 20; }, 'the keyboard is open')
        .ok(function () {
          var k = document.querySelectorAll('.kb-keys .kb-k'), bad = [], n = 0;
          for (var i = 0; i < k.length; i++) {
            if (!/^[A-Za-z]$/.test(k[i].textContent)) continue;
            n++;
            if (Math.abs(across(k[i])) > 1.6) bad.push(k[i].textContent + ' ' + across(k[i]).toFixed(1));
          }
          return n === 26 && !bad.length || n + ' letters; ' + bad.join(', ');
        }, 'all 26 letters within a pixel and a half')
        .ok(function () { return parseFloat(window.getComputedStyle(ST.layer().querySelector('.dialog h2')).borderTopLeftRadius) > 4; }, 'the dialog\u2019s title has round corners of its own')
        .type('$.dialog .input', 'ada')
        .tap('Cancel')
        .noOverlay()
        .tap('Timer')
        .until(function () { return ST.layer().querySelectorAll('.clk-presets .btn').length > 5; }, 'the timer\u2019s buttons')
        .wait(100)
        .ok(function () {
          var b = ST.layer().querySelectorAll('.clk-presets .btn'), bad = [];
          for (var i = 0; i < b.length; i++) if (Math.abs(across(b[i])) > 1.1) bad.push(b[i].textContent + ' ' + across(b[i]).toFixed(1));
          return !bad.length || bad.join(', ');
        }, 'each button\u2019s words within a pixel');
      A.set(t, 'textScale', 1);
      A.set(t, 'font', 'sans');
    });
  });

  T('A title of the system’s own is never cut: a shorter one, whole words or none; a name may be', function (t) {
    // a page made for the purpose, on the screen for a moment
    function made(o, fn) {
      var p = KOS.ui.page(o), out;
      p.el.style.visibility = 'hidden';
      document.getElementById('view').appendChild(p.el);
      p.setActions(o.actions);
      var tab = p.el.querySelector('.bar-tab'), small = p.el.querySelector('.bar-t small');
      out = fn({ cut: tab.scrollWidth > tab.clientWidth + 1, title: p.el.querySelector('.bar-t').firstChild.nodeValue, sub: small && small.offsetWidth ? small.textContent : '', page: p });
      p.el.parentNode.removeChild(p.el);
      return out;
    }
    var one = [{ text: 'Empty', label: 'Empty', onclick: function () {} }], three = ['filter', 'plus', 'more'].map(function (i) { return { icon: i, onclick: function () {} }; });
    U.each([[1, false, 'sans'], [1.4, true, 'serif'], [1.4, true, 'mono']], function (l) {
      var look = Math.round(l[0] * 100) + '%, ' + l[2], tight = l[2] === 'mono';
      A.set(t, 'textScale', l[0]); A.set(t, 'bigTargets', l[1]); A.set(t, 'font', l[2]);
      t.until(function () { var c = document.body.className; return (l[2] === 'sans' || c.indexOf('f-' + l[2]) >= 0) && (l[0] > 1) === (c.indexOf('big-text') >= 0) || c; }, 'the look is on', 8000).wait(300)
        .ok(function () {
          return made({ title: 'Recently deleted', short: 'Deleted', actions: one }, function (x) {
            return !x.cut && (x.title === 'Recently deleted' || tight && x.title === 'Deleted') || [x.cut, x.title].join(); // (the Kindle's test window is lower, its text smaller: both fit there)
          });
        }, 'Recently deleted beside its button, ' + look)
        .ok(function () {
          return made({ title: 'Add a place', subtitle: 'Search for a city' }, function (x) { return !x.cut && (x.sub === 'Search for a city' || tight && x.sub === '') || [x.cut, x.sub].join(); });
        }, 'its own small words: all or none, ' + look)
        .ok(function () {
          return made({ title: 'New card', subtitle: 'The capitals of the North', name: true }, function (x) { return x.sub === 'The capitals of the North' || tight && x.sub === '' || x.sub; });
        }, 'a name stays while most of it shows, ' + look)
        .ok(function () {
          return made({ title: 'To-Do', subtitle: 'Personal · 3 open', swap: true, actions: three }, function (x) {
            if (x.title !== 'Personal' && (x.title !== 'To-Do' || x.sub.indexOf('Personal') < 0)) return x.title + ' / ' + x.sub; // (said either way)
            x.page.setTitle('To-Do', '');
            return x.page.el.querySelector('.bar-t').textContent === 'To-Do' || 'then: ' + x.page.el.querySelector('.bar-t').textContent;
          });
        }, 'the list’s name takes the title’s place where both have no room, ' + look);
    });
    // the real pages
    t.launch('settings', { section: 'bin' }).ok(function () { var b = ST.layer().querySelector('.bar-tab'); return b.scrollWidth <= b.clientWidth + 1 || b.textContent; }, 'Settings › Recently deleted')
      .launch('calendar');
    A.tapEl(t, 'Subscribed calendars', function () { return ST.find('Subscribed calendars'); });
    t.until(function () { var b = ST.layer().querySelector('.bar-tab'); return /alendars$/.test(b.textContent) && b.scrollWidth <= b.clientWidth + 1 || b.textContent; }, 'Calendar › Subscribed calendars')
      .back();
    A.set(t, 'textScale', 1); A.set(t, 'bigTargets', false); A.set(t, 'font', 'sans');
  });

  T('A letter and its accent written apart are one letter: as the browser itself joins them', function (t) {
    t.ok(function () {
      var bad = [], n = 0;
      U.each(['0300', '0301', '0302', '0303', '0304', '0306', '0307', '0308', '030A', '030B', '030C', '0327', '0328'], function (m) {
        m = String.fromCharCode(parseInt(m, 16));
        U.each('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz\u0391\u0395\u0397\u0399\u039F\u03A5\u03A9\u03B1\u03B5\u03B7\u03B9\u03BF\u03C5\u03C9\u0415\u0435\u0418\u0438'.split(''), function (l) {
          var got = KOS.ui.composed('x' + l + m + 'x'), want = String.prototype.normalize ? ('x' + l + m + 'x').normalize('NFC') : null;
          if (got.length === 3) n++;
          // (what this table leaves apart is rare; what it joins must be right)
          if (got.length === 3 && want !== null && got !== want) bad.push(got + ' for ' + want);
        });
      });
      return !bad.length && n === 170 || n + ' joined; ' + bad.join(', ');
    }, 'every pair of the table')
      .ok(function () { return KOS.ui.composed('Rob\u00F3tica, \u0301 alone') === 'Rob\u00F3tica, \u0301 alone' && KOS.ui.composed('') === ''; }, 'and nothing else is touched')
      .ok(function () { return KOS.ui.h('div', { text: 'Pneuma\u0301tica' }).textContent === 'Pneum\u00E1tica'; }, 'wherever the system writes a text');
  });
  T('Facts of one line stay whole, and a date keeps its year', function (t) {
    t.ok(function () {
      var N = '\u00A0', f = KOS.ui.facts(['100 g flour', '', '150 ml milk', '2 tbsp of the very best olive oil']);
      return f === '100' + N + 'g' + N + 'flour  ·  150' + N + 'ml' + N + 'milk  ·  2' + N + 'tbsp of the very best olive oil' || f;
    }, 'no number without what it counts')
      .ok(function () {
        var d = new Date(2025, 11, 25, 12), now = new Date(KOS.time.now().getFullYear(), 11, 25, 12), T = KOS.time;
        return T.dateLong(d, 'other') === 'Thursday, 25\u00A0December\u00A02025' && T.dateLong(d) === 'Thursday, 25\u00A0December' && T.dateLong(now, 'other') === T.dateLong(now) && /\d{4}$/.test(T.dateLong(now, true)) || T.dateLong(d, 'other');
      }, 'the year only where it is another one, or asked for');
  });

  T('The greeting beside the date: whole, without the name, or not at all, never cut', function (t) {
    t.ok(function () {
      var line = document.createElement('div'), date = document.createElement('span'), g = document.createElement('span'), out = [];
      line.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;overflow:hidden';
      date.textContent = 'Tuesday, 22 December ';
      line.appendChild(date); line.appendChild(g); document.body.appendChild(line);
      g.textContent = 'Good evening';
      var short = line.scrollWidth;
      g.textContent = 'Good evening, Ada';
      var full = line.scrollWidth;
      U.each([full + 4, short + 4, short - 6], function (w) { line.style.width = Math.ceil(w) + 'px'; KOS.ui.greet(g, 'Good evening, Ada'); out.push(g.textContent); });
      document.body.removeChild(line);
      return out.join(' | ') === 'Good evening, Ada | Good evening | ' || out.join(' | ');
    }, 'as much as there is room for');
  });

  T('Boxes: the same room above and below, also when an answer ends in a list, an article holds a button or a sheet starts with a heading', function (t) {
    // builds it off the picture, measures it, takes it away
    function made(cls, html, fn) {
      var box = document.createElement('div');
      box.className = cls;
      box.style.cssText = 'position:absolute;left:0;top:0;width:20rem;visibility:hidden';
      box.innerHTML = html;
      document.body.appendChild(box);
      try { return fn(box); } finally { document.body.removeChild(box); }
    }
    function top(el) { return el.getBoundingClientRect().top; }
    function bottom(el) { return el.getBoundingClientRect().bottom; }
    U.each([['a list', '<p>Hello</p><ul><li>one</li><li>two</li></ul>', 'li'], ['a paragraph', '<p>Hello</p><p>there</p>', 'p'], ['code', '<p>Hello</p><pre>x = 1</pre>', 'pre']], function (x) {
      t.ok(function () {
        return made('msg ai', '<div class="m-body md">' + x[1] + '</div>', function (b) {
          var body = b.firstChild, all = body.querySelectorAll(x[2]);
          var above = top(body.querySelector('p')) - top(body), below = bottom(body) - bottom(all[all.length - 1]);
          var cs = window.getComputedStyle(body), font = parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom); // (a book font's letters stand lower: ui.js, midRules)
          return Math.abs(above - below - font) <= 1.5 || above.toFixed(1) + ' above, ' + below.toFixed(1) + ' below';
        });
      }, 'an answer that ends in ' + x[0]);
    });
    t.ok(function () {
      return made('', '<div style="line-height:1.55"><button class="btn">' + KOS.icon('refresh') + '<span>Try again</span></button></div>', function (b) {
        var ic = ST.icBox(b.querySelector('.ic')), w = b.querySelector('span').getBoundingClientRect();
        // (a serif font stands lower in its line, and its icons with it)
        var d = (ic.top + ic.bottom) / 2 - (w.top + w.bottom) / 2 - (parseFloat(window.getComputedStyle(b.querySelector('.ic')).top) || 0);
        return Math.abs(d) <= 1.5 || 'the icon is ' + d.toFixed(1) + ' px off its words';
      });
    }, 'a button in an article: its icon beside its words');
    t.ok(function () {
      return made('sheet', '<h2>Timer</h2><div><div class="caps section-title">Focus</div></div>', function (b) {
        b.style.bottom = 'auto';
        var gap = top(b.querySelector('.section-title')) - bottom(b.querySelector('h2')), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
        return gap >= 0.9 * rem || 'only ' + (gap / rem).toFixed(2) + ' rem';
      });
    }, 'a sheet that starts with a heading');
  });
})();

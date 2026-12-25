/* Wallet: the empty page; a new pass and everything it checks (a name, a
 * code, EAN-13's check digit, a date); every kind drawn as a code a scanner
 * can read (whole-pixel modules, black on white even in the Ink theme); the
 * encoders against known codes; Brighter and the light put back; edit; the
 * Ended list; delete, Recently deleted and put back; Find opening a pass
 * alone; the kernel's QR route.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, U = KOS.util, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Wallet', name, fn, o); };
  ST.alike('wallet', /^ST /, 'a pass');
  ST.alike('wallet', /^an item in .+$/, 'a pass');

  function pass(id, name, kind, code, extra) {
    var p = { id: id, name: name, kind: kind, code: code, note: '', until: '', created: Date.now() };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) p[k] = extra[k];
    return p;
  }
  // the code drawn on the pass page (boxes, not a canvas: the Kindle's
  // canvas is shrunk onto the screen and goes grey): its dark area, CSS px²
  function canvasInk() {
    var c = ST.layer().querySelector('.wl-code');
    if (!c) return -1;
    var b = c.querySelectorAll('i'), n = 0;
    for (var i = 0; i < b.length; i++) n += b[i].offsetWidth * b[i].offsetHeight;
    return n;
  }
  // no grey: the code and every bar in it sit on whole device pixels
  function crisp() {
    var c = ST.layer().querySelector('.wl-code');
    if (!c) return false;
    var r = KOS.ui.canvasRatio(), all = [c].concat([].slice.call(c.querySelectorAll('i')));
    for (var i = 0; i < all.length; i++) {
      var b = all[i].getBoundingClientRect(), e = [b.left, b.top, b.right, b.bottom];
      for (var j = 0; j < 4; j++) if (Math.abs(e[j] * r - Math.round(e[j] * r)) > 0.01) return false;
    }
    return all.length > 1;
  }
  function num() { var n = ST.layer().querySelector('.wl-num'); return n ? ST.norm(n.textContent) : null; }

  T('The encoders: EAN-13 and its check digit, Code 128 against known codes', function (t) {
    var W = KOS.wallet;
    t.ok(function () { return W.eanCheck('400638133393') === 1 && W.ean13('4006381333931').bits.length === 95 && W.ean13('400638133393').digits === '4006381333931'; }, 'EAN-13 4006381333931 (12 digits get the 13th)')
      .ok(function () { return W.ean13('4006381333932') === null && W.ean13('12345') === null && W.ean13('40063813339a1') === null; }, 'a wrong check digit, too short, a letter: refused')
      .ok(function () { var b = W.ean13('4006381333931').bits; return b.slice(0, 3) === '101' && b.slice(45, 50) === '01010' && b.slice(92) === '101'; }, 'EAN-13 guards at the start, middle and end')
      .ok(function () { return W.code128('12345').join(',') === '105,12,34,100,21,54,106'; }, 'Code 128 “12345”: set C, then B for the odd digit, check 54')
      .ok(function () { return W.code128('PJJ123C').join(',') === '104,48,42,42,17,18,19,35,55,106'; }, 'Code 128 “PJJ123C” in set B, check 55')
      .ok(function () { return W.code128('AB12345678').join(',') === '104,33,34,99,12,34,56,78,57,106'; }, 'digits at the end packed in set C')
      .ok(function () { return W.code128('é') === null && W.code128('') === null; }, 'no letters outside ASCII, nothing empty')
      .ok(function () {
        var w = W.code128Widths(W.code128('PJJ123C')), sum = 0;
        for (var i = 0; i < w.length; i++) sum += w[i];
        return sum === 11 * 9 + 13;
      }, 'every symbol 11 modules, Stop 13');
  });

  T('No passes: the empty page; New pass checks the name, the code, EAN-13’s last digit and the date', function (t) {
    D.put(t, 'wallet', 'items', []);
    t.launch('wallet')
      .see('No passes yet')
      .tap('$.empty .btn', 'tap the empty page’s New pass')
      .ok(function () { return /^New pass/.test(D.bar()) && !pick('Delete'); }, 'a new pass, nothing to delete')
      .ok(function () { return D.on(pick('QR')); }, 'QR first')
      .tap('Add pass')
      .toast('Give the pass a name')
      .type('e.g. Concert ticket', 'ST Shop card')
      .tap('Add pass')
      .toast('Type the code')
      .tap('EAN-13')
      .see('12 digits are enough')
      .type('Code', '4006381333932')
      .tap('Add pass')
      .toast('The last digit doesn’t match: check the number')
      .type('Code', '400638')
      .tap('Add pass')
      .toast('An EAN-13 number has 13 digits')
      .type('Code', '400638133393')
      .setDate('Valid until', '2030-12-31')
      .ok(function () { return ST.pickField('Valid until').get() === '2030-12-31'; }, 'a day years away')
      .setDate('Valid until', '')
      .see('No end date')
      .tap('Barcode')
      .see('Code 128')
      .tap('Number')
      .see('in big type')
      .tap('QR')
      .ok(function () { return D.on(pick('QR')); }, 'back to QR')
      .tap('EAN-13')
      .tap('Add pass')
      .toast('Added to Wallet')
      .kv('wallet', 'items', function (v) { return v && v.length === 1 && v[0].kind === 'ean13' && v[0].code === '4006381333931' && v[0].until === ''; })
      .see('ST Shop card')
      .ok(function () { return D.bar() === 'Wallet 1 pass'; }, 'the title counts it')
      .tap('ST Shop card')
      .until(function () { return /^ST Shop card/.test(D.bar()); }, 'the pass')
      .tap('Back')
      .until(function () { return D.bar() === 'Wallet 1 pass'; }, 'Back: the list');
  });

  T('A pass with a very long name and note keeps its square code large: the name goes on below', function (t) {
    var name = 'ST Train to Porto that goes on for much longer than anybody would ever write, so that it can’t possibly fit on one line of the page, nor on two or three';
    D.put(t, 'wallet', 'items', [pass('st-w9', name, 'qr', 'TRAIN-PORTO-COACH4-SEAT21', { note: 'Coach 4, seat 21, by the window, and then a note that is as long as its name and goes on and on', until: D.ymd(1) })]);
    t.launch('wallet').tap(name)
      .until(function () { return canvasInk() > 200; }, 'the code is drawn', 8000)
      .ok(function () { // (400 px are 34 mm on the Kindle)
        var b = ST.layer().querySelector('.wl-code').getBoundingClientRect(), c = ST.layer().querySelector('.wl-card').getBoundingClientRect(), s = document.getElementById('silk').getBoundingClientRect();
        return b.width > Math.min(400, c.width * 0.55) && b.bottom < s.top && crisp() || Math.round(b.width) + ' px wide on a card of ' + Math.round(c.width) + ', it ends at ' + Math.round(b.bottom) + ' above ' + Math.round(s.top);
      }, 'large enough for a scanner, and whole on the screen');
  });

  T('Every kind drawn: QR, barcode, EAN-13, number; crisp, black on white in the Ink theme too; Brighter and back', function (t) {
    var before = null, theme = null;
    D.put(t, 'wallet', 'items', [
      pass('st-w1', 'ST Ticket', 'qr', 'https://example.com/t/ST-123', { note: 'Seat 14C', until: D.ymd(1) }),
      pass('st-w2', 'ST Library card', 'code128', 'LIB-0042-77'),
      pass('st-w3', 'ST Shop card', 'ean13', '4006381333931'),
      pass('st-w4', 'ST Member', 'text', 'M 551 204')
    ]);
    t.launch('wallet')
      .ok(function () { return D.titles().join('|') === 'ST Ticket|ST Library card|ST Member|ST Shop card'; }, 'the one that ends first, then by name')
      .ok(function () { return K_sub('ST Ticket') === 'QR code · Until tomorrow · Seat 14C'; }, 'the kind, the end and the note under the name')
      .tap('ST Ticket')
      .until(function () { return canvasInk() > 200; }, 'the QR code is drawn', 8000)
      .ok(function () { return D.bar() === 'ST Ticket Seat 14C'; }, 'the name and the note in the title')
      .see('Until tomorrow')
      .ok(function () {
        // the dark from side to side and from top to bottom, and the white four modules wide around it
        var c = ST.layer().querySelector('.wl-code'), b = c.querySelectorAll('i'), l = 1e6, r = 0, u = 1e6, d = 0, m = 1e6, i, q, card = ST.layer().querySelector('.wl-card').getBoundingClientRect(), t2 = ST.layer().querySelector('.wl-until').getBoundingClientRect();
        for (i = 0; i < b.length; i++) { q = b[i].getBoundingClientRect(); l = Math.min(l, q.left); r = Math.max(r, q.right); u = Math.min(u, q.top); d = Math.max(d, q.bottom); m = Math.min(m, q.width); }
        var white = Math.min(l - card.left, card.right - r, u - card.top, t2.top - d) / m, wide = (r - l) / card.width;
        return Math.abs((r - l) - (d - u)) < 0.6 && white > 3.9 && wide > 0.4 && crisp() || [r - l, d - u, 'white ' + white, 'of the card ' + wide, crisp()].join(' ');
      }, 'square, on whole device pixels, large, with its white around it')
      .ok(function () { var b = pick('Brighter for the scanner').getBoundingClientRect(), s = document.getElementById('silk').getBoundingClientRect(); return b.bottom <= s.top; }, 'the button under it in sight')
      ['do']('remember the light', function () { before = (KOS.shell.status || {}).frontlight; })
      .tap('Brighter for the scanner')
      .api('GET', '/api/system', null, function (d) { return d.frontlight === d.frontlightMax || 'light ' + d.frontlight; })
      .see('Back to the usual light')
      .tap('Back to the usual light')
      .api('GET', '/api/system', null, function (d) { return d.frontlight === before || 'light ' + d.frontlight + ', was ' + before; })
      .tap('Brighter for the scanner')
      .back()
      .api('GET', '/api/system', null, function (d) { return d.frontlight === before || 'leaving put it back: ' + d.frontlight; })
      .tap('ST Library card')
      .until(function () { return canvasInk() > 100 && crisp(); }, 'the barcode, crisp')
      .ok(function () { return num() === 'LIB-0042-77'; }, 'the code written under it')
      .back()
      .tap('ST Shop card')
      .until(function () { return canvasInk() > 100 && crisp(); }, 'the EAN-13 bars, crisp')
      .ok(function () { return num() === '4 006381 333931'; }, 'the digits grouped as printed')
      .back()
      .tap('ST Member')
      .ok(function () { return canvasInk() === -1 && num() === 'M 551 204' && !pick('Brighter for the scanner'); }, 'only the number, big; no light button')
      .back();
    // the Ink theme: the card stays white
    t['do']('the Ink theme', function () { theme = KOS.settings.get('theme') || 'paper'; KOS.settings.apply({ theme: 'ink' }); })
      .tap('ST Library card')
      .until(function () { var c = ST.layer().querySelector('.wl-card'); return c && window.getComputedStyle(c).backgroundColor === 'rgb(255, 255, 255)' && crisp(); }, 'white card, black bars')
      .back()
      ['do']('the theme back', function () { KOS.settings.apply({ theme: theme }); });
  });

  T('Edit a pass; an ended pass moves to Ended; delete, Recently deleted, put back', function (t) {
    D.put(t, 'wallet', 'items', [pass('st-w1', 'ST Ticket', 'qr', 'ST-123', { until: D.ymd(3) }), pass('st-w2', 'ST Old ticket', 'qr', 'ST-9', { until: D.ymd(-2) })]);
    t.launch('wallet')
      .see('Ended')
      .ok(function () { return K_sub('ST Old ticket') === 'QR code · Ended ' + KOS.time.dateShort(U.parseYmd(D.ymd(-2))); }, 'when it ended');
    t.tap('ST Ticket').tap('Edit')
      .ok(function () { return D.bar() === 'Edit pass' && D.on(pick('QR')); }, 'the editor, as saved')
      .type('e.g. Concert ticket', 'ST Ticket, renamed')
      .type('Note', 'Gate B')
      .tap('Save')
      .until(function () { return D.bar() === 'ST Ticket, renamed Gate B'; }, 'the pass shows the change')
      .kv('wallet', 'items', function (v) { return v && v[0].name === 'ST Ticket, renamed' && v[0].note === 'Gate B'; })
      .tap('Edit')
      .tap('Delete')
      .see('You can put it back from Recently deleted for 30 days.')
      .tap('Cancel')
      .tap('Delete')
      .tap('$#overlay .btn.danger', 'confirm Delete')
      .until(function () { return D.bar() === 'Wallet 1 pass'; }, 'back on the list')
      .kv('wallet', 'items', function (v) { return v && v.length === 1; })
      .tap('Recently deleted')
      .until(function () { return KOS.shell.current === 'settings' && D.barIs('Recently deleted Passes'); }, 'the page for Wallet alone')
      .see('ST Ticket, renamed');
    ST.sa.tapEl(t, '⋯ on the pass', function () {
      var rows = ST.layer().querySelectorAll('.row');
      for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].querySelector('.r-title').textContent) === 'ST Ticket, renamed') return rows[i].querySelector('.btn-ic');
      return null;
    })
      .tap('Put back')
      .toast('Put back in Wallet')
      .back()
      .until(function () { return D.titles().indexOf('ST Ticket, renamed') > -1; }, 'the pass is back')
      .kv('wallet', 'items', function (v) { return v && v.length === 2; });
  });

  T('Find opens a pass alone, and Back returns to Find; the kernel refuses an empty or too long QR', function (t) {
    D.put(t, 'wallet', 'items', [pass('st-w1', 'ST Boarding pass', 'qr', 'M1ST/TEST')]);
    t.launch('wallet').home()
      .tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'boarding pass')
      .see('Wallet')
      .tap('ST Boarding pass')
      .until(function () { return D.bar() === 'ST Boarding pass' && canvasInk() > 200; }, 'the pass, its code')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'back in Find', 4000)
      .home()
      .api('POST', '/api/wallet/qr', { text: '' }, function (d, st) { return st === 400 || 'empty: ' + st; })
      .api('POST', '/api/wallet/qr', { text: new Array(300).join('x') }, function (d, st) { return st === 400 || 'too long: ' + st; })
      .api('POST', '/api/wallet/qr', { text: 'ST' }, function (d) { return d.size === 21 && d.rows.length === 21 || JSON.stringify(d).slice(0, 80); });
  });

  // a row's sub line, by its title
  function K_sub(title) {
    var rows = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) {
      var tt = rows[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === title) { var s = rows[i].querySelector('.r-sub'); return s ? ST.norm(s.textContent) : ''; }
    }
    return null;
  }
})();

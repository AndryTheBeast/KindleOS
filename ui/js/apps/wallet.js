/*
 * Wallet — tickets, passes and cards, shown as codes a scanner can read off
 * E-Ink: black on white whatever the theme, crisp whole-pixel modules, the
 * screen flashed clean first, and the front light up on request.
 *
 * Kinds: a QR code (the kernel encodes it: POST /api/wallet/qr), a barcode
 * (Code 128, drawn here), an EAN-13 number (shop and loyalty cards, drawn
 * here) or just the number in big type.
 *
 * kv wallet:
 *   items  [{ id, name, kind: 'qr'|'code128'|'ean13'|'text', code, note, until: 'YYYY-MM-DD'|'', created }]
 *
 * KOS.wallet: { code128(text), ean13(digits), eanCheck(12 digits) } — the
 * encoders, for the self-test.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var KINDS = [
    { value: 'qr', label: 'QR code', short: 'QR' },
    { value: 'code128', label: 'Barcode', short: 'Barcode' },
    { value: 'ean13', label: 'EAN-13', short: 'EAN-13' },
    { value: 'text', label: 'Number', short: 'Number' }
  ];
  function kindOf(v) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i].value === v) return KINDS[i]; return KINDS[0]; }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }

  // ------------------------------------------------------------ Code 128

  // bar, space, bar, space, bar, space widths of each symbol (Stop has a 7th)
  var C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
  var START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

  function digitsAt(s, i, n) { return i + n <= s.length && /^\d+$/.test(s.substr(i, n)); }

  // Code 128 values for text (printable ASCII): set B, with runs of digits
  // packed two to a symbol in set C (at the start when 4 or more, in the middle
  // when 6 or more, at the end when 4 or more), so the code stays short.
  function code128(text) {
    var s = String(text), out = [], i = 0, set;
    for (var c = 0; c < s.length; c++) { var cc = s.charCodeAt(c); if (cc < 32 || cc > 126) return null; }
    if (!s.length) return null;
    function runAt(at) { var n = 0; while (at + n < s.length && /\d/.test(s.charAt(at + n))) n++; return n; }
    var first = runAt(0);
    if (first >= 4 || (first === s.length && first >= 2 && first % 2 === 0)) { set = 'C'; out.push(START_C); } else { set = 'B'; out.push(START_B); }
    while (i < s.length) {
      if (set === 'C') {
        if (digitsAt(s, i, 2)) { out.push(+s.substr(i, 2)); i += 2; continue; }
        out.push(CODE_B); set = 'B';
        continue;
      }
      var run = runAt(i);
      var atEnd = i + run === s.length;
      if (run >= 6 || (atEnd && run >= 4)) {
        if (run % 2) { out.push(s.charCodeAt(i) - 32); i++; } // the odd digit in B first
        out.push(CODE_C); set = 'C';
        continue;
      }
      out.push(s.charCodeAt(i) - 32); i++;
    }
    var sum = out[0];
    for (var k = 1; k < out.length; k++) sum += out[k] * k;
    out.push(sum % 103);
    out.push(STOP);
    return out;
  }
  // the module widths (bar, space, bar…) of a Code 128 symbol list
  function code128Widths(values) {
    var w = [];
    U.each(values, function (v) { var p = C128[v]; for (var i = 0; i < p.length; i++) w.push(+p.charAt(i)); });
    return w;
  }

  // ------------------------------------------------------------ EAN-13

  var EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  var EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  function invert(p) { return p.replace(/[01]/g, function (c) { return c === '0' ? '1' : '0'; }); }
  function reverse(p) { return p.split('').reverse().join(''); }
  function eanCheck(d12) {
    var sum = 0;
    for (var i = 0; i < 12; i++) sum += (+d12.charAt(i)) * (i % 2 ? 3 : 1);
    return (10 - sum % 10) % 10;
  }
  // 12 digits (the check digit is added) or 13 (it must be right) → 95 modules as '0'/'1', or null
  function ean13(digits) {
    var d = String(digits).replace(/\s+/g, '');
    if (!/^\d{12,13}$/.test(d)) return null;
    if (d.length === 12) d += eanCheck(d);
    else if (eanCheck(d.substr(0, 12)) !== +d.charAt(12)) return null;
    var par = EAN_PARITY[+d.charAt(0)], bits = '101';
    for (var i = 1; i <= 6; i++) {
      var l = EAN_L[+d.charAt(i)];
      bits += par.charAt(i - 1) === 'L' ? l : reverse(invert(l));
    }
    bits += '01010';
    for (var j = 7; j <= 12; j++) bits += invert(EAN_L[+d.charAt(j)]);
    bits += '101';
    return { bits: bits, digits: d };
  }

  KOS.wallet = { code128: code128, code128Widths: code128Widths, ean13: ean13, eanCheck: eanCheck };

  // ------------------------------------------------------------ drawing

  // The code as plain boxes on whole pixels, not a canvas. The Kindle lays the
  // page out at one CSS pixel per screen pixel but backs every canvas at
  // 1.8×, so a canvas is shrunk onto the screen and its bars' edges go grey
  // (1812 grey pixels in a test pattern on the Kindle's screen; the same bars
  // as boxes: none, 2026-12-21). A box of whole CSS pixels is whole device
  // pixels everywhere (2 each in the simulator).
  // codeEl: a white block of w × h CSS px; one white column more when
  // centring it in the box would put it on half a pixel.
  function codeEl(box, w, hgt, html) {
    var boxW = box.clientWidth || 300;
    if ((boxW - w) % 2) w += 1;
    var el = h('div', { cls: 'wl-code', role: 'img', 'aria-label': 'The code' });
    el.style.width = w + 'px';
    el.style.height = hgt + 'px';
    el.innerHTML = html;
    return el;
  }
  function bar(x, y, w, hgt) {
    return '<i style="left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + hgt + 'px"></i>';
  }
  // Once placed: wherever the layout put it (a card can sit on a fraction of
  // a device pixel), move it onto whole device pixels, across and down.
  function snap(el) {
    var r = KOS.ui.canvasRatio(), b = el.getBoundingClientRect(); // device px per CSS px
    if (!b.width) return;
    var left = parseFloat(el.style.left) || 0, top = parseFloat(el.style.top) || 0;
    var dx = b.left * r - Math.round(b.left * r), dy = b.top * r - Math.round(b.top * r);
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    el.style.left = (left - dx / r) + 'px';
    el.style.top = (top - dy / r) + 'px';
  }
  function place(box, el) {
    box.appendChild(el);
    snap(el);
    setTimeout(function () { snap(el); }, 0); // once the page is on screen
  }
  function rem() { return parseFloat(window.getComputedStyle(document.documentElement, null).fontSize) || 16; }
  // bars: a list of widths, dark first (Code 128), or a '0'/'1' string (EAN)
  function drawBars(box, modules, quiet) {
    var total = 0, i;
    var runs = [];
    if (typeof modules === 'string') {
      for (i = 0; i < modules.length; i++) runs.push({ dark: modules.charAt(i) === '1', n: 1 });
    } else {
      for (i = 0; i < modules.length; i++) runs.push({ dark: i % 2 === 0, n: modules[i] });
    }
    U.each(runs, function (r) { total += r.n; });
    total += 2 * quiet;
    var wCss = box.clientWidth || 300;
    var unit = Math.max(1, Math.floor(wCss / total));
    var hgt = Math.round(Math.min(wCss * 0.42, 12 * rem()));
    var x = quiet * unit, html = '';
    U.each(runs, function (rn) {
      if (rn.dark) html += bar(x, 0, rn.n * unit, hgt);
      x += rn.n * unit;
    });
    place(box, codeEl(box, unit * total, hgt, html));
  }
  // A QR code: each row's dark runs as one box. As large as the card is wide,
  // or as `tall` allows: gates and hand scanners read a big one from further.
  // It needs four modules of white around it; the card's own padding counts.
  // under: a line of text stands under it, so the white below is whole.
  function drawQR(box, rows, tall, under) {
    var n = rows.length, pad = parseFloat(window.getComputedStyle(box.parentNode, null).paddingLeft) || 0;
    var room = Math.min((box.clientWidth || 300) + 2 * pad, tall || 1e6);
    var unit = Math.max(1, Math.floor(room / (n + 8))), html = '', edge = Math.max(0, Math.ceil(4 * unit - pad)), foot = under ? 4 * unit : edge;
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (rows[y].charAt(x) !== '1') continue;
        var x0 = x;
        while (x + 1 < n && rows[y].charAt(x + 1) === '1') x++;
        html += bar(x0 * unit + edge, y * unit + edge, (x - x0 + 1) * unit, unit);
      }
    }
    place(box, codeEl(box, unit * n + 2 * edge, unit * n + edge + foot, html));
  }

  // what a pass's code can be, or why not
  function checkCode(kind, code) {
    if (!code) return 'Type the code';
    if (kind === 'ean13') {
      var d = code.replace(/\s+/g, '');
      if (!/^\d{12,13}$/.test(d)) return 'An EAN-13 number has 13 digits';
      if (!ean13(d)) return 'The last digit doesn’t match: check the number';
    }
    if (kind === 'code128') {
      if (code.length > 48) return 'A barcode holds 48 characters at most';
      if (!code128(code)) return 'A barcode holds letters, digits and signs only';
    }
    if (kind === 'qr' && unescape(encodeURIComponent(code)).length > 213) return 'A QR code holds about 200 characters at most';
    return '';
  }

  // ------------------------------------------------------------ dates

  function today() { return U.ymd(KOS.time.now()); }
  function dayWords(ymd) {
    var d = U.parseYmd(ymd), t = today();
    if (ymd === t) return 'today';
    if (ymd === U.ymd(new Date(KOS.time.now().getTime() + 86400000))) return 'tomorrow';
    return KOS.time.dateShort(d) + (d.getFullYear() !== KOS.time.now().getFullYear() ? ' ' + d.getFullYear() : '');
  }
  function untilWords(p) {
    if (!p.until) return '';
    return p.until < today() ? 'Ended ' + dayWords(p.until) : 'Until ' + dayWords(p.until);
  }
  function subOf(p) {
    return [kindOf(p.kind).label, untilWords(p), p.note].filter(function (x) { return x; }).join(' · ');
  }

  // ------------------------------------------------------------ the app

  KOS.find.register(function (term, add) {
    U.each(KOS.kv('wallet').peek('items', []) || [], function (p) {
      if ((p.name + ' ' + (p.note || '')).toLowerCase().indexOf(term) > -1) add({ group: 'Wallet', icon: 'ticket', title: p.name, sub: subOf(p), app: 'wallet', params: { id: p.id, only: true } });
    });
  });

  function injectCss() {
    if (document.getElementById('wl-css')) return;
    var css =
      '.wl-card{background:#fff;color:#000;border:2px solid #000;border-radius:0.55rem;padding:1.1rem;text-align:center}' +
      '.wl-codebox{text-align:center;font-size:0;line-height:0}' +
      '.wl-code{display:inline-block;position:relative;background:#fff;overflow:hidden}' +
      '.wl-code i{position:absolute;background:#000}' +
      '.wl-num{font-size:1.6rem;font-weight:bold;letter-spacing:0.08em;text-indent:0.08em;margin-top:0.8rem;word-wrap:break-word;line-height:1.25}' +
      '.wl-num.big{font-size:2.6rem;margin-top:0}' +
      '.wl-until{margin-top:0.8rem}.wl-until.tight{margin-top:0}' + // under a QR code, whose white is gap enough
      'body.t-ink .wl-card{border-color:#fff}body.t-ink .wl-card .muted{color:#444}'; // its card is white in every theme
    var s = document.createElement('style');
    s.id = 'wl-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'wallet', name: 'Wallet', icon: 'ticket', category: 'productivity',
    description: 'Tickets, passes and cards as codes to scan',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var items = db.peek('items', []) || [];
      var touched = false, dirty = false;
      function save() { touched = true; db.put('items', items); }
      function byId(id) { for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i]; return null; }

      var p = ui.page({ title: 'Wallet', actions: [{ icon: 'plus', label: 'New pass', onclick: function () { edit(null); } }] });

      // still valid first (the soonest end first, then by name), then the ended ones
      function sorted() {
        var t = today();
        var live = items.filter(function (x) { return !x.until || x.until >= t; });
        var past = items.filter(function (x) { return x.until && x.until < t; });
        live.sort(function (a, b) {
          if ((a.until || '9') !== (b.until || '9')) return (a.until || '9') < (b.until || '9') ? -1 : 1;
          return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1;
        });
        past.sort(function (a, b) { return a.until < b.until ? 1 : -1; });
        return { live: live, past: past };
      }

      function render() {
        dirty = false;
        var b = ui.clear(p.body);
        p.setTitle('Wallet', items.length ? items.length + (items.length === 1 ? ' pass' : ' passes') : '');
        if (!items.length) {
          b.appendChild(ui.empty('ticket', 'No passes yet', 'Keep tickets, boarding passes, loyalty and library cards here, as codes a scanner can read straight off the screen.',
            { icon: 'plus', label: 'New pass', onclick: function () { edit(null); } }));
          KOS.bin.foot('wallet', b);
          return p.refreshPager();
        }
        var s = sorted();
        function list(title, arr) {
          if (!arr.length) return;
          b.appendChild(h('div', { cls: 'caps section-title', text: title }));
          var ul = h('div', { cls: 'list' });
          U.each(arr, function (x) {
            ul.appendChild(ui.row({ icon: x.kind === 'qr' ? 'qr' : 'ticket', title: x.name, sub: subOf(x), chevron: true, onclick: function () { show(x); } }));
          });
          b.appendChild(ul);
        }
        list('Passes', s.live);
        list('Ended', s.past);
        KOS.bin.foot('wallet', b);
        p.refreshPager();
      }

      // ---------------------------------------------------------- one pass

      function show(x) {
        var light = null; // the light before "Brighter", to put back
        var sp = ui.page({ title: x.name, whole: 'sub', actions: [{ icon: 'edit', label: 'Edit', onclick: function () { edit(x); } }] });
        var card = h('div', { cls: 'wl-card' });
        var codeBox = h('div', { cls: 'wl-codebox' });
        card.appendChild(codeBox);
        sp.body.appendChild(card);
        sp.wholeIn = card; // under the code: that comes first for the scanner
        var bright = h('button', { cls: 'btn block', style: 'margin-top:1.1rem', html: KOS.icon('light') + 'Brighter for the scanner' });
        function paint() {
          ui.clear(codeBox);
          while (codeBox.nextSibling) card.removeChild(codeBox.nextSibling);
          var code = x.code;
          if (x.kind === 'text') {
            card.appendChild(h('div', { cls: 'wl-num big', text: code }));
          } else if (x.kind === 'ean13') {
            var e = ean13(code);
            if (e) { drawBars(codeBox, e.bits, 9); code = e.digits.charAt(0) + ' ' + e.digits.substr(1, 6) + ' ' + e.digits.substr(7); }
            card.appendChild(h('div', { cls: 'wl-num', text: code }));
          } else if (x.kind === 'code128') {
            var v = code128(code);
            if (v) drawBars(codeBox, code128Widths(v), 10);
            card.appendChild(h('div', { cls: 'wl-num', text: code }));
          } else {
            codeBox.appendChild(h('div', { cls: 'small muted', text: 'Drawing the code…' }));
            KOS.post('/api/wallet/qr', { text: code }, function (err, q) {
              ui.clear(codeBox);
              if (err || !q || !q.rows) { codeBox.appendChild(h('div', { cls: 'small', text: err ? err.message : 'No code' })); return; }
              // the whole code, its date and the button under it on one screen
              var st = window.getComputedStyle(sp.body, null), up = parseFloat(st.paddingTop) || 0;
              var line = card.querySelector('.wl-until'), tall = sp.scroller.clientHeight - 2 * up - (bright.offsetHeight + parseFloat(window.getComputedStyle(bright, null).marginTop)) - (line ? line.offsetHeight + parseFloat(window.getComputedStyle(card, null).paddingBottom) : 0);
              // (and the name, unless it is so long that the code would shrink for
              // it: a train ticket's became a dot no scanner reads, 2026-12-24)
              var name = card.querySelector('.whole-t'), less = name ? tall - name.offsetHeight - parseFloat(window.getComputedStyle(name, null).marginTop) : tall;
              if (less > Math.min(tall, card.clientWidth) * 0.75) tall = less;
              drawQR(codeBox, q.rows, tall, !!line);
              sp.refreshPager();
              KOS.screen.clean();
            });
          }
          U.each(card.querySelectorAll('.wl-num'), ui.midInk);
          if (x.until) card.appendChild(h('div', { cls: 'small muted wl-until' + (x.kind === 'qr' ? ' tight' : ''), text: untilWords(x) }));
          if (x.note) sp.setTitle(x.name, x.note);
        }
        ui.tap(bright, function () {
          var st = KOS.shell.status || {};
          if (light === null) {
            light = st.frontlight || 0;
            KOS.post('/api/system/frontlight', { level: KOS.can('light') });
            bright.innerHTML = KOS.icon('light') + 'Back to the usual light';
          } else {
            KOS.post('/api/system/frontlight', { level: light });
            light = null;
            bright.innerHTML = KOS.icon('light') + 'Brighter for the scanner';
          }
        });
        if (x.kind !== 'text' && KOS.can('light')) sp.body.appendChild(bright);
        sp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'Hold the Kindle flat under the scanner.' + (KOS.can('light') ? ' A code that won’t scan often reads once the light is up.' : '') }));
        sp.onClose = function () { if (light !== null) KOS.post('/api/system/frontlight', { level: light }); };
        sp.onShow = function () { var n = byId(x.id); if (!n) return; x = n; sp.setTitle(x.name, x.note || ''); paint(); };
        ctx.show(sp);
        paint();
        KOS.screen.clean();
      }

      // ---------------------------------------------------------- edit

      function edit(x) {
        var isNew = !x;
        var draft = x ? { name: x.name, kind: x.kind, code: x.code, note: x.note || '', until: x.until || '' } : { name: '', kind: 'qr', code: '', note: '', until: '' };
        var ep = ui.page({ title: isNew ? 'New pass' : 'Edit pass', actions: [
          !isNew && { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete pass?', '“' + x.name + '” will be deleted. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
              KOS.bin.put('wallet', x, x.name);
              items = items.filter(function (y) { return y.id !== x.id; });
              save();
              dirty = true;
              ctx.back(); // edit page
              ctx.back(); // the pass
            }, true);
          } }
        ] });
        var b = ep.body;
        var name = ui.input(draft.name, 'e.g. Concert ticket');
        b.appendChild(ui.field('Name', name));
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Kind' }));
        var hint = h('div', { cls: 'small muted', style: 'margin-top:0.4rem' });
        var code = ui.input(draft.code, '');
        function paintKind() {
          code.setAttribute('placeholder', { qr: 'The text or link in the code', code128: 'The number under the barcode', ean13: '13 digits', text: 'The card or booking number' }[draft.kind]);
          code.setAttribute('aria-label', 'Code');
          hint.textContent = ui.lastTwo({
            qr: 'For tickets and passes that show a square code. Copy the text the code holds, often printed under it.',
            code128: 'For the long barcodes on tickets, parcels and library cards (Code\u00a0128).',
            ean13: 'For shop and loyalty cards with 13 digits under the bars. 12 digits are enough: the last is worked out.',
            text: 'Just the number, in big type, for a card the reader takes by hand.'
          }[draft.kind]);
        }
        b.appendChild(ui.seg(KINDS.map(function (k) { return { value: k.value, label: k.short }; }), draft.kind, function (v) { draft.kind = v; paintKind(); }));
        b.appendChild(hint);
        b.appendChild(h('div', { style: 'margin-top:1.1rem' }, ui.field('Code', code)));
        var until = ui.pickField({ kind: 'date', label: 'Valid until', value: draft.until, none: 'No end date' });
        var note = ui.input(draft.note, 'e.g. Seat 14C, gate at 19:00');
        note.setAttribute('aria-label', 'Note');
        b.appendChild(ui.field('Valid until', until));
        b.appendChild(ui.field('Note', note));
        paintKind();
        b.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: isNew ? 'Add pass' : 'Save', onclick: function () {
          draft.name = trim(name.value);
          draft.code = trim(code.value);
          draft.note = trim(note.value);
          draft.until = until.get();
          if (!draft.name) return ui.need(name, 'Give the pass a name');
          var why = checkCode(draft.kind, draft.code);
          if (why) return ui.need(code, why);
          if (draft.kind === 'ean13') draft.code = ean13(draft.code).digits;
          if (isNew) {
            items.push({ id: U.uid(), name: draft.name, kind: draft.kind, code: draft.code, note: draft.note, until: draft.until, created: Date.now() });
            ui.toast('Added to Wallet');
          } else {
            var it = byId(x.id);
            if (it) { it.name = draft.name; it.kind = draft.kind; it.code = draft.code; it.note = draft.note; it.until = draft.until; }
          }
          save();
          dirty = true;
          ctx.back();
        } }));
        ctx.show(ep.form());
        if (isNew) setTimeout(function () { try { name.focus(); } catch (e) {} }, 100);
      }

      // back from Recently deleted: a pass may have come back
      p.onShow = function () {
        if (KOS.bin.merge(items, db.peek('items', [])) || KOS.bin.stale('wallet', p.body)) dirty = true;
        if (dirty) render();
      };
      render();
      // { id } opens that pass over the list; with only: true (Find) the pass
      // alone, so Back returns to where it came from
      var want = ctx.params && ctx.params.id, found = want ? byId(want) : null;
      if (!(found && ctx.params.only)) ctx.show(p);
      if (found) show(found);
      else if (want) ui.toast('That pass was deleted');
      db.get('items', function (err, v) { if (!touched && v && JSON.stringify(v) !== JSON.stringify(items)) { items = v; render(); } }, []);
    }
  });
})(window.KOS);

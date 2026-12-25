/*
 * KOS.convert: the Calculator's two converters, for fingers. (The typed one,
 * "10 km in miles", is Everyday sums and Find: KOS.maths.convert.) Both have
 * the calculator's own keys under two lines, what there is and what it comes to:
 *
 *   units(ctx, o)   a kind to tap (length, weight…), then the two units
 *   money(ctx, o)   the two currencies, and the amount in the ones used lately
 *
 * o: {n: '12.5' a number to start with, from, to, kind, use(text, value, title)
 *     goes on with the answer in the Calculator, spaced(text) → html}
 *
 * The units are KOS.maths.units, the rates KOS.money. A unit or a currency is
 * chosen in a sheet or a list where the second one shows the answer in each,
 * so one tap compares them all.
 *
 * Storage (kv calculator/…): convert {kind, n, pairs {kind: [sign, sign]}},
 * money {n, from, to, used [codes, the last one first]}.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, M = KOS.maths, MONEY = KOS.money, MAX_DIGITS = 12;

  // [kind, its name, a shorter one for under its icon, icon, the two units it starts with]
  var KINDS = [
    ['length', 'Length', '', 'ruler', ['m', 'ft']], ['mass', 'Weight', '', 'weight', ['kg', 'lb']], ['temp', 'Temperature', 'Temp', 'thermo', ['°C', '°F']],
    ['volume', 'Volume', '', 'beaker', ['l', 'cup']], ['area', 'Area', '', 'area', ['m²', 'ft²']], ['speed', 'Speed', '', 'gauge', ['km/h', 'mph']],
    ['time', 'Time', '', 'clock', ['h', 'min']], ['energy', 'Energy', '', 'bolt', ['kJ', 'kcal']], ['power', 'Power', '', 'plug', ['kW', 'hp']],
    ['pressure', 'Pressure', '', 'press', ['bar', 'psi']], ['fuel', 'Fuel', '', 'fuel', ['l/100 km', 'mpg']], ['data', 'Data', '', 'disk', ['GB', 'MB']]
  ];
  var USUAL = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CNY', 'CAD', 'AUD'], SEEN = 6;

  function injectCss() {
    if (document.getElementById('cvt-css')) return;
    var css =
      '.cvt { padding: 0.6rem 1.1rem 0; }' +
      '.cvt-grid { display: table; table-layout: fixed; width: 100%; border-collapse: separate; border-spacing: 0.4rem; }' +
      '.cvt-out { margin: 0 -0.4rem; }' +
      '.cvt-row { display: table-row; }' +
      '.cvt-c { display: table-cell; vertical-align: middle; text-align: center; border: 2px solid #777; border-radius: 0.4rem; padding: 0.35rem 0; overflow: hidden; cursor: pointer; }' +
      '.cvt-c .ic { display: block; margin: 0 auto; width: 1.6rem; height: 1.6rem; }' +
      '.cvt-c small { display: block; font-size: 0.68rem; line-height: 0.95rem; padding-top: 0.15rem; white-space: nowrap; }' +
      '.cvt-c b, .cvt-u b { display: block; font-size: 1rem; line-height: 1.4rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 0.3rem; }' +
      '.cvt-c.on { background: #000; color: #fff; border-color: #000; }' +
      'body.t-ink .cvt-c.on { background: #fff; color: #000; border-color: #fff; }' +
      // the largest text and targets: every key on the screen comes first
      '.cvt-tight .cvt { padding-top: 0.4rem; }' +
      '.cvt-tight .cvt-out .cvt-grid { border-spacing: 0.3rem; }' +
      '.cvt-tight .cvt-out { margin: 0 -0.3rem; }' +
      '.cvt-tight .cvt-kinds small { display: none; }' +
      '.cvt-tight .cvt-kinds .cvt-c { padding: 0.2rem 0; }' +
      '.cvt-tight .cvt-money .cvt-row + .cvt-row { display: none; }' +
      '.cvt-tight .cvt-money .cvt-c { padding: 0.15rem 0; }' +
      '.cvt-tight .cvt-note .bold { display: none; }' +
      // the two lines: a unit to tap, its number at the right
      '.cvt-l { display: table; table-layout: fixed; width: 100%; height: 3.4rem; margin-top: 0.4rem; }' +
      '.cvt-l > div { display: table-cell; vertical-align: middle; }' +
      '.cvt-l > .cvt-b { width: 43%; }' +
      '.cvt-u { position: relative; border: 2px solid #000; border-radius: 0.55rem; height: 3.4rem; padding: 0 1.9rem 0 0.7rem; cursor: pointer; overflow: hidden; }' +
      '.cvt-u b { font-size: 1.15rem; line-height: 1.5rem; padding: 0.35rem 0 0; }' +
      '.cvt-u small { display: block; font-size: 0.72rem; line-height: 1rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.cvt-u .tri { position: absolute; right: 0.7rem; top: 50%; margin: -0.2rem 0 0; }' +
      'body.t-ink .cvt-u { border-color: #fff; }' +
      '.cvt-n { text-align: right; font-weight: bold; font-size: 2rem; line-height: 3.4rem; height: 3.4rem; padding-left: 0.6rem; white-space: nowrap; overflow: hidden; }' + // (its gap from the unit's box: 0.44092452 touched it at 140%)
      '.cvt-n.n2 { font-size: 1.5rem; } .cvt-n.n3 { font-size: 1.15rem; } .cvt-n.n4 { font-size: 0.85rem; }' +
      '.cvt-n.tap { cursor: pointer; }' +
      '.cvt-c b.n2 { font-size: 0.85rem; } .cvt-c b.n3 { font-size: 0.72rem; } .cvt-c b.n4 { font-size: 0.6rem; }' +
      '.cvt-list .r-ic { width: 3.6rem; padding-left: 0; }' +
      '.cvt-code { display: inline-block; position: relative; vertical-align: middle; font-size: 0.85rem; line-height: 1.7rem; font-weight: bold; padding: 0 0.35rem; margin-left: -0.35rem; border-radius: 0.4rem; }' +
      '.cvt-code.on { background: #000; color: #fff; margin-left: 0; }' +
      'body.t-ink .cvt-code.on { background: #fff; color: #000; }' +
      '.cvt-tight .cvt-l { margin-top: 0.3rem; }' +
      '.cvt-tight .cvt-l, .cvt-tight .cvt-u { height: 2.6rem; }' +
      // (a line this low cuts the tail of a g or p: 0.2rem more below, taken back again)
      '.cvt-tight .cvt-u b { padding: 0.1rem 0 0.2rem; margin-bottom: -0.2rem; line-height: 1.25rem; }' +
      '.cvt-tight .cvt-n { height: 2.6rem; line-height: 2.6rem; }' +
      '.cvt-note { font-size: 0.8rem; line-height: 1.15rem; padding-top: 0.45rem; }' +
      '.cvt-note div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.cvt-pad { padding: 0 0.6rem; }' +
      '.cvt-tight .cvt-pad { padding: 0 0.8rem; }' +
      '.cvt-pad .keys td { padding: 0; height: 2.4rem; line-height: 1; }' +
      '.cvt-pad .keys td .ic { display: block; margin: 0 auto; width: 1.6rem; height: 1.6rem; }' +
      '.cvt-tight .cvt-pad .keys { border-spacing: 0.3rem; }' +
      '.cvt-pick .cvt-c { width: 50%; text-align: left; padding: 0.45rem 0.4rem; }' +
      '.cvt-pick .cvt-c small { padding: 0.05rem 0.3rem 0; overflow: hidden; text-overflow: ellipsis; }' +
      '.cvt-pick .cvt-c.none { border-color: transparent; cursor: default; }';
    document.head.appendChild(h('style', { id: 'cvt-css', text: css }));
  }

  function setText(el, s) { if (el.textContent !== s) el.textContent = s; }
  function alike(kind, el) { el.setAttribute('data-kind', kind); return el; }
  // cells in rows of so many; what is missing in the last row is an empty cell
  function grid(cls, cells, cols) {
    var t = h('div', { cls: 'cvt-grid' }), r = null;
    while (cells.length % cols) cells.push(h('div', { cls: 'cvt-c none', style: 'visibility:hidden' }));
    U.each(cells, function (c, i) {
      if (i % cols === 0) t.appendChild(r = h('div', { cls: 'cvt-row' }));
      r.appendChild(c);
    });
    return h('div', { cls: 'cvt-out ' + cls }, t);
  }
  function plain(n, neg) { // a number that can be typed on: "12.5", "−3"
    n = String(n === undefined || n === null ? '' : n).replace('-', '−');
    return /^−?(\d+\.?\d*|\.\d+)$/.test(n) && n.length <= MAX_DIGITS + 2 ? neg ? n : n.replace('−', '') : '';
  }
  // smaller until it fits: never "21623…". The line keeps its height.
  function fitted(el) {
    for (var i = 1; i < 5; i++) {
      el.className = el.className.replace(/ ?\bn\d/, '') + (i > 1 ? ' n' + i : '');
      if (el.scrollWidth <= el.clientWidth) break;
    }
  }
  function num(s) { return parseFloat(s.replace('−', '-')) || 0; }
  // a name longer than its box (the largest text) is said in fewer words, not
  // cut: "Kilometres an…" was no name. A currency's last word is enough: the
  // code above it says which franc. A unit's is not: "mph" was an "Hour" and
  // "m²" were "Metres" (25 Dec 2026).
  var BRIEF = {
    'Kilometres an hour': 'Km an hour', 'Metres a second': 'M a second', 'Kilometres per litre': 'Km per litre', 'Litres per 100 km': 'L per 100 km',
    'Miles an hour': 'Mi an hour', 'Feet a second': 'Ft a second', 'Square metres': 'Square m', 'Square inches': 'Square in', 'Square yards': 'Square yd', 'Square miles': 'Square mi', 'Cubic metres': 'Cubic m', 'Fluid ounces': 'Fluid oz',
    'Miles per US gallon': 'US miles/gal', 'Miles per UK gallon': 'UK miles/gal', 'Pounds per square inch': 'Pounds an in²', 'Millimetres of mercury': 'Mm mercury',
    'Square centimetres': 'Square cm', 'Square kilometres': 'Square km', 'Metric horsepower': 'Metric hp', 'Average months': 'Months', 'Average years': 'Years', 'Nautical miles': 'Sea miles', 'Kilowatt-hours': 'kW hours'
  };
  function named(el, name) {
    var last = name.replace(/^.* /, '');
    setText(el, name);
    el.style.fontSize = '';
    if (el.scrollWidth > el.clientWidth) setText(el, BRIEF[name] || last.charAt(0).toUpperCase() + last.slice(1));
    for (var s = 0.66; el.scrollWidth > el.clientWidth && s > 0.5; s -= 0.04) el.style.fontSize = s.toFixed(2) + 'rem'; // (the wide Mono: "L per 100 km")
  }

  // a unit's sign, whole: "l/100 km" was "l/100 …" at the largest text
  function signed(el, sign) {
    setText(el, sign);
    el.style.fontSize = '';
    for (var s = 1.05; el.scrollWidth > el.clientWidth && s > 0.65; s -= 0.1) el.style.fontSize = s.toFixed(2) + 'rem';
  }

  /*
   * What both pages share: the two lines, the keys, and the room they get.
   * o.n the number; o.signed ± instead of 00; o.line(i) → [bold, small] of a
   * unit; o.answer(v) → {text, n} or null; o.pick(i); o.swap(); o.changed()
   */
  function machine(p, o) {
    var me = { n: o.n, first: true }, box = h('div', { cls: 'cvt' }), top = h('div'), lines = h('div'), note = h('div', { cls: 'cvt-note' }), pad = h('div', { cls: 'cvt-pad' });
    box.appendChild(top); box.appendChild(lines); box.appendChild(note);
    p.body.style.padding = '0';
    p.body.appendChild(box); p.body.appendChild(pad);
    me.top = top; me.note = note;
    var units = [], nums = [];
    U.each([0, 1], function (i) {
      var u = alike('the ' + (i ? 'second' : 'first') + ' unit', h('div', { cls: 'cvt-u', role: 'button' }, [h('b'), h('small'), h('i', { cls: 'tri' })]));
      var n = h('div', { cls: 'cvt-n' + (i ? ' tap' : '') });
      ui.tap(u, function () { o.pick(i); });
      if (i) ui.tap(alike('the answer', n), function () { me.use(); });
      units.push(u); nums.push(n);
      lines.appendChild(h('div', { cls: 'cvt-l' }, [h('div', { cls: 'cvt-b' }, u), h('div', {}, n)]));
    });
    me.use = function () {
      var a = o.answer(num(me.n));
      if (!a || a.n === undefined) return ui.toast('There is no answer to go on with');
      o.use(M.fmt(a.n), a.n, me.n + ' ' + o.line(0)[0] + ' in ' + o.line(1)[0]);
    };
    function write(el, text) {
      var html = o.spaced(text);
      if (el.kosWas === html) return;
      el.kosWas = html;
      el.innerHTML = html;
      fitted(el);
    }
    me.paint = function () {
      U.each([0, 1], function (i) {
        var l = o.line(i);
        signed(units[i].childNodes[0], l[0]); named(units[i].childNodes[1], l[1]);
        units[i].setAttribute('aria-label', l[1] + (i ? ', the answer’s unit' : ', the unit to convert'));
      });
      var a = o.answer(num(me.n));
      write(nums[0], me.n || '0');
      write(nums[1], a ? a.text : '—');
      if (o.painted) o.painted();
    };
    function press(k) {
      var n = me.n;
      if (k === 'swap') { me.first = true; o.swap(); return; }
      if (k === 'use') return me.use();
      if (k === 'C') n = '';
      else if (k === '⌫') n = n.slice(0, -1).replace(/^−$/, '');
      else if (k === '±') n = n.charAt(0) === '−' ? n.slice(1) : num(n) ? '−' + n : n;
      else {
        // the first key writes a new number over the one that was there
        if (me.first) n = '';
        if (k === '.') n = n.indexOf('.') > -1 ? n : (n || '0') + '.';
        else if (n.replace(/[^\d]/g, '').length + k.length <= MAX_DIGITS) n = (n.replace(/^(−?)0+$/, '$1') + k).replace(/^00$/, '0');
      }
      me.first = false;
      if (n === me.n) return;
      me.n = n;
      me.paint();
      o.changed();
    }
    var minus = null;
    function keys() {
      var t = h('table', { cls: 'keys' }), tb = h('tbody');
      U.each([['7', '8', '9', '⌫'], ['4', '5', '6', 'C'], ['1', '2', '3', 'swap'], ['±', '0', '.', 'use']], function (r) {
        var tr = h('tr');
        U.each(r, function (k) {
          var td = h('td', { cls: k === 'use' ? 'op' : /\d|\./.test(k) ? '' : 'fn' }, k === 'swap' ? null : k === 'use' ? null : h('span', { text: k }));
          if (k === 'swap') { td.innerHTML = KOS.icon('swap'); td.setAttribute('aria-label', 'Swap the two'); }
          if (k === 'use') { td.innerHTML = KOS.icon('calculator'); td.setAttribute('aria-label', 'Go on with the answer in the Calculator'); }
          if (!td.getAttribute('aria-label')) td.setAttribute('aria-label', k);
          if (k === '±') minus = td;
          ui.tap(td, function () { press(td === minus ? minus.textContent : k); });
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      pad.appendChild(t);
    }
    keys();
    me.signed = function (on) {
      var c = on ? '±' : '00';
      if (minus.textContent === c) return;
      minus.firstChild.textContent = c;
      minus.setAttribute('aria-label', c);
      minus.className = on ? 'fn' : '';
      if (!on) me.n = me.n.replace('−', '');
      ui.inkCentreKeys([minus.firstChild]);
    };
    // the keys get the room that is left: rows of one height, and the same
    // margin above the first and below the last
    me.fit = function () {
      var tds = pad.getElementsByTagName('td'), sc = p.scroller, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, i;
      if (!sc.clientHeight) return;
      U.removeClass(p.el, 'cvt-tight');
      nums[0].kosWas = nums[1].kosWas = null;
      me.paint(); // what is said in the lines is part of their height
      function row(px) { for (i = 0; i < tds.length; i++) tds[i].style.height = px; pad.style.paddingTop = ''; }
      function spare() {
        var a = tds[0].getBoundingClientRect().top - box.getBoundingClientRect().bottom, b = sc.getBoundingClientRect().bottom - tds[tds.length - 1].getBoundingClientRect().bottom;
        return b - a;
      }
      row('');
      var s = spare();
      if (s < 0) { U.addClass(p.el, 'cvt-tight'); s = spare(); }
      var most = 4.2 * rem, was = tds[0].getBoundingClientRect().height, each = Math.min(Math.floor(s / 4), Math.floor(most - was));
      if (each) row((parseFloat(getComputedStyle(tds[0]).height) || was) + each + 'px');
      pad.style.paddingTop = Math.max(0, Math.round(spare() / 2)) + 'px';
      ui.inkCentreKeys(pad.querySelectorAll('td > span'));
      nums[0].kosWas = nums[1].kosWas = null;
      me.paint();
    };
    return me;
  }

  function shown(p, m) { // again when it is shown, and when the text or the targets change size
    var ref = p.refreshPager;
    p.refreshPager = function () { m.fit(); ref.apply(p, arguments); };
  }
  function kept(ctx, key) { var k = ctx.kv.peek(key, {}); return k && typeof k === 'object' ? k : {}; } // whatever is there

  // ------------------------------------------------------------ units

  function units(ctx, o) {
    injectCss();
    var p = ui.page({ title: 'Units' }), st = kept(ctx, 'convert'), pairs = st.pairs && typeof st.pairs === 'object' ? st.pairs : {}, kind = null, m;
    function row(sign) { var hit = null; U.each(M.units[kind[0]], function (u) { if (u[0] === sign) hit = u; }); return hit; }
    function pair() {
      var a = pairs[kind[0]];
      return a && a.length === 2 && row(a[0]) && row(a[1]) ? a : kind[4];
    }
    function named(id) { var hit = null; U.each(KINDS, function (k) { if (k[0] === id) hit = k; }); return hit; }
    kind = named(o.kind) || named(st.kind) || KINDS[0];
    if (o.from && o.to && row(o.from) && row(o.to)) pairs[kind[0]] = [o.from, o.to];
    var keep = U.debounce(function () { ctx.kv.put('convert', { kind: kind[0], n: m.n, pairs: pairs }); }, 600);
    function turned(v, sign) {
      var r = M.turn(kind[0], v, row(pair()[0]), row(sign));
      return isFinite(r) ? { text: M.fmt(r, 8), n: r } : null;
    }
    m = machine(p, {
      n: plain(o.n, kind[0] === 'temp') || plain(st.n, kind[0] === 'temp') || '1', use: o.use, spaced: o.spaced,
      line: function (i) { var u = row(pair()[i]); return [u[0], u[2]]; },
      answer: function (v) { return turned(v, pair()[1]); },
      pick: pick,
      swap: function () { var a = pair(); pairs[kind[0]] = [a[1], a[0]]; m.paint(); keep(); },
      changed: function () { keep(); }
    });
    var cells = [];
    function choose(k) {
      kind = k;
      p.setTitle('Units', k[1]);
      U.each(cells, function (c, i) { var on = KINDS[i] === k; c.className = 'cvt-c' + (on ? ' on' : ''); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      m.signed(k[0] === 'temp');
      m.paint();
    }
    U.each(KINDS, function (k) {
      var c = alike('a kind of unit', h('div', { cls: 'cvt-c', role: 'button', 'aria-label': k[1], html: KOS.icon(k[3]) + '<small>' + (k[2] || k[1]) + '</small>' }));
      ui.tap(c, function () { if (kind !== k) { choose(k); keep(); } });
      cells.push(c);
    });
    m.top.appendChild(grid('cvt-kinds', cells.slice(), 6));
    function pick(i) {
      ui.sheet(i ? 'Into' : 'From', function (el, close) {
        var l = [], a = pair(), v = num(m.n);
        U.each(M.units[kind[0]], function (u) {
          var r = i && turned(v, u[0]);
          var c = alike('a unit', h('div', { cls: 'cvt-c' + (u[0] === a[i] ? ' on' : ''), role: 'button' }, [h('b', { html: (r ? o.spaced(r.text) + ' ' : '') + U.esc(u[0]) }), h('small', { text: u[2] })]));
          ui.tap(c, function () {
            close();
            // the other one's own unit: they change places
            pairs[kind[0]] = i ? [a[0] === u[0] ? a[1] : a[0], u[0]] : [u[0], a[1] === u[0] ? a[0] : a[1]];
            m.paint(); keep();
          });
          l.push(c);
        });
        el.appendChild(grid('cvt-pick', l, 2));
        U.each(l, function (c) { if (c.firstChild) { fitted(c.firstChild); named(c.lastChild, c.lastChild.textContent); } });
      }, { see: '.on' });
    }
    choose(kind);
    shown(p, m);
    p.onClose = function () { ctx.kv.put('convert', { kind: kind[0], n: m.n, pairs: pairs }); };
    ctx.show(p);
  }

  // ------------------------------------------------------------ money

  function money(ctx, o) {
    injectCss();
    var p = ui.page({ title: 'Currency' }), st = kept(ctx, 'money'), rates = null, m = null, trouble = '';
    var used = [], from = o.from || st.from, to = o.to || st.to;
    U.each((st.used instanceof Array ? st.used : []).concat(USUAL), function (c) { if (MONEY.NAMES.hasOwnProperty(c) && used.indexOf(c) < 0) used.push(c); });
    function save() { if (m) ctx.kv.put('money', { n: m.n, from: from, to: to, used: used.slice(0, 12) }); }
    var keep = U.debounce(save, 600);
    function name(c) { return MONEY.NAMES[c] || c; }
    function has(c) { return !!(rates && typeof c === 'string' && rates.rates.hasOwnProperty(c)); }
    function worth(v, c) { var r = MONEY.rate(from, c, rates); return r ? { text: MONEY.text(v * r, c), n: MONEY.round(v * r, c) } : null; }
    // the ones used lately, but for the one it is converted from
    function seen() { return used.filter(function (c) { return c !== from && has(c); }).slice(0, SEEN); }
    function use(c) { // among those shown, without moving the others
      if (seen().indexOf(c) < 0 && c !== from) { used = used.filter(function (x) { return x !== c; }); used.unshift(c); }
    }
    function put(i, c) {
      var other = i ? from : to;
      if (other === c) { other = i ? to : from; }
      if (i) { to = c; from = other; } else { from = c; to = other; }
      if (used.indexOf(from) < 0) used.unshift(from);
      use(to);
      m.paint(); keep();
    }

    var cells = [];
    function painted() {
      var l = seen();
      U.each(cells, function (c, i) {
        var code = l[i], r = code && worth(num(m.n), code);
        c.style.visibility = code ? '' : 'hidden';
        c.kosCode = code;
        setText(c.childNodes[0], code || ''); c.childNodes[1].innerHTML = r ? o.spaced(r.text) : ''; fitted(c.childNodes[1]);
        var cls = 'cvt-c' + (code === to ? ' on' : '');
        if (c.className !== cls) c.className = cls;
        c.setAttribute('aria-label', code ? name(code) : '');
      });
      var one = MONEY.rate(from, to, rates), days = Math.floor((Date.now() - rates.at) / 86400000);
      setText(m.note.childNodes[0], '1 ' + from + ' = ' + (one ? M.fmt(one, 5) : '?') + ' ' + to);
      // who says so is never cut: the days are what the date says already
      var line = m.note.childNodes[1], when = MONEY.when(rates), by = ', by ' + rates.source,
        ways = ['Rates of ' + when + (days > 1 ? ', ' + days + ' days old' : '') + by, 'Rates of ' + when + by, when + by, when + ', ' + rates.source];
      for (var w = 0; w < ways.length; w++) {
        setText(line, ways[w]);
        if (line.scrollWidth <= line.clientWidth + 1) break;
      }
    }
    function build() {
      if (!has(from)) from = 'EUR';
      if (!has(to) || to === from) to = from === 'EUR' ? 'USD' : 'EUR';
      use(to);
      ui.clear(p.body);
      m = machine(p, {
        n: plain(o.n) || plain(st.n) || '1', use: o.use, spaced: o.spaced,
        line: function (i) { var c = i ? to : from; return [c, name(c)]; },
        answer: function (v) { return worth(v, to); },
        pick: pick,
        swap: function () { put(0, to); },
        changed: function () { keep(); },
        painted: painted
      });
      m.signed(false);
      m.note.appendChild(h('div', { cls: 'bold' })); m.note.appendChild(h('div', { cls: 'muted' }));
      for (var i = 0; i < SEEN; i++) cells.push(cell());
      m.top.appendChild(grid('cvt-money', cells.slice(), 3));
      p.setActions([{ icon: 'refresh', label: 'New rates', onclick: function () { get(true, true); } }]);
      p.refreshPager = function () { m.fit(); };
      m.fit();
    }
    function cell() {
      var c = alike('an amount in another currency', h('div', { cls: 'cvt-c', role: 'button' }, [h('small'), h('b')]));
      ui.tap(c, function () { if (c.kosCode && c.kosCode !== to) put(1, c.kosCode); });
      return c;
    }

    // every currency there is a rate for, with what it comes to
    function pick(i) {
      var lp = ui.page({ title: i ? 'Into' : 'From' }), find = ui.input('', 'Find a currency'), list = h('div', { cls: 'list cvt-list' }), all = [];
      for (var c in rates.rates) all.push(c);
      all.sort(function (a, b) { return name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0; });
      var first = used.filter(has).slice(0, 8), rest = all.filter(function (x) { return first.indexOf(x) < 0; });
      function fill() {
        var q = find.value.toLowerCase().trim(), v = num(m.n), n = 0;
        ui.clear(list);
        U.each(first.concat(rest), function (x) {
          if (q && (x + ' ' + name(x)).toLowerCase().indexOf(q) < 0 && MONEY.code(q) !== x) return;
          n++;
          var r = i && worth(v, x);
          var row = ui.row({ left: h('span', { cls: 'cvt-code' + (x === (i ? to : from) ? ' on' : ''), text: x }), title: name(x), end: r ? r.text : null, onclick: function () { ctx.back(); put(i, x); } });
          if (r) row.lastChild.firstChild.innerHTML = o.spaced(r.text);
          list.appendChild(alike('a currency', row));
        });
        // the codes stand in the middle by their capitals: one measure for all
        var codes = list.querySelectorAll('.cvt-code');
        if (codes[0] && codes[0].offsetHeight) { ui.inkCentre(codes[0], 'H'); for (var k = 1; k < codes.length; k++) codes[k].style.top = codes[0].style.top; }
        // the one in a black box, in that box: the line in it moves, not the box (which went with its letters: 2 px low in a serif)
        var box = list.querySelector('.cvt-code.on');
        if (box && box.offsetHeight) {
          var move = ui.inkCentre(box, 'H'), line = parseFloat(window.getComputedStyle(box).lineHeight);
          box.style.top = '0px';
          box.style.lineHeight = line - 2 * Math.abs(move) + 'px';
          box.style[move < 0 ? 'paddingBottom' : 'paddingTop'] = 2 * Math.abs(move) + 'px';
        }
        if (!n) list.appendChild(ui.empty('search', 'No such currency', 'Try its code (USD) or a part of its name.'));
        lp.refreshPager();
      }
      find.addEventListener('input', U.debounce(fill, 250), false);
      lp.body.appendChild(ui.searchField(find));
      lp.body.appendChild(list);
      ctx.show(lp);
      fill();
    }

    function get(fresh, asked) {
      MONEY.load(function (err, r) {
        if (!p.el.parentNode && !m) return; // left while it was on its way
        if (!r) {
          ui.clear(p.body);
          p.body.appendChild(ui.empty('wifiOff', 'No exchange rates yet', err.message + ' Once they have come, they work without Wi‑Fi too.', { icon: 'refresh', label: 'Try again', onclick: function () { ui.clear(p.body); ui.soon(p.body, 'coins', 'Getting the rates…'); get(true); } }));
          p.refreshPager();
          KOS.screen.changed();
          return;
        }
        rates = r;
        if (m) m.paint(); else { ui.clear(p.body); build(); }
        KOS.screen.changed();
        if (asked) ui.toast(err ? err.message : 'These are the newest rates');
      }, fresh);
    }
    // new ones that came by themselves, and Wi-Fi back while this waits for some
    function came(r) { rates = r; if (m) m.paint(); else build(); }
    function online(st) { if (st && st.online && !rates) { ui.clear(p.body); get(true); } }
    KOS.events.on('newRates', came);
    KOS.events.on('system', online);
    p.onClose = function () { KOS.events.off('newRates', came); KOS.events.off('system', online); save(); };
    rates = MONEY.now();
    ctx.show(p);
    if (rates) build(); else ui.soon(p.body, 'coins', 'Getting the rates…');
    get(false);
  }

  KOS.convert = { KINDS: KINDS, units: units, money: money, named: named, signed: signed };
})(window.KOS);

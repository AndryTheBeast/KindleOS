/*
 * Calculator — four faces of one calculator, in a segment under the title:
 *   Basic, Scientific (with a 2nd key), Graph (up to four functions, pan, zoom,
 *   trace, points, table, area) and Solve (equations with their steps).
 *
 * Storage (kv calculator/…): face 'basic'|'sci'|'graph'|'solve'; angle
 * 'deg'|'rad'|'grad'; format 'norm'|'sci'|'eng'; frac (results as fractions);
 * group (thousands apart, on by default); mem (the memory); history [{expr,
 * result, kind?}] (newest first, max 50; full: a
 * rounded result with all its digits; kind 'solve' for equations, with their
 * title, 'graph' with its fns); sums {id: {line: text}} (Everyday sums); graph {fns, win}; solve {eq}. Older versions'
 * sci and deg are read once.
 *
 * All the maths is KOS.maths (ui/js/maths.js: one parser, never eval), all the
 * drawing KOS.graph. Key presses only rewrite the display's two text nodes;
 * the keypad is built once per face. A function or an equation is typed on the
 * same keypad, in the same place, with x where ± is.
 *
 * What is typed is two halves: expr, before the cursor, where every key works,
 * and tail, after it. The cursor is drawn only while there is a tail.
 *
 * Two converters with their own icons in the title bar are KOS.convert (units,
 * money).
 *
 * Opened with params: {expr, angle} a sum, {convert: a kind, or true, from, to, n}, {money: true, from, to, n}, {solve} an equation, {plot: {fns, win}}
 * a graph (with area: [a, b] the area under its first function).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, M = KOS.maths, G = KOS.graph;
  var MAX_HISTORY = 50;

  function injectCss() {
    if (document.getElementById('clc-css')) return;
    var css =
      '.clc-faces { padding: 0.6rem 1.1rem; }' +
      '.clc-faces + .calc-display { padding-top: 0.2rem; position: relative; }' +
      // the cursor's two keys, in the room left of the number
      '.clc-move { position: absolute; left: 0.6rem; bottom: 0.6rem; white-space: nowrap; }' +
      '.clc-move .btn-ic { display: inline-block; vertical-align: top; width: 2.6rem; height: 2.4rem; min-height: 0; padding: 0; margin: 0; }' +
      'body.a-big .clc-move .btn-ic { width: 2.6rem; height: 2.4rem; min-height: 0; }' +
      '.clc-tight .clc-move { bottom: 0.3rem; }' +
      '.clc-mem { position: absolute; left: 1.2rem; top: 0.2rem; font-size: 0.8rem; line-height: 1.4rem; font-weight: bold; }' +
      '.clc-tight .clc-mem { top: 0; line-height: 1.1rem; }' +
      '.cd-gp { display: inline-block; width: 0.18em; }' +
      '.cd-car { display: inline-block; width: 3px; height: 1.05em; margin: 0 1px; vertical-align: -0.18em; background: #000; }' +
      'body.t-ink .cd-car { background: #fff; }' +
      // Everyday sums: a line is its name and its number side by side, so that
      // the answer stays above the keyboard
      '.clv-line { display: table; table-layout: fixed; width: 100%; border-bottom: 1px solid #999; }' +
      '.clv-line > * { display: table-cell; vertical-align: middle; }' +
      '.clv-line > span { font-weight: bold; }' +
      '.clv-line > div { width: 45%; }' +
      '.clv-line .input { text-align: right; border: 0; font-size: 1.15rem; font-weight: bold; height: 2.6rem; line-height: 1.5rem; padding: 0.55rem 0; }' +
      // the hint is ours: the Kindle writes its own at the left of a field
      // whose numbers stand at the right, and no style moves it
      '.clv-hold { position: relative; }' +
      '.clv-hint { position: absolute; left: 0; right: 0; top: 0; height: 2.6rem; line-height: 1.5rem; padding: 0.55rem 0; text-align: right; font-size: 1.15rem; font-weight: bold; color: #767676; pointer-events: none; }' +
      '.clv-line.words, .clv-line.words > * { display: block; width: auto; }' +
      '.clv-line.words > span { padding-top: 0.6rem; font-size: 0.8rem; }' +
      '.clv-line.words .input { text-align: left; height: auto; line-height: normal; }' +
      '.clv-main { margin-top: 1.1rem; }' +
      '.clv-main b { display: block; font-size: 2rem; line-height: 2.6rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.clc-pad.keyed { padding: 0.2rem 0.4rem 0; }' +
      '.clc-compact .keys td { height: 3.3rem; font-size: 1.15rem; }' +
      '.clc-compact .calc-display .cd-val, .clc-tight .calc-display .cd-val { height: 2.4rem; line-height: 2.4rem; }' +
      // little room (big text, large tap targets): a shorter display
      '.clc-tight .clc-faces { padding: 0.6rem 1.1rem 0.2rem; }' +
      '.clc-tight .calc-display { padding: 0 1.2rem 0.3rem; }' +
      '.clc-tight .calc-display .cd-expr { font-size: 0.8rem; height: 1.1rem; line-height: 1.1rem; }' +
      'body.a-big .clc-faces .seg > button { padding-top: 0.55rem; padding-bottom: 0.55rem; }' +
      'body.a-big.f-serif .clc-faces .seg > button { padding-top: 0.5rem; padding-bottom: 0.6rem; }' +
      '.clc-tight .keys { border-spacing: 0.3rem; }' +
      '.clc-tight.clc-compact .keys td { padding: 0; line-height: 1; }' +
      '.clc-tight .keys.clc-sci { margin-bottom: -0.3rem; }' +
      '.keys.clc-sci { margin-bottom: -0.5rem; }' +
      '.keys.clc-sci td { height: 2.8rem; font-size: 1rem; border-color: #777; }' +
      '.keys.clc-sci td.on { background: #000; color: #fff; }' +
      'body.t-ink .keys.clc-sci td { border-color: #777; }' +
      'body.t-ink .keys.clc-sci td.on { background: #fff; color: #000; }' +
      // Graph
      '.clg-fig { position: relative; overflow: hidden; }' +
      '.clg-line { position: absolute; width: 2px; background: #000; }' +
      '.clg-dot { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -6px; border: 2px solid #fff; border-radius: 50%; background: #000; }' +
      '.clg-info { display: table; table-layout: fixed; width: 100%; padding: 0 1.1rem; }' +
      '.clg-info > * { display: table-cell; vertical-align: middle; text-align: center; }' +
      '.clg-info .clg-step { width: 2.9rem; }' +
      '.clg-say { font-size: 0.9rem; font-weight: bold; line-height: 1.3rem; height: 2.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.clg-say small { display: block; font-size: 0.8rem; font-weight: normal; color: #444; overflow: hidden; text-overflow: ellipsis; }' +
      '.clg-btns { padding: 0.6rem 1.1rem; }' +
      '.clg-btns .cols > div > .btn.small { width: 100%; padding-left: 0; padding-right: 0; }' +
      'body.big-text .clg-btns .cols > div > .btn.small { font-size: 0.75rem; }' +
      '.clg-btns .btn .ic { margin: 0; }' +
      '.clg-fns { padding: 0 1.1rem; }' +
      '.clg-fns > * { padding-bottom: 0.6rem; }' +
      '.clg-fns .cols > div > .btn.small { width: 100%; overflow: hidden; text-overflow: ellipsis; padding-left: 0.4rem; padding-right: 0.4rem; }' +
      '.clg-table { width: 100%; border-collapse: collapse; table-layout: fixed; }' +
      '.clg-table td, .clg-table th { padding: 0.45rem 0.3rem; text-align: right; border-bottom: 1px dotted #777; font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.clg-table th { border-bottom: 2px solid #000; }' +
      // Solve
      '.cls-page { padding: 0.5rem 1.1rem 1.1rem; }' +
      '.cls-eq { font-size: 1.15rem; font-weight: bold; white-space: pre-wrap; word-wrap: break-word; }' +
      '.cls-ans { font-size: 1.4rem; font-weight: bold; line-height: 1.9rem; word-wrap: break-word; }' +
      '.cls-steps { margin: 0; padding: 0 0 0 1.6rem; }' +
      'body.f-mono .cls-steps { padding-left: 2rem; }' +
      '.cls-steps li { margin-bottom: 0.5rem; word-wrap: break-word; }' +
      'body.t-ink .clg-line { background: #fff; }' +
      'body.t-ink .clg-dot { background: #fff; border-color: #000; }' +
      'body.t-ink .clg-say small { color: #bbb; }' +
      'body.t-ink .clg-table th { border-color: #fff; }';
    var s = document.createElement('style');
    s.id = 'clc-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function calculate(expr, angle) { return M.fmt(M.value(expr, { angle: angle })); }

  // Text → html with the thousands apart (12 345.5). The gaps are empty
  // elements, so the text itself stays 12345.5. from, to: only that piece of
  // it; at: where the cursor stands.
  function spaced(s, on, from, to, at) {
    var gap = {}, out = '', m, re = /(\d+)(\.\d*)?(E[+−\-]?\d+)?/g;
    while (on && (m = re.exec(s))) if (s.charAt(m.index - 1) !== '.') for (var k = m[1].length - 3; k > 0; k -= 3) gap[m.index + k] = true;
    if (to === undefined) { from = 0; to = s.length; }
    for (var i = from; i < to; i++) out += (at === i ? '<i class="cd-car"></i>' : '') + (gap[i] && i > from ? '<i class="cd-gp"></i>' : '') + U.esc(s.charAt(i));
    return out;
  }

  // ------------------------------------------------------------ keypad layout

  var STD = [
    [['C', 'fn'], ['±', 'fn'], ['%', 'fn'], ['÷', 'op']],
    [['7'], ['8'], ['9'], ['×', 'op']],
    [['4'], ['5'], ['6'], ['−', 'op']],
    [['1'], ['2'], ['3'], ['+', 'op']],
    [['0'], ['.'], ['⌫', 'fn'], ['=', 'op']]
  ];
  // [key, what it is after 2nd]
  var SCI = [
    [['2nd'], ['DEG'], ['sin', 'sin⁻¹'], ['cos', 'cos⁻¹'], ['tan', 'tan⁻¹'], ['ln', 'eˣ'], ['log', '10ˣ']],
    [['√', '∛'], ['x²', 'x³'], ['xʸ', 'x⁻¹'], ['x!', 'log₂'], ['|x|', 'sinh'], ['nCr', 'cosh'], ['mod', 'tanh']],
    [['('], [')'], ['π', 'M+'], ['e', 'MR'], ['EE', 'MC'], ['Ans', 'nPr'], ['a/b']]
  ];
  // what a function key types
  var TYPES = { sin: 'sin(', cos: 'cos(', tan: 'tan(', ln: 'ln(', log: 'log(', 'sin⁻¹': 'sin⁻¹(', 'cos⁻¹': 'cos⁻¹(', 'tan⁻¹': 'tan⁻¹(', '√': '√(', '∛': '∛(',
    'log₂': 'log2(', '|x|': 'abs(', sinh: 'sinh(', cosh: 'cosh(', tanh: 'tanh(', 'eˣ': 'e^(', '10ˣ': '10^(' };
  var POST = { 'x²': '²', 'x³': '³', 'x!': '!', 'x⁻¹': '^(−1)', '%': '%' };
  var OPS = '+−×÷^';
  var TRAIL_NUM = /(\d+\.?\d*|\.\d+)(E[+−\-]?\d+)?$/;
  // the last thing typed, whole: "sin⁻¹(", " nCr ", "^(−1)"
  var LAST = /(?:(?:sinh|cosh|tanh|sin⁻¹|cos⁻¹|tan⁻¹|sin|cos|tan|ln|log2|log|abs|√|∛|10\^|e\^)\(|\^\(−1\)| (?:nCr|nPr|mod) |; |[\s\S])$/;

  var CONSTANTS = [
    ['Speed of light', 'c', '299792458', 'm/s'], ['Gravity on Earth', 'g', '9.80665', 'm/s²'], ['Gravitational constant', 'G', '6.6743E−11', 'N·m²/kg²'],
    ['Planck constant', 'h', '6.62607015E−34', 'J·s'], ['Elementary charge', 'e', '1.602176634E−19', 'C'], ['Boltzmann constant', 'k', '1.380649E−23', 'J/K'],
    ['Avogadro constant', 'Nₐ', '6.02214076E23', '1/mol'], ['Gas constant', 'R', '8.314462618', 'J/(mol·K)'], ['Electron mass', 'mₑ', '9.1093837E−31', 'kg'],
    ['Proton mass', 'mₚ', '1.67262192E−27', 'kg'], ['Vacuum permittivity', 'ε₀', '8.8541878E−12', 'F/m'], ['Stefan–Boltzmann constant', 'σ', '5.670374419E−8', 'W/(m²·K⁴)'],
    ['Standard atmosphere', 'atm', '101325', 'Pa'], ['Astronomical unit', 'au', '149597870700', 'm'], ['Light year', 'ly', '9.4607304725808E15', 'm'], ['Golden ratio', 'φ', '1.61803398875', '']
  ];

  // One tap to see each: [name, what it is, functions, x from, x to] or
  // [name, what it is, equation]
  var EXAMPLES = [
    ['Algebra', [
      ['Parabola and line', 'Where a curve and a line meet', ['x^2 - 2x - 3', 'x + 1']],
      ['Cubic', 'Three crossings, a hill and a valley', ['x^3 - 3x']],
      ['Hyperbola', '1/x never touches its axes', ['1/x'], -6, 6],
      ['Quadratic equation', 'Solved with its steps', 'x^2 - 5x + 6 = 0'],
      ['Two unknowns', 'Two equations solved together', '2x + 3y = 12; x - y = 1']]],
    ['Trigonometry', [
      ['Sine and cosine', 'The same wave, a quarter turn apart', ['sin(x)', 'cos(x)']],
      ['Tangent', 'A gap at every odd quarter turn', ['tan(x)']],
      ['Beats', 'Two close notes together', ['sin(10x) + sin(11x)'], 0, 13],
      ['A square wave in the making', 'Three sines added up', ['sin(x) + sin(3x)/3 + sin(5x)/5']],
      ['Fading ripple', 'sin(x)/x', ['sin(x)/x'], -20, 20]]],
    ['Growth', [
      ['Exponential and logarithm', 'Mirror images in y = x', ['e^x', 'ln(x)', 'x'], -4, 4],
      ['Doubling', 'When does it pass 1000?', '2^x = 1000'],
      ['Growth with a limit', 'The logistic curve', ['1/(1 + e^(-x))'], -7, 7],
      ['Compound interest', '1000 at 5%, over the years', ['1000*1.05^x'], 0, 40]]],
    ['Physics and chance', [
      ['A ball thrown up', 'Height against seconds, at 20 m/s', ['20x - 4.9x^2'], 0, 4.2],
      ['Swing dying down', 'A damped oscillation', ['e^(-x/5)*cos(2x)', 'e^(-x/5)', '-e^(-x/5)'], 0, 15],
      ['Bell curve', 'The normal distribution', ['e^(-x^2/2)/√(2π)'], -4, 4],
      ['Speed and its change', 'x² and its derivative 2x', ['x^2', '2x'], -4, 4]]]
  ];

  // ------------------------------------------------------------ a number, other ways

  function sciText(v, eng) {
    if (!v) return '0';
    var e = Math.floor(Math.log(Math.abs(v)) / Math.LN10 + 1e-12);
    if (eng) e = Math.floor(e / 3) * 3;
    var m = v / Math.pow(10, e);
    if (!eng && Math.abs(parseFloat(m.toPrecision(10))) >= 10) { m /= 10; e++; }
    return M.fmt(m, 10) + 'E' + (e < 0 ? '−' + -e : e);
  }
  function factors(n) {
    var o = [], m = n;
    for (var d = 2; d * d <= m; d += d === 2 ? 1 : 2) { for (var k = 0; m % d === 0; k++) m /= d; if (k) o.push(d + (k > 1 ? '^' + k : '')); }
    if (m > 1) o.push(String(m));
    return o;
  }
  function otherWays(r, expr) {
    var v = M.value(r), rows = [], f = M.fraction(expr || r), a = Math.abs(v), int = v === Math.floor(v) && a < 9e15, s = v < 0 ? '−' : '';
    if (f && f[1] > 1) {
      rows.push(['Fraction', M.fractionText(f)]);
      if (Math.abs(f[0]) > f[1]) { var w = Math.floor(Math.abs(f[0]) / f[1]); rows.push(['Mixed number', s + w + ' ' + (Math.abs(f[0]) - w * f[1]) + '/' + f[1]]); }
    }
    rows.push(['Percent', M.fmt(v * 100) + '%'], ['Scientific', sciText(v)], ['Engineering', sciText(v, true)]);
    if (int && a <= 4294967295) rows.push(['Hexadecimal', s + a.toString(16).toUpperCase()], ['Octal', s + a.toString(8)], ['Binary', s + a.toString(2)]);
    if (int && a > 1 && a <= 1e12) { var fs = factors(a); rows.push(['Prime factors', fs.length === 1 && fs[0].indexOf('^') < 0 ? 'It is a prime' : fs.join(' × ')]); }
    if (!int && a < 1e6) { var t = Math.round(a * 3600 * 100) / 100, dg = Math.floor(t / 3600), mi = Math.floor((t - dg * 3600) / 60); rows.push(['Degrees or hours', s + dg + '° ' + mi + '′ ' + M.fmt(t - dg * 3600 - mi * 60, 4) + '″']); }
    return rows;
  }

  // ------------------------------------------------------------ app

  KOS.apps.register({
    id: 'calculator', name: 'Calculator', icon: 'calculator', category: 'tools',
    description: 'Sums, science, graphs and equations with their steps',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv, params = ctx.params || {};
      var history = db.peek('history', []);
      var face = db.peek('face', '') || (db.peek('sci', false) ? 'sci' : 'basic');
      var angle = db.peek('angle', '') || (db.peek('deg', true) === false ? 'rad' : 'deg');
      var group = db.peek('group', true) !== false, format = db.peek('format', 'norm'), frac = !!db.peek('frac', false), mem = db.peek('mem', null);
      var graph = db.peek('graph', null) || { fns: [], win: null };
      var eq = (db.peek('solve', null) || {}).eq || '';
      var expr = '';          // what is being typed (display characters), up to the cursor
      var tail = '';          // and after it: '' while typing at the end
      var view = null;        // the piece of it on the display {from, to, pre}
      var justEval = false;   // expr holds a result from '='
      var lastLine = '';      // "12×3 =" shown after '='
      var lastExpr = '';      // the sum behind the result (its exact fraction)
      var failed = '';        // why '=' couldn't: said until the next key
      var second = false;     // the 2nd key is down
      // typing a function or an equation: {kind: 'fn'|'eq', i, was} where was
      // is the sum left on the display
      var editing = null;
      var pic = null, trace = null, area = null, marksOn = true;

      var p = ui.page({ title: 'Calculator', short: 'Calc', padded: false }); // (beside its icons in Mono at 140%)
      var facesEl = h('div', { cls: 'clc-faces' });
      var exprEl = h('div', { cls: 'cd-expr' });
      var valEl = h('div', { cls: 'cd-val', text: '0' });
      var memEl = h('div', { cls: 'clc-mem', text: 'M', 'aria-label': 'The memory holds a number' });
      var leftBtn = h('button', { cls: 'btn-ic', html: KOS.icon('back'), 'aria-label': 'Cursor left', onclick: function () { moveCursor(-1); } });
      var rightBtn = h('button', { cls: 'btn-ic', html: KOS.icon('forward'), 'aria-label': 'Cursor right', onclick: function () { moveCursor(1); } });
      var display = h('div', { cls: 'calc-display' }, [exprEl, valEl, memEl, h('div', { cls: 'clc-move' }, [leftBtn, rightBtn])]);
      valEl.addEventListener('click', function (e) { cursorAt(e.clientX); }, false);
      var pad = h('div', { cls: 'clc-pad' }); // the keypad, the graph or the solution
      p.body.appendChild(facesEl);
      p.body.appendChild(display);
      p.body.appendChild(pad);
      function typing() { return face === 'basic' || face === 'sci' || !!editing; }
      function wideKeys() { return face !== 'basic'; }

      // The keypad always fits the screen: with big text or large tap targets
      // the rows get shorter (never below 2.4rem at 100% text, about 46px on
      // this panel), then the display gets compact, and a key label that's too
      // wide gets a smaller font. Runs whenever the page re-measures.
      var measure = p.refreshPager;
      function fitKeys() {
        var tds = pad.getElementsByTagName('td'), sc = p.scroller, i, n;
        if (!sc.clientHeight || !tds.length) return;
        U.removeClass(p.el, 'clc-tight');
        pad.style.paddingTop = '';
        // (page by page, the mark where the last page of the empty graph ended
        // counted as something to make room for: flat keys, with a gap below)
        if (p.pager.plain) p.pager.plain();
        for (i = 0; i < tds.length; i++) { tds[i].style.height = ''; tds[i].style.fontSize = ''; }
        var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        var floor = Math.round(2.4 * rem / (KOS.settings.get('textScale', 1) || 1));
        var rows = pad.getElementsByTagName('tr').length;
        // how far the keypad runs past the page: the scroll height, and the
        // last key's own bottom (on the Kindle the scientific keypad's
        // negative margin hid a cut-off 0 from the scroll height)
        function excess() {
          var over = sc.scrollHeight - sc.clientHeight;
          if (tds.length) over = Math.max(over, Math.ceil(tds[tds.length - 1].getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom));
          return over;
        }
        // again while it still runs over and the rows still get shorter: a
        // cell's height may not include its padding (the Kindle's WebKit)
        function shrink() {
          for (var k = 0; k < 4; k++) {
            var ex = excess();
            if (ex <= 0) return true;
            var cut = Math.ceil(ex / rows), was = tds.length ? tds[0].offsetHeight : 0;
            for (var j = 0; j < tds.length; j++) tds[j].style.height = Math.max(floor, (parseFloat(tds[j].style.height) || tds[j].offsetHeight) - cut) + 'px';
            if (tds.length && tds[0].offsetHeight >= was) break; // at the floor
          }
          return excess() <= 0;
        }
        if (!shrink()) {
          // from the full height again: the shorter display gave room back
          U.addClass(p.el, 'clc-tight');
          for (i = 0; i < tds.length; i++) tds[i].style.height = '';
          // eight rows at the largest text and targets: every key on the
          // screen comes before the size
          if (!shrink() && wideKeys()) {
            // all rows the same height, whatever that is
            var hh = Math.floor((tds[tds.length - 1].getBoundingClientRect().bottom - tds[0].getBoundingClientRect().top) / rows), ex = 1;
            for (n = 0; n < 6 && ex > 0; n++) {
              ex = excess();
              if (n && ex <= 0) break;
              hh -= n ? Math.ceil(ex / rows) : Math.ceil(ex / rows + 0.3 * rem);
              for (i = 0; i < tds.length; i++) tds[i].style.height = hh + 'px';
            }
          }
        }
        // the same room above the first row and below the last: what is over
        // goes to the rows, and the odd pixels half above, half below
        for (n = 0; n < 5; n++) {
          var above = tds[0].getBoundingClientRect().top - display.getBoundingClientRect().bottom, below = sc.getBoundingClientRect().bottom - tds[tds.length - 1].getBoundingClientRect().bottom;
          var spare = below - above, each = Math.abs(spare) < rows ? 0 : Math.floor(spare / rows);
          if (Math.abs(spare) <= 1) break;
          if (each) { for (i = 0; i < tds.length; i++) tds[i].style.height = Math.max(16, (parseFloat(tds[i].style.height) || parseFloat(getComputedStyle(tds[i]).height) || tds[i].offsetHeight) + each) + 'px'; continue; }
          pad.style.paddingTop = Math.max(0, (parseFloat(getComputedStyle(pad).paddingTop) || 0) + Math.round(spare / 2)) + 'px';
        }
        // a label keeps some room inside its key's border (DEG filled its key
        // edge to edge at 140%, 2026-12-21): its text's own width, from a
        // range. One key's label smaller than the rest looks broken: all the
        // keys of its table (the scientific ones, or the number pad) go down
        var room = Math.round(0.25 * rem), tables = pad.getElementsByTagName('table');
        for (var ti = 0; ti < tables.length; ti++) {
          var keys = tables[ti].getElementsByTagName('td'), small = false;
          for (i = 0; i < keys.length && !small; i++) small = labelWidth(keys[i]) > keys[i].clientWidth - 2 * room;
          if (small) for (i = 0; i < keys.length; i++) keys[i].style.fontSize = '0.75em';
        }
        centreKeys();
      }
      // last of all: every label in the middle of its key, by its ink
      function centreKeys() { ui.inkCentreKeys(pad.querySelectorAll('td > span')); }
      function labelWidth(td) {
        if (td.scrollWidth > td.clientWidth) return td.scrollWidth;
        if (!document.createRange) return 0;
        var r = document.createRange();
        r.selectNodeContents(td);
        var b = r.getBoundingClientRect && r.getBoundingClientRect();
        return b ? b.width : 0;
      }
      p.refreshPager = function () {
        if (typing()) { fitKeys(); paint(); } else if (face === 'graph') layoutGraph();
        measure();
      };

      // ---------------------------------------------------------- display

      // A result on the display is rounded to 12 digits, but goes on whole:
      // 1÷3 = and then ×3 is 1, not 0.999999999999. By its digits, what each
      // recent result really is: a fraction, or the number with every digit.
      var whole = {};
      function noteWhole(text, v, from) {
        var key = String(text).replace(/^−/, ''), a = Math.abs(v), f;
        if (M.value(key) === a) return null;
        f = from ? M.fraction(from) : null;
        whole[key] = f && f[1] > 1 ? '(' + Math.abs(f[0]) + '÷' + f[1] + ')' : '(' + String(a).toUpperCase() + ')';
        return whole[key];
      }
      function noteHistory() { U.each(history, function (it) { if (it.full) whole[it.result.replace(/^−/, '')] = it.full; }); }
      noteHistory();
      function precise(s) { return s.replace(/\d+\.?\d*(?:E[+−\-]?\d+)?/g, function (n) { return whole.hasOwnProperty(n) ? whole[n] : n; }); }

      function setHtml(el, s) { if (el._html !== s) { el._html = s; el.innerHTML = s; } }
      function show(el, on) { var v = on ? 'visible' : 'hidden'; if (el.style.visibility !== v) el.style.visibility = v; }
      function full() { return expr + tail; }
      // a finished number, as the user wants numbers shown
      function shown(r, from) {
        if (frac) { var f = M.fraction(precise(from || r)); if (f && f[1] > 1 && f[1] < 1e6) return M.fractionText(f); }
        return format === 'norm' ? r : sciText(M.value(r), format === 'eng');
      }

      function paint() {
        // Big line: the expression (shrinks, then shows its tail when long).
        // Steps follow the type scale: display 3rem, then h1 2rem, h2 1.4rem, title 1.15rem.
        // (the smaller steps wherever the display's line is the short one)
        var all = full(), s = justEval && !editing ? shown(expr, lastExpr) : all || '0', n = s.length, steps = wideKeys() || /clc-tight/.test(p.el.className) ? [2, 1.4, 1.15] : [3, 2, 1.4];
        var size = (n <= 9 ? steps[0] : n <= 13 ? steps[1] : steps[2]) + 'rem';
        if (valEl.style.fontSize !== size) valEl.style.fontSize = size;
        // a long one: the piece round the cursor, as much as fits beside its keys
        var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, wide = display.clientWidth / rem;
        var most = wide ? Math.max(8, Math.min(22, Math.floor((wide - 8.2) / (parseFloat(size) * 0.6)))) : 22, from = 0, to = n, cut = -1;
        if (n > most) {
          // (never starting inside a function's name)
          to = tail && !justEval ? Math.min(n, Math.max(expr.length + 4, most - 1)) : n;
          from = Math.max(0, to - (to < n ? most - 2 : most - 1));
          if (!justEval && /[a-z√∛⁻¹]/.test(all)) U.each(stops(all).reverse(), function (i) { if (i >= from && i < to) cut = i; });
          if (cut >= 0) from = cut;
        }
        view = { from: from, to: to, pre: from ? 1 : 0 };
        setHtml(valEl, (from ? '…' : '') + spaced(s, group, from, to, tail && !justEval ? expr.length : -1) + (to < n ? '…' : ''));
        show(leftBtn, !!expr);
        show(rightBtn, !!tail);
        show(memEl, mem !== null && !editing);
        // Small line: the finished sum after '=', else a live result preview.
        var small = '';
        if (failed) small = failed;
        else if (editing) small = editLine();
        else if (justEval) small = lastLine;
        else if (all && /[+−×÷^%²³(√a-zπ!]/.test(all) && !/[+−×÷^(]$/.test(all)) {
          try { small = '= ' + shown(calculate(precise(all), angle), all); } catch (e) { small = ''; }
        }
        setHtml(exprEl, spaced(small, group));
      }
      function editLine() {
        if (!full()) return editing.kind === 'fn' ? 'y = … with an x in it' : 'An equation with an x in it';
        if (editing.kind === 'eq') return 'Equation';
        try { return 'y = ' + M.show(M.parse(full())); } catch (e) { return 'y ='; }
      }

      // ---------------------------------------------------------- the cursor

      // where it may stand: between keys, never inside "sin("
      function stops(s) {
        var o = [s.length];
        while (s) { s = s.replace(LAST, ''); o.unshift(s.length); }
        return o;
      }
      function putCursor(i) {
        var s = full();
        expr = s.slice(0, i); tail = s.slice(i);
        failed = '';
        paint();
      }
      // a finished sum comes back to be changed
      function reopen() {
        if (!justEval) return false;
        expr = lastExpr || expr; tail = ''; justEval = false; failed = '';
        paint();
        return true;
      }
      function moveCursor(by) {
        if (reopen()) return;
        var l = stops(full()), to = expr.length;
        U.each(by < 0 ? l : l.slice().reverse(), function (i) { if (by < 0 ? i < expr.length : i > expr.length) to = i; });
        putCursor(to);
      }
      // a tap on the number: the gap nearest the finger
      function cursorAt(x) {
        if (reopen() || !full() || !document.createRange) return;
        var edges = [], node = valEl.firstChild, r = document.createRange(), best = null, d = 1e9;
        for (; node; node = node.nextSibling) {
          if (node.nodeType !== 3) continue;
          for (var i = 0; i < node.length; i++) { r.setStart(node, i); r.setEnd(node, i + 1); var b = r.getBoundingClientRect(); edges.push([b.left, b.right]); }
        }
        U.each(stops(full()), function (i) {
          if (i < view.from || i > view.to) return;
          var k = i - view.from + view.pre, at = edges[k] && (i < view.to || view.to < full().length) ? edges[k][0] : edges[k - 1] ? edges[k - 1][1] : null;
          if (at !== null && Math.abs(at - x) < d) { d = Math.abs(at - x); best = i; }
        });
        if (best !== null) putCursor(best);
      }

      function last() { return expr.charAt(expr.length - 1); }
      function endsValue() { return /[0-9.πexyz)%²³!]$/.test(expr); }
      function openParens(s) {
        var o = 0;
        for (var i = 0; i < s.length; i++) { var c = s.charAt(i); if (c === '(') o++; else if (c === ')') o--; }
        return o;
      }
      // Starting fresh after a result, unless we continue from it.
      function fresh() { if (justEval) { expr = ''; tail = ''; justEval = false; } }
      function continueFromResult() { justEval = false; }

      // ---------------------------------------------------------- keys

      // a whole number put in: Ans, the memory, a constant
      function putNumber(r) {
        fresh();
        if (endsValue()) expr += '×'; // 5 Ans is a product, not 5 and more digits
        expr += r.charAt(0) === '−' ? '(' + r + ')' : r;
        if (/^[0-9.πexyz(√∛a-z]/.test(tail)) expr += '×';
      }
      function lastAnswer() { for (var i = 0; i < history.length; i++) if (!history[i].kind) return history[i].result; return null; }

      function press(k) {
        failed = '';
        if (second && k !== '2nd') setSecond(false);
        if (/^[0-9]$/.test(k)) { fresh(); expr += k; return paint(); }
        if (TYPES[k]) {
          // After '=', apply the function to the result.
          if (justEval) { expr = TYPES[k] + expr + ')'; justEval = false; }
          else expr += (k === '10ˣ' && endsValue() ? '×' : '') + TYPES[k];
          return paint();
        }
        if (POST[k]) {
          continueFromResult();
          if (endsValue()) expr += POST[k];
          return paint();
        }
        switch (k) {
          case '.': {
            fresh();
            var m = TRAIL_NUM.exec(expr);
            if (m && (m[0].indexOf('.') > -1 || m[2] || /^\d*\./.test(tail))) break;
            expr += m ? '.' : '0.';
            break;
          }
          case '+': case '−': case '×': case '÷': case 'xʸ':
            operator(k === 'xʸ' ? '^' : k);
            break;
          case 'nCr': case 'nPr': case 'mod':
            continueFromResult();
            if (endsValue()) expr += ' ' + k + ' ';
            break;
          case 'EE':
            continueFromResult();
            var tn = TRAIL_NUM.exec(expr);
            if (tn && !tn[2]) expr += 'E';
            break;
          case '(':
            fresh(); expr += '(';
            break;
          case ')':
            if (openParens(expr) > 0 && openParens(full()) > 0 && endsValue()) expr += ')';
            break;
          case 'π': case 'e': case 'x': case 'y': case 'z':
            fresh(); expr += k;
            break;
          case ';':
            if (endsValue()) expr += '; ';
            break;
          case 'Ans': {
            var ans = lastAnswer();
            if (ans === null) { ui.toast('No previous result'); break; }
            putNumber(ans);
            break;
          }
          case 'M+': memoryAdd(); break;
          case 'MR':
            if (mem === null) { ui.toast('The memory is empty'); break; }
            noteWhole(M.fmt(mem), mem);
            putNumber(M.fmt(mem));
            break;
          case 'MC': mem = null; db.put('mem', null); ui.toast('Memory cleared'); break;
          case 'a/b':
            frac = !frac;
            db.put('frac', frac);
            markKeys();
            break;
          case '±': negate(); break;
          case 'C': expr = ''; tail = ''; justEval = false; lastLine = ''; break;
          case '⌫':
            if (justEval) { expr = ''; justEval = false; }
            else expr = expr.replace(LAST, '');
            break;
          case '=':
            if (editing) { if (editing.kind === 'eq' && endsValue() && !/=[^;]*$/.test(expr) && !/^[^;]*=/.test(tail)) expr += '='; } else equals();
            break;
          case 'Plot': case 'Solve': finishEditing(); return;
          case '2nd': setSecond(!second); return;
          case 'DEG': case 'RAD': case 'GRAD':
            angle = angle === 'deg' ? 'rad' : angle === 'rad' ? 'grad' : 'deg';
            db.put('angle', angle);
            markKeys();
            centreKeys();
            break;
        }
        paint();
      }

      function memoryAdd() {
        var v;
        try { v = M.value(precise(full() || '0'), { angle: angle }); } catch (e) { failed = e.message; return; }
        mem = (mem || 0) + v;
        db.put('mem', mem);
        ui.toast('Memory: ' + M.fmt(mem));
      }

      function operator(o) {
        continueFromResult();
        // one before another in the middle of a sum: it takes its place
        if (expr && /^[+×÷^]/.test(tail)) tail = tail.slice(1);
        var c = last();
        if (o === '−' && (c === ' ' || c === '=')) { expr += o; return; }
        if (!expr || c === '(' || c === ' ' || c === '=') { if (o === '−') expr += o; return; }
        if (OPS.indexOf(c) > -1) {
          // "5×" then "−" → negative operand; otherwise replace the operator(s).
          if (o === '−' && c !== '−' && c !== '+') { expr += o; return; }
          var operand = expr.replace(/[+−×÷^]+$/, '');
          // a leading "−" (or one after "(") has no operand before it: keep it
          if (!operand || /[( =]$/.test(operand)) return;
          expr = operand;
        }
        expr += o;
      }

      // ± flips the sign of the number being typed.
      function negate() {
        continueFromResult();
        var m = TRAIL_NUM.exec(expr);
        if (!m) { if (!expr) expr = '−'; return; }
        var idx = expr.length - m[0].length, before = expr.charAt(idx - 1);
        var unaryCtx = function (j) { return j < 0 || '+−×÷^( '.indexOf(expr.charAt(j)) > -1; };
        if (before === '−' && unaryCtx(idx - 2)) expr = expr.slice(0, idx - 1) + expr.slice(idx);
        else if (before === '−') expr = expr.slice(0, idx - 1) + '+' + expr.slice(idx);
        else if (before === '+') expr = expr.slice(0, idx - 1) + '−' + expr.slice(idx);
        else if (unaryCtx(idx - 1)) expr = expr.slice(0, idx) + '−' + expr.slice(idx);
      }

      function closed(s) {
        s = s.replace(/[+−×÷^]+$/, '');
        for (var o = openParens(s); o > 0; o--) s += ')';
        return s;
      }
      function remember(it) {
        var top = history[0];
        // the same again is not two; a graph being built up is one
        if (top && ((top.expr === it.expr && top.result === it.result) || (it.kind === 'graph' && top.kind === 'graph'))) history.shift();
        history.unshift(it);
        if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
        db.put('history', history);
      }
      function equals() {
        if (justEval) {
          // = again repeats the last step: 5 + 3 = 8, = 11, = 14
          var again = /([0-9.)%!²³πe])([+−×÷]−?(?:\d+\.?\d*|\.\d+)(?:E[−+]?\d+)?%?)$/.exec(lastExpr);
          if (!again) return;
          expr += again[2];
          justEval = false;
        }
        if (!full()) return;
        var sum = closed(full()), r, v;
        try { v = M.value(precise(sum), { angle: angle }); r = M.fmt(v); } catch (e) {
          failed = e.message; // paint() says so
          return;
        }
        var it = { expr: sum, result: r }, more = noteWhole(r, v, precise(sum));
        if (more) it.full = more;
        remember(it);
        lastLine = sum + ' =';
        lastExpr = sum;
        expr = r; tail = '';
        justEval = true;
      }

      // ---------------------------------------------------------- keypad (built once per face)

      var sciKeys = []; // [td, key, 2nd]
      function label(k) { return k === 'DEG' ? angle.toUpperCase() : k; }
      function keyTable(rows, cls, sciRows) {
        var t = h('table', { cls: cls }), tb = h('tbody');
        U.each(rows, function (r) {
          var tr = h('tr');
          U.each(r, function (k) {
            var td = h('td', { cls: sciRows ? '' : k[1] || '', 'aria-label': label(k[0]) }, ui.powers(h('span'), label(k[0])));
            if (sciRows) sciKeys.push([td, k[0], k[1]]);
            ui.tap(td, function () { press(sciRows && second && k[1] ? k[1] : k[0]); });
            tr.appendChild(td);
          });
          tb.appendChild(tr);
        });
        t.appendChild(tb);
        return t;
      }
      // the labels and the black keys that depend on what is on
      function markKeys() {
        U.each(sciKeys, function (k) {
          var says = label(second && k[2] ? k[2] : k[1]);
          if (k[0].firstChild.getAttribute('data-t') !== says) { ui.powers(k[0].firstChild, says); k[0].setAttribute('aria-label', says); }
          var on = (k[1] === '2nd' && second) || (k[1] === 'a/b' && frac);
          if (k[0].className !== (on ? 'on' : '')) k[0].className = on ? 'on' : '';
        });
      }
      function setSecond(on) { second = on; markKeys(); centreKeys(); }

      function swapped(rows, map) {
        return rows.map(function (r) { return r.map(function (k) { return map[k[0]] || k; }); });
      }
      function buildKeys() {
        sciKeys = [];
        second = false;
        var std = STD, sci = SCI;
        if (editing && editing.kind === 'fn') { std = swapped(STD, { '±': ['x', 'fn'], '=': ['Plot', 'op'] }); sci = swapped(SCI, { DEG: ['x⁻¹'], 'a/b': ['x³'] }); }
        if (editing && editing.kind === 'eq') { std = swapped(STD, { '±': ['x', 'fn'], '%': ['=', 'fn'], '=': ['Solve', 'op'] }); sci = swapped(SCI, { DEG: ['y'], Ans: ['z'], 'a/b': [';'] }); }
        if (wideKeys()) pad.appendChild(keyTable(sci, 'keys clc-sci', true));
        pad.appendChild(keyTable(std, 'keys'));
        markKeys();
      }

      // ---------------------------------------------------------- faces

      var facesShown = '';
      function build() {
        ui.clear(pad);
        pic = null;
        if (facesShown !== face) {
          facesShown = face;
          ui.clear(facesEl).appendChild(ui.seg([
            { value: 'basic', label: 'Basic' }, { value: 'sci', label: 'Scientific' }, { value: 'graph', label: 'Graph' }, { value: 'solve', label: 'Solve' }
          ], face, function (v) { facesShown = v; go(v); }));
        }
        p.el.className = 'page' + (typing() && wideKeys() ? ' clc-compact' : '');
        display.style.display = typing() ? '' : 'none';
        pad.className = 'clc-pad' + (typing() ? ' keyed' : '');
        if (typing()) buildKeys();
        else if (face === 'graph') buildGraph();
        else buildSolve();
        var acts = [];
        if (editing && editing.back) acts.push({ icon: 'close', label: 'Cancel', onclick: function () { stopEditing(); build(); KOS.screen.changed(1); } });
        else if (face === 'graph' || face === 'solve') acts.push({ icon: 'book', label: 'Examples', onclick: showExamples });
        else if (!editing) acts.push({ icon: 'receipt', label: 'Everyday sums', onclick: showSums });
        if (!editing) {
          // The three that open a page of their own stand together, then History
          // beside the ⋯ (the user, 24 Dec 2026). Where they don't all fit,
          // History is the first to go into the ⋯: Units and Currency stay.
          if (typing()) acts.push({ icon: 'ruler', label: 'Units', onclick: function () { convert('units'); } }, { icon: 'coins', label: 'Currency', onclick: function () { convert('money'); } });
          acts.push({ icon: 'list', label: 'History', yields: true, onclick: showHistory });
          if (face !== 'graph' || graph.fns.length) acts.push({ icon: 'more', label: 'More', onclick: showMore }); } // (with nothing plotted it had only the Examples)
        p.setActions(acts);
        paint();
        p.refreshPager();
      }
      function go(v) {
        stopEditing();
        face = v;
        db.put('face', face);
        if (face === 'solve' && !eq) edit('eq');
        else build();
        KOS.screen.changed(1);
      }
      // the same keypad types a function or an equation
      function edit(kind, i) {
        var text = kind === 'eq' ? eq : graph.fns[i] || '';
        editing = { kind: kind, i: i, was: editing ? editing.was : [full(), justEval, lastLine], back: kind === 'eq' ? !!eq : true };
        expr = text.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−'); tail = '';
        justEval = false; failed = '';
        build();
      }
      function stopEditing() {
        if (!editing) return;
        expr = editing.was[0]; tail = ''; justEval = editing.was[1]; lastLine = editing.was[2];
        editing = null; failed = '';
      }
      function finishEditing() {
        var text = closed(full()), e0 = editing;
        try {
          if (e0.kind === 'fn') {
            M.drawable(text, true);
            if (!graph.fns.length) graph.win = null; // the first one: find its place
            graph.fns[e0.i] = text;
            area = null; trace = null;
          } else {
            M.solve(text);
            eq = text;
          }
        } catch (e) { failed = e.message; return paint(); }
        stopEditing();
        if (e0.kind === 'fn') { if (!graph.win) graph.win = G.fit(graph.fns); saveGraph(); keepGraph(); } else solved();
        build();
        KOS.screen.changed(1);
      }
      function solved() {
        db.put('solve', { eq: eq });
        var r = M.solve(eq);
        remember({ expr: eq, result: r.answer, kind: 'solve', title: r.title.replace(/\n/g, ', ') });
      }

      // ---------------------------------------------------------- graph

      function saveGraph() { db.put('graph', { fns: graph.fns, win: graph.win }); }
      function keepGraph() {
        remember({ expr: graph.fns.join(', '), result: 'y = ' + graph.fns.map(function (s) { return M.show(M.parse(s)); }).join(', '), kind: 'graph', fns: graph.fns.slice() });
      }
      function plot(spec) {
        graph = { fns: spec.fns.slice(0, 4), win: spec.win || G.fit(spec.fns.slice(0, 4), spec.x0 === undefined ? null : spec) };
        area = null; trace = null;
        saveGraph();
        keepGraph();
      }
      var fig = null, sayEl = null, points = null;

      function buildGraph() {
        if (!graph.fns.length) {
          var el = ui.empty('graph', 'Nothing plotted yet', 'Type a function of x, such as sin(x)÷x, or start from an example.', { icon: 'plus', label: 'Add a function', onclick: function () { edit('fn', 0); KOS.screen.changed(1); } });
          pad.appendChild(el);
          return;
        }
        if (!graph.win) graph.win = G.fit(graph.fns);
        fig = h('div', { cls: 'clg-fig', 'data-nogesture': '1' });
        pad.appendChild(fig);
        watch(fig);
        sayEl = alike('what the graph says', h('div', { cls: 'clg-say' }));
        ui.tap(sayEl, function () { if (trace) askX(); });
        function step(icon, name, by) { return h('div', { cls: 'clg-step' }, h('button', { cls: 'btn-ic', html: KOS.icon(icon), 'aria-label': name, onclick: function () { stepTrace(by); } })); }
        pad.appendChild(h('div', { cls: 'clg-info' }, [step('back', 'Trace left', -1), sayEl, step('forward', 'Trace right', 1)]));
        function b(o, fn) { return h('div', {}, h('button', { cls: 'btn small' + (o.on ? ' primary' : ''), html: o.icon ? KOS.icon(o.icon) : U.esc(o.text), 'aria-label': o.label || null, onclick: fn })); }
        pad.appendChild(h('div', { cls: 'clg-btns' }, h('div', { cls: 'cols' }, [
          b({ icon: 'minus', label: 'Zoom out' }, function () { zoom(2); }),
          b({ icon: 'plus', label: 'Zoom in' }, function () { zoom(0.5); }),
          b({ text: 'Fit' }, function () { graph.win = G.fit(graph.fns); moved(); }),
          b({ text: 'Points' }, showPoints),
          b({ text: 'Table' }, showTable)
        ])));
        var fnsEl = h('div', { cls: 'clg-fns' }), cells = graph.fns.map(function (s, i) {
          return h('div', {}, alike('a function of the graph', h('button', { cls: 'btn small', html: G.sample(i) + U.esc(M.show(M.parse(s))), onclick: function () { functionMenu(i); } })));
        });
        if (cells.length < 4) cells.push(h('div', {}, h('button', { cls: 'btn small', html: KOS.icon('plus') + 'Function', onclick: function () { edit('fn', graph.fns.length); KOS.screen.changed(1); } })));
        for (var i = 0; i < cells.length; i += 2) {
          if (i + 1 === cells.length) cells.push(h('div'));
          fnsEl.appendChild(h('div', { cls: 'cols' }, [cells[i], cells[i + 1]]));
        }
        pad.appendChild(fnsEl);
      }
      // the drawing takes the height the rest leaves
      function layoutGraph() {
        if (!fig || !graph.fns.length || !p.scroller.clientHeight) return;
        var sc = p.scroller, rest = facesEl.offsetHeight, k = pad.children;
        for (var i = 0; i < k.length; i++) if (k[i] !== fig) rest += k[i].offsetHeight;
        var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
        var w = sc.clientWidth, hh = Math.max(Math.round(rem * 9), sc.clientHeight - rest - Math.round(rem * 0.4));
        var sig = [w, hh, rem].join();
        if (pic && pic.sig === sig) return;
        fig.style.height = hh + 'px';
        drawGraph(w, hh, rem);
        pic.sig = sig;
      }
      function drawGraph(w, hh, rem) {
        points = G.points(graph.fns, graph.win);
        pic = G.draw({ fns: graph.fns, win: graph.win, marks: marksOn ? G.marksOf(points) : [], area: area, gutter: 1.1 }, w, hh, rem);
        fig.innerHTML = pic.html;
        pic.w = w; pic.h = hh; pic.rem = rem;
        placeTrace();
        say();
      }
      // one redraw for one gesture
      function moved() {
        saveGraph();
        if (trace && (trace.x < graph.win.x0 || trace.x > graph.win.x1)) trace = null;
        var sig = pic.sig;
        drawGraph(pic.w, pic.h, pic.rem);
        pic.sig = sig;
        KOS.screen.changed();
      }
      function zoom(by) {
        var w = graph.win, cx = trace ? trace.x : (w.x0 + w.x1) / 2, cy = trace && isFinite(trace.y) ? trace.y : (w.y0 + w.y1) / 2;
        var sx = (w.x1 - w.x0) * by, sy = (w.y1 - w.y0) * by;
        if (sx < 1e-6 || sx > 1e7) return ui.toast(by < 1 ? 'That is as close as it goes' : 'That is as far as it goes');
        // what is in the middle, or the traced point, stays where it is
        graph.win = { x0: cx - (cx - w.x0) * by, x1: cx + (w.x1 - cx) * by, y0: cy - (cy - w.y0) * by, y1: cy + (w.y1 - cy) * by };
        if (sy > 1e12) return;
        moved();
      }
      function watch(el) {
        var from = null, dragged = 0;
        function start(x, y) { from = [x, y]; }
        function end(x, y) {
          if (!from) return;
          var dx = x - from[0], dy = y - from[1];
          from = null;
          if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
          dragged = Date.now();
          var w = graph.win, mx = dx / pic.scale.x, my = dy / pic.scale.y;
          graph.win = { x0: w.x0 - mx, x1: w.x1 - mx, y0: w.y0 + my, y1: w.y1 + my };
          moved();
        }
        el.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY); else from = null; }, false);
        el.addEventListener('touchmove', function (e) { e.preventDefault(); }, false);
        el.addEventListener('touchend', function (e) { var t = e.changedTouches[0]; if (t) end(t.clientX, t.clientY); }, false);
        el.addEventListener('touchcancel', function () { from = null; }, false);
        function lifted(e) { document.removeEventListener('mouseup', lifted, true); end(e.clientX, e.clientY); } // off the graph too
        el.addEventListener('mousedown', function (e) { start(e.clientX, e.clientY); document.addEventListener('mouseup', lifted, true); }, false);
        el.addEventListener('click', function (e) {
          if (Date.now() - dragged < 500) return; // the click a drag ends with
          var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
          if (x < pic.box.l - 6 || x > pic.box.r + 6) return;
          traceAt(x, y);
        }, false);
      }
      // the curve nearest the finger, and its marked point if one is close
      function traceAt(px, py) {
        var x = pic.atX(Math.max(pic.box.l, Math.min(pic.box.r, px))), best = 0, d = 1e9, near = null, nd = 18;
        U.each(pic.fs, function (f, i) { var y = f(x), dy = isFinite(y) ? Math.abs(pic.Y(y) - py) : 1e8; if (dy < d) { d = dy; best = i; } });
        U.each(points, function (q) {
          var dd = Math.sqrt(Math.pow(pic.X(q.x) - px, 2) + Math.pow(pic.Y(q.y) - py, 2));
          if (dd < nd) { nd = dd; near = q; }
        });
        if (near) trace = { of: near.of, x: near.x, y: near.y, name: near.name };
        else { x = niceX(x); trace = { of: best, x: x, y: pic.fs[best](x) }; }
        placeTrace();
        say();
      }
      function niceX(x) { var s = Math.pow(10, Math.ceil(Math.log(1 / pic.scale.x) / Math.LN10)); return parseFloat((Math.round(x / s) * s).toPrecision(12)); }
      function stepTrace(by) {
        var s = Math.pow(10, Math.ceil(Math.log(4 / pic.scale.x) / Math.LN10 - 1e-9)), w = graph.win;
        if (!trace) trace = { of: 0, x: niceX((w.x0 + w.x1) / 2) };
        else trace = { of: trace.of, x: parseFloat(((by > 0 ? Math.floor(trace.x / s + 1e-9) + 1 : Math.ceil(trace.x / s - 1e-9) - 1) * s).toPrecision(12)) };
        trace.x = Math.max(w.x0, Math.min(w.x1, trace.x));
        trace.y = pic.fs[trace.of](trace.x);
        U.each(points, function (q) { if (q.of === trace.of && Math.abs(q.x - trace.x) < s * 1e-6) trace.name = q.name; });
        placeTrace();
        say();
      }
      function placeTrace() {
        var old = fig.querySelectorAll('.clg-line, .clg-dot');
        for (var i = old.length - 1; i >= 0; i--) fig.removeChild(old[i]);
        if (!trace) return;
        var x = Math.round(pic.X(trace.x)), y = pic.Y(trace.y);
        fig.appendChild(h('div', { cls: 'clg-line', style: 'left:' + x + 'px;top:' + pic.box.t + 'px;height:' + (pic.box.b - pic.box.t) + 'px' }));
        if (isFinite(y) && y >= pic.box.t - 1 && y <= pic.box.b + 1) fig.appendChild(h('div', { cls: 'clg-dot', style: 'left:' + x + 'px;top:' + Math.round(y) + 'px' }));
      }
      function say() {
        var big, sub;
        if (trace) {
          big = 'x = ' + M.fmt(trace.x, 6) + ',  y = ' + (isFinite(trace.y) ? M.fmt(M.tidy(trace.y), 6) : 'nothing here');
          sub = (trace.name ? trace.name + ' · ' : '') + 'y = ' + M.show(M.parse(graph.fns[trace.of]));
        } else if (area) {
          big = 'Area ' + area.text;
          sub = 'from x = ' + M.fmt(area.a, 6) + ' to ' + M.fmt(area.b, 6) + ', below 0 counts as minus';
        } else { big = 'Tap a curve to read it'; sub = 'Drag to move the graph'; }
        if (trace && !trace.name) sub += ' · tap here to type x';
        sayEl.innerHTML = U.esc(big) + '<small>' + U.esc(sub) + '</small>';
      }

      function functionMenu(i) {
        var s = graph.fns[i], items = [
          { icon: 'edit', label: 'Edit', onclick: function () { edit('fn', i); KOS.screen.changed(1); } },
          graph.fns.length < 4 && { icon: 'plus', label: 'Plot its derivative too', onclick: function () {
            try { graph.fns.push(M.show(M.derivative(M.parse(s)))); } catch (e) { return ui.toast(e.message); }
            changedFns();
          } },
          { icon: 'calculator', label: 'Solve it for 0', onclick: function () { eq = s + '=0'; solved(); go('solve'); } },
          { icon: 'contrast', label: 'Area under it…', onclick: function () { askArea(i); } },
          { icon: 'trash', label: 'Remove', onclick: function () {
            graph.fns.splice(i, 1);
            changedFns();
          } }];
        ui.menu('y = ' + M.show(M.parse(s)), items);
      }
      function changedFns() { area = null; trace = null; if (!graph.fns.length) graph.win = null; saveGraph(); build(); }
      function askArea(i) {
        ui.prompt('Area from x = … to …', { placeholder: '0 to 3', value: area ? M.fmt(area.a) + ' to ' + M.fmt(area.b) : '', ok: 'Show', check: function (v) { return G.range(v || '') ? '' : 'Write it like 0 to 3'; } }, function (v) {
          var r = G.range(v);
          if (!setArea(i, r[0], r[1])) return ui.toast('That area has no number');
          moved();
        });
      }
      function setArea(i, a, b) {
        var sum = M.integral(M.fn(M.parse(graph.fns[i])), a, b);
        if (!isFinite(sum)) return false;
        area = { of: i, a: a, b: b, text: M.fmt(M.tidy(sum), 8) };
        trace = null;
        return true;
      }
      function num(v) { try { return M.value(String(v || '').replace(/,/g, '.')); } catch (e) { return null; } }
      // the value at an x that is typed, moved into view if it is outside
      function askX() {
        ui.prompt('The value at x = …', { placeholder: '2.5', type: 'tel', ok: 'Show', check: function (v) { return num(v) === null ? (v ? 'That isn’t a number' : 'Type a number') : ''; } }, function (v) {
          var x = num(v);
          var w = graph.win, of = trace ? trace.of : 0, half = (w.x1 - w.x0) / 2;
          if (x < w.x0 || x > w.x1) { graph.win = G.fit(graph.fns, { x0: x - half, x1: x + half }); trace = null; moved(); }
          trace = { of: of, x: x, y: pic.fs[of](x) };
          placeTrace();
          say();
        });
      }
      function askWindow() {
        var w = graph.win;
        ui.prompt('Show x from … to …', { placeholder: '−10 to 10', value: M.fmt(w.x0, 4) + ' to ' + M.fmt(w.x1, 4), ok: 'Show', check: function (v) { return G.range(v || '') ? '' : 'Write it like −10 to 10'; } }, function (v) {
          var r = G.range(v);
          graph.win = G.fit(graph.fns, { x0: r[0], x1: r[1] });
          moved();
        });
      }
      // rows made by one loop, all doing the same: the self-test tries one of a kind
      function alike(kind, el) { el.setAttribute('data-kind', kind); return el; }
      function paged(el, list) {
        // The sheet can't scroll, so the list gets its own pager.
        var box = h('div', { style: 'position:relative;height:22rem;max-height:' + Math.round(p.el.clientHeight * 0.6) + 'px;overflow:hidden' });
        box.appendChild(list);
        el.appendChild(box);
        // whole rows only, and the values clear of the pager's bar
        if (list.scrollHeight > box.clientHeight && box.clientHeight) {
          var row = list.firstChild.offsetHeight;
          list.style.paddingRight = '0.9rem';
          box.style.height = Math.max(1, Math.floor(box.clientHeight / row)) * row + 'px';
        } else if (box.clientHeight) box.style.height = 'auto';
        ui.pager(box);
      }
      function showPoints() {
        if (!points.length) return ui.toast('No special points in this window');
        ui.sheet('Points', function (el, close) {
          var list = h('div', { cls: 'list' });
          U.each(points, function (q) {
            var name = M.show(M.parse(graph.fns[q.of]));
            list.appendChild(alike('a point of the graph', ui.row({ title: q.name, sub: 'y = ' + name + (q.and !== undefined ? ' and y = ' + M.show(M.parse(graph.fns[q.and])) : ''), end: q.text, onclick: function () {
              close();
              trace = { of: q.of, x: q.x, y: q.y, name: q.name };
              placeTrace(); say();
            } })));
          });
          paged(el, list);
          el.appendChild(h('div', { cls: 'list' }, ui.row({ title: 'Mark them on the graph', end: ui.switchEl(marksOn, function (on) { marksOn = on; moved(); }) })));
        });
      }
      function showTable() {
        var w = graph.win, raw = (w.x1 - w.x0) / 10, pw = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / pw, step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * pw;
        var first = trace ? Math.floor(trace.x / step) - 3 : Math.ceil(w.x0 / step - 1e-9);
        ui.sheet('Table', function (el) {
          var box = h('div');
          function fill() {
            var t = h('table', { cls: 'clg-table' }), tb = h('tbody'), head = h('tr', {}, h('th', { text: 'x' }));
            U.each(graph.fns, function (s, i) { head.appendChild(h('th', { html: G.sample(i) + (graph.fns.length < 3 ? U.esc(M.show(M.parse(s))) : '') })); });
            tb.appendChild(head);
            for (var r = 0; r < 8; r++) {
              var x = parseFloat(((first + r) * step).toPrecision(12)), tr = h('tr', {}, h('td', { cls: 'bold', text: M.fmt(x, 6) }));
              U.each(pic.fs, function (f) { var y = f(x); tr.appendChild(h('td', { text: isFinite(y) ? M.fmt(M.tidy(y), graph.fns.length > 2 ? 4 : 6) : '–' })); });
              tb.appendChild(tr);
            }
            t.appendChild(tb);
            ui.clear(box).appendChild(t);
          }
          fill();
          el.appendChild(box);
          function b(text, fn) { return h('button', { cls: 'btn', text: text, onclick: function () { fn(); fill(); } }); }
          el.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:1.1rem' }, [b('Lower', function () { first -= 8; }), b('Finer', function () { first = first * 10; step = step / 10; }), b('Higher', function () { first += 8; })]));
        });
      }

      // ---------------------------------------------------------- solve

      function buildSolve() {
        var r;
        try { r = M.solve(eq); } catch (e) { eq = ''; return edit('eq'); }
        var el = h('div', { cls: 'cls-page' }), card = h('div', { cls: 'card' });
        card.appendChild(h('div', { cls: 'cls-eq mid mid-b', text: r.title }));
        el.appendChild(card);
        el.appendChild(h('div', { cls: 'caps section-title', text: r.roots.length > 1 && !r.system ? 'Answers' : 'Answer' }));
        el.appendChild(h('div', { cls: 'cls-ans', text: r.answer }));
        var about = r.roots.filter(function (o) { return o.about; }).map(function (o) { return o.about; });
        if (about.length) el.appendChild(h('div', { cls: 'small muted', text: about.join(' or ') }));
        if (r.note) el.appendChild(h('div', { cls: 'small muted', text: r.note }));
        el.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:0.6rem' }, [
          h('button', { cls: 'btn', html: KOS.icon('edit') + 'Edit', onclick: function () { edit('eq'); KOS.screen.changed(1); } }),
          h('button', { cls: 'btn primary', html: KOS.icon('plus') + 'New', onclick: function () { var was = eq; eq = ''; edit('eq'); editing.back = true; eq = was; build(); KOS.screen.changed(1); } })
        ]));
        if (r.steps.length) {
          el.appendChild(h('div', { cls: 'caps section-title', text: 'How' }));
          var ol = h('ol', { cls: 'cls-steps' });
          U.each(r.steps, function (s) { ol.appendChild(h('li', { text: s })); });
          el.appendChild(ol);
        }
        if (r.fns.length) {
          el.appendChild(h('div', { cls: 'caps section-title', text: 'On the graph' }));
          var html = G.block(r.fns.join('\n') + G.around(r));
          if (html) el.appendChild(h('div', { html: html }));
        }
        pad.appendChild(el);
      }
      // ---------------------------------------------------------- sheets

      function showExamples() {
        var ep = ui.page({ title: 'Examples' });
        U.each(EXAMPLES, function (g) {
          ep.body.appendChild(h('div', { cls: 'caps section-title', text: g[0] }));
          var l = h('div', { cls: 'list boxed' });
          U.each(g[1], function (x) {
            var isEq = typeof x[2] === 'string';
            l.appendChild(alike('an example', ui.row({ icon: isEq ? 'calculator' : 'graph', title: x[0], sub: x[1], chevron: true, onclick: function () {
              stopEditing();
              if (isEq) { eq = x[2]; solved(); face = 'solve'; } else { plot({ fns: x[2], x0: x[3], x1: x[4] }); face = 'graph'; }
              db.put('face', face);
              ctx.back();
              build();
            } })));
          });
          ep.body.appendChild(l);
        });
        ctx.show(ep);
      }

      function showMore() {
        var items = [];
        if (face === 'graph') {
          items.push(
            { icon: 'search', label: 'The value at x = …', onclick: askX },
            { icon: 'sliders', label: 'Choose the window…', onclick: askWindow },
            { icon: 'contrast', label: 'Area under the curve…', onclick: function () { askArea(trace ? trace.of : 0); } },
            { icon: 'notes', label: 'Keep it in a note', onclick: function () {
              var w = graph.win;
              keepNote('Graph of y = ' + M.show(M.parse(graph.fns[0])), '```graph\n' + graph.fns.join('\n') + '\nx: ' + M.fmt(w.x0, 6) + ' to ' + M.fmt(w.x1, 6) + '\ny: ' + M.fmt(w.y0, 6) + ' to ' + M.fmt(w.y1, 6) + '\n```');
            } },
            { icon: 'trash', label: 'Clear the graph', onclick: function () { graph = { fns: [], win: null }; changedFns(); } });
        } else if (face === 'solve') items.push({ icon: 'edit', label: 'Edit the equation', onclick: function () { edit('eq'); } }, { icon: 'notes', label: 'Keep it in a note', onclick: function () { var r = M.solve(eq); keepNote(r.title.replace(/\n/g, ', '), G.solution(r)); } }, { icon: 'book', label: 'Examples', onclick: showExamples });
        else {
          items.push({ icon: 'info', label: 'This number, other ways', onclick: showWays }, { icon: 'globe', label: 'Constants', onclick: showConstants });
          items.push({ icon: 'sliders', label: 'How numbers are shown', onclick: function () {
            ui.menu('How numbers are shown', [['norm', 'Normal (12500)'], ['sci', 'Scientific (1.25E4)'], ['eng', 'Engineering (12.5E3)']].map(function (o) {
              return { icon: format === o[0] ? 'check' : null, label: o[1], onclick: function () { format = o[0]; db.put('format', format); paint(); } };
            }).concat({ icon: group ? 'check' : null, label: 'Thousands apart', onclick: function () { group = !group; db.put('group', group); paint(); } }));
          } });
        }
        ui.menu('Calculator', items);
      }
      function keepNote(title, body) {
        var n = { id: U.uid(), title: title.slice(0, 60), body: body, pinned: false, tags: [], created: Date.now(), updated: Date.now() };
        KOS.kv('notes').get('items', function (err, l) {
          if (err) return ui.toast('Notes can’t be reached');
          KOS.kv('notes').put('items', [n].concat(l || []), function (e2) { ui.toast(e2 ? 'Couldn’t save the note' : 'Kept in Notes'); });
        }, []);
      }

      // ---------------------------------------------------------- Everyday sums

      // an answer from another page goes on in the Calculator
      function goOn(n, title) {
        var r = M.fmt(n);
        stopEditing();
        if (!/^(basic|sci)$/.test(face)) go('basic');
        noteWhole(r, n);
        expr = r; tail = ''; justEval = true; lastExpr = r; lastLine = title; failed = '';
        build();
      }
      // units and money, starting with the number on the display
      function convert(what, o) {
        o = o || {};
        var n = o.n;
        if (n === undefined && typing()) { try { n = justEval ? expr : full() ? M.fmt(M.value(precise(closed(full())), { angle: angle })) : ''; } catch (e) { n = ''; } }
        KOS.convert[what](ctx, { n: n === '0' ? '' : n, kind: o.convert, from: o.from, to: o.to,
          spaced: function (s) { return spaced(s, group); },
          use: function (r, v, title) { ctx.back(); goOn(v, title); } });
      }
      function showSums() {
        var sp = ui.page({ title: 'Everyday sums' }), l = h('div', { cls: 'list' });
        U.each(KOS.sums.list, function (it) {
          l.appendChild(ui.row({ icon: it.icon, title: it.title, sub: it.sub, wrap: true, chevron: true, onclick: function () { showSum(it); } }));
        });
        sp.body.appendChild(l);
        ctx.show(sp);
      }
      function showSum(it) {
        var sp = ui.page({ title: it.title }), kept = db.peek('sums', {}) || {}, typed = {}, inputs = [], out = h('div');
        function keep() { kept = db.peek('sums', {}) || {}; kept[it.id] = typed; db.put('sums', kept); }
        var later = U.debounce(keep, 600);
        U.each(it.lines, function (l, i) {
          typed[l[0]] = kept[it.id] && kept[it.id][l[0]] !== undefined ? kept[it.id][l[0]] : l[3] || '';
          var inp = ui.input(typed[l[0]], it.text ? l[2] : '', it.text && it.id === 'units' ? 'text' : 'tel');
          var hint = it.text ? null : h('div', { cls: 'clv-hint', 'aria-hidden': 'true', text: l[2] || '' });
          function hinted() { if (hint) hint.style.display = inp.value ? 'none' : ''; }
          hinted();
          inp.setAttribute('aria-label', l[1]);
          inp.addEventListener('input', function () { typed[l[0]] = inp.value; hinted(); fill(); later(); }, false);
          inp.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else inp.blur(); } }, false);
          // the first tap puts the cursor after the number, wherever it lands
          var first = false;
          inp.addEventListener('focus', function () { first = true; }, false);
          inp.addEventListener('click', function () { if (first) try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {} first = false; }, false);
          inputs.push(inp);
          sp.body.appendChild(h('label', { cls: 'clv-line' + (it.text ? ' words' : '') }, [h('span', null, ui.mid(l[1], true)), h('div', {}, hint ? h('div', { cls: 'clv-hold' }, [inp, hint]) : inp)]));
        });
        // an answer goes on into the Calculator
        function use(a) {
          return function () {
            keep();
            ctx.back(); ctx.back();
            goOn(a.n, it.title);
          };
        }
        var was = '';
        function fill() {
          var r = KOS.sums.work(it, typed), sig = JSON.stringify(r);
          if (sig === was) return; // no redraw for a key that changes nothing
          was = sig;
          ui.clear(out);
          if (!r.answers) { out.appendChild(h('div', { cls: 'muted', style: 'padding:1.1rem 0', text: r.wrong || 'The answer appears here as you type.' })); return sp.refreshPager(); }
          var main = h('div', { cls: 'card tap clv-main' }, [h('div', { cls: 'caps', text: r.answers[0].label }), h('b', { html: spaced(r.answers[0].text, group) })]), l = h('div', { cls: 'list' });
          ui.tap(main, use(r.answers[0]));
          out.appendChild(main);
          U.each(r.answers.slice(1), function (a) {
            var row = h('div', { cls: 'row tap' }, [h('div', { cls: 'r-main' }, h('div', { cls: 'r-title wrap', text: a.label })), h('div', { cls: 'r-end' }, h('span', { cls: 'mid', html: spaced(a.text, group) }))]);
            alike('a line of the answer', row);
            ui.tap(row, use(a));
            l.appendChild(row);
          });
          out.appendChild(l);
          out.appendChild(h('div', { cls: 'small muted', style: 'padding-top:0.6rem', text: 'Tap an answer to go on with it in the Calculator.' }));
          sp.refreshPager();
        }
        sp.body.appendChild(out);
        sp.onClose = keep;
        fill();
        ctx.show(sp);
      }

      function showWays() {
        var r;
        try { r = justEval ? expr : calculate(precise(closed(full()) || '0'), angle); } catch (e) { return ui.toast(e.message); }
        ui.sheet(r, function (el) {
          var list = h('div', { cls: 'list' });
          U.each(otherWays(r, precise(justEval ? lastExpr : closed(full()))), function (w) { list.appendChild(ui.row({ title: w[1], sub: w[0], titleWrap: true })); });
          paged(el, list);
        });
      }
      function showConstants() {
        ui.sheet('Constants', function (el, close) {
          var list = h('div', { cls: 'list' });
          U.each(CONSTANTS, function (c) {
            list.appendChild(alike('a constant', ui.row({ title: c[0], sub: c[1] + ' = ' + c[2] + (c[3] ? ' ' + c[3] : ''), onclick: function () { close(); failed = ''; putNumber(c[2]); paint(); } })));
          });
          paged(el, list);
        });
      }

      // powers as powers: x^2 → x²
      function neat(s) { return String(s).replace(/\^(\d+)(?![.\d])/g, function (m, d) { return d.replace(/\d/g, function (c) { return '⁰¹²³⁴⁵⁶⁷⁸⁹'.charAt(+c); }); }); }
      function showHistory() {
        if (!history.length) return ui.toast('No calculations yet');
        ui.sheet('History', function (el, close) {
          var list = h('div', { cls: 'list' });
          U.each(history, function (it) {
            var row = ui.row({ title: it.result, sub: it.kind === 'graph' ? 'Graph' : it.kind ? it.title || neat(it.expr) : neat(it.expr) + ' =', onclick: function () {
              close();
              if (it.kind === 'graph') { plot({ fns: it.fns }); return go('graph'); }
              if (it.kind === 'solve') { eq = it.expr; db.put('solve', { eq: eq }); if (face === 'solve') { stopEditing(); build(); } else go('solve'); return; }
              if (!/^(basic|sci)$/.test(face)) go('basic');
              expr = it.result; tail = ''; justEval = true; lastLine = it.expr + ' ='; lastExpr = it.expr;
              paint();
            } });
            alike('a result in the history', row);
            if (!it.kind) row.querySelector('.r-title').innerHTML = spaced(it.result, group);
            list.appendChild(row);
          });
          paged(el, list);
          el.appendChild(h('button', { cls: 'btn small', style: 'margin-top:0.8rem', html: KOS.icon('trash') + 'Clear history', onclick: function () {
            close();
            ui.confirm('Clear history?', 'Removes all ' + history.length + ' saved calculations.', 'Clear', function () {
              history = [];
              db.put('history', history);
            }, true);
          } }));
        });
      }

      // ---------------------------------------------------------- hardware / simulator keyboard

      var CHAR_KEYS = { '+': '+', '-': '−', '*': '×', 'x': '×', '/': '÷', '=': '=', '.': '.', ',': '.', '%': '%', '(': '(', ')': ')', '^': 'xʸ', '!': 'x!' };
      function idle() { return !typing() || ui.hasOverlay() || !p.el.offsetHeight; }
      function onKeyPress(e) {
        if (idle()) return;
        var ch = String.fromCharCode(e.charCode || e.keyCode || 0);
        if (/^[0-9]$/.test(ch)) press(ch);
        else if (editing && /^[xyz;]$/.test(ch)) press(ch);
        else if (editing && /^[a-z]$/.test(ch)) { failed = ''; expr += ch; paint(); }
        else if (CHAR_KEYS[ch]) press(CHAR_KEYS[ch]);
        else return;
        e.preventDefault();
      }
      function onKeyDown(e) {
        if (idle()) return;
        if (e.keyCode === 13) { press(editing ? (editing.kind === 'fn' ? 'Plot' : 'Solve') : '='); e.preventDefault(); }
        else if (e.keyCode === 8) { press('⌫'); e.preventDefault(); }
        else if (e.keyCode === 37 || e.keyCode === 39) { if (full()) moveCursor(e.keyCode === 37 ? -1 : 1); e.preventDefault(); }
      }
      document.addEventListener('keypress', onKeyPress, false);
      document.addEventListener('keydown', onKeyDown, false);
      p.onClose = function () {
        document.removeEventListener('keypress', onKeyPress, false);
        document.removeEventListener('keydown', onKeyDown, false);
      };

      // ---------------------------------------------------------- start

      if (params.expr) {
        var trig = false;
        try { trig = M.hasTrig(M.parse(params.expr)); } catch (e) { /* half a sum: the page says what is missing */ }
        face = trig || face === 'sci' ? 'sci' : 'basic';
        if (params.angle) angle = params.angle;
        expr = params.expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
        equals();
      } else if (params.solve) { eq = params.solve; face = 'solve'; } else if (params.plot) { plot(params.plot); face = 'graph'; if (params.area) { graph.win = G.fit(graph.fns, { x0: Math.min(0, params.area[0]) - 0.2 * Math.abs(params.area[1] - params.area[0]), x1: Math.max(0, params.area[1]) + 0.2 * Math.abs(params.area[1] - params.area[0]) }); setArea(0, params.area[0], params.area[1]); } }
      if (face === 'solve' && !eq) edit('eq'); else build();
      ctx.show(p);
      if (params.solve) solved();
      if (params.convert) convert('units', params); else if (params.money) convert('money', params);
      db.get('history', function (err, v) { if (v && v.length !== undefined && !params.expr && !params.solve) { history = v; noteHistory(); } }, []);
    }
  });
})(window.KOS);

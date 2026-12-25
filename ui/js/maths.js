/*
 * KindleOS maths: one parser for everything that calculates (the Calculator,
 * Find, the assistants' chats). Never eval: a text becomes a small tree, and
 * the tree is evaluated, differentiated, solved or drawn.
 *
 *   KOS.maths.parse('x^2 - 3x + 2')      → a tree (throws Error with a message)
 *   KOS.maths.value(text, {angle})       → a number (throws)
 *   KOS.maths.fn(tree)                   → function (x) → y (radians; NaN where undefined)
 *   KOS.maths.fraction(text)             → [n, d] when it is exactly rational, or null
 *   KOS.maths.derivative(tree)           → a tree
 *   KOS.maths.show(tree)                 → text ("x² − 3x + 2")
 *   KOS.maths.solve('x^2 = 4')           → {answer, steps, roots, fns, note}
 *   KOS.maths.integral(f, a, b), KOS.maths.features(fns, x0, x1)
 *   KOS.maths.ask('solve 2x + 3 = 11')   → what a sentence asks for, or null
 *
 * A tree node: {t:'num', v, q}, {t:'var', v}, {t:'neg', a}, {t:'op', v, a, b}
 * (+ - * / ^ mod nCr nPr), {t:'fn', v, a}, {t:'post', v, a} (% !).
 */
(function (KOS) {
  'use strict';

  function trim(s) { return String(s === undefined || s === null ? '' : s).replace(/^\s+|\s+$/g, ''); }

  // ------------------------------------------------------------ reading

  // the longest names first: "sinh" before "sin"
  var FN_NAMES = ['asinh', 'acosh', 'atanh', 'arcsin', 'arccos', 'arctan', 'floor', 'round', 'sinh', 'cosh', 'tanh',
    'asin', 'acos', 'atan', 'sqrt', 'cbrt', 'log2', 'ceil', 'sin', 'cos', 'tan', 'exp', 'log', 'abs', 'ln', 'lg'];
  var SAME = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', lg: 'log' };
  var WORD_OPS = ['mod', 'ncr', 'npr'];
  var SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  var MAX_LEN = 400, MAX_DEPTH = 60;

  function tokens(src) {
    var s = String(src), out = [], i = 0, m;
    if (s.length > MAX_LEN) throw new Error('Too long');
    s = s.replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/\*\*/g, '^').replace(/\u00a0/g, ' ')
      .replace(/⁻¹/g, '⁻').replace(/[[{]/g, '(').replace(/[\]}]/g, ')');
    while (i < s.length) {
      var c = s.charAt(i), rest = s.slice(i), low = rest.toLowerCase(), hit = null, k;
      if (/\s/.test(c)) { i++; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)(E[+\-]?\d+)?/.exec(rest))) { out.push({ t: 'num', v: parseFloat(m[0]), s: m[0] }); i += m[0].length; if (s.charAt(i) === '.') throw new Error('A number has two points'); continue; }
      for (k = 0; k < FN_NAMES.length && !hit; k++) if (low.indexOf(FN_NAMES[k]) === 0) hit = FN_NAMES[k];
      if (hit) {
        i += hit.length;
        hit = SAME[hit] || hit;
        // sin⁻¹ is the inverse
        if (s.charAt(i) === '⁻' && /^(sin|cos|tan)h?$/.test(hit)) { hit = 'a' + hit; i++; }
        out.push({ t: 'fn', v: hit });
        continue;
      }
      for (k = 0; k < WORD_OPS.length && !hit; k++) if (low.indexOf(WORD_OPS[k]) === 0) hit = WORD_OPS[k];
      if (hit) { out.push({ t: 'word', v: hit === 'ncr' ? 'nCr' : hit === 'npr' ? 'nPr' : 'mod' }); i += 3; continue; }
      if (low.indexOf('pi') === 0) { out.push({ t: 'const', v: 'π' }); i += 2; continue; }
      if (c === 'π' || c === 'e') out.push({ t: 'const', v: c });
      else if (c === '√') out.push({ t: 'fn', v: 'sqrt' });
      else if (c === '∛') out.push({ t: 'fn', v: 'cbrt' });
      else if (SUP.indexOf(c) > -1) {
        var n = '';
        while (i < s.length && SUP.indexOf(s.charAt(i)) > -1) { n += SUP.indexOf(s.charAt(i)); i++; }
        out.push({ t: 'sup', v: parseInt(n, 10) });
        continue;
      } else if (/[xyz]/i.test(c)) out.push({ t: 'var', v: c.toLowerCase() });
      else if ('+-*/^()|%!'.indexOf(c) > -1) out.push({ t: c });
      else throw new Error('“' + c + '” can’t be read here');
      i++;
    }
    return out;
  }

  function num(v) { return { t: 'num', v: v }; }
  function op(v, a, b) { return { t: 'op', v: v, a: a, b: b }; }
  function neg(a) { return { t: 'neg', a: a }; }
  function fnNode(v, a) { return { t: 'fn', v: v, a: a }; }

  /*
   * Grammar, loosest first:  sum: product (+|- product)*
   *   product: signed ((*|/|mod|nCr|nPr) signed | juxtaposed power)*
   *   signed: -signed | power      (so −2² is −4)
   *   power: postfix (^ signed)?   (2^3^2 = 2^9)
   *   postfix: atom (²|%|!)*
   * A function without brackets takes the product written right after it:
   * sin 2x is sin(2x), sin x cos x is sin(x)·cos(x).
   * A bracket left open closes at the end, as on the Calculator's keys.
   */
  function parse(src) {
    var ts = tokens(src), i = 0, depth = 0, bars = 0;
    if (!ts.length) throw new Error('Nothing to work out');
    function at() { return ts[i] || { t: 'end' }; }
    function is(t) { return at().t === t; }
    function deeper(f) {
      if (++depth > MAX_DEPTH) throw new Error('Too many brackets');
      var r = f();
      depth--;
      return r;
    }
    function starts() {
      var t = at().t;
      return t === 'num' || t === 'const' || t === 'var' || t === 'fn' || t === '(' || (t === '|' && !bars);
    }
    function sum() {
      return deeper(function () {
        var l = product();
        while (is('+') || is('-')) { var o = ts[i++].t, r = product();
          // 200 + 10% is 220, as on every pocket calculator: a percent added
          // or taken away is a part of what it is added to (5% + 3% is not)
          l = r.t === 'post' && r.v === '%' && !(l.t === 'post' && l.v === '%') ? op('*', l, op(o, num(1), r)) : op(o, l, r);
        }
        return l;
      });
    }
    function product() {
      var l = signed();
      for (;;) {
        if (is('*') || is('/')) { var o = ts[i++].t; l = op(o, l, signed()); }
        else if (is('word')) { var w = ts[i++].v; l = op(w, l, signed()); }
        else if (starts()) l = op('*', l, power());
        else return l;
      }
    }
    function signed() {
      if (is('-')) { i++; return deeper(function () { return neg(signed()); }); }
      if (is('+')) { i++; return deeper(signed); }
      return power();
    }
    function power() {
      var b = postfix();
      if (is('^')) { i++; return deeper(function () { return op('^', b, signed()); }); }
      return b;
    }
    function postfix() {
      var a = atom();
      for (;;) {
        if (is('sup')) a = op('^', a, num(ts[i++].v));
        else if (is('%') || is('!')) a = { t: 'post', v: ts[i++].t, a: a };
        else return a;
      }
    }
    function atom() {
      var tk = ts[i++], a;
      if (!tk) throw new Error('Something is missing at the end');
      if (tk.t === 'num') return { t: 'num', v: tk.v, s: tk.s };
      if (tk.t === 'const') return { t: 'num', v: tk.v === 'e' ? Math.E : Math.PI, name: tk.v };
      if (tk.t === 'var') return { t: 'var', v: tk.v };
      if (tk.t === '(') {
        var was = bars;
        bars = 0;
        if (is(')')) throw new Error('There is nothing in the brackets');
        a = sum();
        bars = was;
        if (is(')')) i++;
        else if (!is('end')) throw new Error('A bracket is not closed');
        return a;
      }
      if (tk.t === '|') {
        bars++;
        a = sum();
        bars--;
        if (is('|')) i++;
        else if (!is('end')) throw new Error('A | is not closed');
        return fnNode('abs', a);
      }
      if (tk.t === 'fn') {
        // sin² x and sin^2 x: the power belongs to the whole
        var pw = null;
        if (is('sup')) pw = num(ts[i++].v);
        else if (is('^') && ts[i + 1] && ts[i + 1].t === 'num') { pw = num(ts[i + 1].v); i += 2; }
        if (is('(')) a = deeper(atom);
        else {
          a = deeper(is('-') ? signed : power);
          while (is('num') || is('const') || is('var') || is('(')) a = op('*', a, power());
        }
        a = fnNode(tk.v, a);
        return pw ? op('^', a, pw) : a;
      }
      throw new Error(tk.t === ')' ? 'A bracket too many' : '“' + (tk.v || tk.t) + '” needs a number before it');
    }
    var tree = sum();
    if (!is('end')) throw new Error(is(')') ? 'A bracket too many' : 'This can’t be read');
    return tree;
  }

  // ------------------------------------------------------------ working out

  function whole(n) { return n === Math.floor(n); }
  function factorial(n) {
    if (!whole(n) || n < 0 || n > 170) return NaN;
    for (var r = 1, k = 2; k <= n; k++) r *= k;
    return r;
  }
  function choose(n, k, order) {
    if (!whole(n) || !whole(k) || n < 0 || k < 0 || k > n || n > 1e6 || k > 1e4) return NaN;
    if (!order && k > n - k) k = n - k;
    for (var r = 1, i = 1; i <= k && isFinite(r); i++) r = order ? r * (n - i + 1) : Math.round(r * (n - k + i) / i * 1e6) / 1e6;
    return r;
  }
  function pow(a, b) {
    if (a === 0 && b === 0) return 1;
    return Math.pow(a, b);
  }
  // the cube root of a negative number, written x^(1/3), is real: a power
  // whose exponent is a fraction with an odd bottom
  function realPow(a, node) {
    var b = node;
    if (a < 0 && b && b.t === 'op' && b.v === '/' && b.a.t === 'num' && b.b.t === 'num' && whole(b.a.v) && whole(b.b.v) && b.b.v % 2 === 1) {
      var r = Math.pow(-a, b.a.v / b.b.v);
      return b.a.v % 2 ? -r : r;
    }
    return null;
  }

  // angle: 'deg', 'rad' or 'grad'
  function apply(name, a, angle) {
    var full = angle === 'deg' ? 180 : angle === 'grad' ? 200 : 0, r = full ? a * Math.PI / full : a, v;
    switch (name) {
      case 'sqrt': return Math.sqrt(a);
      case 'cbrt': v = Math.pow(Math.abs(a), 1 / 3); if (whole(Math.round(v)) && Math.pow(Math.round(v), 3) === Math.abs(a)) v = Math.round(v); return a < 0 ? -v : v;
      case 'ln': return Math.log(a);
      case 'log': v = Math.log(a) / Math.LN10; return Math.pow(10, Math.round(v)) === a ? Math.round(v) : v;
      case 'log2': v = Math.log(a) / Math.LN2; return Math.pow(2, Math.round(v)) === a ? Math.round(v) : v;
      case 'exp': return Math.exp(a);
      case 'abs': return Math.abs(a);
      case 'floor': return Math.floor(a);
      case 'ceil': return Math.ceil(a);
      case 'round': return Math.round(a);
      case 'sinh': return (Math.exp(a) - Math.exp(-a)) / 2;
      case 'cosh': return (Math.exp(a) + Math.exp(-a)) / 2;
      case 'tanh': return a > 20 ? 1 : a < -20 ? -1 : (Math.exp(2 * a) - 1) / (Math.exp(2 * a) + 1);
      case 'asinh': v = Math.log(Math.abs(a) + Math.sqrt(a * a + 1)); return a < 0 ? -v : v;
      case 'acosh': return a < 1 ? NaN : Math.log(a + Math.sqrt(a * a - 1));
      case 'atanh': return Math.abs(a) >= 1 ? NaN : Math.log((1 + a) / (1 - a)) / 2;
      case 'asin': case 'acos': case 'atan':
        v = Math[name](a);
        return full ? v * full / Math.PI : v;
      case 'sin': v = Math.sin(r); break;
      case 'cos': v = Math.cos(r); break;
      case 'tan':
        if (full && ((a % full) + full) % full === full / 2) return NaN; // tan 90° is undefined
        v = Math.tan(r); break;
      default: return NaN;
    }
    return Math.abs(v) < 1e-12 && Math.abs(r) > 1e-6 ? 0 : v; // sin 180° → 0, not 1.2e-16; but sin(1e-16) is not 0
  }

  function ev(n, x, angle) {
    var a, b;
    switch (n.t) {
      case 'num': return n.v;
      case 'var': return typeof x === 'number' ? (n.v === 'x' ? x : NaN) : x && x[n.v] !== undefined ? x[n.v] : NaN;
      case 'neg': return -ev(n.a, x, angle);
      case 'fn': return apply(n.v, ev(n.a, x, angle), angle);
      case 'post': a = ev(n.a, x, angle); return n.v === '%' ? a / 100 : factorial(a);
    }
    a = ev(n.a, x, angle);
    if (n.v === '^') { b = realPow(a, n.b); if (b !== null) return b; }
    b = ev(n.b, x, angle);
    switch (n.v) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? NaN : a / b;
      case '^': return pow(a, b);
      case 'mod': return b === 0 ? NaN : a - b * Math.floor(a / b);
      case 'nCr': return choose(a, b);
      case 'nPr': return choose(a, b, true);
    }
    return NaN;
  }

  function walk(n, f) { f(n); if (n.a) walk(n.a, f); if (n.b) walk(n.b, f); }
  function vars(n) { var o = {}, l = []; walk(n, function (m) { if (m.t === 'var' && !o[m.v]) { o[m.v] = 1; l.push(m.v); } }); return l.sort(); }
  function uses(n, name) { return vars(n).join().indexOf(name || 'x') > -1; }
  function hasTrig(n) { var y = false; walk(n, function (m) { if (m.t === 'fn' && /^a?(sin|cos|tan)$/.test(m.v)) y = true; }); return y; }

  // why a sum has no value: what is wrong at the first place it goes wrong
  function why(n, angle) {
    var kids = [n.a, n.b], v = [], i;
    for (i = 0; i < 2; i++) if (kids[i]) {
      v[i] = ev(kids[i], undefined, angle);
      if (typeof v[i] !== 'number' || !isFinite(v[i])) return why(kids[i], angle);
    }
    var a = v[0], b = v[1];
    if ((n.v === '/' || n.v === 'mod' || n.v === '^') && (n.v === '^' ? a === 0 && b < 0 : b === 0)) return 'Can’t divide by 0';
    if (n.t === 'fn') {
      if (n.v === 'sqrt') return 'No square root of a number below 0';
      if (/^(ln|log|log2)$/.test(n.v)) return n.v + ' needs a number above 0';
      if (/^a(sin|cos)$/.test(n.v)) return n.v.slice(1) + '⁻¹ needs a number from −1 to 1';
      if (n.v === 'tan') return 'tan has no value there';
    }
    if (n.t === 'post' && n.v === '!' && (a < 0 || !whole(a))) return '! needs a whole number, 0 or more';
    if (n.v === 'nCr' || n.v === 'nPr') return n.v + ' needs whole numbers, the bigger one first';
    if (n.v === '^' && a < 0 && !whole(b)) return 'No real answer';
    return n.t === 'fn' && !/^(exp|sinh|cosh)$/.test(n.v) ? 'No value there' : 'Too big to show';
  }

  function value(text, o) {
    var t = typeof text === 'string' ? parse(text) : text;
    if (vars(t).length) throw new Error('There is an ' + vars(t)[0] + ' in it');
    var v = ev(t, undefined, (o && o.angle) || 'rad');
    if (typeof v !== 'number' || !isFinite(v)) throw new Error(why(t, (o && o.angle) || 'rad'));
    return v;
  }
  function fn(tree) { return function (x) { return ev(tree, x, 'rad'); }; }

  // Number → text: 12 significant digits (or fewer), E notation for huge or tiny.
  function fmt(x, digits) {
    if (typeof x !== 'number' || !isFinite(x)) throw new Error('Not a number');
    var r = parseFloat(x.toPrecision(digits || 12)), a = Math.abs(r), s;
    if (r !== 0 && (a >= 1e15 || a < 1e-9)) s = r.toExponential(9).replace(/\.?0+e/, 'e');
    else s = String(r);
    if (s.indexOf('e') > -1) s = s.replace(/\.?0+e/, 'e').toUpperCase();
    return s.replace(/^-/, '−');
  }

  // ------------------------------------------------------------ exact fractions

  var SAFE = 9007199254740991;
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  // [n, d] in lowest terms, d > 0; null once a number is too big to be exact
  function q(n, d) {
    if (!d || n === null || Math.abs(n) > SAFE || Math.abs(d) > SAFE) return null;
    var g = gcd(n, d);
    if (d < 0) g = -g;
    return [n / g || 0, d / g];
  }
  function qAdd(a, b) { return a && b ? q(a[0] * b[1] + b[0] * a[1], a[1] * b[1]) : null; }
  function qMul(a, b) { return a && b ? q(a[0] * b[0], a[1] * b[1]) : null; }
  function qDiv(a, b) { return a && b && b[0] ? q(a[0] * b[1], a[1] * b[0]) : null; }
  function qNeg(a) { return a ? [-a[0] || 0, a[1]] : null; }
  function qSub(a, b) { return qAdd(a, qNeg(b)); }
  function qPow(a, n) {
    if (!a || !whole(n) || Math.abs(n) > 64) return null;
    var r = [1, 1], m = Math.abs(n);
    for (var i = 0; i < m && r; i++) r = qMul(r, a);
    return n < 0 ? qDiv([1, 1], r) : r;
  }
  function qNum(node) {
    if (node.name) return null;
    var s = node.s || String(node.v), m = /^(\d*)\.?(\d*)$/.exec(s);
    if (!m) return whole(node.v) ? q(node.v, 1) : null;
    return m[2].length > 12 ? null : q(parseFloat((m[1] || '0') + m[2]), Math.pow(10, m[2].length));
  }
  function qOf(v) { return v[0] / v[1]; }

  // the tree's exact value, when only whole numbers, decimals and + − × ÷ and
  // whole powers are in it
  function exact(n) {
    var a, b;
    if (n.t === 'num') return qNum(n);
    if (n.t === 'neg') return qNeg(exact(n.a));
    if (n.t === 'post') { a = exact(n.a); return !a ? null : n.v === '%' ? q(a[0], a[1] * 100) : a[1] === 1 ? q(factorial(a[0]), 1) : null; }
    if (n.t === 'fn') {
      a = exact(n.a);
      if (!a) return null;
      if (n.v === 'abs') return [Math.abs(a[0]), a[1]];
      if (n.v === 'sqrt' && a[0] >= 0) {
        var p = Math.sqrt(a[0]), r = Math.sqrt(a[1]);
        return whole(p) && whole(r) ? [p, r] : null;
      }
      return null;
    }
    if (n.t !== 'op') return null;
    a = exact(n.a); b = exact(n.b);
    if (!a || !b) return null;
    switch (n.v) {
      case '+': return qAdd(a, b);
      case '-': return qSub(a, b);
      case '*': return qMul(a, b);
      case '/': return qDiv(a, b);
      case '^': return b[1] === 1 ? qPow(a, b[0]) : null;
    }
    return null;
  }
  function fraction(text) { try { return exact(typeof text === 'string' ? parse(text) : text); } catch (e) { return null; } }
  function qText(v) { return (v[0] < 0 ? '−' : '') + Math.abs(v[0]) + (v[1] === 1 ? '' : '/' + v[1]); }

  // ------------------------------------------------------------ simpler trees, and writing them

  function isNum(n, v) { return n.t === 'num' && !n.name && (v === undefined || n.v === v); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function simplify(n) {
    if (!n.a) return n.t === 'num' && !n.name ? num(n.v) : n;
    var a = simplify(n.a), b = n.b ? simplify(n.b) : null, k, v;
    if (n.t === 'neg') {
      if (a.t === 'neg') return a.a;
      if (isNum(a)) return num(-a.v || 0);
      return neg(a);
    }
    if (n.t !== 'op') {
      return n.t === 'fn' ? (n.v === 'ln' && a.name === 'e' ? num(1) : n.v === 'ln' && isNum(a, 1) ? num(0) : fnNode(n.v, a)) : { t: 'post', v: n.v, a: a };
    }
    k = n.v;
    if (isNum(a) && isNum(b)) {
      if (k === '+' || k === '-' || k === '*') return num(ev({ t: 'op', v: k, a: a, b: b }));
      if (k === '^' && whole(b.v) && b.v >= 0 && Math.abs(pow(a.v, b.v)) < 1e9) return num(pow(a.v, b.v));
      if (k === '/' && b.v && whole(a.v) && whole(b.v)) { v = q(a.v, b.v); return v[1] === 1 ? num(v[0]) : op('/', num(v[0]), num(v[1])); }
    }
    if (k === '+') {
      if (isNum(a, 0)) return b;
      if (isNum(b, 0)) return a;
      if (b.t === 'neg') return simplify(op('-', a, b.a));
      if (isNum(b) && b.v < 0) return op('-', a, num(-b.v));
      if (a.t === 'neg' && b.t !== 'neg') return op('-', b, a.a);
      if (same(a, b)) return simplify(op('*', num(2), a));
    }
    if (k === '-') {
      if (isNum(b, 0)) return a;
      if (isNum(a, 0)) return simplify(neg(b));
      if (b.t === 'neg') return simplify(op('+', a, b.a));
      if (isNum(b) && b.v < 0) return op('+', a, num(-b.v));
      if (same(a, b)) return num(0);
    }
    if (k === '*') {
      if (isNum(a, 0) || isNum(b, 0)) return num(0);
      if (isNum(a, 1)) return b;
      if (isNum(b, 1)) return a;
      if (a.t === 'neg') return simplify(neg(op('*', a.a, b)));
      if (b.t === 'neg') return simplify(neg(op('*', a, b.a)));
      if (isNum(a, -1)) return neg(b);
      if (isNum(b)) return simplify(op('*', b, a));                                             // the number goes first
      if (isNum(a) && b.t === 'op' && b.v === '*' && isNum(b.a)) return simplify(op('*', num(a.v * b.a.v), b.b));
      if (!isNum(a) && b.t === 'op' && b.v === '*' && isNum(b.a)) return simplify(op('*', b.a, op('*', a, b.b)));
      if (b.t === 'op' && b.v === '/') return simplify(op('/', op('*', a, b.a), b.b));
      if (a.t === 'op' && a.v === '/') return simplify(op('/', op('*', a.a, b), a.b));
      if (same(a, b)) return op('^', a, num(2));
    }
    if (k === '/') {
      if (isNum(a, 0) && !isNum(b, 0)) return num(0);
      if (isNum(b, 1)) return a;
      if (a.t === 'neg') return simplify(neg(op('/', a.a, b)));
      if (same(a, b)) return num(1);
      if (a.t === 'op' && a.v === '*' && isNum(a.a) && isNum(b) && whole(a.a.v) && whole(b.v) && b.v) {
        v = q(a.a.v, b.v);
        return v[1] === 1 ? simplify(op('*', num(v[0]), a.b)) : op('/', v[0] === 1 ? a.b : op('*', num(v[0]), a.b), num(v[1]));
      }
    }
    if (k === '^') {
      if (isNum(b, 1)) return a;
      if (isNum(b, 0)) return num(1);
      if (a.t === 'op' && a.v === '^' && isNum(a.b) && isNum(b) && whole(a.b.v) && whole(b.v)) return simplify(op('^', a.a, num(a.b.v * b.v)));
    }
    return op(k, a, b);
  }

  function sup(n) { var o = ''; String(n).split('').forEach(function (c) { o += SUP.charAt(+c); }); return o; }
  var FN_SHOW = { sqrt: '√', cbrt: '∛', asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹', asinh: 'sinh⁻¹', acosh: 'cosh⁻¹', atanh: 'tanh⁻¹', log2: 'log2' };
  // how tightly each part holds: 1 sum, 2 product, 3 sign, 4 power, 9 atom
  function rank(n) {
    if (n.t === 'num') return n.v < 0 ? 3 : 9;
    if (n.t === 'var') return 9;
    if (n.t === 'neg') return 3;
    if (n.t === 'fn') return n.v === 'exp' ? 4 : 9;
    if (n.t === 'post') return 5;
    return n.v === '+' || n.v === '-' ? 1 : n.v === '^' ? 4 : 2;
  }
  function show(n) {
    function part(m, least) { var s = show(m); return rank(m) < least ? '(' + s + ')' : s; }
    switch (n.t) {
      case 'num': return n.name || fmt(n.v);
      case 'var': return n.v;
      case 'neg': return '−' + part(n.a, 2);
      case 'post': return part(n.a, 5) + n.v;
      case 'fn':
        if (n.v === 'abs') return '|' + show(n.a) + '|';
        if (n.v === 'exp') return 'e^' + part(n.a, 9);
        return (FN_SHOW[n.v] || n.v) + '(' + show(n.a) + ')';
    }
    if (n.v === '+' || n.v === '-') return part(n.a, 1) + (n.v === '+' ? ' + ' : ' − ') + part(n.b, n.v === '+' ? (rank(n.b) === 3 ? 4 : 1) : 2);
    if (n.v === '^') {
      if (isNum(n.b) && whole(n.b.v) && n.b.v >= 0 && n.b.v < 1000) return part(n.a, 9) + sup(n.b.v);
      return part(n.a, 9) + '^' + part(n.b, 9);
    }
    if (n.v === '*') {
      var l = part(n.a, 2), r = part(n.b, 3);
      // 2x, 3sin(x), x·sin(x), 2·3
      return l + (/[\d⁰¹²³⁴-⁹a-z)πe%!]$/i.test(l) && (isNum(n.a) || n.a.name === 'π') && !/^[\d.−]/.test(r) ? '' : '·') + r;
    }
    if (n.v === '/') return part(n.a, 2) + '/' + part(n.b, 4);
    return part(n.a, 3) + ' ' + n.v + ' ' + part(n.b, 3);
  }

  // ------------------------------------------------------------ derivatives

  function d(n, x) {
    var a, b, k;
    if (n.t === 'num') return num(0);
    if (n.t === 'var') return num(n.v === x ? 1 : 0);
    if (n.t === 'neg') return neg(d(n.a, x));
    if (!uses(n, x)) return num(0);
    if (n.t === 'post') { if (n.v === '%') return op('/', d(n.a, x), num(100)); throw new Error('No rule for the derivative of ' + n.v); }
    a = n.a;
    if (n.t === 'fn') {
      var in_ = d(a, x), out;
      switch (n.v) {
        case 'sin': out = fnNode('cos', a); break;
        case 'cos': out = neg(fnNode('sin', a)); break;
        case 'tan': return op('/', in_, op('^', fnNode('cos', a), num(2)));
        case 'exp': out = n; break;
        case 'ln': return op('/', in_, a);
        case 'log': return op('/', in_, op('*', a, fnNode('ln', num(10))));
        case 'log2': return op('/', in_, op('*', a, fnNode('ln', num(2))));
        case 'sqrt': return op('/', in_, op('*', num(2), n));
        case 'cbrt': return op('/', in_, op('*', num(3), op('^', n, num(2))));
        case 'asin': return op('/', in_, fnNode('sqrt', op('-', num(1), op('^', a, num(2)))));
        case 'acos': return neg(op('/', in_, fnNode('sqrt', op('-', num(1), op('^', a, num(2))))));
        case 'atan': return op('/', in_, op('+', num(1), op('^', a, num(2))));
        case 'sinh': out = fnNode('cosh', a); break;
        case 'cosh': out = fnNode('sinh', a); break;
        case 'tanh': return op('/', in_, op('^', fnNode('cosh', a), num(2)));
        case 'abs': return op('/', op('*', in_, a), n);
        default: throw new Error('No rule for the derivative of ' + n.v);
      }
      return op('*', in_, out);
    }
    b = n.b; k = n.v;
    if (k === '+' || k === '-') return op(k, d(a, x), d(b, x));
    if (k === '*') return op('+', op('*', d(a, x), b), op('*', a, d(b, x)));
    if (k === '/') {
      if (!uses(b, x)) return op('/', d(a, x), b);
      return op('/', op('-', op('*', d(a, x), b), op('*', a, d(b, x))), op('^', b, num(2)));
    }
    if (k === '^') {
      if (!uses(b, x)) return op('*', op('*', b, op('^', a, op('-', b, num(1)))), d(a, x));
      if (a.name === 'e') return op('*', d(b, x), n);
      if (!uses(a, x)) return op('*', op('*', n, fnNode('ln', a)), d(b, x));
      return op('*', n, op('+', op('*', d(b, x), fnNode('ln', a)), op('/', op('*', b, d(a, x)), a)));
    }
    throw new Error('No rule for the derivative of ' + k);
  }
  function derivative(tree, x) {
    var t = d(tree, x || 'x');
    for (var i = 0; i < 8; i++) { var s = simplify(t); if (same(s, t)) break; t = s; }
    return t;
  }

  // ------------------------------------------------------------ numbers on a curve

  // Simpson's rule, finer where the curve asks for it. NaN when it isn't finite.
  function integral(f, a, b) {
    if (a === b) return 0;
    var left = 40000;
    function simp(fa, fm, fb, w) { return (fa + 4 * fm + fb) * w / 6; }
    function go(x0, x1, f0, fm, f1, all, eps, deep) {
      left -= 2;
      var m = (x0 + x1) / 2, fl = f((x0 + m) / 2), fr = f((m + x1) / 2);
      var l = simp(f0, fl, fm, m - x0), r = simp(fm, fr, f1, x1 - m), diff = l + r - all;
      if (!isFinite(diff)) return NaN;
      if (Math.abs(diff) <= 15 * eps) return l + r + diff / 15;
      if (deep <= 0 && Math.abs(diff) < 1e-10) return l + r + diff / 15; // a steep start, as √x's at 0
      if (deep <= 0 || left <= 0) return NaN; // it doesn't settle: say nothing rather than something wrong
      return go(x0, m, f0, fl, fm, l, eps / 2, deep - 1) + go(m, x1, fm, fr, f1, r, eps / 2, deep - 1);
    }
    var sum = 0, n = 16, w = (b - a) / n;
    for (var i = 0; i < n; i++) {
      var p = a + i * w, r = a + (i + 1) * w, fp = f(p), fm = f((p + r) / 2), fr = f(r);
      sum += go(p, r, fp, fm, fr, simp(fp, fm, fr, w), 1e-11 * Math.max(1, Math.abs(sum)), 30);
    }
    return sum;
  }

  function tidy(x, scale) {
    // 1.9999999999997 → 2: a root is found to about 12 digits
    var r = parseFloat(x.toPrecision(11)), z = Math.abs(scale || 1);
    return Math.abs(r) < 1e-10 * z ? 0 : r;
  }
  // f changes sign between a and b: where (null at a jump, such as 1/x's)
  function bisect(f, a, b) {
    var fa = f(a), fb = f(b), big = Math.max(Math.abs(fa), Math.abs(fb));
    if (fa === 0) return a;
    if (fb === 0) return b;
    for (var i = 0; i < 90; i++) {
      var m = (a + b) / 2, fm = f(m);
      if (!isFinite(fm)) return null;
      if (fm === 0) return m;
      if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else { b = m; fb = fm; }
    }
    return Math.abs(f((a + b) / 2)) <= big * 1.0001 && Math.abs(fa) < 1e-3 * (big + 1e-3) ? (a + b) / 2 : null;
  }
  // the lowest point of f between a and b (golden section)
  function dip(f, a, b) {
    var g = 0.6180339887498949, c = b - g * (b - a), e = a + g * (b - a), fc = f(c), fe = f(e);
    for (var i = 0; i < 80 && b - a > 1e-13 * (Math.abs(a) + 1); i++) {
      if (fc < fe) { b = e; e = c; fe = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = e; fc = fe; e = a + g * (b - a); fe = f(e); }
    }
    return (a + b) / 2;
  }
  function addTo(list, x, gap) { for (var i = 0; i < list.length; i++) if (Math.abs(list[i] - x) < gap) return; list.push(x); }

  // Where f is 0 between a and b: sign changes, and curves that only touch 0.
  function zeros(f, a, b, n) {
    n = n || 800;
    var w = (b - a) / n, out = [], gap = w * 0.01, x0 = a, f0 = f(a), fp = NaN, xp = a;
    for (var i = 1; i <= n + 1; i++) {
      var x = a + i * w, v = f(x);
      if (f0 === 0) addTo(out, tidy(x0, b - a), gap);
      else if (isFinite(f0) && isFinite(v) && v !== 0 && (f0 < 0) !== (v < 0)) {
        var r = bisect(f, x0, x);
        if (r !== null) addTo(out, tidy(r, b - a), gap);
      } else if (isFinite(fp) && isFinite(v) && Math.abs(f0) < Math.abs(fp) && Math.abs(f0) <= Math.abs(v) && (fp < 0) === (f0 < 0)) {
        var s = f0 < 0 ? -1 : 1, m = dip(function (t) { return s * f(t); }, xp, x);
        // it touches 0 only when what is left is nothing next to the curve around it
        if (Math.abs(f(m)) < 1e-9 * (Math.abs(fp) + Math.abs(v)) + 1e-13) addTo(out, tidy(roundNear(f, m), b - a), gap);
      }
      xp = x0; fp = f0; x0 = x; f0 = v;
    }
    out.sort(function (p, r2) { return p - r2; });
    var kept = [];
    for (i = 0; i < out.length; i++) if (out[i] >= a - gap && out[i] <= b + gap) kept.push(out[i]);
    return kept;
  }
  // a touching point or a turning point is only found to about 7 digits: the
  // round number next to it, or the twelfth of π (sin(x) = 1), when that is as good
  function roundNear(f, m) {
    var pi = Math.round(m / Math.PI * 12) * Math.PI / 12;
    if (pi && Math.abs(pi - m) < 1e-6 * (Math.abs(m) + 1) && Math.abs(f(pi)) <= Math.abs(f(m)) + 1e-15) return pi;
    for (var p = 3; p <= 7; p++) { var r = parseFloat(m.toPrecision(p)); if (Math.abs(r - m) < 1e-6 * (Math.abs(m) + 1) && Math.abs(f(r)) <= Math.abs(f(m)) + 1e-15) return r; }
    return Math.abs(m) < 1e-7 && Math.abs(f(0)) <= Math.abs(f(m)) + 1e-15 ? 0 : m;
  }
  // sin(x)/x has no value at 0 itself, though the curve runs through (0, 1):
  // the value both sides close in on. A pole or a log closes in on nothing: at
  // two distances it still differs.
  function healed(f, w) {
    return function (x) {
      var v = f(x);
      if (isFinite(v)) return v;
      var h = 1e-4 * w, l = f(x - h), r = f(x + h), l2 = f(x - h / 100), r2 = f(x + h / 100), far = 1e-6 * (Math.abs(l) + 1);
      return Math.abs(l - r) < far && Math.abs(l - l2) < far && Math.abs(r - r2) < far ? parseFloat(((l2 + r2) / 2).toPrecision(9)) : v;
    };
  }
  function turns(f, a, b, n) {
    n = n || 800;
    f = healed(f, (b - a) / n);
    var w = (b - a) / n, out = [], x, y0 = f(a - w), y1 = f(a), y2;
    for (var i = 1; i <= n + 1; i++) {
      x = a + i * w; y2 = f(x);
      if (isFinite(y0) && isFinite(y1) && isFinite(y2)) {
        var hi = y1 > y0 && y1 >= y2, lo = y1 < y0 && y1 <= y2;
        if (hi || lo) {
          var g = hi ? function (t) { return -f(t); } : f, m = dip(g, x - 2 * w, x), base = g(m);
          var near = [0, 1, 2, 3, 4, 5, 6].map(function (p) { return p ? parseFloat(m.toPrecision(p)) : 0; });
          for (var k = 0; k < near.length; k++) if (Math.abs(near[k] - m) < 1e-6 * (Math.abs(m) + 1) && g(near[k]) <= base + 1e-13 * (Math.abs(base) + 1)) { m = near[k]; break; }
          var y = f(m);
          // next to a pole the curve only looks as if it turned
          if (isFinite(y) && Math.abs(y - y1) <= 4 * (Math.abs(y1 - y0) + Math.abs(y1 - y2)) + 1e-9 && m >= a && m <= b) out.push({ x: tidy(m, b - a), y: tidy(y, 1), kind: hi ? 'max' : 'min' });
        }
      }
      y0 = y1; y1 = y2;
    }
    return out;
  }
  // The points worth knowing of up to four curves between x0 and x1:
  // [{kind: 'zero'|'max'|'min'|'cross'|'y', of, and, x, y}]
  function features(fns, x0, x1) {
    var out = [], i, j;
    fns.forEach(function (f, k) {
      var z = zeros(f, x0, x1), e = turns(f, x0, x1), y = f(0);
      z.slice(0, 24).forEach(function (x) { out.push({ kind: 'zero', of: k, x: x, y: 0 }); });
      e.slice(0, 24).forEach(function (p) { out.push({ kind: p.kind, of: k, x: p.x, y: p.y }); });
      if (x0 <= 0 && x1 >= 0 && isFinite(y)) out.push({ kind: 'y', of: k, x: 0, y: tidy(y, 1) });
    });
    function crossing(a, b) {
      return zeros(function (x) { return fns[a](x) - fns[b](x); }, x0, x1).slice(0, 24).map(function (x) { return { kind: 'cross', of: a, and: b, x: x, y: tidy(fns[a](x), 1) }; });
    }
    for (i = 0; i < fns.length; i++) for (j = i + 1; j < fns.length; j++) out = out.concat(crossing(i, j));
    return out;
  }

  // ------------------------------------------------------------ solving

  // the tree as a polynomial in x with exact coefficients, lowest first, or null
  function poly(n, x) {
    var a, b, out, i, j;
    function trimmed(p) { while (p.length > 1 && !p[p.length - 1][0]) p.pop(); return p; }
    if (n.t === 'var') return n.v === x ? [[0, 1], [1, 1]] : null;
    if (!uses(n, x)) { a = vars(n).length ? null : exact(n); return a ? [a] : null; }
    if (n.t === 'neg') { a = poly(n.a, x); return a && a.map(qNeg); }
    if (n.t !== 'op') return null;
    a = poly(n.a, x);
    if (!a) return null;
    if (n.v === '^') {
      b = exact(n.b);
      if (!b || b[1] !== 1 || b[0] < 0 || b[0] > 12) return null;
      out = [[1, 1]];
      for (i = 0; i < b[0] && out; i++) out = times(out, a);
      return out;
    }
    b = poly(n.b, x);
    if (!b) return null;
    function times(p, r) {
      var o = [];
      if (p.length + r.length > 14) return null;
      for (var z = 0; z < p.length + r.length - 1; z++) o.push([0, 1]); // its own counter: the power's loop calls this
      for (var u = 0; u < p.length; u++) for (var w = 0; w < r.length; w++) { o[u + w] = qAdd(o[u + w], qMul(p[u], r[w])); if (!o[u + w]) return null; }
      return trimmed(o);
    }
    if (n.v === '*') return times(a, b);
    if (n.v === '/') { if (b.length !== 1 || !b[0][0]) return null; out = a.map(function (c) { return qDiv(c, b[0]); }); return out.indexOf(null) < 0 ? out : null; }
    if (n.v !== '+' && n.v !== '-') return null;
    out = [];
    for (j = 0; j < Math.max(a.length, b.length); j++) out.push((n.v === '+' ? qAdd : qSub)(a[j] || [0, 1], b[j] || [0, 1]));
    return out.indexOf(null) < 0 ? trimmed(out) : null;
  }
  function polyText(p, x) {
    var s = '';
    for (var i = p.length - 1; i >= 0; i--) {
      var c = p[i];
      if (!c[0] && p.length > 1) continue;
      var a = [Math.abs(c[0]), c[1]], body = i === 0 ? qText(a) : (a[0] === 1 && a[1] === 1 ? '' : a[1] === 1 ? a[0] : '(' + qText(a) + ')') + x + (i > 1 ? sup(i) : '');
      s += s ? (c[0] < 0 ? ' − ' : ' + ') + body : (c[0] < 0 ? '−' : '') + body;
    }
    return s || '0';
  }
  function polyAt(p, v) { var r = [0, 1]; for (var i = p.length - 1; i >= 0 && r; i--) r = qAdd(qMul(r, v), p[i]); return r; }
  // √n = k√m with the largest square taken out
  function surd(n) {
    var k = 1, m = n;
    for (var i = 2; i * i <= m && i < 100000; i++) while (m % (i * i) === 0) { m /= i * i; k *= i; }
    return [k, m];
  }
  // the same coefficients as whole numbers without a common factor
  function wholeCoefs(p) {
    var l = 1, g = 0, i;
    for (i = 0; i < p.length; i++) { l = l / gcd(l, p[i][1]) * p[i][1]; if (l > 1e9) return null; }
    var o = p.map(function (c) { return c[0] * (l / c[1]); });
    for (i = 0; i < o.length; i++) { if (Math.abs(o[i]) > 1e12) return null; g = o[i] ? (g ? gcd(g, o[i]) : Math.abs(o[i])) : g; }
    return o.map(function (c) { return c / (g || 1); });
  }
  function bra(n) { return n < 0 ? '(−' + -n + ')' : String(n); }

  // a quadratic with whole coefficients, exactly: {roots: [{x, text}], steps, complex}
  function quadratic(a, b, c, x) {
    var D = b * b - 4 * a * c, steps = [], roots = [], r;
    steps.push('It has the form ax² + bx + c = 0, with a\u00a0=\u00a0' + fmt(a) + ', b\u00a0=\u00a0' + fmt(b) + ' and c\u00a0=\u00a0' + fmt(c) + '.');
    steps.push('b² − 4ac = ' + bra(b) + '² − 4·' + bra(a) + '·' + bra(c) + ' = ' + fmt(D));
    if (D === 0) {
      r = q(-b, 2 * a);
      steps.push('That is 0, so there is one answer: ' + x + ' = −b / 2a = ' + qText(r));
      return { roots: [{ x: qOf(r), text: qText(r) }], steps: steps };
    }
    var s = surd(Math.abs(D)), k = s[0], m = s[1];
    steps.push(x + ' = (−b ± √' + (D < 0 ? '(' + fmt(D) + ')' : fmt(D)) + ') / 2a');
    if (m === 1 && D > 0) {
      roots = [q(-b - k, 2 * a), q(-b + k, 2 * a)].map(function (v) { return { x: qOf(v), text: qText(v) }; });
    } else {
      // (−b ± k√m) / 2a, in lowest terms
      var den = 2 * a, g = gcd(gcd(b, k), den);
      if (den < 0) g = -g;
      var B = -b / g || 0, K = Math.abs(k / g), N = den / g, i = D < 0 ? 'i' : '', rt = m === 1 ? '' : '√' + m;
      var tail = (K === 1 && (rt || i) ? '' : K) + rt + i;
      var both = function (sign) { return (B ? fmt(B) + (sign < 0 ? ' − ' : ' + ') : sign < 0 ? '−' : '') + tail; };
      roots = [-1, 1].map(function (sign) {
        var t = both(sign);
        return { x: D < 0 ? NaN : (B + sign * K * Math.sqrt(m)) / N, text: N === 1 ? t : (B ? '(' + t + ')' : t) + '/' + N };
      });
    }
    roots.sort(function (p, r2) { return p.x - r2.x; });
    if (D > 0) steps.push('So ' + x + '\u00a0=\u00a0' + roots[0].text + ' or ' + x + '\u00a0=\u00a0' + roots[1].text);
    if (D < 0) steps.push('The square root of a negative number is not real: the curve never reaches 0.');
    return { roots: roots, steps: steps, complex: D < 0 };
  }

  function solvePoly(p, x) {
    var w = wholeCoefs(p), steps = [], roots = [], deg = p.length - 1, note = '', i, cand, k;
    if (deg === 0) return p[0][0] ? { none: true, steps: ['No ' + x + ' is left: ' + qText(p[0]) + ' is never 0.'], roots: [] } : { all: true, steps: ['Both sides are the same.'], roots: [] };
    if (deg === 1) {
      var r = qDiv(qNeg(p[0]), p[1]);
      if (!r) return null;
      if (p[0][0]) steps.push('Move the number over: ' + polyText([[0, 1], p[1]], x) + ' = ' + qText(qNeg(p[0])));
      if (p[1][0] !== p[1][1]) steps.push('Divide by ' + qText(p[1]) + ': ' + x + ' = ' + qText(r));
      return { roots: [{ x: qOf(r), text: qText(r) }], steps: steps };
    }
    if (!w) return null;
    if (w.join() !== p.map(qOf).join()) steps.push('The same with whole numbers: ' + polyText(w.map(function (c) { return [c, 1]; }), x) + ' = 0');
    if (deg === 2) {
      k = quadratic(w[2], w[1], w[0], x);
      return { roots: k.roots, steps: steps.concat(k.steps), complex: k.complex };
    }
    // higher: the rational answers first (a divisor of the last number over
    // one of the first), each divided out; then what is left
    var c = w.slice(0), found = [];
    while (c.length > 1 && !c[0]) { c.shift(); if (found.indexOf('0') < 0) { found.push('0'); roots.push({ x: 0, text: '0' }); } }
    if (found.length) steps.push(x + ' is in every term, so ' + x + ' = 0 is an answer. What is left: ' + polyText(c.map(function (v) { return [v, 1]; }), x) + ' = 0');
    function divisors(n) { var o = [], m = Math.abs(n); for (var d2 = 1; d2 <= Math.min(m, 2000); d2++) if (m % d2 === 0) { o.push(d2); if (m / d2 > 2000) o.push(m / d2); } return o; }
    var going = c.length > 3;
    while (going && c.length > 3) {
      going = false;
      var top = divisors(c[0]), bot = divisors(c[c.length - 1]);
      if (top.length * bot.length > 4000) break;
      search: for (i = 0; i < top.length; i++) for (k = 0; k < bot.length; k++) for (var sg = 1; sg >= -1; sg -= 2) {
        cand = q(sg * top[i], bot[k]);
        var at = polyAt(c.map(function (v) { return [v, 1]; }), cand);
        if (at && at[0] === 0) {
          // divide by (x − cand)
          var out = [], carry = [0, 1];
          for (var j = c.length - 1; j >= 1; j--) { carry = qAdd(qMul(carry, cand), [c[j], 1]); out[j - 1] = carry; }
          if (out.indexOf(null) > -1) break search;
          c = wholeCoefs(out);
          if (!c) return null;
          if (found.indexOf(qText(cand)) < 0) { found.push(qText(cand)); roots.push({ x: qOf(cand), text: qText(cand) }); }
          steps.push('Try ' + x + ' = ' + qText(cand) + ': it gives 0, so it is an answer. Divided out: ' + polyText(c.map(function (v) { return [v, 1]; }), x) + ' = 0');
          going = true;
          break search;
        }
      }
    }
    function keep(e) { if (found.indexOf(e.text) < 0) { found.push(e.text); roots.push(e); } }
    if (c.length === 3) {
      k = quadratic(c[2], c[1], c[0], x);
      steps = steps.concat(k.steps);
      if (!k.complex) k.roots.forEach(keep);
      else note = 'Two more answers are not real: ' + k.roots[0].text + ' and ' + k.roots[1].text + '.';
    } else if (c.length === 2) {
      cand = q(-c[0], c[1]);
      keep({ x: qOf(cand), text: qText(cand) });
    } else if (c.length > 3) {
      // the rest by numbers: every real root is inside this bound
      var lim = 0;
      for (i = 0; i < c.length - 1; i++) lim = Math.max(lim, Math.abs(c[i] / c[c.length - 1]));
      lim += 1;
      var f = function (v) { var s = 0; for (var u = c.length - 1; u >= 0; u--) s = s * v + c[u]; return s; };
      zeros(f, -lim, lim, 6000).forEach(function (v) { keep({ x: v, text: '≈ ' + fmt(v, 8) }); });
      steps.push('No simple fraction solves what is left, so its answers are found by numbers, halving the gap where the curve crosses 0.');
    }
    roots.sort(function (m, n) { return m.x - n.x; });
    return { roots: roots, steps: steps, note: note };
  }

  // ---- several equations: x + y = 5; x − y = 1

  function linear(n) { // {x, y, z, k} exact, or null
    function make(o) { return { x: o.x || [0, 1], y: o.y || [0, 1], z: o.z || [0, 1], k: o.k || [0, 1] }; }
    function each(a, f) { var o = {}, bad = false; ['x', 'y', 'z', 'k'].forEach(function (v) { o[v] = f(v); if (!o[v]) bad = true; }); return bad ? null : o; }
    var a, b, e, o = {};
    if (!vars(n).length) { e = exact(n); return e ? make({ k: e }) : null; }
    if (n.t === 'var') { o[n.v] = [1, 1]; return make(o); }
    if (n.t === 'neg') { a = linear(n.a); return a && each(a, function (v) { return qNeg(a[v]); }); }
    if (n.t !== 'op') return null;
    a = linear(n.a); b = linear(n.b);
    if (!a || !b) return null;
    if (n.v === '+' || n.v === '-') return each(a, function (v) { return (n.v === '+' ? qAdd : qSub)(a[v], b[v]); });
    if (n.v === '*' && !vars(n.a).length) return each(b, function (v) { return qMul(a.k, b[v]); });
    if (n.v === '*' && !vars(n.b).length) return each(a, function (v) { return qMul(a[v], b.k); });
    if (n.v === '/' && !vars(n.b).length) return each(a, function (v) { return qDiv(a[v], b.k); });
    return null;
  }
  function solveSystem(eqs) {
    var names = [], rows = [], steps = [], i, j, k;
    eqs.forEach(function (e) { vars(e.tree).forEach(function (v) { if (names.indexOf(v) < 0) names.push(v); }); });
    names.sort();
    if (eqs.length !== names.length) throw new Error(names.length + (names.length === 1 ? ' unknown needs ' : ' unknowns need ') + names.length + (names.length === 1 ? ' equation' : ' equations'));
    for (i = 0; i < eqs.length; i++) {
      var l = linear(eqs[i].tree);
      if (!l) throw new Error('Only straight-line equations can be solved together');
      rows.push(names.map(function (v) { return l[v]; }).concat([qNeg(l.k)]));
    }
    function rowText(r) {
      var s = '';
      names.forEach(function (v, c) { if (r[c][0]) { var t = polyText([[0, 1], [Math.abs(r[c][0]), r[c][1]]], v); s += s ? (r[c][0] < 0 ? ' − ' : ' + ') + t : (r[c][0] < 0 ? '−' : '') + t; } });
      return (s || '0') + ' = ' + qText(r[names.length]);
    }
    var bad = false;
    for (i = 0; i < names.length && !bad; i++) {
      for (j = i; j < rows.length && !rows[j][i][0]; j++) {}
      if (j === rows.length) {
        // no answer, or a whole line of them
        var clash = rows.some(function (r) { return r[names.length][0] && !names.some(function (v, c) { return r[c][0]; }); });
        return { roots: [], none: clash, all: !clash, steps: steps.concat([clash ? 'The equations contradict each other.' : 'The equations say the same thing, so there are endless answers.']) };
      }
      var t = rows[i]; rows[i] = rows[j]; rows[j] = t;
      var pv = rows[i][i];
      rows[i] = rows[i].map(function (v) { return qDiv(v, pv); });
      for (j = 0; j < rows.length; j++) {
        if (j === i || !rows[j][i][0]) continue;
        var m = rows[j][i];
        for (k = 0; k <= names.length; k++) { rows[j][k] = qSub(rows[j][k], qMul(m, rows[i][k])); if (!rows[j][k]) bad = true; }
        if (!bad) steps.push('Take ' + names[i] + ' out of the others: ' + rowText(rows[j]));
      }
    }
    if (bad) throw new Error('The numbers are too large');
    // a clash can also show after the last unknown
    return { system: true, steps: steps, roots: names.map(function (v, c) { return { name: v, x: qOf(rows[c][names.length]), text: qText(rows[c][names.length]) }; }) };
  }

  function sides(text) {
    var p = String(text).split('=');
    if (p.length > 2) throw new Error('One = in an equation');
    var l = parse(p[0]), r = p.length > 1 ? parse(p[1]) : num(0);
    return { left: l, right: r, tree: p.length > 1 && !isNum(r, 0) ? op('-', l, r) : l };
  }

  /*
   * Solves an equation in x (or y or z), or two or three straight-line ones
   * written "x + y = 5; x − y = 1". Returns:
   *   title    the equation as read, "x² − 3x + 2 = 0"
   *   answer   "x = 1 or x = 2"
   *   steps    lines of text; note: one more line, or ''
   *   roots    [{x, text, name}]; exact: false when they are only found by numbers
   *   fns      what to draw: the two sides (or the one that is not a number)
   * Throws an Error with a message for people when it can't be read.
   */
  function solve(text) {
    var parts = String(text).split(/\s*[;\n]\s*|\s+and\s+/i).filter(function (s) { return trim(s); });
    if (parts.length > 3) throw new Error('Three equations at most');
    var eqs = parts.map(sides), titles, r;
    if (!eqs.length) throw new Error('Nothing to solve');
    titles = eqs.map(function (e) { return show(e.left) + ' = ' + show(e.right); });
    if (eqs.length > 1) {
      r = solveSystem(eqs);
      return { title: titles.join('\n'), steps: r.steps, roots: r.roots, note: '', fns: [], exact: true, system: true,
        answer: r.none ? 'No answer' : r.all ? 'Endless answers' : r.roots.map(function (o) { return o.name + ' = ' + o.text; }).join(', ') };
    }
    var e = eqs[0], names = vars(e.tree);
    if (!names.length) throw new Error('There is no x to find');
    if (names.length > 1) throw new Error('Two unknowns need two equations: put ; between them');
    var x = names[0], p = poly(e.tree, x), out = { title: titles[0], steps: [], note: '', exact: true, roots: [] };
    if (p && p.length > 1 && p.length <= 13 || p && p.length === 1) {
      if (!isNum(e.right, 0) && p.length > 1) out.steps.push('Everything on one side: ' + polyText(p, x) + ' = 0');
      r = solvePoly(p, x);
    }
    if (!r) {
      // anything else: by numbers, near 0 first
      var f = function (v) { var o = {}; o[x] = v; return ev(e.tree, o, 'rad'); }, z = zeros(f, -20, 20, 4000), range = 20;
      if (!z.length) { z = zeros(f, -1000, 1000, 20000); range = 1000; }
      r = { roots: z.slice(0, 12).map(function (v) { return { x: v, text: niceNumber(v) }; }), steps: ['There is no formula for this kind of equation. The answers are found by numbers: where the left side minus the right side crosses 0, halving the gap until it is gone.'] };
      out.exact = false;
      out.note = (z.length ? 'Looked between −' : 'Nothing found between −') + range + ' and ' + range + (z.length > 12 ? '; the first 12 are shown.' : '.') + (hasTrig(e.tree) ? ' Angles are in radians.' : '');
      if (!z.length) r.none = 'found';
    }
    out.steps = out.steps.concat(r.steps);
    out.roots = r.complex ? [] : r.roots;
    if (r.note) out.note = r.note;
    out.answer = r.all ? 'True for every ' + x : r.none === 'found' ? 'No answer found' : r.none ? 'No answer'
      : r.complex ? 'No real answer' : !r.roots.length ? 'No real answer'
        : r.roots.map(function (o) { return x + (o.text.charAt(0) === '≈' ? ' ' : ' = ') + o.text; }).join(' or ');
    if (r.complex) out.note = 'With complex numbers: ' + x + ' = ' + r.roots[0].text + ' or ' + x + ' = ' + r.roots[1].text + '.';
    // surds also as numbers
    if (!r.complex) out.roots.forEach(function (o) { if (/√/.test(o.text)) o.about = '≈ ' + fmt(o.x, 8); });
    out.fns = x !== 'x' ? [] : uses(e.right) ? [show(e.left), show(e.right)] : isNum(e.right, 0) ? [show(e.left)] : [show(e.left), show(e.right)];
    return out;
  }
  // 1.5707963268 → "π/2 ≈ 1.5707963"; otherwise "≈ 0.73908513"
  function niceNumber(v) {
    if (v === 0) return '0';
    if (Math.abs(Math.abs(v) - Math.E) < 1e-9) return v < 0 ? '−e' : 'e';
    for (var dn = 1; dn <= 12; dn++) {
      var k = v / Math.PI * dn;
      if (Math.abs(k - Math.round(k)) < 1e-9 && Math.round(k)) {
        var f = q(Math.round(k), dn), n = Math.abs(f[0]);
        return (f[0] < 0 ? '−' : '') + (n === 1 ? '' : n) + 'π' + (f[1] === 1 ? '' : '/' + f[1]);
      }
    }
    for (dn = 1; dn <= 12; dn++) if (Math.abs(v * dn - Math.round(v * dn)) < 1e-9 * dn) return qText(q(Math.round(v * dn), dn));
    return '≈ ' + fmt(v, 8);
  }

  // ------------------------------------------------------------ units

  // One table for what is written ("10 km in miles") and what is tapped (the
  // Calculator's Units). [sign, what one is in the kind's own unit, its name,
  // other ways to write it…]; by 0: not by a factor (temperature, and litres
  // per 100 km, which goes the other way round: the less, the further)
  var UNITS = {
    length: [['mm', 0.001, 'Millimetres', 'millimetre', 'millimeter'], ['cm', 0.01, 'Centimetres', 'centimetre', 'centimeter'], ['m', 1, 'Metres', 'metre', 'meter'], ['km', 1000, 'Kilometres', 'kilometre', 'kilometer'],
      ['in', 0.0254, 'Inches', 'inch', '"'], ['ft', 0.3048, 'Feet', 'foot'], ['yd', 0.9144, 'Yards', 'yard'], ['mi', 1609.344, 'Miles', 'mile'], ['nmi', 1852, 'Nautical miles', 'nautical mile'], ['ly', 9.4607304725808e15, 'Light years', 'light year', 'light-year']],
    mass: [['mg', 1e-6, 'Milligrams', 'milligram'], ['g', 0.001, 'Grams', 'gram'], ['kg', 1, 'Kilograms', 'kilo', 'kilogram'], ['t', 1000, 'Tonnes', 'tonne'], ['oz', 0.028349523125, 'Ounces', 'ounce'], ['lb', 0.45359237, 'Pounds', 'pound'],
      ['st', 6.35029318, 'Stones', 'stone'], ['US ton', 907.18474, 'US tons', 'ton', 'short ton']],
    temp: [['°C', 0, 'Celsius', 'c', 'degree celsius'], ['°F', 0, 'Fahrenheit', 'f', 'degree fahrenheit'], ['K', 0, 'Kelvin']],
    volume: [['ml', 0.001, 'Millilitres', 'millilitre', 'milliliter'], ['cl', 0.01, 'Centilitres', 'centilitre', 'centiliter'], ['dl', 0.1, 'Decilitres', 'decilitre', 'deciliter'], ['l', 1, 'Litres', 'litre', 'liter'], ['m³', 1000, 'Cubic metres', 'm3', 'cubic metre', 'cubic meter'],
      ['tsp', 0.00492892159375, 'Teaspoons', 'teaspoon'], ['tbsp', 0.01478676478125, 'Tablespoons', 'tablespoon'], ['fl oz', 0.0295735295625, 'Fluid ounces', 'fluid ounce'], ['cup', 0.2365882365, 'Cups'], ['pt', 0.473176473, 'US pints', 'pint'],
      ['qt', 0.946352946, 'US quarts', 'quart'], ['gal', 3.785411784, 'US gallons', 'gallon'], ['UK pt', 0.56826125, 'UK pints', 'uk pint', 'imperial pint'], ['UK gal', 4.54609, 'UK gallons', 'uk gallon', 'imperial gallon']],
    area: [['cm²', 1e-4, 'Square centimetres', 'cm2', 'square centimetre', 'square centimeter'], ['m²', 1, 'Square metres', 'm2', 'square metre', 'square meter'], ['ha', 1e4, 'Hectares', 'hectare'], ['km²', 1e6, 'Square kilometres', 'km2', 'square kilometre', 'square kilometer'],
      ['in²', 0.00064516, 'Square inches', 'in2', 'square inch'], ['ft²', 0.09290304, 'Square feet', 'ft2', 'sq ft', 'square foot'], ['yd²', 0.83612736, 'Square yards', 'yd2', 'square yard'], ['acre', 4046.8564224, 'Acres'], ['mi²', 2589988.110336, 'Square miles', 'mi2', 'square mile']],
    speed: [['km/h', 1 / 3.6, 'Kilometres an hour', 'kmh', 'kph'], ['m/s', 1, 'Metres a second'], ['mph', 0.44704, 'Miles an hour'], ['knot', 1852 / 3600, 'Knots', 'kn', 'kt'], ['ft/s', 0.3048, 'Feet a second']],
    time: [['ms', 0.001, 'Milliseconds', 'millisecond'], ['s', 1, 'Seconds', 'sec', 'second'], ['min', 60, 'Minutes', 'minute'], ['h', 3600, 'Hours', 'hr', 'hour'], ['day', 86400, 'Days'], ['week', 604800, 'Weeks', 'wk'], ['month', 2629746, 'Average months'], ['year', 31556952, 'Average years', 'yr']],
    energy: [['J', 1, 'Joules', 'joule'], ['kJ', 1000, 'Kilojoules', 'kilojoule'], ['cal', 4.184, 'Calories', 'calorie'], ['kcal', 4184, 'Kilocalories', 'kilocalorie'], ['Wh', 3600, 'Watt-hours', 'watt-hour', 'watt hour'], ['kWh', 3.6e6, 'Kilowatt-hours', 'kilowatt-hour', 'kilowatt hour']],
    power: [['W', 1, 'Watts', 'watt'], ['kW', 1000, 'Kilowatts', 'kilowatt'], ['hp', 745.69987158227, 'Horsepower'], ['PS', 735.49875, 'Metric horsepower', 'metric hp']],
    pressure: [['hPa', 100, 'Hectopascals', 'hectopascal', 'mbar', 'millibar'], ['kPa', 1000, 'Kilopascals', 'kilopascal'], ['bar', 1e5, 'Bars'], ['psi', 6894.757293168, 'Pounds per square inch'], ['atm', 101325, 'Atmospheres', 'atmosphere'], ['mmHg', 133.322387415, 'Millimetres of mercury']],
    fuel: [['l/100 km', 0, 'Litres per 100 km', 'l/100km'], ['km/l', 1, 'Kilometres per litre'], ['mpg', 0.42514370743, 'Miles per US gallon', 'us mpg'], ['UK mpg', 0.35400618998, 'Miles per UK gallon', 'imperial mpg']],
    data: [['bit', 0.125, 'Bits'], ['B', 1, 'Bytes', 'byte'], ['kB', 1e3, 'Kilobytes', 'kilobyte'], ['MB', 1e6, 'Megabytes', 'megabyte'], ['GB', 1e9, 'Gigabytes', 'gigabyte'], ['TB', 1e12, 'Terabytes', 'terabyte'],
      ['KiB', 1024, 'Kibibytes', 'kibibyte'], ['MiB', 1048576, 'Mebibytes', 'mebibyte'], ['GiB', 1073741824, 'Gibibytes', 'gibibyte'], ['TiB', 1099511627776, 'Tebibytes', 'tebibyte']]
  };
  // v of one unit (its row of the table) in another of the same kind; NaN where there is no answer
  function turn(kind, v, a, b) {
    if (a[0] === b[0]) return v;
    if (kind === 'temp') {
      var c = a[0] === '°C' ? v : a[0] === 'K' ? v - 273.15 : (v - 32) * 5 / 9;
      return b[0] === '°C' ? c : b[0] === 'K' ? c + 273.15 : c * 9 / 5 + 32;
    }
    if (kind === 'fuel') {
      if (v <= 0) return NaN; // nothing burnt, or nowhere got to
      var far = a[1] ? v * a[1] : 100 / v;
      return b[1] ? far / b[1] : 100 / far;
    }
    return v * a[1] / b[1];
  }
  function unit(name) {
    var s = trim(name).replace(/^°\s*/, '').replace(/^degrees?\s+/i, ''), low = s.toLowerCase(), hit = null;
    // as written (mg and MB differ), then in small letters, then without its s
    [s, low, low.replace(/s$/, '')].forEach(function (w, turn) {
      for (var k in UNITS) UNITS[k].forEach(function (u) {
        for (var i = 0; i < u.length && !hit; i++) if (i !== 1 && (turn ? u[i].toLowerCase() : u[i]) === w) hit = { kind: k, sign: u[0], by: u[1] };
      });
    });
    return hit;
  }
  // "10 km in miles" → {kind: 'convert', from: '10 km', text: '6.2137119 mi', expr: the sum that does it}
  function convert(text) {
    var m = /^([+\-−]?[\d.,]+)\s*(.+?)\s+(?:in|to|into|as)\s+(.+)$/i.exec(trim(text)), n, a, b;
    if (m) { n = m[1]; a = unit(m[2]); b = unit(m[3]); } else if ((m = /^how many\s+(.+?)\s+(?:is|are|in|are in|is in)\s+([+\-−]?[\d.,]+|an?|one)\s*(.+)$/i.exec(trim(text)))) { n = /\d/.test(m[2]) ? m[2] : '1'; a = unit(m[3]); b = unit(m[1]); }
    if (m && (!a || !b) && KOS.money) return cash(n, m, a, b);
    if (!a || !b || a.kind !== b.kind || !/^[+\-−]?(\d+([.,]\d*)?|[.,]\d+)$/.test(n)) return null;
    n = n.replace(',', '.').replace(/^\+/, '').replace('-', '−');
    var expr;
    if (a.kind === 'temp') {
      var c = a.sign === '°C' ? n : a.sign === 'K' ? '(' + n + '−273.15)' : '(' + n + '−32)×5÷9';
      if (a.sign === b.sign) expr = n;
      else expr = b.sign === '°C' ? c.replace(/^\(([^()]*)\)$/, '$1') : b.sign === 'K' ? c + '+273.15' : c + '×9÷5+32';
    } else if (a.sign === b.sign) expr = n;
    else if (a.kind === 'fuel') {
      if (value(n) <= 0) return null;
      // through kilometres per litre
      var far = a.by ? n + '×' + fmt(a.by) : '100÷' + n;
      expr = b.by ? far + '÷' + fmt(b.by) : a.by ? '100÷(' + far + ')' : n;
    } else if (a.by === b.by) expr = n;
    else expr = a.by > b.by ? n + '×' + fmt(a.by / b.by) : n + '÷' + fmt(b.by / a.by);
    return { kind: 'convert', of: a.kind, a: a.sign, b: b.sign, n: n, from: n + ' ' + a.sign, expr: expr, text: fmt(value(expr), 8) + ' ' + b.sign };
  }

  // "20 usd in eur", at the last rates the Kindle has (KOS.money)
  function cash(n, m, a, b) {
    var many = /^how many/i.test(m[0]), from = a ? '' : KOS.money.code(many ? m[3] : m[2]), to = b ? '' : KOS.money.code(many ? m[1] : m[3]);
    // ("20 pounds in euros": a weight, until the other side says it is money)
    if (!from && !b && to) from = KOS.money.code(many ? m[3] : m[2]);
    if (!to && !a && from) to = KOS.money.code(many ? m[1] : m[3]);
    var r = from && to ? KOS.money.rate(from, to) : 0;
    if (!/^[+\-−]?(\d+([.,]\d*)?|[.,]\d+)$/.test(n) || !r) return null;
    n = n.replace(',', '.').replace(/^\+/, '').replace('-', '−');
    var expr = n + (from === to ? '' : '×' + fmt(r, 8));
    return { kind: 'convert', of: 'money', a: from, b: to, n: n, from: n + ' ' + from, expr: expr, text: KOS.money.text(value(expr), to) + ' ' + to };
  }

  // ------------------------------------------------------------ what a sentence asks for

  function drawable(text, level) {
    var s = trim(text).replace(/^(?:the (?:graph|curve|function) (?:of )?|y\s*=|f\s*\(\s*x\s*\)\s*=)\s*/i, '').replace(/[.?!]$/, function (c) { return c === '!' ? c : ''; });
    var t = parse(s);
    // a plain number is a level line, where that makes sense (y = 9)
    if (vars(t).join() !== 'x' && !(level && !vars(t).length)) throw new Error('It needs an x (and only an x)');
    return s;
  }
  /*
   * "plot sin(x)/x", "x^2 - 3x + 2 = 0", "solve 2x + 3 = 11", "derivative of
   * x^3 at 2", "integral of x^2 from 0 to 3", "sqrt(2) * 3" →
   *   {kind: 'plot', fns} | {kind: 'solve', eq, result} | {kind: 'value', expr, text}
   *   {kind: 'derivative', of, text, at, value} | {kind: 'integral', of, a, b, text}
   * and "10 km in miles" → {kind: 'convert'}, "15% of 80", "20% off 60",
   * "10% tip on 45", "average of 3, 5 and 8" → a value;
   * or null: an ordinary sentence. Strict on purpose, since it reads whatever
   * is typed in Find and in the chats.
   */
  function ask(text) {
    var t = trim(String(text || '').replace(/\s+/g, ' ')).replace(/^(?:please |can you |could you |what(?:’|'| i)?s |calculate |compute |work out |find )+(?:the )?/i, ''), m, tree;
    if (t.length < 2 || t.length > 160) return null;
    t = t.replace(/[?.]$/, '');
    try {
      if ((m = convert(t))) return m;
      var sum = null;
      if ((m = /^([\d.]+)\s*(?:%|percent) (of|off|tip on|tip for|more than|less than) ([\d.]+)$/i.exec(t))) sum = m[2] === 'of' ? m[1] + '%×' + m[3] : m[3] + (/off|less/i.test(m[2]) ? '−' : '+') + m[1] + '%';
      else if ((m = /^(?:average|mean) of ([\d.,; ]+(?:and [\d.]+)?)$/i.exec(t))) { var ns = m[1].match(/[\d.]+/g); if (ns && ns.length > 1) sum = '(' + ns.join('+') + ')÷' + ns.length; }
      if (sum) return { kind: 'value', expr: sum, text: fmt(value(sum)), degrees: false };
      if ((m = /^(?:plot|graph|draw|sketch)\s+(.+)$/i.exec(t))) {
        return { kind: 'plot', fns: m[1].split(/\s*[,;]\s*|\s+and\s+/i).filter(trim).slice(0, 4).map(drawable) };
      }
      if ((m = /^(?:the )?(?:derivative of|differentiate|d\/dx)\s+(.+?)(?:\s+(?:at|when|for)\s+(?:x\s*=\s*)?(.+))?$/i.exec(t))) {
        var of = drawable(m[1]), dt;
        tree = parse(of); dt = derivative(tree);
        var o = { kind: 'derivative', of: show(tree), text: show(dt), src: of };
        if (m[2]) { o.at = value(m[2]); o.value = fmt(fn(dt)(o.at)); }
        return o;
      }
      if ((m = /^(?:the )?(?:integral of|integrate)\s+(.+?)\s+(?:dx\s+)?from\s+(.+?)\s+to\s+(.+)$/i.exec(t))) {
        var g = drawable(m[1].replace(/\s*dx$/i, '')), a = value(m[2]), b = value(m[3]), v = integral(fn(parse(g)), a, b);
        return { kind: 'integral', of: show(parse(g)), src: g, a: a, b: b, text: fmt(tidy(v, 1), 10) };
      }
      var told = /^solve\s+/i.test(t);
      if (told || /=/.test(t)) {
        var eq = trim(t.replace(/^solve\s+/i, '').replace(/\s+for\s+[xyz]$/i, ''));
        if (/^(?:y|f\s*\(\s*x\s*\))\s*=/i.test(eq) && !/[;y]/i.test(eq.slice(1))) return { kind: 'plot', fns: [drawable(eq)] };
        if (!told && !/[\d+\-−*\/^²³]/.test(eq)) return null; // "x = y" in a sentence
        return { kind: 'solve', eq: eq, result: solve(eq) };
      }
      tree = parse(t);
      if (vars(tree).join() === 'x') return /[+\-−*\/×÷^²³√(]/.test(t) || (/[a-z]{2}/i.test(t) && / /.test(t)) ? { kind: 'plot', fns: [t] } : null;
      // a sum with a function, a root, a factorial or π in it
      if (!/\d|π|\bpi\b/i.test(t) || /^[\d\s.]+$/.test(t) || tree.t === 'num') return null;
      return { kind: 'value', expr: t, text: fmt(value(tree, { angle: hasTrig(tree) && !/π|pi/i.test(t) ? 'deg' : 'rad' })), degrees: hasTrig(tree) && !/π|pi/i.test(t) };
    } catch (e) { return null; }
  }

  KOS.maths = {
    parse: parse, value: value, fn: fn, fmt: fmt, fraction: fraction, fractionText: qText, show: show, vars: vars, hasTrig: hasTrig,
    simplify: simplify, derivative: derivative, integral: integral, zeros: zeros, turns: turns, features: features, solve: solve,
    drawable: drawable, ask: ask, convert: convert, units: UNITS, turn: turn, tidy: tidy
  };
})(window.KOS);

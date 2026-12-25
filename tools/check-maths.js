// Checks ui/js/maths.js (the Calculator's engine) without a browser, in about
// a second: known answers, texts that must be refused, and random expressions
// against JavaScript's own arithmetic, derivatives against differences,
// polynomials with known roots. Run by build.ps1.
//   node tools/check-maths.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const w = { KOS: {} }; w.window = w;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/js/maths.js'), 'utf8'), w);
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/js/sums.js'), 'utf8'), w);
const M = w.KOS.maths;
let n = 0, bad = 0;
const fail = (what, got, want) => { bad++; if (bad < 40) console.log('  ' + what + ': ' + got + '  (expected ' + want + ')'); };
const attempt = (f) => { try { return f(); } catch (e) { return 'ERR ' + e.message; } };
const eq = (what, got, want) => { n++; if (String(got) !== String(want)) fail(what, got, want); };

const VALUES = [
  ['1+2*3', 7], ['-2^2', -4], ['2^3^2', 512], ['2^-1', 0.5], ['(1+2)*3', 9], ['5!', 120], ['50%', 0.5], ['200+10%', 220], ['200−10%', 180], ['5%+3%', 0.08], ['50×10%', 5], ['200+10%+5', 225], ['2(100−25%)', 150], ['100+10%−10%', 99],
  ['2π', 2 * Math.PI], ['2(3)', 6], ['(1)(2)', 2], ['3×−5', -15], ['5−−3', 8], ['√(16)', 4], ['√16', 4], ['√16+9', 13], ['∛27', 3], ['cbrt(-8)', -2],
  ['3²', 9], ['2³²', 4294967296], ['−3²', -9], ['ln(e)', 1], ['log(1000)', 3], ['log 1000', 3], ['log2(8)', 3], ['log2 1024', 10], ['exp(0)', 1],
  ['|−3|', 3], ['|2−5|·2', 6], ['2|−3|', 6], ['|1−|−3||', 2], ['10 mod 3', 1], ['−1 mod 3', 2], ['5 nCr 2', 10], ['5 nPr 2', 20], ['52 nCr 5', 2598960],
  ['sinh(0)', 0], ['cosh(0)', 1], ['tanh(100)', 1], ['asin(1)', Math.PI / 2], ['sin⁻¹(1)', Math.PI / 2], ['1.5E3', 1500], ['.5+.25', 0.75],
  ['(1+2', 3], ['sin(0', 0], ['2^0.5*2^0.5', 2], ['8^(1/3)', 2], ['(-8)^(1/3)', -2], ['floor(2.7)', 2], ['ceil(2.1)', 3], ['0^0', 1], ['1/4+1/4', 0.5], ['170!', 7.257415615307994e306], ['+5', 5], ['3!!', 720]];
for (const [s, v] of VALUES) { n++; const g = attempt(() => M.value(s)); if (!(Math.abs(g - v) <= 1e-9 * Math.max(1, Math.abs(v)))) fail(s, g, v); }
const DEG = [['sin(30)', 0.5], ['cos 60', 0.5], ['tan(45)', 1], ['sin(180)', 0], ['sin⁻¹(0.5)', 30], ['atan(1)', 45], ['sin 30 + 1', 1.5], ['sin²30 + cos²30', 1], ['sin^2(30)', 0.25], ['2sin(30)', 1], ['sin 2*15', NaN]];
for (const [s, v] of DEG.slice(0, -1)) { n++; const g = attempt(() => M.value(s, { angle: 'deg' })); if (!(Math.abs(g - v) < 1e-9)) fail(s + ' (deg)', g, v); }
eq('sin(100) grad', M.value('sin(100)', { angle: 'grad' }), 1);
for (const s of ['', '1+', '1/0', '√(−1)', 'ln(0)', ')', '2)', '1 2 +', 'hello', 'x', 'foo(2)', '*3', '1..2', '5 nCr 9', '(-1)!', '2.5!', 'tan(90)', '#', '1,5', '()', 'sin()', '(' + '('.repeat(90) + '1', '9'.repeat(500)]) {
  const g = attempt(() => M.value(s, { angle: 'deg' })); n++;
  if (!/^ERR/.test(String(g)) ) fail('refused: ' + s.slice(0, 20), g, 'an error');
}
const WHY = [['5÷0', 'Can’t divide by 0'], ['1+2÷(3−3)', 'Can’t divide by 0'], ['0^−1', 'Can’t divide by 0'], ['7 mod 0', 'Can’t divide by 0'], ['√(−4)', 'No square root of a number below 0'], ['ln(0)', 'ln needs a number above 0'], ['log(−1)', 'log needs a number above 0'], ['sin⁻¹(2)', 'sin⁻¹ needs a number from −1 to 1'], ['tan(90)', 'tan has no value there'],
  ['2.5!', '! needs a whole number, 0 or more'], ['171!', 'Too big to show'], ['10^400', 'Too big to show'], ['e^1000', 'Too big to show'], ['5 nCr 9', 'nCr needs whole numbers, the bigger one first'], ['(−2)^0.5', 'No real answer'], ['1+', 'Something is missing at the end'], ['2+3)', 'A bracket too many']];
for (const [s, v] of WHY) eq('why ' + s, attempt(() => M.value(s, { angle: 'deg' })), 'ERR ' + v);
const CONV = [['10 km in miles', '6.2137119 mi'], ['5 miles to km', '8.04672 km'], ['100 f in c', '37.777778 °C'], ['20 °C in °F', '68 °F'], ['0 c to kelvin', '273.15 K'], ['300 K in F', '80.33 °F'], ['-40 celsius to fahrenheit', '−40 °F'], ['1,5 kg in lb', '3.3069339 lb'], ['6 ft in cm', '182.88 cm'], ['10 in in cm', '25.4 cm'], ['2 cups in ml', '473.17647 ml'], ['90 min in hours', '1.5 h'], ['100 km/h in mph', '62.137119 mph'], ['3 GB in MB', '3000 MB'], ['how many feet in a mile', '5280 ft'], ['how many ml are in 2 pints', '946.35295 ml'], ['1 acre in m2', '4046.8564 m²'], ['250 kcal in kJ', '1046 kJ'], ['5 kg in km', null], ['2 friends to dinner', null], ['30 min timer', null], ['5 days in lisbon', null]];
for (const [s, v] of CONV) { const g = M.convert(s); eq('convert ' + s, g && g.text, v); }
// every unit by its sign and each of its names, there and back, and in the converter's own way
for (const kind in M.units) for (const u of M.units[kind]) {
  for (const name of u.filter((x, i) => i !== 1)) { const g = M.convert('1 ' + name + ' in ' + u[0]); eq('unit ' + kind + ' “' + name + '”', g && g.of + ' ' + g.a, kind + ' ' + u[0]); }
  for (const w2 of M.units[kind]) for (const v of [0.37, 12.5, 98765]) {
    const there = M.turn(kind, v, u, w2), back = M.turn(kind, there, w2, u);
    n++; if (!(Math.abs(back - v) <= 1e-9 * v)) fail(v + ' ' + u[0] + ' in ' + w2[0] + ' and back', back, v);
    const g = M.convert(v + ' ' + u[0] + ' in ' + w2[0]);
    n++; if (!g || Math.abs(M.value(g.expr) - there) > 1e-9 * Math.abs(there) + 1e-300) fail('typed ' + v + ' ' + u[0] + ' in ' + w2[0], g && M.value(g.expr), there);
  }
}
const KNOWN = [['100 km/h in mph', '62.137119 mph'], ['8 l/100 km in mpg', '29.401823 mpg'], ['30 mpg in l/100km', '7.8404861 l/100 km'], ['1 hp in kw', '0.74569987 kW'], ['2.3 bar in psi', '33.35868 psi'], ['1 atm in hPa', '1013.25 hPa'], ['1 GB in MiB', '953.67432 MiB'], ['1 acre in m2', '4046.8564 m²'], ['1 UK pint in ml', '568.26125 ml']];
for (const [s, v] of KNOWN) { const g = M.convert(s); eq('convert ' + s, g && g.text, v); }
for (const s of ['0 mpg in l/100 km', '-3 mpg in km/l', '1 kg in km', '1 foo in km', 'km in mi', '1..2 km in mi']) eq('no answer: ' + s, M.convert(s), null);
eq('money without rates', M.convert('20 usd in eur'), null);
// money (ui/js/money.js), with rates of our own
let kept = null, heard = {};
w.KOS.kv = () => ({ peek: () => kept, put: (k, v) => { kept = v; } });
w.KOS.events = { on: (e, f) => { heard[e] = f; }, emit: () => {} };
w.KOS.maths = M;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/js/money.js'), 'utf8'), w);
const MO = w.KOS.money;
eq('money before any rates', M.convert('20 usd in eur'), null);
heard.rates({ base: 'EUR', at: 5, date: '2026-12-23', rates: { EUR: 1, USD: 1.25, GBP: 0.8, JPY: 160, VND: 28000, KWD: 0.375 } });
eq('rates that came by themselves are kept', kept && kept.at, 5);
const CASH = [['20 usd in eur', '16.00 EUR'], ['20 dollars in euros', '16.00 EUR'], ['$ in eur', null], ['5 € in $', '6.25 USD'], ['20 pounds in euros', '25.00 EUR'], ['20 pounds in kg', '9.0718474 kg'], ['how many yen in 5 euros', '800 JPY'], ['1 yen in euro', '0.00625 EUR'], ['1000000 usd to vnd', '22400000000 VND'], ['20 usd in km', null], ['20 usd in chf', null], ['-20 usd in eur', '−16.00 EUR'], ['0 usd in eur', '0.00 EUR'], ['7 eur in eur', '7.00 EUR'], ['1,5 british pounds in us dollars', '2.34 USD']];
for (const [s, v] of CASH) { const g = M.convert(s); eq('money ' + s, g && g.text, v); }
for (const c in MO.NAMES) { eq('currency ' + c, MO.code(c.toLowerCase()), c); eq('currency ' + MO.NAMES[c], MO.code(MO.NAMES[c]), c); }
for (const r of [null, 'x', 5, [], {}, { rates: {} }, { base: 'EUR', rates: { EUR: 1, USD: 0 } }, { base: 'EUR', rates: { EUR: 1, USD: '2' } }, { base: 'EUR', rates: { USD: 1 } }]) { kept = r; eq('broken rates ' + JSON.stringify(r), MO.now(), null); }
eq('the day', MO.when({ date: '2020-02-09' }), '9 February 2020'); eq('no day', MO.when({}), 'an unknown day'); eq('no such month', MO.when({ date: '2026-13-01' }), 'an unknown day');
const FRAC = [['1/3+1/6', '1/2'], ['0.1+0.2', '3/10'], ['2/4', '1/2'], ['−1/2', '−1/2'], ['(2/3)^2', '4/9'], ['2^-2', '1/4'], ['5', '5'], ['√(4/9)', '2/3'], ['√2', null], ['π', null], ['1/0', null], ['1.5×2', '3'], ['50%', '1/2'], ['200+10%', '220']];
for (const [s, v] of FRAC) { const g = M.fraction(s); eq('fraction ' + s, g && M.fractionText(g), v); }
const SHOW = [['x^2-3x+2', 'x² − 3x + 2'], ['2*x*sin(x)', '2x·sin(x)'], ['1/(x+1)', '1/(x + 1)'], ['-(x+1)', '−(x + 1)'], ['e^(2x)', 'e^(2x)'], ['sqrt(x)', '√(x)'], ['(x+1)^2', '(x + 1)²'], ['a', 'ERR “a” can’t be read here'], ['2*3', '2·3'], ['x-(1-x)', 'x − (1 − x)'], ['exp(x)', 'e^x'], ['(x/2)/3', 'x/2/3'], ['x/(2/3)', 'x/(2/3)'], ['|x|', '|x|'], ['x*2', 'x·2'], ['πx', 'πx'], ['2^x', '2^x'], ['(-2)^2', '(−2)²']];
for (const [s, v] of SHOW) eq('show ' + s, attempt(() => M.show(M.parse(s))), v);
const DER = [['x^3', '3x²'], ['x^2-3x+2', '2x − 3'], ['sin(x)', 'cos(x)'], ['cos(x)', '−sin(x)'], ['e^x', 'e^x'], ['ln(x)', '1/x'], ['5', '0'], ['x', '1'], ['3x', '3'], ['sin(2x)', '2cos(2x)'], ['1/x', '−1/x²'], ['x/2', '1/2'], ['x^2/2', 'x'], ['√x', '1/(2√(x))'], ['x*e^x', 'e^x + x·e^x'], ['-x^2', '−2x']];
for (const [s, v] of DER) eq('derivative ' + s, attempt(() => M.show(M.derivative(M.parse(s)))), v);
const SOLVE = [['x^2-3x+2=0', 'x = 1 or x = 2'], ['2x+3=11', 'x = 4'], ['x^2=4', 'x = −2 or x = 2'], ['x^2=2', 'x = −√2 or x = √2'], ['x^2+1=0', 'No real answer'], ['x^2-2x+1=0', 'x = 1'], ['3x=1', 'x = 1/3'],
  ['x^2-2x-1=0', 'x = 1 − √2 or x = 1 + √2'], ['2x^2-2x-1=0', 'x = (1 − √3)/2 or x = (1 + √3)/2'], ['x=x', 'True for every x'], ['x=x+1', 'No answer'], ['x^3-6x^2+11x-6=0', 'x = 1 or x = 2 or x = 3'], ['x^3=x', 'x = −1 or x = 0 or x = 1'],
  ['x^3=8', 'x = 2'], ['x^4-5x^2+4=0', 'x = −2 or x = −1 or x = 1 or x = 2'], ['x^5-x-1=0', 'x ≈ 1.1673040'], ['(x-1)^3=0', 'x = 1'], ['x^2/4=1/9', 'x = −2/3 or x = 2/3'], ['0.5x=1.25', 'x = 5/2'], ['y+1=3', 'y = 2'], ['cos(x)=x', 'x ≈ 0.73908513'], ['2^x=8', 'x = 3'], ['ln(x)=1', 'x = e'], ['sin(x)=1', 'x = −11π/2 or x = −7π/2 or x = −3π/2 or x = π/2 or x = 5π/2 or x = 9π/2'], ['√x=3', 'x = 9'], ['1/x=2', 'x = 1/2'], ['1/x=0', 'No answer found'], ['x^2+x+1=0', 'No real answer'],
  ['x+y=5; x-y=1', 'x = 3, y = 2'], ['x+y+z=6; x-y=0; z=2', 'x = 2, y = 2, z = 2'], ['x+y=1; x+y=2', 'No answer'], ['x+y=1; 2x+2y=2', 'Endless answers'], ['2x+3y=7 and x-y=1', 'x = 2, y = 1'], ['(x-3)^2=0', 'x = 3'], ['|x|=2', 'x = −2 or x = 2'],
  ['x+y=2', 'ERR Two unknowns need two equations: put ; between them'], ['3=3', 'ERR There is no x to find'], ['x=1=2', 'ERR One = in an equation'], ['-x^2+4=0', 'x = −2 or x = 2'], ['-2x^2+4x-1=0', 'x = (2 − √2)/2 or x = (2 + √2)/2'], ['x^6=1', 'x = −1 or x = 1']];
for (const [s, v] of SOLVE) { const g = attempt(() => M.solve(s).answer); eq('solve ' + s, /1\.16730/.test(g) ? g.replace(/1\.1673\d*/, '1.1673040') : g, v); }
const NOT = ['hello', 'todo', 'x', 'ex', 'exe', '12', '2026', 'e', 'pi', 'a=b', 'how are you?', 'buy milk', 'wi-fi', 'e-ink', 'x-ray', 'my 2 cats', 'log', 'sin', 'plot of the film', 'solve my problem', 'draw a cat', '555 1234', '12/10', 'tax', 'exp', 'e = mc2'];
for (const s of NOT) { const g = M.ask(s); eq('not a question: ' + s, g && (g.kind + ' ' + (g.expr || g.fns || g.eq)), s === '12/10' ? 'value 12/10' : null); }
const ASK = [['plot sin(x)/x', 'plot sin(x)/x'], ['graph y = x^2 and 2x+1', 'plot x^2|2x+1'], ['x^2 - 3x + 2 = 0', 'solve x = 1 or x = 2'], ['Solve 2x + 3 = 11', 'solve x = 4'], ['please solve x^2=9 for x', 'solve x = −3 or x = 3'], ['y = 2x+1', 'plot 2x+1'], ['f(x) = x^2', 'plot x^2'],
  ['derivative of x^3 at 2', 'derivative 3x² 12'], ['What is the derivative of sin(x)?', 'derivative cos(x) '], ['integral of x^2 from 0 to 3', 'integral 9'], ['integrate x^2 dx from 0 to 3', 'integral 9'], ['sqrt(2)*3', 'value 4.24264068712'], ['sin 30', 'value 0.5'], ['5!', 'value 120'], ['x^2-1', 'plot x^2-1'], ['draw the graph of x^3', 'plot x^3'], ['15% of 80', 'value 12'], ['what is 20% off 60', 'value 48'], ['10% tip on 45', 'value 49.5'], ['average of 3, 5 and 10', 'value 6'], ['what is 10 km in miles?', 'convert 6.2137119 mi']];
for (const [s, v] of ASK) { const g = M.ask(s) || {}; eq('ask ' + s, g.kind + ' ' + (g.kind === 'plot' ? g.fns.join('|') : g.kind === 'solve' ? g.result.answer : g.kind === 'derivative' ? g.text + ' ' + (g.value || '') : g.text), v); }

// Everyday sums: known answers, and lines that can't be
const DAILY = [['tip', '48.50|10|2', '26.68, 4.85, 53.35'], ['tip', '12.50+8|10|1', '22.55, 2.05, 22.55'], ['tip', '10|10|0', '! People is a whole number, 1 or more'], ['tip', '10||2', '…'], ['tip', 'abc|1|1', '! “The bill” is not a number'], ['off', '60|20%', '48.00, 12.00'], ['tax', '100|23', '123.00, 23.00, 81.30, 18.70'], ['change', '80|100', '25%, 20, 1.25'], ['change', '100|80', '20%, −20, 0.8'], ['change', '0|5', '! From 0 there is no percentage'], ['share', '30|120', '25%, 75%, 90'], ['prop', '3|7,50|5', '12.5, 2.5'],
  ['loan', '10000|5|4', '230.29, 1054.06, 11054.06'], ['loan', '1200|0|1', '100.00, 0.00, 1200.00'], ['loan', '100|5|0', '! It needs a month or more'], ['save', '1000|0|0|10', '1000.00, 1000.00, 0.00'], ['save', '0|100|12|1', '1268.25, 1200.00, 68.25'], ['save', '|100|12|1', '1268.25, 1200.00, 68.25'], ['save', '100||0|', '…'], ['trip', '320|6.5|1.70', '35.36, 20.8'], ['avg', '12 15.5 9 20', '14.125, 13.75, 56.5, 4, 9 to 20, 4.7324236'], ['avg', '1,5, 2,5', '2, 2, 4, 2, 1.5 to 2.5, 0.70710678'], ['avg', '3; 4;5', '4, 4, 12, 3, 3 to 5, 1'], ['avg', '3 x', '! “x” is not a number'], ['avg', '-3 3', '0, 0, 0, 2, −3 to 3, 4.2426407'], ['units', '10 km in miles', '6.2137119 mi'], ['units', '10 km', '! Write it like 10 km in miles, or 70 F in C']];
for (const [id, lines, want] of DAILY) {
  const it = w.KOS.sums.list.filter((x) => x.id === id)[0], typed = {}; it.lines.forEach((l, i) => { typed[l[0]] = lines.split('|')[i]; });
  const r = w.KOS.sums.work(it, typed); eq('sum ' + id + ' ' + lines, r.missing ? '…' : r.wrong ? '! ' + r.wrong : r.answers.map((a) => a.text).join(', '), want);
}
for (const it of w.KOS.sums.list) { const typed = {}; it.lines.forEach((l) => { typed[l[0]] = l[2]; }); eq('example of ' + it.id, !!w.KOS.sums.work(it, typed).answers, true); }

// random sums, against JavaScript
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const gen = (d) => { if (!d || rnd() < 0.2) return String(ri(1, 20)); const o = '+-*/'[ri(0, 3)], a = gen(d - 1), b = gen(d - 1); return rnd() < 0.6 ? '(' + a + o + b + ')' : a + o + b; };
// JavaScript says 1/(1/0) is 0; here a division by 0 anywhere is an error
const js = (s) => {
  for (let i = 0; i < s.length; i++) if (s[i] === '(') { let d = 0, j = i; do { d += s[j] === '(' ? 1 : s[j] === ')' ? -1 : 0; j++; } while (d); if (!isFinite(new Function('return ' + s.slice(i, j))())) return NaN; }
  return new Function('return ' + s)();
};
for (let i = 0; i < 3000; i++) {
  const s = gen(4), want = js(s), g = attempt(() => M.value(s)); n++;
  if (isFinite(want) ? !(Math.abs(g - want) <= 1e-9 * Math.max(1, Math.abs(want))) : !/^ERR/.test(String(g))) fail('random ' + s, g, want);
  const back = attempt(() => M.value(M.show(M.parse(s)))); if (isFinite(want) && !(Math.abs(back - want) <= 1e-9 * Math.max(1, Math.abs(want)))) fail('written back ' + s + ' → ' + attempt(() => M.show(M.parse(s))), back, want);
  const f = M.fraction(s); if (f && isFinite(want) && !(Math.abs(f[0] / f[1] - want) <= 1e-9 * Math.max(1, Math.abs(want)))) fail('fraction ' + s, f, want);
}
// derivatives of random functions, against small differences
const gx = (d) => { if (!d || rnd() < 0.15) return rnd() < 0.7 ? 'x' : String(ri(1, 5)); const k = ri(0, 7), a = gx(d - 1), b = gx(d - 1); return k < 4 ? '(' + a + '+-*/'[k] + b + ')' : k === 4 ? 'sin(' + a + ')' : k === 5 ? 'cos(' + a + ')' : k === 6 ? '(' + a + ')^2' : 'e^(' + a + '/5)'; };
for (let i = 0; i < 1500; i++) {
  const s = gx(3), t = M.parse(s), f = M.fn(t), der = attempt(() => M.derivative(t)); n++;
  if (typeof der === 'string') { fail('derivative ' + s, der, 'a rule'); continue; }
  const g = M.fn(der), g2 = M.fn(attempt(() => M.parse(M.show(der)))), x = 0.3 + rnd() * 2, e = 1e-5, want = (f(x + e) - f(x - e)) / (2 * e);
  if (!isFinite(want) || Math.abs(want) > 1e4 || Math.abs((f(x + e) - 2 * f(x) + f(x - e)) / (e * e)) > 1e5) continue;
  if (!(Math.abs(g(x) - want) <= 1e-4 * Math.max(1, Math.abs(want)))) fail('derivative ' + s + ' = ' + M.show(der) + ' at ' + x, g(x), want);
  else if (!(Math.abs(g2(x) - g(x)) <= 1e-7 * Math.max(1, Math.abs(want)))) fail('derivative written back ' + s + ' = ' + M.show(der), g2(x), g(x));
}
// polynomials made from known roots
for (let i = 0; i < 600; i++) {
  const r = Array.from({ length: ri(1, 5) }, () => ri(-9, 9)), s = r.map((v) => '(x-(' + v + '))').join('*') + '=0', want = [...new Set(r)].sort((a, b) => a - b), g = attempt(() => M.solve(s).roots.map((o) => o.x)); n++;
  if (String(g) !== String(want)) fail('roots of ' + s, g, want);
}
const near = (what, g, v, t) => { n++; if (!(Math.abs(g - v) < (t || 1e-9))) fail(what, g, v); };
const F = (s) => M.fn(M.parse(s));
near('∫x²', M.integral(F('x^2'), 0, 3), 9); near('∫sin', M.integral(F('sin(x)'), 0, Math.PI), 2); near('∫bell', M.integral(F('e^(-x^2)'), -6, 6), Math.sqrt(Math.PI)); near('∫ backwards', M.integral(F('x'), 1, 0), -0.5); near('∫√x', M.integral(F('√x'), 0, 1), 2 / 3, 1e-7);
n++; if (isFinite(M.integral(F('1/x'), -1, 1))) fail('∫1/x over 0', M.integral(F('1/x'), -1, 1), 'NaN');
eq('zeros of sin', M.zeros(F('sin(x)'), -7, 7).map((v) => v.toFixed(6)).join(), '-6.283185,-3.141593,0.000000,3.141593,6.283185');
eq('zeros of sin(x)/x', M.zeros(F('sin(x)/x'), -10, 10.0000001).map((v) => v.toFixed(3)).join(), '-9.425,-6.283,-3.142,3.142,6.283,9.425'); eq('sin(x)/x next to 0', F('sin(x)/x')(1e-16), 1);
eq('zeros of 1/x', M.zeros(F('1/x'), -5, 5).join(), ''); eq('zeros of tan', M.zeros(F('tan(x)'), -2, 2).join(), '0'); eq('touching zero', M.zeros(F('(x-1)^2'), -5, 5).join(), '1');
eq('turns of x³−3x', JSON.stringify(M.turns(F('x^3-3x'), -5, 5)), '[{"x":-1,"y":2,"kind":"max"},{"x":1,"y":-2,"kind":"min"}]'); eq('turns of 1/x', M.turns(F('1/x'), -5, 5).length, 0);
['1/x^2', 'ln(abs(x))', '1/abs(x)', 'abs(x)/x', 'sin(1/x)/x^2', 'ln(x^2)'].forEach((s) => eq('no turn made up at 0 for ' + s, M.turns(F(s), -10, 10).filter((p) => Math.abs(p.x) < 1e-3).length, 0)); eq('the bottom of (x^3-x^2)/x… a gap elsewhere', JSON.stringify(M.turns(F('(x-1)^3/(x-1)'), -9, 11)), '[{"x":1,"y":0,"kind":"min"}]');
[[-6.283, 6.283], [-10, 10], [-1, 1.3], [-0.01, 0.02]].forEach(([a, b]) => eq('the top of sin(x)/x from ' + a, JSON.stringify(M.turns(F('sin(x)/x'), a, b).filter((p) => p.kind === 'max' && Math.abs(p.x) < 1)), '[{"x":0,"y":1,"kind":"max"}]')); eq('turns of tan', M.turns(F('tan(x)'), -5, 5).length, 0);
eq('crossings', M.features([F('x^2'), F('x+2')], -5, 5).filter((p) => p.kind === 'cross').map((p) => p.x + ',' + p.y).join(' '), '-1,1 2,4');
if (bad) { console.log('Maths check FAILED: ' + bad + ' of ' + n); process.exit(1); }
console.log('Maths check passed (' + n + ' checks)');

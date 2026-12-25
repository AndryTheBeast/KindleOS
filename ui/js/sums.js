/*
 * KOS.sums: the Calculator's everyday sums (a tip, a discount, a loan…), each
 * a few named lines and the answers that follow from them. Only data and
 * arithmetic, no screen: checked by tools/check-maths.js.
 *
 *   {id, icon, title, sub, lines: [[key, label, example, first value?,
 *    what it is when left empty?]],
 *    text (the one line is words, not a number), work(v) → answers}
 *   answers: [[label, number or text, 'money' | '%' | sign…], …], the main one
 *   first; or a string: what is wrong with the lines.
 */
(function (KOS) {
  'use strict';
  var M = KOS.maths;

  // a yearly rate, compounded monthly
  function growth(rate, months) { return Math.pow(1 + rate / 1200, months); }

  var LIST = [
    { id: 'tip', icon: 'user', title: 'Tip and split', sub: 'What each person pays', lines: [['bill', 'The bill', '48.50'], ['tip', 'Tip %', '10', '10'], ['people', 'People', '2', '2']], work: function (v) {
      if (v.people < 1 || v.people !== Math.floor(v.people)) return 'People is a whole number, 1 or more';
      var tip = v.bill * v.tip / 100;
      return [['Each pays', (v.bill + tip) / v.people, 'money'], ['The tip', tip, 'money'], ['Together', v.bill + tip, 'money']];
    } },
    { id: 'off', icon: 'tag', title: 'Discount', sub: 'The price after a percentage off', lines: [['price', 'The price', '60'], ['off', '% off', '20']], work: function (v) {
      return [['You pay', v.price * (1 - v.off / 100), 'money'], ['You save', v.price * v.off / 100, 'money']];
    } },
    { id: 'tax', icon: 'file', title: 'Tax', sub: 'VAT added, or already in it', lines: [['price', 'The price', '100'], ['rate', 'Tax %', '23', '23']], work: function (v) {
      if (v.rate <= -100) return 'That tax can’t be';
      var net = v.price / (1 + v.rate / 100);
      return [['With the tax added', v.price * (1 + v.rate / 100), 'money'], ['The tax added', v.price * v.rate / 100, 'money'], ['If the tax is already in it: without', net, 'money'], ['If the tax is already in it: the tax', v.price - net, 'money']];
    } },
    { id: 'change', icon: 'shift', title: 'Up or down by how much', sub: 'The change, in %', lines: [['from', 'From', '80'], ['to', 'To', '100']], work: function (v) {
      if (!v.from) return 'From 0 there is no percentage';
      var p = (v.to - v.from) / Math.abs(v.from) * 100;
      return [[p < 0 ? 'Down by' : 'Up by', Math.abs(p), '%'], ['The difference', v.to - v.from], ['Times', v.to / v.from]];
    } },
    { id: 'share', icon: 'percent', title: 'What percent is it', sub: 'A part of a whole', lines: [['part', 'The part', '30'], ['whole', 'The whole', '120']], work: function (v) {
      if (!v.whole) return 'The whole can’t be 0';
      return [['The part is', v.part / v.whole * 100, '%'], ['The rest is', 100 - v.part / v.whole * 100, '%'], ['The rest', v.whole - v.part]];
    } },
    { id: 'prop', icon: 'link', title: 'In proportion', sub: 'If 3 cost 7.50, what do 5 cost', lines: [['a', 'If this many', '3'], ['b', 'make this', '7.50'], ['c', 'then this many', '5']], work: function (v) {
      if (!v.a) return 'The first can’t be 0';
      return [['make', v.b * v.c / v.a], ['One makes', v.b / v.a]];
    } },
    { id: 'loan', icon: 'home', title: 'Loan', sub: 'What it costs each month', lines: [['sum', 'Borrowed', '10000'], ['rate', 'Interest % a year', '5'], ['years', 'Years', '4']], work: function (v) {
      var n = Math.round(v.years * 12), each;
      if (n < 1) return 'It needs a month or more';
      if (v.rate < 0) return 'The interest can’t be below 0';
      each = v.rate ? v.sum * v.rate / 1200 / (1 - 1 / growth(v.rate, n)) : v.sum / n;
      return [['Each month', each, 'money'], ['The interest in all', each * n - v.sum, 'money'], ['Paid back in all', each * n, 'money']];
    } },
    { id: 'save', icon: 'leaf', title: 'Savings', sub: 'What it grows to', lines: [['start', 'To start with', '1000', '', 0], ['each', 'Added each month', '50', '', 0], ['rate', 'Interest % a year', '2'], ['years', 'Years', '10']], work: function (v) {
      var n = Math.round(v.years * 12), g = growth(v.rate, n), end, put = v.start + v.each * n;
      if (n < 1) return 'It needs a month or more';
      end = v.start * g + v.each * (v.rate ? (g - 1) / (v.rate / 1200) : n);
      return [['At the end', end, 'money'], ['You put in', put, 'money'], ['The interest', end - put, 'money']];
    } },
    { id: 'trip', icon: 'place', title: 'Fuel for a trip', sub: 'Litres and what they cost', lines: [['km', 'Kilometres', '320'], ['use', 'Litres per 100 km', '6.5'], ['price', 'Price of a litre', '1.70']], work: function (v) {
      var l = v.km * v.use / 100;
      return [['The fuel costs', l * v.price, 'money'], ['Litres', l]];
    } },
    { id: 'avg', icon: 'list', title: 'Average of a list', sub: 'And its middle, sum and spread', text: true, lines: [['list', 'Numbers, with spaces between', '12 15.5 9 20']], work: function (v) {
      // a comma followed by a space separates; one inside a number is its point
      var ns = [], bad = '';
      String(v.list).replace(/[−–]/g, '-').split(/\s*;\s*|,\s+|\s+/).forEach(function (s) {
        s = s.replace(/,$/, '').replace(',', '.');
        if (!s) return;
        if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) ns.push(parseFloat(s)); else bad = bad || s;
      });
      if (bad) return '“' + bad + '” is not a number';
      if (!ns.length) return '';
      var n = ns.length, sum = ns.reduce(function (a, b) { return a + b; }, 0), mean = sum / n, s = ns.slice().sort(function (a, b) { return a - b; }), h = Math.floor(n / 2);
      var out = [['The average', mean], ['The middle one (median)', n % 2 ? s[h] : (s[h - 1] + s[h]) / 2], ['The sum', sum], ['How many', n], ['From the smallest to the largest', M.fmt(s[0], 10) + ' to ' + M.fmt(s[n - 1], 10)]];
      if (n > 1) out.push(['The spread (standard deviation)', Math.sqrt(ns.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (n - 1))]);
      return out;
    } },
    { id: 'units', icon: 'ruler', title: 'Convert units', sub: 'Such as 10 km in miles', text: true, lines: [['ask', 'Write what into what', '10 km in miles']], work: function (v) {
      var c = M.convert(v.ask);
      return c ? [[c.from + ' is', c.text]] : 'Write it like 10 km in miles, or 70 F in C';
    } }
  ];

  // what is typed on a line → a number; null when it is empty, NaN when it
  // can't be read. A small sum is fine: 12.50+8
  function read(text) {
    var s = String(text || '').replace(/^\s+|\s+$/g, '').replace(/\s*%$/, '').replace(/,/g, '.');
    if (!s) return null;
    try { return M.value(s); } catch (e) { return NaN; }
  }
  // everything typed (key → text) → {answers} | {missing: true} | {wrong: why}
  function work(it, typed) {
    var v = {}, i, l, r;
    for (i = 0; i < it.lines.length; i++) {
      l = it.lines[i];
      v[l[0]] = it.text ? String(typed[l[0]] || '').replace(/^\s+|\s+$/g, '') : read(typed[l[0]]);
      if (v[l[0]] === null && l[4] !== undefined) v[l[0]] = l[4]; // may stay empty
      if (v[l[0]] === null || v[l[0]] === '') return { missing: true };
      if (v[l[0]] !== v[l[0]]) return { wrong: '“' + l[1] + '” is not a number' };
    }
    r = it.work(v);
    if (!r) return { missing: true };
    if (typeof r === 'string') return { wrong: r };
    for (i = 0; i < r.length; i++) if (typeof r[i][1] === 'number' && !isFinite(r[i][1])) return { wrong: 'Too big to show' };
    return { answers: r.map(function (a) {
      var n = typeof a[1] === 'number' ? a[1] : parseFloat(a[1].replace('−', '-')), t = a[1];
      // money to the cent, −0.00 is 0.00
      if (typeof t === 'number') t = a[2] === 'money' && Math.abs(t) < 1e13 ? (Math.round(t * 100 + (t < 0 ? -1e-7 : 1e-7)) / 100 || 0).toFixed(2).replace('-', '−') : M.fmt(M.tidy(t), 8) + (a[2] === '%' ? '%' : '');
      return { label: a[0], text: t, n: n };
    }) };
  }

  KOS.sums = { list: LIST, work: work };
})(window.KOS);

/* Calculator (ui/js/apps/calculator.js): its four faces, every key of the
 * keypads, the maths (precedence, unary minus, percent, powers, functions in degrees and
 * radians, implicit multiplication), the errors, the display, Ans, the
 * history (saved, reused, capped, cleared), the saved modes and the keyboard;
 * and its two converters (ui/js/convert.js): units and currencies. */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit;
  var T = function (name, fn, o) { ST.test('Calculator', name, fn, o); };
  // digits and the results in the history sheet all read as numbers
  ST.alike('calculator', /^−?#(E[+\-]#)?$/, 'a number (a digit key or a result in the history)');

  var NOTES = 'notes/items', KEYS = ['history', 'face', 'angle', 'format', 'frac', 'mem', 'graph', 'solve', 'group', 'sums', 'convert', 'money', 'rates'].map(function (k) { return 'calculator/' + k; });
  function val() { return K.text('.cd-val'); }
  function small() { return K.text('.cd-expr'); }
  function keyEl(label) {
    var tds = K.all('table.keys td');
    for (var i = 0; i < tds.length; i++) if (tds[i].getAttribute('aria-label') === label) return tds[i];
    return null;
  }
  // presses keys on the screen, one after the other
  function keys(t, list) {
    if (typeof list === 'string') list = list.split('');
    return t.step('press ' + list.join(' '), function (done) {
      for (var i = 0; i < list.length; i++) {
        var el = keyEl(list[i]);
        if (!el) return done('no key “' + list[i] + '” on the keypad');
        el.click();
      }
      setTimeout(function () { done(); }, 80);
    });
  }
  function shows(t, v, s) {
    return t.ok(function () {
      if (val() !== v) throw new Error('the display shows “' + val() + '”, expected “' + v + '”');
      if (s !== undefined && small() !== s) throw new Error('the small line shows “' + small() + '”, expected “' + s + '”');
      return true;
    }, 'shows ' + v + (s !== undefined ? ' / ' + s : ''));
  }
  // presses, then expects a result and its line
  function calc(t, list, result, line) {
    keys(t, ['C']);
    keys(t, list);
    return shows(t, result, line);
  }
  // settings: the settings the test changes too. (K.save keeps one set at a
  // time: a second K.save in a test puts the first back at once and forgets
  // it. A test here did that, and left 140% text and large targets on for
  // every suite after it: Kids profile and Calendar failed in a full run.)
  function fresh(t, sci, deg, settings) {
    K.save(t, KEYS, settings || []);
    K.put(t, 'calculator', 'history', []);
    K.put(t, 'calculator', 'face', sci ? 'sci' : 'basic');
    K.put(t, 'calculator', 'angle', deg === false ? 'rad' : 'deg');
    K.put(t, 'calculator', 'format', 'norm');
    K.put(t, 'calculator', 'frac', false);
    K.put(t, 'calculator', 'mem', null);
    K.put(t, 'calculator', 'graph', { fns: [], win: null });
    K.put(t, 'calculator', 'solve', { eq: '' });
    K.put(t, 'calculator', 'group', true);
    K.put(t, 'calculator', 'sums', {});
    K.put(t, 'calculator', 'convert', {});
    K.put(t, 'calculator', 'money', {});
    return t.launch('calculator');
  }
  function segOn(name) { return function () { var b = K.one('.clc-faces .on'); return !!b && b.textContent === name; }; }
  function press(code) { return function () { ST.key(document, 'keypress', code); }; }
  function down(code) { return function () { ST.key(document, 'keydown', code); }; }
  function chars(t, s) {
    return t['do']('type “' + s + '” on the keyboard', function () {
      for (var i = 0; i < s.length; i++) ST.key(document, 'keypress', s.charCodeAt(i));
    });
  }

  T('In Mono at the largest size its name is whole beside the icons', function (t) {
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    U.each([['mono', 1.4, true], ['serif', 1.4, true], ['mono', 1, false]], function (l) {
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t.launch('calculator').wait(150).ok(function () { var b = K.one('.bar-tab'), n = K.one('.bar-t').firstChild.nodeValue; return (n === 'Calculator' || l[1] > 1 && n === 'Calc') && b.scrollWidth <= b.clientWidth + 1 || n + ' ' + b.scrollWidth + ' in ' + b.clientWidth; }, l[0] + ', ' + l[1] * 100 + '%');
    });
    K.restore(t);
  });

  T('Standard keys: digits, point, operators, equals, clear, backspace, ±, %', function (t) {
    fresh(t);
    shows(t, '0', '');
    t.ok(function () { return K.all('table.keys').length === 1 && !K.one('.clc-sci'); }, 'the standard keypad only');
    // every digit key, through the screen
    t.tap('1').tap('2').tap('×').tap('3');
    shows(t, '12×3', '= 36');
    t.tap('=');
    shows(t, '36', '12×3 =');
    t.kv('calculator', 'history', function (v) { return v.length === 1 && v[0].expr === '12×3' && v[0].result === '36'; });
    // after a result: an operator goes on from it, a digit starts again
    keys(t, ['+', '4', '=']);
    shows(t, '40', '36+4 =');
    t.tap('7');
    shows(t, '7', '');
    t.tap('C');
    shows(t, '0', '');
    keys(t, '4567890');
    shows(t, '4567890', '');
    calc(t, ['.'], '0.');
    t.tap('5').tap('.');
    shows(t, '0.5');
    calc(t, ['1', '.', '2', '.', '3'], '1.23');
    t.tap('⌫');
    shows(t, '1.2');
    keys(t, ['⌫', '⌫', '⌫', '⌫']);
    shows(t, '0');
    // ± flips the number being typed
    calc(t, ['5', '±'], '−5');
    keys(t, ['±']);
    shows(t, '5');
    calc(t, ['3', '−', '5', '±'], '3+5');
    keys(t, ['±']);
    shows(t, '3−5');
    calc(t, ['3', '×', '5', '±'], '3×−5', '= −15');
    calc(t, ['±'], '−');
    keys(t, ['2', '+', '1', '=']);
    shows(t, '−1');
    // percent
    calc(t, ['5', '0', '%'], '50%', '= 0.5');
    t.tap('=');
    shows(t, '0.5', '50% =');
    calc(t, ['%'], '0');
    calc(t, ['2', '0', '0', '+', '1', '0', '%', '='], '220', '200+10% =');
    // = again repeats the last step
    keys(t, ['=']);
    shows(t, '242', '220+10% =');
    calc(t, ['5', '+', '3', '=', '=', '='], '14', '11+3 =');
    calc(t, ['3', '×', '−', '2', '=', '='], '12');
    // operators: replaced, or a minus for a negative number
    calc(t, ['5', '×', '+'], '5+');
    keys(t, ['×', '−']);
    shows(t, '5×−');
    keys(t, ['2', '=']);
    shows(t, '−10');
    calc(t, ['×', '÷', '+'], '0');
    // a leading minus stays when another operator follows
    calc(t, ['−', '−'], '−');
    keys(t, ['×']);
    shows(t, '−');
    calc(t, ['8', '÷', '2', '−', '1', '='], '3');
    calc(t, ['2', '+', '3', '×', '4', '='], '14');
    calc(t, ['7', '+', '='], '7', '7 =');
    // nothing to calculate
    calc(t, ['='], '0', '');
    // ⌫ after a result clears it
    calc(t, ['6', '×', '7', '=', '⌫'], '0', '');
    t.tap('Back').until(function () { return KOS.shell.current === null; }, 'Back leaves the calculator');
    K.restore(t);
  });

  T('Errors, precision and the display', function (t) {
    var hist = 0;
    fresh(t);
    calc(t, ['5', '÷', '0'], '5÷0', '');
    t['do']('count the history', function () { hist = KOS.kv('calculator').peek('history', []).length; });
    t.tap('=');
    shows(t, '5÷0', 'Can’t divide by 0');
    t.ok(function () { return KOS.kv('calculator').peek('history', []).length === hist; }, 'an error isn’t saved in the history');
    // the expression can be fixed after an error
    keys(t, ['⌫', '4', '=']);
    shows(t, '1.25', '5÷4 =');
    calc(t, ['1', '÷', '3', '='], '0.333333333333');
    // a rounded result goes on whole, also through Ans and after closing
    keys(t, ['×', '3', '=']);
    shows(t, '1', '0.333333333333×3 =');
    calc(t, ['.', '1', '+', '.', '2', '='], '0.3');
    calc(t, ['9', '9', '9', '9', '9', '9', '9', '9', '×', '9', '9', '9', '9', '9', '9', '9', '9', '='], '9.9999998E+15');
    // a result in E notation goes on into the next sum
    keys(t, ['÷', '1', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '=']);
    shows(t, '99.999998');
    calc(t, ['1', '÷', '3', '0', '0', '0', '0', '0', '0', '0', '0', '='], '3.33333333333E-9');
    calc(t, ['1', '÷', '3', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '='], '3.333333333E-11');
    // the big line shrinks, then shows the end of a long number
    calc(t, ['1', '2', '3', '4', '5', '6', '7', '8', '9'], '123456789');
    // (a step smaller where the page is short of height: the largest text)
    function sized(i) { var on = K.one('.cd-val').style.fontSize, want = (document.querySelector('.clc-tight') ? [2, 1.4, 1.15] : [3, 2, 1.4])[i] + 'rem'; return on === want || on + ', not ' + want; }
    t.ok(function () { return sized(0); }, 'up to 9 characters: the biggest size');
    keys(t, ['0']);
    t.ok(function () { return sized(1); }, '10 characters: smaller');
    keys(t, ['1', '2', '3', '4']);
    t.ok(function () { return sized(2); }, '14 characters: smaller still');
    keys(t, ['5', '6', '7', '8', '9', '0', '1', '2', '3', '4', '5']);
    t.ok(function () {
      var v = val(), n = v.length - 1, e = K.one('.cd-val');
      if (n > 21 || n < (document.querySelector('.clc-tight') ? 12 : 21) || v !== '…' + '1234567890123456789012345'.slice(-n)) return 'it shows ' + v;
      return e.scrollWidth <= e.clientWidth + 1 || 'it is wider than its place';
    }, 'past 22 characters: “…” and the last 21, or as many as fit');
    K.restore(t);
  });

  T('A long sum with functions in it: cut only between its keys', function (t) {
    fresh(t, true, true);
    U.each(['tan(', 'cos(', 'sin('], function (fn, i) {
      keys(t, ['C']);
      t.step('a long sum with ' + fn + '…', function (done) {
        var bad = [], cut = 0, s = '';
        for (var n = 0; n < 5; n++) U.each([fn.slice(0, 3), '4', '5', ')', '+'].slice(0, 5), function (k) {
          keyEl(k).click();
          s = val();
          if (s.charAt(0) === '…') { cut++; if (!/^…(sin\(|cos\(|tan\(|[0-9)+(])/.test(s) || /^…\(/.test(s) && !/^…\([0-9]/.test(s)) bad.push(s); }
        });
        setTimeout(function () { done(bad.length || !cut ? cut + ' cut, badly: ' + bad.join('  ') : null); }, 60);
      });
    });
    keys(t, ['C']);
    K.restore(t);
  });

  T('Scientific keys in degrees and radians, parentheses, Ans; the modes are saved', function (t) {
    fresh(t, false, true);
    t.tap('Scientific')
      .until(function () { return !!K.one('.clc-sci'); }, 'the scientific keys appear')
      .kv('calculator', 'face', function (v) { return v === 'sci'; })
      .ok(segOn('Scientific'), 'Scientific is chosen')
      .ok(function () { return keyEl('DEG') && !keyEl('RAD'); }, 'degrees');
    // Ans with nothing calculated yet
    t.tap('Ans').toast('No previous result');
    shows(t, '0');
    t.tap('sin');
    shows(t, 'sin(');
    keys(t, ['3', '0']);
    shows(t, 'sin(30', '= 0.5');
    t.tap('=');
    shows(t, '0.5', 'sin(30) =');
    calc(t, ['cos', '6', '0', '='], '0.5');
    keys(t, ['C']);
    t.tap('tan');
    keys(t, ['4', '5', '=']);
    shows(t, '1', 'tan(45) =');
    calc(t, ['tan', '9', '0', '='], 'tan(90', 'tan has no value there');
    calc(t, ['ln', 'e', '='], '1', 'ln(e) =');
    calc(t, ['log', '1', '0', '0', '0', '='], '3');
    calc(t, ['√', '1', '6', '='], '4', '√(16) =');
    calc(t, ['√', '−', '1', '='], '√(−1', 'No square root of a number below 0');
    calc(t, ['3', 'x²', '='], '9', '3² =');
    calc(t, ['x²'], '0');
    calc(t, ['2', 'xʸ', '1', '0'], '2^10', '= 1024');
    t.tap('=');
    shows(t, '1024');
    calc(t, ['−', '2', 'xʸ', '2', '='], '−4');
    calc(t, ['π', '='], '3.14159265359');
    calc(t, ['2', 'π', '='], '6.28318530718', '2π =');
    calc(t, ['e', '='], '2.71828182846');
    // parentheses
    calc(t, ['(', '1', '+', '2', ')', '×', '3', '='], '9');
    calc(t, ['5', ')'], '5');
    calc(t, ['(', '−', '×'], '(−');
    calc(t, ['(', '1', '+', ')'], '(1+');
    calc(t, ['(', '2', '+', '3', '='], '5', '(2+3) =');
    calc(t, ['2', '(', '3', ')', '='], '6', '2(3) =');
    calc(t, ['sin', '='], 'sin(', 'There is nothing in the brackets');
    // ⌫ takes a whole function name
    calc(t, ['2', '+', 'log', '⌫'], '2+');
    // a function after = applies to the result
    calc(t, ['1', '6', '=', '√'], '√(16)', '= 4');
    // Ans: the last result; a negative one in parentheses
    calc(t, ['0', '−', '5', '='], '−5');
    keys(t, ['C', 'Ans']);
    shows(t, '(−5)');
    keys(t, ['×', '2', '=']);
    shows(t, '−10');
    keys(t, ['C', '3', '+', 'Ans', '=']);
    shows(t, '−7', '3+(−10) =');
    // radians
    t.tap('DEG')
      .ok(function () { return !!keyEl('RAD'); }, 'the key now says RAD')
      .kv('calculator', 'angle', function (v) { return v === 'rad'; });
    calc(t, ['sin', 'π', '='], '0');
    calc(t, ['cos', 'π', '='], '−1');
    // saved: reopened in scientific mode and radians
    t.home().launch('calculator')
      .ok(function () { return !!K.one('.clc-sci') && !!keyEl('RAD'); }, 'scientific and radians after reopening')
      .ok(function () { return / clc-compact/.test(ST.layer().className); }, 'the compact layout')
      .tap('RAD')
      .ok(function () { return !!keyEl('GRAD'); }, 'then gradians');
    calc(t, ['sin', '1', '0', '0', '='], '1');
    t.tap('GRAD')
      .ok(function () { return !!keyEl('DEG'); }, 'degrees again')
      .kv('calculator', 'angle', function (v) { return v === 'deg'; })
      .tap('Basic')
      .until(function () { return !K.one('.clc-sci'); }, 'the standard keypad again')
      .kv('calculator', 'face', function (v) { return v === 'basic'; })
      .ok(segOn('Basic'), 'Basic is chosen');
    K.restore(t);
  });

  // The user, 24 Dec 2026: History stood in the middle of the three.
  T('The top bar: Everyday sums, Units and Currency together, then History, then ⋯, evenly spaced; with less room History goes first', function (t) {
    function bar() {
      var l = [], x = [];
      U.each(document.querySelectorAll('.page .bar-r .btn-ic'), function (b) { var r = ST.icBox(b.querySelector('svg')); l.push(b.getAttribute('aria-label')); x.push((r.left + r.right) / 2); });
      for (var i = 2; i < x.length; i++) if (Math.abs((x[i] - x[i - 1]) - (x[1] - x[0])) > 1) return 'uneven: ' + x.join(', ');
      return l.join('|');
    }
    fresh(t);
    ST.sa.set(t, 'textScale', 1); ST.sa.set(t, 'bigTargets', false);
    t.until(function () { var b = bar(); return b === 'Everyday sums|Units|Currency|History|More' || b; }, 'the order, all of one step apart');
    ST.sa.set(t, 'font', 'serif'); ST.sa.set(t, 'bigTargets', true); ST.sa.set(t, 'textScale', 1.4);
    t.until(function () { var b = bar(); return b === 'Units|Currency|More' || b === 'Everyday sums|Units|Currency|More' || b; }, 'with the largest text Units and Currency stay')
      .tap('$.page .bar-r [aria-label="More"]').see('History').tap('History').toast('No calculations yet');
  });

  T('History: saved newest first, reused, kept after closing, at most 50, cleared', function (t) {
    fresh(t);
    t.tap('History').toast('No calculations yet');
    calc(t, ['1', '+', '1', '='], '2');
    calc(t, ['2', '×', '3', '='], '6');
    calc(t, ['9', '−', '4', '='], '5');
    t.tap('History')
      .see('History')
      .ok(function () { return K.titles().join('|') === '5|6|2'; }, 'newest first')
      .ok(function () { return K.sub(K.row('6')) === '2×3 ='; }, 'each with its sum')
      .tap('6')
      .noOverlay();
    shows(t, '6', '2×3 =');
    // a result taken from the history goes on like any result
    keys(t, ['+', '1', '=']);
    shows(t, '7', '6+1 =');
    t.home().launch('calculator')
      .tap('History')
      .ok(function () { return K.titles().join('|') === '7|5|6|2'; }, 'kept after closing')
      .tap('$.scrim').noOverlay();
    // 51 sums on the keyboard: only the newest 50 are kept
    t.step('51 sums, typed', function (done) {
      var i = 0;
      (function next() {
        if (++i > 51) return done();
        var s = '100+' + i;
        for (var j = 0; j < s.length; j++) ST.key(document, 'keypress', s.charCodeAt(j));
        ST.key(document, 'keydown', 13);
        setTimeout(next, 90); // a quick typist's pace
      })();
    });
    shows(t, '151', '100+51 =');
    t.kv('calculator', 'history', function (v) { return v.length === 50 && v[0].result === '151' && v[49].result === '102'; })
      .tap('History')
      .ok(function () { return K.all('.row').length === 50; }, '50 in the sheet')
      .tap('Clear history')
      .see('Clear history?').see('Removes all 50 saved calculations.')
      .tap('Cancel').noOverlay()
      .kv('calculator', 'history', function (v) { return v.length === 50; })
      .tap('History').tap('Clear history').tap('Clear').noOverlay()
      .kv('calculator', 'history', function (v) { return v.length === 0; })
      .tap('History').toast('No calculations yet');
    // the history saved on the kernel (another session) wins over the one cached here
    K.put(t, 'calculator', 'history', []);
    K.putKernel(t, 'calculator', 'history', [{ expr: '40+2', result: '42' }]);
    // (the page shows its own cached one until the kernel's has come: 600 ms was too short on a busy computer)
    t.launch('calculator').wait(2500)
      .tap('History')
      .ok(function () { return K.titles().join('|') === '42' && K.sub(K.row('42')) === '40+2 ='; }, 'the kernel’s history')
      .tap('$.scrim').noOverlay();
    K.restore(t);
  });

  // the gaps round the keypad, and every label in the middle of its key (the
  // owner's catch, 2026-12-22); tools/key-ink.js measures the drawn pixels
  function evenRoom() {
    var d = K.one('.calc-display').getBoundingClientRect(), k = K.all('.keys td'), s = document.querySelector('#silk').getBoundingClientRect();
    var a = k[0].getBoundingClientRect().top - d.bottom, b = s.top - k[k.length - 1].getBoundingClientRect().bottom;
    return Math.abs(a - b) <= 2 || a.toFixed(1) + ' above, ' + b.toFixed(1) + ' below';
  }

  T('The keypad fits the screen, with big text and big tap targets too', function (t) {
    function fits() {
      var page = ST.layer(), sc = page.querySelector('.body'), tds = page.querySelectorAll('table.keys td');
      if (!sc || !sc.clientHeight) return false;
      var bottom = sc.getBoundingClientRect().bottom;
      for (var i = 0; i < tds.length; i++) if (tds[i].getBoundingClientRect().bottom > bottom + 1) throw new Error('key ' + tds[i].textContent + ' is cut off');
      return sc.scrollHeight <= sc.clientHeight + 1;
    }
    K.save(t, KEYS, ['textScale', 'bigTargets']);
    K.put(t, 'calculator', 'face', 'basic');
    K.set(t, { textScale: 1, bigTargets: false });
    t.launch('calculator')
      .until(fits, 'the standard keypad fits')
      .ok(function () { return !/clc-tight/.test(ST.layer().className); }, 'the full-size display')
      .ok(evenRoom, 'even room round the keys')
      .tap('Scientific')
      .until(fits, 'the scientific keypad fits');
    K.set(t, { textScale: 1.4, bigTargets: true });
    t.launch('calculator')
      .until(fits, 'the scientific keypad, with 140% text and big targets')
      .ok(evenRoom, 'the same room above the keys and below them')
      .tap('Basic')
      .until(fits, 'with 140% text and big targets, every key is still on screen')
      ['do']('a sum still works', function () { ST.key(document, 'keypress', 55); ST.key(document, 'keypress', 42); ST.key(document, 'keypress', 54); ST.key(document, 'keydown', 13); })
      .ok(function () { return K.text('.cd-val') === '42'; }, '7×6 = 42');
    K.restore(t);
  });

  // (the empty graph has two pages at that size, and the mark of where they end
  // counted as something to make room for: flat keys and a gap under them)
  T('The graph’s keypad as large as the page lets it be, page by page too', function (t) {
    K.save(t, KEYS, ['textScale', 'bigTargets', 'scrollMode']);
    K.put(t, 'calculator', 'face', 'graph');
    K.put(t, 'calculator', 'graph', null);
    K.set(t, { textScale: 1.4, bigTargets: true, scrollMode: 'pages' });
    t.launch('calculator')
      .see('Nothing plotted yet')
      .ok(function () { var b = ST.layer().querySelector('.pager'); return !!b && b.offsetWidth > 0; }, 'the empty graph has more than one page')
      .tap('Add a function')
      .wait(300)
      .ok(evenRoom, 'even room above and below the keys')
      .ok(function () { var b = ST.layer().querySelector('.pager'); return !b || !b.offsetWidth; }, 'and one page');
    K.restore(t);
  });

  T('The keys never move: the display keeps its height while the sum gets longer, smaller, wrong, and is cleared', function (t) {
    var at = null;
    // where the display ends and the first and last keys sit
    function place() {
      var d = ST.layer().querySelector('.calc-display'), k = K.all('table.keys td');
      if (!d || !k.length) return 'no keypad';
      return [d.getBoundingClientRect().bottom, k[0].getBoundingClientRect().top, k[k.length - 1].getBoundingClientRect().bottom].join(' / ');
    }
    function mark(what) { return t['do'](what, function () { at = place(); }); }
    function still(what) { return t.ok(function () { var now = place(); return now === at || 'moved: ' + at + ' → ' + now; }, what); }
    function size() { return parseFloat(window.getComputedStyle(ST.layer().querySelector('.cd-val')).fontSize); }
    function round(sci) {
      var big = 0;
      mark('the keypad with 0 on the display');
      t['do']('its type size', function () { big = size(); });
      keys(t, '123456789');
      still('9 digits: the keys stay');
      keys(t, '0123');
      t.ok(function () { return size() < big || 'still ' + size() + ' px'; }, '13 digits: the type is smaller');
      still('and the keys stay');
      keys(t, '4567890');
      t.ok(function () { return size() < big; }, '20 digits: smaller again');
      still('and the keys stay');
      keys(t, ['×', '9', '8', '7', '6', '5', '4', '3', '2', '1']);
      t.ok(function () { return /^= /.test(small()) && ST.layer().querySelector('.cd-expr').scrollHeight <= ST.layer().querySelector('.cd-expr').clientHeight + 1; }, 'a long sum: the small line shows its answer on one line');
      still('and the keys stay');
      keys(t, ['=']);
      still('after =: the keys stay');
      keys(t, ['C', '5', '÷', '0', '=']);
      t.ok(function () { return /^(Can’t|Something|No )/.test(small()) || small(); }, 'a sum that can’t be done says so');
      still('and the keys stay');
      keys(t, ['C']);
      still('cleared: the keys are where they began' + (sci ? ' (scientific)' : ''));
    }
    fresh(t, false, true, ['textScale', 'bigTargets']);
    round(false);
    t.tap('Scientific').wait(300);
    round(true);
    K.set(t, { textScale: 1.4, bigTargets: true });
    t.launch('calculator').wait(400);
    round(false);
    K.restore(t);
  });

  T('The cursor: a sum is changed in the middle, by its keys, by a tap and after =', function (t) {
    fresh(t);
    var car = function () { return !!K.one('.cd-val').querySelector('.cd-car'); }, seen = function (l) { return K.all('.clc-move button').filter(function (b) { return window.getComputedStyle(b).visibility !== 'hidden'; }).length === l; };
    t.ok(function () { return seen(0); }, 'no cursor keys on an empty display');
    keys(t, ['1', '2', '+', '4', '5']);
    t.ok(function () { return seen(1) && !car(); }, 'then the one to the left, and no cursor yet');
    t.tap('Cursor left').tap('Cursor left').tap('Cursor left').ok(function () { return car() && seen(2); }, 'three steps: the cursor shows, with both keys');
    keys(t, ['7']);
    shows(t, '127+45', '= 172');
    keys(t, ['⌫', '⌫']);
    shows(t, '1+45', '= 46');
    // an operator before another takes its place; Cursor right goes on
    keys(t, ['×']);
    shows(t, '1×45', '= 45');
    t.tap('Cursor right');
    keys(t, ['.', '=']);
    shows(t, '4.5', '1×4.5 =');
    t.ok(function () { return !car(); }, 'no cursor after =');
    // a finished sum comes back; a tap puts the cursor between two digits
    t.tap('Cursor left');
    shows(t, '1×4.5');
    t['do']('tap before the ×', function () {
      var v = K.one('.cd-val'), r = document.createRange(), b, ev = document.createEvent('MouseEvents');
      r.setStart(v.firstChild, 1); r.setEnd(v.firstChild, 2);
      b = r.getBoundingClientRect();
      ev.initMouseEvent('click', true, true, window, 1, b.left + 1, b.top + 5, b.left + 1, b.top + 5, false, false, false, false, 0, null);
      v.dispatchEvent(ev);
    });
    keys(t, ['0', '=']);
    shows(t, '45', '10×4.5 =');
    // it never stands inside a function's name; the arrow keys move it too
    t.tap('Scientific');
    keys(t, ['C', 'sin', '3', '0', ')']);
    t['do']('four times ←', function () { for (var i = 0; i < 4; i++) ST.key(document, 'keydown', 37); });
    keys(t, ['2']);
    shows(t, '2sin(30)', '= 1');
    t['do']('→', down(39));
    keys(t, ['⌫']);
    t.ok(function () { return val() === '230)' || val(); }, '⌫ takes the whole name');
    keys(t, ['C']);
    shows(t, '0', '');
    // the thousands apart: gaps, not characters
    keys(t, '1234567');
    shows(t, '1234567');
    t.ok(function () { return K.one('.cd-val').querySelectorAll('.cd-gp').length === 2; }, '1 234 567 has two gaps')
      .tap('More').tap('How numbers are shown').tap('Thousands apart').noOverlay()
      .ok(function () { return !K.one('.cd-val').querySelector('.cd-gp'); }, 'and none when that is off')
      .kv('calculator', 'group', function (v) { return v === false; });
    K.restore(t);
  });

  T('High contrast: an example stays grey, and a graph’s figures are black', function (t) {
    fresh(t);
    K.set(t, { contrast: 5 });
    t.until(function () { return /t-contrast/.test(document.body.className); }, 'High contrast is on')
      .tap('Everyday sums').tap('Loan').see('The answer appears here as you type.')
      .ok(function () {
        var hint = window.getComputedStyle(K.one('.clv-hint')).color;
        return hint === 'rgb(118, 118, 118)' || hint;
      }, 'an example doesn’t look like something you typed')
      .do(function () {
        var fns = ['x^2'], d = KOS.graph.draw({ fns: fns, win: KOS.graph.fit(fns), marks: [] }, 446, 250, 19), box = document.createElement('div');
        box.id = 'gr-try'; box.innerHTML = d.html; document.body.appendChild(box);
      }, 'draw a graph')
      .ok(function () {
        var n = document.querySelectorAll('#gr-try .gr-num'), bad = [];
        U.each(n, function (e) { var c = window.getComputedStyle(e).fill; if (!/^(#000(000)?|rgb\(0, 0, 0\))$/.test(c)) bad.push(c); });
        document.body.removeChild(document.getElementById('gr-try'));
        return n.length > 3 && !bad.length || n.length + ' ' + bad.join(' ');
      }, 'the figures are black');
    K.restore(t);
  });

  T('Everyday sums: a tip, what can’t be, every one of them, and an answer that goes on', function (t) {
    fresh(t);
    t.tap('Everyday sums').tap('Tip and split')
      .see('The answer appears here as you type.')
      .ok(function () {
        // the hint stands where the number will: at the right, on its line
        var i = K.one('[aria-label="The bill"]'), p = i.parentNode.querySelector('.clv-hint'), a = i.getBoundingClientRect(), b = p.getBoundingClientRect(), cs = window.getComputedStyle(p);
        return ST.norm(p.textContent) === '48.50' && p.offsetHeight > 0 && cs.textAlign === 'right' && Math.abs(a.right - b.right) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1 && !i.placeholder || JSON.stringify([p.textContent, a.right, b.right, a.top, b.top, a.height, b.height, i.placeholder]);
      }, 'the hint is where the number will be')
      .type('$[aria-label="The bill"]', '48,50')
      .ok(function () { return !K.one('[aria-label="The bill"]').parentNode.querySelector('.clv-hint').offsetHeight; }, 'and goes when there is one')
      .until(function () { return K.text('.clv-main b') === '26.68'; }, '48.50 with 10% for two: 26.68 each')
      .see('Together').see('53.35')
      .ok(function () {
        var c = document.querySelector('.kb-caret'), f = document.activeElement, r, x;
        if (!c || c.style.display === 'none' || !f || f.tagName !== 'INPUT') return true; // no KindleOS keyboard here
        r = f.getBoundingClientRect(); x = c.getBoundingClientRect().left;
        return x > r.right - 6 && x <= r.right + 1 || Math.round(x) + ' of ' + Math.round(r.right);
      }, 'the keyboard’s cursor is at the end of a number on the right')
      .type('$[aria-label="People"]', '0').see('People is a whole number, 1 or more')
      .type('$[aria-label="People"]', '3')
      .until(function () { return K.text('.clv-main b') === '17.78'; }, 'for three: 17.78')
      .tap('$.clv-main')
      .until(function () { return !!K.one('.cd-val'); }, 'back in the Calculator');
    shows(t, '17.7833333333', 'Tip and split');
    keys(t, ['×', '3', '=']);
    shows(t, '53.35', '17.7833333333×3 =');
    t.tap('Everyday sums').tap('Tip and split')
      .ok(function () { return K.one('[aria-label="People"]').value === '3' && K.one('[aria-label="The bill"]').value === '48,50'; }, 'the lines are kept')
      .type('$[aria-label="Tip %"]', '20')
      .until(function () { return /^19\.40?$/.test(K.text('.clv-main b')) || 'it says ' + K.text('.clv-main b'); }, '20% for three: 19.40')
      .ok(function () { K.one('.clv-main').parentNode.querySelector('.list .row').setAttribute('data-first', '1'); return true; }, 'the lines under it')
      .tap('$.row[data-first]')
      .until(function () { return !!K.one('.cd-val') && K.text('.cd-val') === '9.7' || (K.one('.cd-val') ? K.text('.cd-val') : 'still there'); }, 'a line under the answer goes on too: the tip, 9.70')
      .tap('Everyday sums');
    U.each(KOS.sums.list, function (it) {
      if (it.id === 'tip') return;
      t.tap(it.title);
      U.each(it.lines, function (l) { t.type('$[aria-label="' + l[1] + '"]', l[2]); });
      t.until(function () { return !!K.one('.clv-main b') && K.one('.clv-main b').scrollWidth <= K.one('.clv-main b').clientWidth; }, it.title + ': its example has an answer that fits')
        .tap('$.clv-main').until(function () { return !!K.one('.cd-val'); }, 'and goes on in the Calculator').tap('Everyday sums');
    });
    K.restore(t);
  }, { timeout: 240000 }); // twelve sums, some 8 s each on the Kindle

  // ------------------------------------------------------ the converters

  function bare(s) { return ST.norm(s).replace(/\s/g, ''); }
  // the two lines as they stand: "1 m = 3.2808399 ft"
  function line() {
    var n = K.all('.cvt-n'), u = K.all('.cvt-u b');
    return n.length === 2 && u.length === 2 ? bare(n[0].textContent) + ' ' + ST.norm(u[0].textContent) + ' = ' + bare(n[1].textContent) + ' ' + ST.norm(u[1].textContent) : 'no converter on the screen';
  }
  function says(t, s) {
    return t.until(function () {
      var bad = K.all('.cvt-n, .cvt-c b, .cvt-u b').filter(function (el) { return el.scrollWidth > el.clientWidth + 1; });
      return line() !== s ? line() : bad.length ? 'cut off: ' + ST.norm(bad[0].textContent) : true;
    }, s);
  }
  function kind(name) { return '$.cvt-kinds [aria-label="' + name + '"]'; }
  // a unit or a currency in the chooser that is open, by its sign
  function choice(sign) {
    return function () {
      return K.all('.cvt-pick [data-kind], .cvt-list .row').filter(function (c) { var s = c.querySelector('small') ? c.querySelector('b').textContent : c.querySelector('.cvt-code').textContent; s = ST.norm(s); return s === sign || s.slice(-sign.length - 1) === ' ' + sign; })[0];
    };
  }
  function choose(t, i, sign) {
    t.step('the ' + (i ? 'second' : 'first') + ' unit', function (done) { var u = K.all('.cvt-u')[i]; if (!u) return done('no unit to tap'); u.click(); setTimeout(done, 250); });
    return t.until(function () { return !!choice(sign)(); }, sign + ' is offered').step('choose ' + sign, function (done) { choice(sign)().click(); setTimeout(done, 250); });
  }
  function net(t, args) { return t.kernel('rates-net', args); }

  T('Units: every kind by its icon, both units from their sheets, the keys, swap, and an answer that goes on', function (t) {
    fresh(t);
    keys(t, ['1', '2', '.', '5']);
    t.tap('Units').until(function () { return K.all('.cvt-kinds .cvt-c').length === KOS.convert.KINDS.length; }, 'an icon for each kind');
    says(t, '12.5 m = 41.010499 ft');
    U.each(KOS.convert.KINDS, function (k) {
      t.tap(kind(k[1])).ok(function () { return K.all('.cvt-kinds .on').length === 1 && K.one('.cvt-kinds .on').getAttribute('aria-label') === k[1] && new RegExp('^12\\.5 ' + k[4][0].replace(/[°²]/g, '.') + ' = −?[\\d.E−+]+ ' + k[4][1].replace(/[°²]/g, '.') + '$').test(line()) || line(); }, k[1] + ': ' + k[4].join(' into '));
      t.ok(function () { return keyEl(k[0] === 'temp' ? '±' : '00') && !keyEl(k[0] === 'temp' ? '00' : '±'); }, k[0] === 'temp' ? '± only for temperatures' : '00');
      // every unit of the kind in the second sheet, with the answer in it
      t.step('the answers in every unit of ' + k[1], function (done) { K.all('.cvt-u')[1].click(); setTimeout(done, 250); })
        .until(function () {
          var c = K.all('.cvt-pick [data-kind]'), all = KOS.maths.units[k[0]], bad = '';
          U.each(c, function (x, i) { if (all[i] && (ST.norm(x.querySelector('small').textContent) !== all[i][2] || !/^−?[\d.\sE−+\-]+ /.test(ST.norm(x.querySelector('b').textContent)))) bad = ST.norm(x.textContent); if (x.querySelector('b').scrollWidth > x.querySelector('b').clientWidth + 1) bad = 'cut off: ' + ST.norm(x.textContent); });
          return c.length === all.length && !bad || c.length + ' of ' + all.length + ' ' + bad;
        }, 'all of them, with their answers')
        .step('the last one', function (done) { var c = K.all('.cvt-pick [data-kind]'); c[c.length - 1].click(); setTimeout(done, 200); })
        .noOverlay()
        .ok(function () { var a = KOS.maths.units[k[0]]; return line().slice(-a[a.length - 1][0].length - 1) === ' ' + a[a.length - 1][0] || line(); }, 'into the last one');
    });
    t.tap(kind('Weight'));
    choose(t, 0, 'g'); choose(t, 1, 'oz');
    says(t, '12.5 g = 0.44092452 oz');
    t.ok(function () {
      var u = K.all('.cvt-u')[1].getBoundingClientRect(), n = K.all('.cvt-n')[1], r = document.createRange(), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
      r.selectNodeContents(n);
      var gap = r.getBoundingClientRect().left - u.right;
      return gap >= rem * 0.5 || 'the figure stands ' + gap.toFixed(1) + ' px from the unit’s box';
    }, 'the long figure keeps clear of the unit’s box');
    // the first key writes over what was there; the next ones go on
    keys(t, ['2', '5', '0']); says(t, '250 g = 8.8184905 oz');
    keys(t, ['⌫']); says(t, '25 g = 0.88184905 oz');
    keys(t, ['.', '.', '5', '.']); says(t, '25.5 g = 0.89948603 oz');
    keys(t, ['C']); says(t, '0 g = 0 oz');
    keys(t, ['.', '5']); says(t, '0.5 g = 0.017636981 oz');
    keys(t, ['C', '00', '0', '7', '00']); says(t, '700 g = 24.691773 oz');
    t.tap('$[aria-label="Swap the two"]'); says(t, '700 oz = 19844.666 g');
    keys(t, ['1']); says(t, '1 oz = 28.349523 g');
    // the unit of the other line: they change places
    choose(t, 0, 'g'); says(t, '1 g = 0.035273962 oz');
    choose(t, 1, 'g'); says(t, '1 oz = 28.349523 g');
    t.tap('$[aria-label="Go on with the answer in the Calculator"]').until(function () { return !!K.one('.cd-val'); }, 'the Calculator');
    shows(t, '28.349523125', '1 oz in g');
    keys(t, ['×', '4', '=']);
    shows(t, '113.3980925', '28.349523125×4 =');
    t.tap('Units'); says(t, '113.3980925 oz = 3214.7818 g');
    t.tap('$.cvt-n.tap').until(function () { return !!K.one('.cd-val'); }, 'the answer itself goes on too');
    shows(t, '3214.78184566', '113.3980925 oz in g');
    keys(t, ['C']);
    t.tap('Units').tap(kind('Temperature')); // kept from before
    keys(t, ['4', '0', '±']);
    says(t, '−40 °C = −40 K'.replace('−40 K', '233.15 K'));
    choose(t, 1, '°F'); says(t, '−40 °C = −40 °F');
    keys(t, ['±']); says(t, '40 °C = 104 °F');
    keys(t, ['C', '0', '±']); says(t, '0 °C = 32 °F');
    keys(t, ['1', '±', '⌫', '⌫']); says(t, '0 °C = 32 °F');
    keys(t, ['3', '±']);
    t.tap(kind('Length')).ok(function () { return /^3 m = /.test(line()) || line(); }, 'no minus where there is none')
      .kv('calculator', 'convert', function (v) { return v.kind === 'length' && v.n === '3' && v.pairs.mass.join() === 'oz,g' && v.pairs.temp.join() === '°C,°F'; })
      .back().until(function () { return !!K.one('.cd-val'); }, 'Back: the Calculator')
      .launch('calculator', { convert: 'speed', from: 'mph', to: 'km/h', n: '60' });
    says(t, '60 mph = 96.56064 km/h');
    K.restore(t);
  }, { timeout: 240000 });

  T('Units and currencies: every name whole in its box, in fewer words where the text is large', function (t) {
    fresh(t, false, true, ['textScale', 'bigTargets', 'font']);
    U.each([[1, false, 'sans'], [1, false, 'mono'], [1.4, true, 'sans'], [1.4, true, 'serif'], [1.4, true, 'mono']], function (l) {
      var look = Math.round(l[0] * 100) + '%, ' + l[2];
      K.set(t, { textScale: l[0], bigTargets: l[1], font: l[2] });
      t.home().launch('calculator').tap('Units').until(function () { return K.all('.cvt-u small').length === 2; }, 'the two units, ' + look).wait(300)
        .ok(function () {
          var box = K.one('.cvt-u small'), was = box.textContent, bad = [], units = [], n = 0;
          function look(name) {
            KOS.convert.named(box, name);
            var got = box.textContent;
            n++;
            if (box.scrollWidth > box.clientWidth + 1) bad.push('cut: ' + got);
            return got;
          }
          var sign = K.one('.cvt-u b'), before = sign.textContent;
          for (var k in KOS.maths.units) U.each(KOS.maths.units[k], function (u) {
            units.push(u[2]);
            KOS.convert.signed(sign, u[0]);
            if (sign.scrollWidth > sign.clientWidth) bad.push('cut: ' + u[0]);
          });
          KOS.convert.signed(sign, before);
          // ("Metres a second" is no "Second": a unit has its own few words)
          U.each(units, function (u) { var got = look(u); if (got !== u && u.indexOf(' ') > 0 && got.toLowerCase() === u.replace(/^.* /, '').toLowerCase() && !/^Average /.test(u)) bad.push(u + ' is not “' + got + '”'); });
          for (var c in KOS.money.NAMES) look(KOS.money.NAMES[c]);
          box.textContent = was;
          return n > 200 && !bad.length || n + ' names, ' + bad.slice(0, 8).join(', ');
        }, 'every name whole, ' + look)
        .ok(function () {
          var bad = [];
          U.each(K.all('.cvt-l'), function (l, i) {
            var u = l.querySelector('.cvt-u').getBoundingClientRect(), n = l.querySelector('.cvt-n').getBoundingClientRect();
            if (n.left < u.right) bad.push(i + ': unit ' + Math.round(u.right) + ' ' + Math.round(u.top) + ', number ' + Math.round(n.left) + ' ' + Math.round(n.top));
          });
          if (bad.length) return !bad.length || bad.join('; ');
          return ST.storeKit.inMiddle('.cvt-n', { up: true, box: function (el) { return el.parentNode.parentNode.querySelector('.cvt-u') || el.parentNode.querySelector('.cvt-u'); } })(document);
        }, 'each number beside its unit, its figures on the unit’s middle, ' + look);
    });
    K.restore(t);
  }, { timeout: 90000 });

  T('Units, oddly used: twelve digits, nothing, no answer, what was kept is broken, taps faster than the page', function (t) {
    fresh(t);
    t.tap('Units');
    keys(t, '9999999999999999'.split('')); says(t, '999999999999 m = 3280839900000 ft');
    keys(t, ['.', '5']); says(t, '999999999999. m = 3280839900000 ft');
    t.tap(kind('Data')); says(t, '999999999999. GB = 1E+15 MB');
    t.tap(kind('Fuel'));
    keys(t, ['C']); says(t, '0 l/100 km = — mpg');
    t.tap('$[aria-label="Go on with the answer in the Calculator"]').toast('There is no answer to go on with');
    keys(t, ['5']); says(t, '5 l/100 km = 47.042917 mpg');
    t.step('a second unit whose answers don’t exist', function (done) { keyEl('C').click(); K.all('.cvt-u')[1].click(); setTimeout(done, 250); })
      .ok(function () { var b = K.all('.cvt-pick .cvt-c b'); return b.length === 4 && ST.norm(b[1].textContent) === 'km/l'; }, 'the units without a number')
      .step('tap twice', function (done) { var c = K.all('.cvt-pick .cvt-c')[1]; c.click(); c.click(); setTimeout(done, 250); }).noOverlay();
    says(t, '0 l/100 km = — km/l');
    t['do']('forty swaps and kinds in one go', function () {
      for (var i = 0; i < 40; i++) { K.one('[aria-label="Swap the two"]').click(); K.all('.cvt-kinds .cvt-c')[i % 12].click(); }
    }).ok(function () { return K.all('.cvt-kinds .on').length === 1; }, 'one kind is on');
    U.each([['a text', 'x'], ['a list', [1, 2]], ['a number', 7], ['nothing', null], ['true', true],
      ['wrong insides', { kind: 'love', n: '12abc', pairs: { length: ['parsec', 'm'], mass: 5, temp: ['K'] } }], ['lists for texts', { kind: ['temp'], n: { a: 1 }, pairs: 'x' }],
      ['a unit twice', { kind: 'length', n: '1', pairs: { length: ['m', 'm'] } }], ['no number', { kind: 'mass', n: '-', pairs: [] }]], function (b) {
      t.home();
      K.put(t, 'calculator', 'convert', b[1]);
      t.launch('calculator').tap('Units').ok(function () { return /^1 .+ = [\d.]+ /.test(line()) || line(); }, 'kept was ' + b[0] + ': it opens and counts');
      t.tap(kind('Temperature')).tap(kind('Weight')).ok(function () { return line() === '1 kg = 2.2046226 lb' || line(); }, 'and goes on');
    });
    K.restore(t);
  }, { timeout: 200000 });

  T('Currency: the amount in those used lately, any other from the list, swap, the note, and an answer that goes on', function (t) {
    fresh(t, false, true, ['textScale', 'bigTargets']);
    K.set(t, { textScale: 1, bigTargets: false }); // (three of them at the largest text)
    net(t, { net: '', forget: true });
    t.tap('Currency').until(function () { return K.all('.cvt-money .cvt-c').length === 6; }, 'six amounts');
    says(t, '1 EUR = 1.25 USD');
    keys(t, ['4', '8', '.', '5']);
    says(t, '48.5 EUR = 60.63 USD');
    t.ok(function () { var c = K.all('.cvt-money .cvt-c').map(function (x) { return bare(x.textContent); }).join(' '); return /^USD60\.63 GBP38\.80 CHF46\.56 JPY7760 CNY/.test(c) || c; }, 'in six currencies, yen without cents')
      .ok(function () { return new RegExp('^1 EUR = 1\\.25 USD').test(ST.norm(K.one('.cvt-note').textContent)) && K.one('.cvt-note').textContent.indexOf('Rates of ' + KOS.money.when(KOS.money.now()) + ', by exchangerate-api.com') > 0 || K.text('.cvt-note'); }, 'one euro, the day, and who says so')
      .tap('$.cvt-money [aria-label="British pound"]');
    says(t, '48.5 EUR = 38.80 GBP');
    t.ok(function () { return K.text('.cvt-money .on small') === 'GBP' && K.all('.cvt-money .cvt-c')[1] === K.one('.cvt-money .on'); }, 'it is marked where it stood')
      .tap('$[aria-label="Swap the two"]');
    says(t, '48.5 GBP = 60.63 EUR');
    t.ok(function () { return !K.one('.cvt-money [aria-label="British pound"]'); }, 'the one it comes from is not among the answers');
    // the list: those used first, the answers in the second one only
    choose(t, 1, 'JPY'); says(t, '48.5 GBP = 9700 JPY');
    t.step('the first list', function (done) { K.all('.cvt-u')[0].click(); setTimeout(done, 300); })
      .until(function () { return K.all('.cvt-list .row').length > 12 && !K.one('.cvt-list .r-end'); }, 'every currency, no amounts')
      .ok(function () { return K.text('.cvt-code.on') === 'GBP'; }, 'the chosen one is marked')
      .type('Find a currency', 'zzz').see('No such currency')
      .type('Find a currency', 'dollar').until(function () { var l = K.titles(); return l.length > 2 && l.every(function (x) { return /dollar/i.test(x); }) || l.join(', '); }, 'by name')
      .type('Find a currency', '€').until(function () { return K.titles().join() === 'Euro' || K.titles().join(); }, 'by sign')
      .type('Find a currency', 'chf').until(function () { return K.titles().join() === 'Swiss franc' || K.titles().join(); }, 'by code')
      .tap('Swiss franc');
    says(t, '48.5 CHF = 8083 JPY');
    keys(t, ['0']); says(t, '0 CHF = 0 JPY');
    keys(t, ['C', '1', '00', '00', '00', '00', '0', '00', '0']); says(t, '100000000000 CHF = 16666666670000 JPY');
    choose(t, 1, 'CHF'); says(t, '100000000000 JPY = 600000000.00 CHF');
    keys(t, ['C', '1']); says(t, '1 JPY = 0.006 CHF');
    keys(t, ['2', '⌫', '0', '00']);
    t.tap('$[aria-label="Go on with the answer in the Calculator"]').until(function () { return !!K.one('.cd-val'); }, 'the Calculator');
    shows(t, '6', '1000 JPY in CHF');
    t.kv('calculator', 'money', function (v) { return v.from === 'JPY' && v.to === 'CHF' && v.n === '1000' && v.used.length <= 12; })
      .launch('calculator', { money: true, from: 'EUR', to: 'USD', n: '20' });
    says(t, '20 EUR = 25.00 USD');
    K.restore(t);
  }, { timeout: 200000 });

  T('Currency without a connection: none yet, a hotel’s page, old ones with their day, the second list; new ones by themselves once online', function (t) {
    fresh(t);
    net(t, { net: 'down', forget: true });
    K.put(t, 'calculator', 'rates', null);
    t.tap('Currency').see('No exchange rates yet').see('they work without Wi-Fi too')
      .ok(function () { return !K.one('.cvt-pad'); }, 'no keys without rates');
    net(t, { net: 'rubbish' });
    t.tap('Try again').until(function () { return /wasn’t a list of exchange rates/.test(ST.textIn()); }, 'a hotel’s sign-in page is no list');
    net(t, { net: 'ecb' });
    t.tap('Try again'); says(t, '1 EUR = 2.50 USD');
    t.see('by European Central Bank');
    // three days without Wi-Fi: the old ones, and it says how old
    net(t, { net: 'down', hours: 73 });
    t.home().launch('calculator').tap('Currency'); says(t, '1 EUR = 2.50 USD');
    t.until(function () { return (KOS.settings.get('textScale') > 1 ? /, by European Central Bank$/ : /, 3 days old, by/).test(ST.norm(K.text('.cvt-note'))) || K.text('.cvt-note'); }, 'three days old (at the largest text the date and who says so)')
      .ok(function () { var l = K.one('.cvt-note').childNodes[1]; return l.scrollWidth <= l.clientWidth + 1 || 'cut'; }, 'and nobody’s name is cut')
      .tap('New rates').until(function () { return ST.toasts.length && /exchange rates/.test(ST.toasts[ST.toasts.length - 1].text); }, 'asked for new ones: it says why not');
    says(t, '1 EUR = 2.50 USD');
    // back online: they come without a tap, in the page that is open
    net(t, { net: '', back: true });
    says(t, '1 EUR = 1.25 USD');
    t.ok(function () { return !/days old/.test(K.text('.cvt-note')) || K.text('.cvt-note'); }, 'and are today’s')
      .tap('New rates').toast('These are the newest rates');
    // a copy that is broken here or on the way
    U.each([['a text', 'x'], ['no rates', { base: 'EUR' }], ['a rate of 0', { base: 'EUR', rates: { EUR: 1, USD: 0 } }], ['texts', { base: 'EUR', rates: { EUR: 1, USD: '1.1' } }], ['a list', []]], function (b) {
      t.home();
      K.put(t, 'calculator', 'rates', b[1]);
      K.put(t, 'calculator', 'money', b[1] === 'x' ? { n: 5, from: 'XXX', to: {}, used: 'abc' } : b[1]);
      t.launch('calculator').tap('Currency').until(function () { return /^[15] EUR = [\d.]+ USD$/.test(line()) || line(); }, 'kept was ' + b[0] + ': it asks again and counts');
    });
    // left before the answer
    K.put(t, 'calculator', 'rates', null);
    K.fake(t, '/api/rates', 'no answer', null, 700);
    t.home().launch('calculator').tap('Currency').back().until(function () { return !!K.one('.cd-val'); }, 'left at once').wait(900)
      .ok(function () { return !!K.one('.cd-val') && !/No exchange rates/.test(ST.textIn()); }, 'the late answer changes nothing');
    K.unfake(t);
    net(t, { net: '' });
    K.restore(t);
  }, { timeout: 240000 });

  T('Kept in a note: a graph and a solution, drawn there too', function (t) {
    K.save(t, KEYS.concat(NOTES), []);
    K.put(t, 'notes', 'items', []);
    K.put(t, 'calculator', 'history', []);
    t.launch('calculator', { plot: { fns: ['x^2', '2x'] } })
      .tap('More').tap('Keep it in a note').toast('Kept in Notes')
      .kv('notes', 'items', function (l) { return l.length === 1 && l[0].title === 'Graph of y = x²' && /^```graph\nx\^2\n2x\nx: .+ to .+\ny: .+ to .+\n```$/.test(l[0].body) || JSON.stringify(l); })
      .ok(function () { return (KOS.ui.markdown(KOS.kv('notes').peek('items', [])[0].body).match(/class="gr-card"/g) || []).length === 1; }, 'the note draws it');
    t.launch('calculator', { solve: 'x^2 = 9' })
      .tap('More').tap('Keep it in a note').toast('Kept in Notes')
      .kv('notes', 'items', function (l) { return l.length === 2 && l[0].title === 'x² = 9' && /x = −3 or x = 3/.test(l[0].body) && /```graph/.test(l[0].body) || JSON.stringify(l); });
    K.restore(t);
  });

  T('The keyboard: digits, operators, Enter, Backspace; nothing once Calculator is closed', function (t) {
    fresh(t);
    chars(t, '12+3');
    shows(t, '12+3', '= 15');
    t['do']('Enter', down(13));
    shows(t, '15', '12+3 =');
    chars(t, '*');
    shows(t, '15×');
    t['do']('x is ×, then -', function () { ST.key(document, 'keypress', 120); ST.key(document, 'keypress', 45); });
    shows(t, '15×−');
    t['do']('Backspace', down(8));
    shows(t, '15×');
    chars(t, '4=');
    shows(t, '60', '15×4 =');
    chars(t, '/4');
    shows(t, '60÷4');
    chars(t, '=');
    shows(t, '15');
    chars(t, '(1,5)^2');
    shows(t, '(1.5)^2', '= 2.25');
    t['do']('Enter', down(13));
    shows(t, '2.25', '(1.5)^2 =');
    chars(t, '%');
    shows(t, '2.25%', '= 0.0225');
    t['do']('a letter does nothing', press(97));
    shows(t, '2.25%');
    t['do']('Enter', down(13));
    shows(t, '0.0225');
    chars(t, '.5');
    shows(t, '0.5');
    t.home()
      ['do']('type with Calculator closed', function () { ST.key(document, 'keypress', 57); ST.key(document, 'keydown', 13); })
      .kv('calculator', 'history', function (v) { return v.length === 5; })
      .launch('calculator');
    shows(t, '0', '');
    K.restore(t);
  });

  T('The 2nd key: inverses, powers, roots, hyperbolics, the memory; a/b shows fractions', function (t) {
    fresh(t, true);
    function on(label, want) { return t.ok(function () { return U.hasClass(keyEl(label), 'on') === want; }, label + (want ? ' is on' : ' is off')); }
    on('2nd', false);
    t.tap('2nd');
    on('2nd', true);
    t.ok(function () { return ['sin⁻¹', 'cos⁻¹', 'tan⁻¹', 'eˣ', '10ˣ', '∛', 'x³', 'x⁻¹', 'log₂', 'sinh', 'cosh', 'tanh', 'M+', 'MR', 'MC', 'nPr'].every(keyEl) && !keyEl('sin'); }, 'the second meanings show');
    t.tap('2nd');
    on('2nd', false);
    t.ok(function () { return !!keyEl('sin') && !keyEl('sin⁻¹'); }, 'and go again');
    calc(t, ['2nd', 'sin⁻¹', '.', '5', '='], '30', 'sin⁻¹(0.5) =');
    on('2nd', false); // for one key
    calc(t, ['2nd', 'cos⁻¹', '.', '5', '='], '60');
    calc(t, ['2nd', 'tan⁻¹', '1', '='], '45');
    calc(t, ['2nd', 'eˣ', '1', '='], '2.71828182846', 'e^(1) =');
    calc(t, ['3', '2nd', '10ˣ', '2', '='], '300', '3×10^(2) =');
    calc(t, ['2nd', '∛', '2', '7', '='], '3');
    calc(t, ['2', '2nd', 'x³', '='], '8');
    calc(t, ['4', '2nd', 'x⁻¹', '='], '0.25', '4^(−1) =');
    calc(t, ['4', '2nd', 'x⁻¹', '⌫'], '4');
    calc(t, ['2nd', 'log₂', '8', '='], '3');
    calc(t, ['2nd', 'sinh', '0', '='], '0');
    calc(t, ['2nd', 'cosh', '0', '='], '1');
    calc(t, ['2nd', 'tanh', '0', '='], '0');
    calc(t, ['5', 'x!', '='], '120', '5! =');
    calc(t, ['|x|', '−', '3', '='], '3', 'abs(−3) =');
    calc(t, ['5', 'nCr', '2', '='], '10', '5 nCr 2 =');
    calc(t, ['5', 'nCr', '⌫'], '5');
    calc(t, ['5', '2nd', 'nPr', '2', '='], '20');
    calc(t, ['1', '0', 'mod', '3', '='], '1');
    calc(t, ['nCr'], '0');
    calc(t, ['2', 'EE', '3', '='], '2000', '2E3 =');
    calc(t, ['2', 'EE', '−', '3', '='], '0.002');
    calc(t, ['2', '×', 'EE'], '2×');
    // Ans right after a number multiplies
    calc(t, ['6', '=', 'C', '2', 'Ans'], '2×6', '= 12');
    // the memory: adds up, comes back, is kept, is emptied
    keys(t, ['C', '2nd', 'MR']);
    t.toast('The memory is empty');
    calc(t, ['7', '2nd', 'M+'], '7');
    t.toast('Memory: 7');
    keys(t, ['C', '3', '2nd', 'M+']);
    t.toast('Memory: 10').kv('calculator', 'mem', function (v) { return v === 10; });
    calc(t, ['2', '×', '2nd', 'MR', '='], '20', '2×10 =');
    keys(t, ['2nd', 'MC']);
    t.toast('Memory cleared').kv('calculator', 'mem', function (v) { return v === null; });
    // fractions: the same result, written exactly
    calc(t, ['1', '÷', '3', '+', '1', '÷', '6', '='], '0.5');
    t.tap('a/b');
    on('a/b', true);
    shows(t, '1/2');
    keys(t, ['+', '1', '=']);
    shows(t, '3/2', '0.5+1 =');
    calc(t, ['√', '2', '='], '1.41421356237');
    t.kv('calculator', 'frac', function (v) { return v === true; }).tap('a/b');
    on('a/b', false);
    K.restore(t);
  });

  T('More: a number other ways, constants, how numbers are shown', function (t) {
    fresh(t, true);
    calc(t, ['3', '6', '0', '='], '360');
    t.tap('More').see('This number, other ways').tap('This number, other ways')
      .ok(function () {
        var o = {};
        K.all('.sheet .row').forEach(function (r) { o[K.sub(r)] = ST.norm(r.querySelector('.r-title').textContent); });
        return o.Hexadecimal === '168' && o.Binary === '101101000' && o.Octal === '550' && o['Prime factors'] === '2^3 × 3^2 × 5' && o.Scientific === '3.6E2' && o.Engineering === '360E0' || JSON.stringify(o);
      }, 'hexadecimal, binary, octal, prime factors, E notation')
      .tap('$.scrim').noOverlay();
    keys(t, ['C']);
    t.tap('More').tap('Constants').see('Speed of light')
      .ok(function () {
        var bad = [], rows = K.all('.sheet .row');
        rows.forEach(function (r) { if (!/ = [\d.,\s]+(E[−-]?\d+)?( \S+)?$/.test(K.sub(r))) bad.push(K.sub(r)); });
        return rows.length > 15 && !bad.length || rows.length + ' rows; ' + bad.join('; ');
      }, 'each constant with its sign, its number and its unit')
      .tap('Speed of light').noOverlay();
    shows(t, '299792458');
    keys(t, ['×', '2', '=']);
    shows(t, '599584916');
    t.tap('More').tap('How numbers are shown').tap('Scientific (1.25E4)').noOverlay();
    shows(t, '5.99584916E8');
    t.tap('More').tap('How numbers are shown').tap('Engineering (12.5E3)').noOverlay();
    shows(t, '599.584916E6');
    t.kv('calculator', 'format', function (v) { return v === 'eng'; })
      .tap('More').tap('How numbers are shown').tap('Normal (12500)').noOverlay();
    shows(t, '599584916');
    K.restore(t);
  });

  // ---- Graph

  function gkv() { return KOS.kv('calculator').peek('graph', {}); }
  function say() { return K.text('.clg-say'); }
  // drawn shapes: the kit's one() and all() only see what has an offsetHeight
  function drawn(sel) { return Array.prototype.slice.call(ST.layer().querySelectorAll(sel)); }
  function paths() { return drawn('.clg-fig .gr-line'); }
  // a tap at x, y of the graph's own numbers
  function tapGraph(t, x, y) {
    return t['do']('tap the graph at ' + x + ', ' + y, function () {
      var f = K.one('.clg-fig'), r = f.getBoundingClientRect(), e = f.querySelector('.gr-edge'), w = gkv().win;
      function n(a) { return parseFloat(e.getAttribute(a)); }
      var cx = r.left + n('x') + (x - w.x0) / (w.x1 - w.x0) * n('width'), cy = r.top + n('y') + (w.y1 - y) / (w.y1 - w.y0) * n('height');
      var ev = document.createEvent('MouseEvents');
      ev.initMouseEvent('click', true, true, window, 1, cx, cy, cx, cy, false, false, false, false, 0, null);
      f.dispatchEvent(ev);
    });
  }

  T('Graph: a function typed on the keypad is drawn, traced, zoomed, moved, listed and removed', function (t) {
    fresh(t);
    var win = null;
    t.tap('Graph')
      .see('Nothing plotted yet')
      .tap('Add a function')
      .ok(function () { return !!keyEl('Plot') && !!keyEl('x'); }, 'the keypad, with x and Plot');
    keys(t, ['Plot']);
    shows(t, '0', 'Nothing to work out');
    keys(t, ['sin', 'Plot']);
    shows(t, 'sin(', 'There is nothing in the brackets');
    keys(t, ['C', 'x', 'x²', '−', '4']);
    shows(t, 'x²−4', 'y = x² − 4');
    keys(t, ['Plot']);
    t.until(function () { return paths().length === 1; }, 'the curve is drawn')
      .kv('calculator', 'graph', function (g) { return g.fns.length === 1 && g.win.x0 < -2 && g.win.x1 > 2 && g.win.y0 < -4; })
      .ok(function () { return drawn('.clg-fig .gr-mark').length === 3; }, 'its two crossings and its lowest point are marked')
      .ok(function () { return /^Tap a curve to read it/.test(say()); }, 'a hint first');
    tapGraph(t, 2, 0);
    t.ok(function () { return /^x = 2, {1,2}y = 0/.test(say()) && /Crosses 0/.test(say()) || say(); }, 'a tap near a marked point reads that point');
    t.tap('Trace right').ok(function () { return /^x = 2\.\d+, /.test(say()) || say(); }, 'one step right')
      .tap('Trace left').ok(function () { return /^x = 2, /.test(say()) || say(); }, 'and back');
    t.ok(function () { return !!K.one('.clg-line') && !!K.one('.clg-dot'); }, 'the line and the dot are on the graph');
    t['do']('note the window', function () { win = gkv().win; })
      .tap('Zoom in').kv('calculator', 'graph', function (g) { return Math.abs((g.win.x1 - g.win.x0) * 2 - (win.x1 - win.x0)) < 1e-9 || JSON.stringify(g.win); })
      .tap('Zoom out').kv('calculator', 'graph', function (g) { return Math.abs(g.win.x0 - win.x0) < 1e-9; })
      ['do']('drag it 60 px to the right', function () {
        var f = K.one('.clg-fig'), r = f.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        [['mousedown', x], ['mousemove', x + 60], ['mouseup', x + 60]].forEach(function (m) {
          var ev = document.createEvent('MouseEvents');
          ev.initMouseEvent(m[0], true, true, window, 1, m[1], y, m[1], y, false, false, false, false, 0, null);
          f.dispatchEvent(ev);
        });
      })
      .kv('calculator', 'graph', function (g) { return g.win.x0 < win.x0 && Math.abs((g.win.x1 - g.win.x0) - (win.x1 - win.x0)) < 1e-9; })
      .tap('Fit').kv('calculator', 'graph', function (g) { return Math.abs(g.win.x0 - win.x0) < 1e-9; });
    // a typed x, also one outside the window
    t.tap('More').tap('The value at x = …').tap('Show').see('Type a number').type('$.dialog .input', 'one').tap('Show').see('That isn’t a number')
      .type('$.dialog .input', '1,5').tap('Show').noOverlay()
      .ok(function () { return /^x = 1.5, {1,2}y = −1.75/.test(say()) || say(); }, 'the value at a typed x')
      .tap('$.clg-say').type('$.dialog .input', '100').tap('Show').noOverlay()
      .ok(function () { return /^x = 100, {1,2}y = 9996/.test(say()) && gkv().win.x1 > 100 || say(); }, 'the graph goes there')
      .tap('Fit').tap('History').see('Graph').tap('y = x² − 4').noOverlay()
      .ok(function () { return /^Tap a curve/.test(say()) && paths().length === 1; }, 'the graph comes back from the history')
      .kv('calculator', 'history', function (v) { return v.length === 1 && v[0].kind === 'graph'; });
    t.tap('Points').see('Lowest nearby').see('(0, −4)').see('(2, 0)')
      .tap('Lowest nearby').noOverlay()
      .ok(function () { return /^x = 0, {1,2}y = −4/.test(say()) || say(); }, 'a point from the list is shown on the graph')
      .tap('Points').tap('$.sheet .switch').tap('$.scrim').noOverlay()
      .ok(function () { return drawn('.clg-fig .gr-mark').length === 0; }, 'the marks can go')
      .tap('Points').tap('$.sheet .switch').tap('$.scrim').noOverlay()
      .ok(function () { return drawn('.clg-fig .gr-mark').length === 3; }, 'and come back');
    t.tap('Table')
      .ok(function () { return K.all('.clg-table tr').length === 9; }, 'eight rows')
      .ok(function () { return K.all('.clg-table tr').some(function (r) { var c = r.querySelectorAll('td'); return c.length === 2 && c[0].textContent === '0' && c[1].textContent === '−4'; }); }, '0 gives −4')
      .tap('Higher').tap('Lower').tap('Finer').tap('$.scrim').noOverlay();
    // its derivative, the area, solving it, editing, removing
    function menu() { return t.tap('$.clg-fns .btn'); }
    menu().tap('Plot its derivative too').until(function () { return paths().length === 2; }, 'two curves')
      .ok(function () { return gkv().fns[1] === '2x' && !!paths()[1].getAttribute('stroke-dasharray'); }, '2x, dashed');
    menu().tap('Area under it…').type('$.dialog input', 'all').tap('Show').see('Write it like 0 to 3').type('$.dialog input', '0 to 3').tap('Show')
      .ok(function () { return /^Area −3/.test(say()) && !!drawn('.gr-area')[0] || say(); }, 'the area is shaded: −3');
    menu().tap('Edit');
    shows(t, 'x²−4');
    t.tap('Cancel').until(function () { return paths().length === 2; }, 'Cancel changes nothing');
    menu().tap('Remove').until(function () { return paths().length === 1; }, 'one left');
    t.tap('Function');
    keys(t, ['x', 'x³', '+', 'x', 'x⁻¹']);
    shows(t, 'x³+x^(−1)');
    keys(t, ['C', 'x', 'Plot']);
    t.until(function () { return paths().length === 2; }, 'another one')
      .tap('More').tap('Choose the window…').type('$.dialog input', '5').tap('Show').see('Write it like −10 to 10').type('$.dialog input', '-1 to 5').tap('Show')
      .kv('calculator', 'graph', function (g) { return g.win.x0 === -1 && g.win.x1 === 5; })
      .tap('More').tap('Area under the curve…').tap('Cancel').noOverlay()
      .home().launch('calculator')
      .until(function () { return paths().length === 2 && segOn('Graph')(); }, 'still there after closing');
    menu().tap('Solve it for 0').until(segOn('Solve'), 'Solve opens').see('x = 0');
    t.tap('Graph').tap('More').tap('Clear the graph').see('Nothing plotted yet');
    K.restore(t);
  }, { timeout: 150000 });

  T('Graph: every example opens; jumps are not joined; the page fits, with big text too', function (t) {
    fresh(t, false, true, ['textScale', 'bigTargets']);
    K.set(t, { textScale: 1, bigTargets: false });
    t.tap('Graph').tap('Examples').see('Algebra').see('Trigonometry').see('Growth').see('Physics and chance')
      .tap('Parabola and line').until(function () { return paths().length === 2; }, 'the example is drawn')
      .ok(function () { return drawn('.clg-fig text').some(function (e) { return e.textContent === '(4, 5)'; }); }, 'with the point where they meet')
      .tap('Examples').tap('Quadratic equation').see('x = 2 or x = 3')
      .tap('Examples').tap('Tangent')
      .until(function () { return paths().length === 1; }, 'the tangent')
      .ok(function () { return (paths()[0].getAttribute('d').match(/M/g) || []).length === 5 || (paths()[0].getAttribute('d').match(/M/g) || []).length + ' pieces'; }, 'five pieces: its jumps are gaps');
    function fits() {
      var sc = ST.layer().querySelector('.body');
      return sc.clientHeight > 0 && sc.scrollHeight <= sc.clientHeight + 1 || 'runs over by ' + (sc.scrollHeight - sc.clientHeight);
    }
    function even() {
      var f = K.one('.clg-fig'), e = f.querySelector('.gr-edge'), s = K.one('.clc-faces .seg').getBoundingClientRect(), r = f.getBoundingClientRect();
      var l = r.left + parseFloat(e.getAttribute('x')) - s.left - 1, g = s.right - (r.left + parseFloat(e.getAttribute('x')) + parseFloat(e.getAttribute('width'))) - 1;
      return Math.abs(l) <= 1 && Math.abs(g) <= 1 && Math.abs(l - g) <= 1 || 'left ' + l + ', right ' + g;
    }
    t.ok(fits, 'everything on one page').ok(even, 'the frame is level with the segment on both sides');
    K.set(t, { textScale: 1.4, bigTargets: false });
    t.launch('calculator').wait(300).ok(function () { return paths().length === 1; }, 'drawn at 140%').ok(function () { return K.one('.clg-fig').offsetHeight >= 9 * parseFloat(window.getComputedStyle(document.documentElement).fontSize) - 1; }, 'the graph keeps a good height at 140%').ok(even, 'and level with it');
    K.restore(t);
  });

  // ---- Solve

  T('Solve: equations typed on the keypad, their steps and graph, two unknowns, what can’t be read', function (t) {
    fresh(t);
    t.tap('Solve').ok(function () { return !!keyEl('Solve') && !!keyEl('y') && !!keyEl('z') && !!keyEl(';'); }, 'the keypad with x, y, z, ; and Solve');
    keys(t, ['Solve']);
    shows(t, '0', 'Nothing to solve');
    keys(t, ['3', '=', '3', 'Solve']);
    shows(t, '3=3', 'There is no x to find');
    keys(t, ['C', '2', 'x', '+', '3', '=', '=', '1', '1']);
    shows(t, '2x+3=11', 'Equation');
    keys(t, ['Solve']);
    t.see('2x + 3 = 11').see('x = 4').see('Divide by 2: x = 4')
      .kv('calculator', 'solve', function (v) { return v.eq === '2x+3=11'; })
      .kv('calculator', 'history', function (v) { return v[0].kind === 'solve' && v[0].result === 'x = 4'; })
      .ok(function () { return !!drawn('.gr-card .gr-svg')[0]; }, 'with its graph')
      .tap('Edit');
    shows(t, '2x+3=11');
    t.tap('Cancel').see('x = 4').tap('New');
    shows(t, '0');
    keys(t, ['x', '+', 'y', '=', '5', ';', 'x', '−', 'y', '=', '1', 'Solve']);
    t.see('x = 3, y = 2')
      .tap('New');
    keys(t, ['x', '+', 'y', '+', 'z', '=', '6', ';', 'x', '−', 'y', '=', '0', ';', 'z', '=', '2', 'Solve']);
    t.see('x = 2, y = 2, z = 2')
      .tap('New');
    keys(t, ['x', 'x²', '+', '1', '=', '0', 'Solve']);
    t.see('No real answer')
      .tap('More').tap('Edit the equation').tap('Cancel')
      .tap('History').ok(function () { return K.titles().join('|') === 'No real answer|x = 2, y = 2, z = 2|x = 3, y = 2|x = 4'; }, 'all in the history')
      .tap('x = 4').see('2x + 3 = 11')
      ['do']('open its graph', function () { K.one('.gr-open').click(); })
      .until(function () { return segOn('Graph')() && paths().length === 2; }, 'both sides, drawn in the Graph face')
      // Ans skips equations
      .tap('Scientific').tap('Ans').toast('No previous result');
    K.restore(t);
  });

  T('Opened with a sum, an equation or a graph; the settings of older versions are kept', function (t) {
    K.save(t, KEYS.concat(['calculator/sci', 'calculator/deg']), []);
    K.put(t, 'calculator', 'history', []);
    t['do']('a sum', function () { KOS.shell.launch('calculator', { expr: '12*7' }); });
    shows(t, '84', '12×7 =');
    t['do']('an equation', function () { KOS.shell.launch('calculator', { solve: 'x^2=9' }); })
      .see('x = −3 or x = 3')
      ['do']('a graph with an area', function () { KOS.shell.launch('calculator', { plot: { fns: ['x^2'] }, area: [0, 3] }); })
      .ok(function () { return /^Area 9/.test(say()) || say(); }, 'the area under x² from 0 to 3 is 9');
    K.put(t, 'calculator', 'face', '');
    K.put(t, 'calculator', 'angle', '');
    K.put(t, 'calculator', 'sci', true);
    K.put(t, 'calculator', 'deg', false);
    t.launch('calculator').ok(function () { return segOn('Scientific')() && !!keyEl('RAD'); }, 'scientific and radians, from the old settings');
    K.restore(t);
  });

  T('The maths engine on this device: known answers, exact fractions, derivatives, equations', function (t) {
    var M = KOS.maths;
    t.ok(function () {
      var bad = [];
      [['2+3×4', '14'], ['−2^2', '−4'], ['2^3^2', '512'], ['170!÷169!', '170'], ['√2×√2', '2'], ['52 nCr 5', '2598960'], ['−7 mod 3', '2'], ['|2−5|', '3'], ['sin(π÷6)', '0.5'], ['ln(e^3)', '3'], ['1E3+1', '1001']].forEach(function (x) {
        var g; try { g = M.fmt(M.value(x[0])); } catch (e) { g = e.message; }
        if (g !== x[1]) bad.push(x[0] + ' gave ' + g);
      });
      if (M.fractionText(M.fraction('1/3+1/6')) !== '1/2') bad.push('1/3+1/6');
      [['x^3', '3x²'], ['sin(2x)', '2cos(2x)'], ['ln(x)', '1/x']].forEach(function (x) { var g = M.show(M.derivative(M.parse(x[0]))); if (g !== x[1]) bad.push('derivative of ' + x[0] + ' gave ' + g); });
      [['x^2=2', 'x = −√2 or x = √2'], ['x^3-6x^2+11x-6=0', 'x = 1 or x = 2 or x = 3'], ['cos(x)=x', 'x ≈ 0.73908513'], ['2^x=8', 'x = 3']].forEach(function (x) { var g = M.solve(x[0]).answer; if (g !== x[1]) bad.push(x[0] + ' gave ' + g); });
      if (Math.abs(M.integral(M.fn(M.parse('sin(x)')), 0, Math.PI) - 2) > 1e-9) bad.push('the integral of sin');
      if (bad.length) throw new Error(bad.join('; '));
      return true;
    }, 'every answer is right');
    t.ok(function () {
      var words = ['how are you?', 'buy milk', '12', 'x', 'e-ink', 'plot of the film', 'a=b', '555 1234'];
      for (var i = 0; i < words.length; i++) if (M.ask(words[i])) throw new Error('“' + words[i] + '” was taken for maths');
      return true;
    }, 'ordinary words are left alone');
    t.ok(function () {
      var fns = ['sin(x)/x'], win = KOS.graph.fit(fns), marks = KOS.graph.marksOf(KOS.graph.points(fns, win)), top = false;
      U.each(marks, function (m) { if (m.text === '(0, 1)') top = true; });
      if (!top) return 'no top at (0, 1): ' + marks.map(function (m) { return m.text; }).join(' ');
      var d = KOS.graph.draw({ fns: fns, win: win, marks: marks }, 446, 250, 19), box = document.createElement('div'), bad = [];
      box.innerHTML = d.html;
      U.each(box.querySelectorAll('.gr-back'), function (r) {
        var y = +r.getAttribute('y'), x = +r.getAttribute('x');
        if (y < d.box.t + 2 || y + +r.getAttribute('height') > d.box.b - 2 || x < d.box.l + 2 || x + +r.getAttribute('width') > d.box.r - 2) bad.push(Math.round(x) + ',' + Math.round(y));
      });
      // the axis stops short of its own "0", when that is written (a curve through it: it isn't)
      var nil = [].filter.call(box.querySelectorAll('.gr-num'), function (e) { return e.textContent === '0' && +e.getAttribute('y') < d.box.b; })[0], nx = nil && +nil.getAttribute('x');
      U.each(box.querySelectorAll('line.gr-axis'), function (l) { if (nil && l.getAttribute('y1') === l.getAttribute('y2') && +l.getAttribute('x1') <= nx && +l.getAttribute('x2') >= nx) bad.push('the axis runs through its own 0'); });
      return !bad.length || bad.join('; ');
    }, 'the top of sin(x)/x is (0, 1), and no label rubs out the frame');
    t.ok(function () {
      // the small drawing of a chat or a note: every curve whole, and the top's
      // numbers there (on the Kindle two labels cut the curve, 2026-12-22)
      var bad = [];
      U.each(['sin(x)/x', 'x^3-3x', 'x^2-4\n2x', 'x^2-5x+6\nx-1', '1/x\nx'], function (src) {
        var box = document.createElement('div'), fns = src.split('\n'), want = { 'sin(x)/x': '(0, 1)', 'x^3-3x': '(\u22121, 2)' }[src];
        box.innerHTML = KOS.graph.block(src);
        var texts = [].map.call(box.querySelectorAll('text'), function (e) { return e.textContent; });
        if (want && texts.indexOf(want) < 0) bad.push(src + ': no ' + want + ' in ' + texts.join(' '));
        var win = JSON.parse(box.querySelector('.gr-card').getAttribute('data-graph')).win, e = box.querySelector('.gr-edge');
        function n(el, a) { return parseFloat(el.getAttribute(a)); }
        U.each(box.querySelectorAll('.gr-back'), function (r) {
          var l = r.nextSibling, x = n(r, 'x'), y = n(r, 'y'), w = n(r, 'width'), hh = n(r, 'height');
          U.each(fns, function (s) {
            var f = M.fn(M.parse(s));
            for (var i = 0; i <= 40; i++) {
              var px = x + w * i / 40, v = f(win.x0 + (px - n(e, 'x')) / n(e, 'width') * (win.x1 - win.x0)), py = n(e, 'y') + (win.y1 - v) / (win.y1 - win.y0) * n(e, 'height');
              if (py > y + 1 && py < y + hh - 1) { bad.push(src + ': ' + l.textContent + ' lies on ' + s); break; }
            }
          });
        });
      });
      return !bad.length || bad.join('; ');
    }, 'a small graph: no label over a curve, and the top has its numbers');
    t.ok(function () {
      var fns = ['sin(x)/x', 'x^3-3x', 'cos(2x)', 'e^(-x^2)'], t0 = Date.now(), n = 0;
      while (n < 3) { KOS.graph.draw({ fns: fns, win: { x0: -10, x1: 10, y0: -2, y1: 2 } }, 536, 300, 19); n++; }
      var ms = Math.round((Date.now() - t0) / 3);
      return ms < 1000 || 'four curves took ' + ms + ' ms';
    }, 'four curves are worked out in under a second');
  });
})();

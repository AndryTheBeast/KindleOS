/* Store app: Nonograms (store/apps/com.andrythebeast.nonograms). Puzzles of
 * every size (each must be solvable by logic alone), filling and crossing
 * single squares and by dragging along a row or column, clearing, undo,
 * hints, finished clues, solving (with and without hints, best times), the
 * timer, and the saved puzzle. The line solver the app exposes for tests
 * (KOS.nonogram) is checked too.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.nonograms', SUITE = 'Store app: Nonograms';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#board td[data-i]', name: 'a square of the puzzle' },
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-levels [data-l]', name: function (el) { return 'size ' + el.getAttribute('data-l'); } },
    { sel: '#p-close', name: 'panel: Continue / See the picture' }
  ]);

  function runs(line) {
    var out = [], k = 0;
    for (var i = 0; i < line.length; i++) { if (line[i] === 1) k++; else if (k) { out.push(k); k = 0; } }
    if (k) out.push(k);
    return out;
  }
  // a 5 × 5 picture and its clues
  var SOL = [1, 1, 1, 0, 0,
    0, 1, 0, 0, 1,
    1, 1, 1, 1, 1,
    0, 0, 1, 0, 1,
    1, 0, 1, 1, 1];
  function puzzle(sol, n, extra) {
    var rows = [], cols = [], cells = [], i, r, c;
    for (r = 0; r < n; r++) {
      var row = [], col = [];
      for (c = 0; c < n; c++) { row.push(sol[r * n + c]); col.push(sol[c * n + r]); }
      rows.push(runs(row)); cols.push(runs(col));
    }
    for (i = 0; i < n * n; i++) cells.push(0);
    var g = { level: n === 5 ? 'small' : n === 10 ? 'medium' : 'large', n: n, sol: sol, cells: cells, rows: rows, cols: cols, elapsed: 10, hints: 0 };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) g[k] = extra[k];
    return g;
  }
  function sel(i) { return '#board td[data-i="' + i + '"]'; }
  function st(d, i) { var c = d.querySelector(sel(i)).className; return / f$/.test(c) ? 1 : / x$/.test(c) ? 2 : 0; }
  function states(d) { var out = []; var all = d.querySelectorAll('#board td[data-i]'); for (var i = 0; i < all.length; i++) out.push(st(d, i)); return out.join(''); }
  function centre(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  // press on square a, drag to square b (or not), let go
  function stroke(a, b) {
    return function (d) {
      var ea = d.querySelector(sel(a));
      SK.fire(ea, 'mousedown');
      if (b !== undefined) { var p = centre(d.querySelector(sel(b))); SK.fire(d.body, 'mousemove', p[0], p[1]); }
      var q = centre(d.querySelector(sel(b === undefined ? a : b)));
      SK.fire(d.body, 'mouseup', q[0], q[1]);
    };
  }
  function clue(kind, k) { return function (d) { return /(^| )done( |$)/.test(d.querySelector('#board td[data-' + kind + 'c="' + k + '"]').className); }; }
  function panelUp(d) { return d.getElementById('panel').style.display === 'block'; }
  function panelDown(d) { return d.getElementById('panel').style.display === 'none'; }
  function loaded(d) { return SK.visible(d.getElementById('panel')) || d.querySelectorAll('#board td[data-i]').length > 0; }

  T('A first start asks for a size; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .funtil(panelUp, 'the size panel')
      .fsee('#p-title', 'Nonograms').fsee('#p-text', 'Fill squares so each row and column has the runs its numbers give')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Continue')
      .shellBar(ID, 'Nonograms');
  });

  T('Every size makes a new puzzle that logic alone can solve', function (t) {
    function size(l, name, n, first) {
      t.fdo('pick ' + name, function (d) {
        d.querySelector('#p-levels [data-l=' + l + ']').click();
        return d.getElementById('busy').style.display === 'block' && SK.text('#busy') === 'Making a puzzle…';
      })
        .funtil(function (d) { return d.getElementById('busy').style.display === 'none' && d.querySelectorAll('#board td[data-i]').length === n * n; }, 'a ' + n + ' × ' + n + ' puzzle', 15000)
        .until(function () { return SK.titled('Nonograms', name); }, 'the title says ' + name)
        .fsee('#lvl', name).fsee('#time', '0 min')
        .fok(function (d) { return d.querySelectorAll('#board td[data-rc]').length === n && d.querySelectorAll('#board td[data-cc]').length === n; }, 'a clue for every row and column')
        .fok(SK.squares('#board td[data-i]'), 'every square as wide as it is tall, no gap between the rows')
        .fok(function (d) { return d.getElementById('t-fill').className === 'on' && d.getElementById('t-undo').className === 'off'; }, 'Fill on, nothing to undo')
        .kv(ID, 'game', function (v) {
          if (!v || v.level !== l || v.n !== n || v.sol.length !== n * n) return 'not saved yet';
          var w = SK.win(), filled = 0;
          for (var i = 0; i < n; i++) {
            var row = v.sol.slice(i * n, i * n + n), col = [];
            for (var r = 0; r < n; r++) col.push(v.sol[r * n + i]);
            if (runs(row).join() !== v.rows[i].join() || runs(col).join() !== v.cols[i].join()) return 'the clues don’t match the picture';
          }
          for (i = 0; i < v.sol.length; i++) filled += v.sol[i];
          if (!w.KOS.nonogram.solvable(v.rows, v.cols, n)) return 'not solvable by logic';
          return filled > 0 && filled < n * n ? true : filled + ' filled';
        })
        .fdo('the clues on screen are the saved ones', function (d) { return SK.text('#board td[data-rc="0"]').length > 0; });
    }
    t.seed(ID, 'game', null)
      .openApp(ID, loaded);
    size('small', 'Small', 5);
    t.ftap('#tools td[data-t=new]')
      .funtil(panelUp, 'New asks first').fsee('#p-text', 'Your current puzzle will be lost.')
      .ftap('#p-close').funtil(panelDown, 'Continue went back')
      .ftap('#tools td[data-t=new]');
    size('medium', 'Medium', 10);
    t.ftap('#tools td[data-t=new]');
    size('large', 'Large', 15);
    t.fok(function (d) {
      var b = d.getElementById('board').getBoundingClientRect(), w = SK.win();
      return b.right <= w.innerWidth && b.bottom <= w.innerHeight ? true : 'the board runs off the screen';
    }, 'the 15 × 15 board fits the screen');
  }, { timeout: 90000 });

  T('Fill, clear, cross, drag along a line, finished clues and undo', function (t) {
    t.seed(ID, 'game', puzzle(SOL, 5)).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#board td[data-rc="2"]', '5').fsee('#board td[data-cc="0"]', '111')
      .fok(function (d) { return states(d) === '0000000000000000000000000'; }, 'an empty grid')
      .fdo('tap a square', stroke(0))
      .fok(function (d) { return st(d, 0) === 1; }, 'it is filled')
      .fok(function (d) { return d.getElementById('t-undo').className === ''; }, 'Undo is on')
      .fdo('tap it again', stroke(0))
      .fok(function (d) { return st(d, 0) === 0; }, 'it is clear again')
      .fdo('drag along the first row', stroke(0, 2))
      .fok(function (d) { return states(d).slice(0, 5) === '11100'; }, 'three squares filled at once')
      .funtil(clue('r', 0), 'the row’s clue is marked done')
      .fok(function (d) { return !clue('c', 0)(d); }, 'its column’s isn’t')
      .fdo('a diagonal drag paints only its first square', stroke(8, 14))
      .fok(function (d) { return st(d, 8) === 1 && st(d, 14) === 0; }, 'only the first square')
      .ftap('#tools td[data-t=undo]')
      .fok(function (d) { return st(d, 8) === 0 && states(d).slice(0, 5) === '11100'; }, 'Undo took back the last stroke')
      .ftap('#tools td[data-t=undo]')
      .fok(function (d) { return states(d).slice(0, 5) === '00000'; }, 'Undo took back the drag (all three)')
      .fok(function (d) { return !clue('r', 0)(d); }, 'the clue is not done any more')
      .ftap('#tools td[data-t=undo]').fok(function (d) { return st(d, 0) === 1; }, 'the clearing is undone')
      .ftap('#tools td[data-t=undo]').fok(function (d) { return st(d, 0) === 0; }, 'the first fill is undone')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'Undo is off')
      .ftap('#tools td[data-t=undo]')
      .toast('Nothing to undo')
      // crosses
      .ftap('#tools td[data-t=cross]')
      .fok(function (d) { return d.getElementById('t-cross').className === 'on' && d.getElementById('t-fill').className === ''; }, 'Cross is on')
      .fdo('cross a square', stroke(3))
      .fok(function (d) { return st(d, 3) === 2 && !!d.querySelector(sel(3) + ' svg'); }, 'it is crossed')
      .fok(SK.inMiddle('#board td.c'), 'the cross in the middle of its square')
      .fdo('cross it again', stroke(3))
      .fok(function (d) { return st(d, 3) === 0; }, 'the cross is gone')
      .fdo('drag down a column', stroke(3, 23))
      .fok(function (d) { return st(d, 3) === 2 && st(d, 8) === 2 && st(d, 13) === 2 && st(d, 18) === 2 && st(d, 23) === 2; }, 'the whole column is crossed')
      .ftap('#tools td[data-t=fill]')
      .fdo('drag Fill across the first row', stroke(0, 4))
      .fok(function (d) { return states(d).slice(0, 5) === '11121'; }, 'Fill passed over the cross without changing it')
      .fdo('drag Fill back over the filled ones clears them', stroke(4, 0))
      .fok(function (d) { return states(d).slice(0, 5) === '00020'; }, 'a stroke that starts on a filled square clears')
      .fdo('Fill on a crossed square fills it', stroke(13))
      .fok(function (d) { return st(d, 13) === 1; }, 'filled')
      .ftap('#tools td[data-t=undo]')
      .fok(function (d) { return st(d, 13) === 2; }, 'Undo put the cross back')
      .kv(ID, 'game', function (v) { return v && v.cells[3] === 2 && v.cells[13] === 2 && v.cells[0] === 0; });
  }, { timeout: 90000 });

  T('Hints, then solving: the picture, the panel, no best time with hints', function (t) {
    t.seed(ID, 'game', puzzle(SOL, 5, { elapsed: 30 })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fdo('fill a square that should be empty', stroke(3))
      .ftap('#tools td[data-t=hint]')
      .toast('That square should be empty')
      .fok(function (d) { return st(d, 3) === 2; }, 'the hint crossed it')
      .fsee('#hints', '1 hint')
      .ftap('#tools td[data-t=hint]')
      .toast('Here is one square')
      .fsee('#hints', '2 hints')
      .fok(function (d) { var s = states(d), right = 0; for (var i = 0; i < 25; i++) if (s.charAt(i) !== '0' && (s.charAt(i) === '1') === (SOL[i] === 1)) right++; return right === 2 ? true : s; }, 'it marked one more square, rightly')
      .ftap('#tools td[data-t=undo]')
      .fok(function (d) { var s = states(d); return s.replace(/0/g, '').length === 1; }, 'a hint can be undone like a move')
      .fsee('#hints', '2 hints')
      .fdo('fill the picture', function (d) {
        for (var i = 0; i < 25; i++) if (SOL[i] && st(d, i) !== 1) stroke(i)(d);
        return true;
      })
      .funtil(panelUp, 'Solved!')
      .fsee('#p-title', 'Solved!').fsee('#p-text', /^Solved in \d+:\d\d with 2 hints\.$/)
      .fsee('#p-close', 'See the picture')
      .fok(function (d) { var s = states(d); for (var i = 0; i < 25; i++) if ((s.charAt(i) === '1') !== (SOL[i] === 1) || (!SOL[i] && s.charAt(i) !== '2')) return s; return true; }, 'the picture, the rest crossed')
      .fok(function (d) { for (var k = 0; k < 5; k++) if (!clue('r', k)(d) || !clue('c', k)(d)) return false; return true; }, 'every clue is done')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .kv(ID, 'best', function (v) { return !v || !v.small; })
      .ftap('#p-close')
      .funtil(panelDown, 'See the picture closed the panel')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'nothing to undo')
      .ftap('#tools td[data-t=hint]').ftap('#tools td[data-t=undo]')
      .fok(function (d) { return !panelUp(d) && states(d).indexOf('0') < 0; }, 'Hint and Undo do nothing on a solved picture')
      .fdo('tap the solved picture', stroke(0))
      .fok(function (d) { return st(d, 0) === 1; }, 'the solved picture can’t be changed')
      .ftap('#tools td[data-t=new]')
      .funtil(panelUp, 'New')
      .fsee('#p-close', 'See the picture')
      .ftap('#p-close')
      .funtil(panelDown, 'back to the picture');
  }, { timeout: 90000 });

  T('A solve without hints sets the best time', function (t) {
    function almost(elapsed) {
      var g = puzzle(SOL, 5, { elapsed: elapsed });
      for (var i = 0; i < 25; i++) g.cells[i] = SOL[i] && i !== 24 ? 1 : 0;
      return g;
    }
    t.seed(ID, 'game', almost(65)).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#time', '1 min')
      .fdo('fill the last square', stroke(24))
      .funtil(panelUp, 'Solved!')
      .fsee('#p-text', /^Solved in 1:0\d\. A new best time!$/)
      .fsee('#best-small', /^· best 1:0\d$/)
      .kv(ID, 'best', function (v) { return v && v.small >= 65 && v.small < 70; })
      .seed(ID, 'game', almost(200))
      .reopen(ID, loaded)
      .fdo('fill the last square', stroke(24))
      .funtil(panelUp, 'Solved!')
      .fsee('#p-text', /^Solved in 3:2\d\.$/)
      .kv(ID, 'best', function (v) { return v && v.small < 70; });
  });

  T('The puzzle, the time and the hints are kept after closing', function (t) {
    t.seed(ID, 'game', puzzle(SOL, 5, { elapsed: 57, hints: 1 })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#hints', '1 hint')
      .fsee('#time', '1 min', 6000)
      .fdo('fill two', function (d) { stroke(0, 1)(d); })
      .ftap('#tools td[data-t=cross]')
      .fdo('cross one', stroke(3))
      .kv(ID, 'game', function (v) { return v && v.cells[0] === 1 && v.cells[1] === 1 && v.cells[3] === 2 && v.elapsed >= 60; })
      .reopen(ID, loaded)
      .fok(function (d) { return states(d).slice(0, 5) === '11020'; }, 'the same squares after reopening')
      .fok(function (d) { return d.getElementById('t-fill').className === 'on'; }, 'it opens in Fill mode')
      .fsee('#hints', '1 hint').fsee('#time', '1 min')
      .seed(ID, 'game', { level: 'small', n: 5, sol: [1], cells: [] })
      .reopen(ID, loaded)
      .funtil(panelUp, 'a broken save: the size panel');
  });

  T('The line solver (KOS.nonogram) answers like the rules', function (t) {
    t.seed(ID, 'game', puzzle(SOL, 5))
      .openApp(ID, loaded)
      .fok(function (d, w) {
        var N = w.KOS.nonogram;
        var a = N.solveLine([3], [-1, -1, -1, -1, -1]).join(), b = N.solveLine([5], [-1, -1, -1, -1, -1]).join();
        var c = N.solveLine([2], [1, -1, -1, -1, -1]).join(), e = N.solveLine([], [-1, -1, -1]).join(), f = N.solveLine([2], [0, 1, 0, -1, -1]);
        if (a !== '-1,-1,1,-1,-1') return 'a 3 in 5 overlaps in the middle: ' + a;
        if (b !== '1,1,1,1,1') return 'a 5 in 5 fills: ' + b;
        if (c !== '1,1,0,0,0') return 'a 2 starting at the edge: ' + c;
        if (e !== '0,0,0') return 'no runs: all empty: ' + e;
        if (f !== null) return 'an impossible line gives null';
        if (N.runs([1, 1, 0, 1, 2, 1]).join() !== '2,1,1') return 'runs';
        var p = N.generate(5);
        return p && p.sol.length === 25 && N.solvable(p.rows, p.cols, 5) ? true : 'generate(5)';
      }, 'solveLine, runs, solvable and generate');
  });

  SK.coverageTest(SUITE, ID);
})();

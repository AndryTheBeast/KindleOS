/* Store app: Sudoku (store/apps/com.andrythebeast.sudoku). Puzzles of every
 * difficulty (each with exactly one solution), placing and removing numbers,
 * mistakes and the Check switch, pencil notes (and how a number clears them
 * around it), Erase, Undo, hints, finished numbers on the pad, solving (best
 * times, hints kept off them), the timer and the saved puzzle.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.sudoku', SUITE = 'Store app: Sudoku';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#board td[data-i]', name: 'a square of the grid' },
    { sel: '#pad td[data-n]', name: function (el) { return 'number ' + el.getAttribute('data-n'); } },
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-levels [data-l]', name: function (el) { return 'level ' + el.getAttribute('data-l'); } },
    { sel: '#p-close', name: 'panel: Continue' }
  ]);

  var SOL = [5, 3, 4, 6, 7, 8, 9, 1, 2, 6, 7, 2, 1, 9, 5, 3, 4, 8, 1, 9, 8, 3, 4, 2, 5, 6, 7,
    8, 5, 9, 7, 6, 1, 4, 2, 3, 4, 2, 6, 8, 5, 3, 7, 9, 1, 7, 1, 3, 9, 2, 4, 8, 5, 6,
    9, 6, 1, 5, 3, 7, 2, 8, 4, 2, 8, 7, 4, 1, 9, 6, 3, 5, 3, 4, 5, 2, 8, 6, 1, 7, 9];
  // a game with these squares left open
  function game(open, extra) {
    var g = { level: 'easy', given: [], sol: SOL.slice(), vals: [], notes: [], elapsed: 20, mistakes: 0, hints: 0, hinted: {} };
    for (var i = 0; i < 81; i++) {
      var o = open.indexOf(i) >= 0;
      g.given.push(o ? 0 : 1); g.vals.push(o ? 0 : SOL[i]); g.notes.push(0);
    }
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) g[k] = extra[k];
    return g;
  }
  var OPEN = [0, 1, 10, 40, 80];
  function sq(i) { return '#board td[data-i="' + i + '"]'; }
  function num(n) { return '#pad td[data-n="' + n + '"]'; }
  function tool(n) { return '#tools td[data-t=' + n + ']'; }
  function cls(d, i) { return d.querySelector(sq(i)).className; }
  function has(i, c) { return function (d) { return (' ' + cls(d, i) + ' ').indexOf(' ' + c + ' ') >= 0 ? true : 'square ' + i + ' is “' + cls(d, i) + '”'; }; }
  function lacks(i, c) { return function (d) { return (' ' + cls(d, i) + ' ').indexOf(' ' + c + ' ') < 0 ? true : 'square ' + i + ' is “' + cls(d, i) + '”'; }; }
  function shows(i, v) { return function (d) { var s = d.querySelector(sq(i)).querySelector('table') ? 'notes' : SK.text(sq(i)); return s === v ? true : 'square ' + i + ' shows “' + s + '”'; }; }
  // the pencil notes in a square: "12"
  function notes(i) { return function (d) { var tb = d.querySelector(sq(i) + ' table'); return tb ? SK.norm(tb.textContent).replace(/\s/g, '') : ''; }; }
  function panelUp(d) { return d.getElementById('panel').style.display === 'block'; }
  function panelDown(d) { return d.getElementById('panel').style.display === 'none'; }
  function loaded(d) { return SK.visible(d.getElementById('panel')) || SK.text('#lvl') !== 'Sudoku'; }

  // count a grid's solutions, up to limit (a separate solver from the app's)
  function solutions(grid, limit) {
    var g = grid.slice(), n = 0;
    function ok(i, v) {
      var r = Math.floor(i / 9), c = i % 9, br = r - r % 3, bc = c - c % 3;
      for (var k = 0; k < 9; k++) {
        if (g[r * 9 + k] === v || g[k * 9 + c] === v || g[(br + Math.floor(k / 3)) * 9 + bc + k % 3] === v) return false;
      }
      return true;
    }
    function rec() {
      var best = -1, cand = null, i, v;
      for (i = 0; i < 81; i++) {
        if (g[i]) continue;
        var cs = [];
        for (v = 1; v <= 9; v++) if (ok(i, v)) cs.push(v);
        if (!cs.length) return false;
        if (!cand || cs.length < cand.length) { best = i; cand = cs; if (cs.length === 1) break; }
      }
      if (best < 0) { n++; return n >= limit; }
      for (var j = 0; j < cand.length; j++) { g[best] = cand[j]; if (rec()) return true; }
      g[best] = 0;
      return false;
    }
    rec();
    return n;
  }

  T('A first start asks for a difficulty; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'best', null).seed(ID, 'prefs', null)
      .openApp(ID, loaded)
      .funtil(panelUp, 'the panel')
      .fsee('#p-title', 'Sudoku').fsee('#p-text', 'Pick a difficulty to start.')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Continue')
      .fok(function (d) { return d.getElementById('t-check').className === 'on' && d.getElementById('t-pencil').className === ''; }, 'Check is on, Pencil off')
      .shellBar(ID, 'Sudoku');
  });

  T('Every difficulty makes a puzzle with exactly one solution', function (t) {
    function level(l, name, clues) {
      t.fdo('pick ' + name, function (d) {
        d.querySelector('#p-levels [data-l=' + l + ']').click();
        return d.getElementById('busy').style.display === 'block';
      })
        .funtil(function (d) { return d.getElementById('busy').style.display === 'none' && d.querySelectorAll('#board td.given').length > 0; }, 'a ' + name + ' puzzle', 20000)
        .until(function () { return SK.titled('Sudoku', name); }, 'the title says ' + name)
        .fsee('#lvl', name).fsee('#time', '0 min').fok(function () { return SK.text('#miss') === ''; }, 'no mistakes')
        .kv(ID, 'game', function (v) {
          if (!v || v.level !== l) return 'not saved';
          var g = 0, i;
          for (i = 0; i < 81; i++) {
            if (v.given[i]) { g++; if (v.vals[i] !== v.sol[i]) return 'a given number differs from the solution'; } else if (v.vals[i]) return 'an open square has a number';
          }
          if (g < clues || g > clues + 12) return g + ' given numbers';
          for (i = 0; i < 81; i++) {
            var r = Math.floor(i / 9), c = i % 9;
            for (var k = 0; k < 9; k++) {
              var j = r * 9 + k, m = k * 9 + c;
              if ((j !== i && v.sol[j] === v.sol[i]) || (m !== i && v.sol[m] === v.sol[i])) return 'the solution repeats a number';
            }
          }
          var n = solutions(v.vals, 2);
          return n === 1 ? true : n + ' solutions';
        }, 15000)
        .fok(function (d) { return d.querySelectorAll('#board td.given').length >= clues; }, 'the given numbers are shown')
        .fok(SK.squares('#board td[data-i]'), 'every square as wide as it is tall, no gap between the rows')
        .fok(function (d) { var b = d.getElementById('board').getBoundingClientRect(); return b.left >= 0 && b.right <= SK.win().innerWidth ? true : 'the board runs off the screen'; }, 'the board fits the screen');
    }
    t.seed(ID, 'game', null)
      .openApp(ID, loaded);
    level('easy', 'Easy', 38);
    t.ftap(tool('new'))
      .funtil(panelUp, 'New asks first').fsee('#p-text', 'Your current puzzle will be lost.')
      .ftap('#p-close').funtil(panelDown, 'Continue went back')
      .ftap(tool('new'));
    level('medium', 'Medium', 30);
    t.ftap(tool('new'));
    level('hard', 'Hard', 24);
  }, { timeout: 120000 });

  T('Numbers, mistakes and Check, notes, Erase and Undo', function (t) {
    t.seed(ID, 'game', game(OPEN)).seed(ID, 'best', null).seed(ID, 'prefs', { check: true })
      .openApp(ID, loaded)
      .fok(function (d) { return d.querySelectorAll('#board td.given').length === 76; }, '76 given numbers')
      .ftap(num(1))
      .toast('Tap a square first')
      .ftap(sq(2)).fok(has(2, 'sel'), 'a given square can be selected')
      .ftap(num(9)).fok(shows(2, '4'), 'but not changed')
      .ftap(sq(0)).fok(has(0, 'sel'), 'square 0 selected').fok(lacks(2, 'sel'), 'only one selection')
      .ftap(num(5)).fok(shows(0, '5'), '5 placed').fok(has(0, 'user'), 'as yours').fok(lacks(0, 'err'), 'and right')
      .fok(SK.inMiddle('#board td.user'), 'yours in the middle of its square').fok(SK.inMiddle('#board td.given'), 'and the given ones')
      .ftap(num(5)).fok(shows(0, ''), 'the same number again takes it off')
      .ftap(num(4)).fok(has(0, 'err'), 'a wrong number is marked').fsee('#miss', 'Mistakes 1')
      .ftap(tool('check'))
      .fok(function (d) { return d.getElementById('t-check').className === ''; }, 'Check is off')
      .fok(lacks(0, 'err'), 'mistakes aren’t marked with Check off')
      .kv(ID, 'prefs', function (v) { return v && v.check === false; })
      .ftap(tool('check')).fok(has(0, 'err'), 'Check on: marked again')
      .ftap(tool('erase')).fok(shows(0, ''), 'Erase emptied it')
      .ftap(sq(2)).ftap(tool('erase')).fok(shows(2, '4'), 'Erase leaves given numbers')
      // notes
      .ftap(sq(1))
      .ftap(tool('pencil'))
      .fok(function (d) { return d.getElementById('t-pencil').className === 'on' && d.getElementById('pad').className === 'pad pencil'; }, 'Pencil is on')
      .ftap(num(3)).ftap(num(6)).ftap(num(8))
      .fok(function (d) { return notes(1)(d) === '368'; }, 'three notes')
      .ftap(num(6))
      .fok(function (d) { return notes(1)(d) === '38'; }, 'a note tapped again goes')
      .ftap(sq(10)).ftap(num(3))
      .fok(function (d) { return notes(10)(d) === '3'; }, 'a note in square 10')
      .ftap(tool('pencil'))
      .ftap(num(7)).fok(shows(10, '7'), 'a number replaces the notes')
      .ftap(sq(0)).ftap(num(3))
      .fok(function (d) { return notes(1)(d) === '8' ? true : notes(1)(d); }, 'placing 3 took the 3 out of the notes around it')
      .fok(has(0, 'err'), '3 is wrong in square 0').fsee('#miss', 'Mistakes 2')
      .ftap(tool('pencil')).ftap(num(2))
      .toast('Erase the number first')
      .fok(has(0, 'err'), 'the number stays')
      .ftap(tool('pencil'))
      // undo, in order
      .ftap(tool('undo'))
      .fok(function (d) { return shows(0, '')(d) === true && notes(1)(d) === '38'; }, 'Undo took the 3 off and gave the note back')
      .fsee('#miss', 'Mistakes 2')
      .ftap(tool('undo')).fok(function (d) { return notes(10)(d) === '3'; }, 'Undo gave square 10 its note back')
      .ftap(tool('undo')).fok(function (d) { return notes(10)(d) === ''; }, 'and took it off')
      .ftap(tool('undo')).fok(function (d) { return notes(1)(d) === '368'; }, 'notes come back one by one')
      .fdo('undo the rest', function (d) { for (var i = 0; i < 12; i++) d.querySelector(tool('undo')).click(); })
      .fok(function (d) { return shows(0, '')(d) === true && notes(1)(d) === '' && shows(10, '')(d) === true; }, 'back to the start')
      .ftap(tool('undo'))
      .toast('Nothing to undo')
      .kv(ID, 'game', function (v) { return v && v.mistakes === 2 && v.vals[0] === 0; });
  }, { timeout: 90000 });

  T('Hints, finished numbers, and solving with hints', function (t) {
    t.seed(ID, 'game', game(OPEN)).seed(ID, 'best', null).seed(ID, 'prefs', { check: true })
      .openApp(ID, loaded)
      .ftap(sq(40)).ftap(num(1))
      .ftap(tool('hint'))
      .fok(shows(40, '5'), 'Hint put the right number in the selected square')
      .fok(has(40, 'hintc'), 'and marked it as a hint')
      .kv(ID, 'game', function (v) { return v && v.hints === 1 && v.hinted && v.hinted[40] === 1; })
      .fok(function (d) { return d.querySelector(num(5)).className === ''; }, '5 isn’t finished yet')
      .ftap(sq(0)).ftap(num(5))
      .fok(function (d) { return d.querySelector(num(5)).className === 'done'; }, 'all nine 5s: the 5 key is marked done')
      .ftap(sq(2)).ftap(tool('hint'))
      .fok(function (d) { var n = 0; for (var i = 0; i < OPEN.length; i++) if (SK.text(sq(OPEN[i])) === String(SOL[OPEN[i]])) n++; return n === 3; }, 'with a given square selected, Hint filled another open square')
      .fdo('fill the rest', function (d) {
        for (var i = 0; i < OPEN.length; i++) {
          var j = OPEN[i];
          if (SK.text(sq(j)) === String(SOL[j])) continue;
          d.querySelector(sq(j)).click();
          d.querySelector(num(SOL[j])).click();
        }
      })
      .funtil(panelUp, 'Well done!')
      .fsee('#p-title', 'Well done!')
      .fsee('#p-text', /^Solved in \d+:\d\d with 2 hints\. Hints keep it off the best-times list\.$/)
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'only the difficulties')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .kv(ID, 'best', function (v) { return !v || !v.easy; })
      .ftap(sq(3))
      .ftap(tool('hint')).ftap(tool('undo')).ftap(tool('erase'))
      .fok(function (d) { return panelUp(d) && SK.text('#p-title') === 'Well done!'; }, 'the solved grid takes no more input');
  }, { timeout: 90000 });

  T('A solve without hints sets the best time', function (t) {
    t.seed(ID, 'game', game([80], { elapsed: 125 })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#time', '2 min')
      .ftap(sq(80)).ftap(num(9))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^Solved in 2:0\d\. A new best time!$/)
      .fsee('#best-easy', /^· best 2:0\d$/)
      .kv(ID, 'best', function (v) { return v && v.easy >= 125 && v.easy < 130; })
      .seed(ID, 'game', game([80], { elapsed: 400, level: 'hard' }))
      .reopen(ID, loaded)
      .fsee('#lvl', 'Hard')
      .ftap(sq(80)).ftap(num(9))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^Solved in 6:\d\d\. A new best time!$/)
      .fsee('#best-hard', /^· best 6:\d\d$/).fsee('#best-easy', /^· best 2:0\d$/)
      .seed(ID, 'game', game([80], { elapsed: 900 }))
      .reopen(ID, loaded)
      .ftap(sq(80)).ftap(num(9))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^Solved in 15:\d\d\.$/);
  });

  T('The puzzle, notes, mistakes and the Check choice are kept after closing', function (t) {
    t.seed(ID, 'game', game(OPEN, { elapsed: 57 })).seed(ID, 'prefs', { check: true })
      .openApp(ID, loaded)
      .fsee('#time', '1 min', 6000)
      .ftap(sq(0)).ftap(num(4))
      .ftap(sq(1)).ftap(tool('pencil')).ftap(num(3)).ftap(num(9)).ftap(tool('pencil'))
      .ftap(tool('check'))
      .kv(ID, 'game', function (v) { return v && v.vals[0] === 4 && v.notes[1] === ((1 << 3) | (1 << 9)) && v.mistakes === 1 && v.elapsed >= 60; })
      .reopen(ID, loaded)
      .fok(shows(0, '4'), 'the number').fok(lacks(0, 'err'), 'not marked: Check stayed off')
      .fok(function (d) { return notes(1)(d) === '39'; }, 'the notes')
      .fsee('#miss', 'Mistakes 1').fsee('#time', '1 min')
      .fok(function (d) { return d.getElementById('t-check').className === ''; }, 'Check is off')
      .ftap(tool('check')).fok(has(0, 'err'), 'Check on marks it')
      .seed(ID, 'game', { level: 'easy', vals: [1, 2] })
      .reopen(ID, loaded)
      .funtil(panelUp, 'a broken save: the difficulty panel');
  });

  T('With a Companion: Hint first points at a square and says why (one number fits; the only place in a row or column; where to look next), the next tap fills it; it ticks off a finished number and has a word at the end', function (t) {
    var P = ST.pet;
    function sel(d) { var s = d.querySelectorAll('#board td.sel'); return s.length === 1 ? +s[0].getAttribute('data-i') : -1; }
    function hints(n) { return function (v) { return v && v.hints === n || 'hints: ' + (v && v.hints); }; }
    P.given(t, { kind: 'fox', name: 'Pip', out: true, days: 1, at: '10:00' });
    // every open square takes one number only
    t.seed(ID, 'game', game(OPEN)).seed(ID, 'best', null).seed(ID, 'prefs', { check: true })
      .openApp(ID, loaded)
      .wait(700)
      .ftap(tool('hint'))
      .toast('Pip points: only one number fits here.')
      .fok(function (d) { return sel(d) === 0 && SK.text(sq(0)) === '' || 'square ' + sel(d) + ' shows \u201c' + SK.text(sq(0)) + '\u201d'; }, 'the first open square is chosen, and nothing is filled in')
      .kv(ID, 'game', hints(0))
      .ftap(tool('hint'))
      .fok(shows(0, '5'), 'the next tap fills it')
      .fok(has(0, 'hintc'), 'marked as a hint')
      .kv(ID, 'game', hints(1))
      // a number with all its nine is ticked off: once, and not the one that ends the puzzle
      .ftap(sq(40)).ftap(num(5))
      .toast(/^(All nine 5s\. Pip ticks them off\.|The 5s are done, says Pip\.|Pip counts nine 5s\.)$/)
      .kv(ID, 'game', function (v) { return v && v.told === (1 << 5) || 'told: ' + (v && v.told); })
      .ftap(sq(1)).ftap(num(3))
      .toast(/^(All nine 3s\. Pip ticks them off\.|The 3s are done, says Pip\.|Pip counts nine 3s\.)$/)
      .ftap(sq(10)).ftap(num(7))
      .ftap(sq(80)).ftap(num(9))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^Solved in \d+:\d\d with 1 hint\. Hints keep it off the best-times list\. (Pip liked that\.|That was fun, says Pip\.)$/)
      .api('GET', '/api/pet/games', null, function (d) {
        var g = null;
        for (var i = 0; i < (d.store || []).length; i++) if (d.store[i].id === 'sudoku') g = d.store[i];
        return g && g.played === 1 || JSON.stringify(g);
      });
    // no square takes one number only: a number that can go nowhere else in its row, then in its column
    t['do']('a puzzle with three open squares in a row, each taking two numbers', function () {});
    var g = game([0, 1, 2, 72, 73, 47]);
    g.vals[72] = g.vals[73] = g.vals[47] = 9; // (wrong ones of its owner's: what they shut out stays shut out)
    t.seed(ID, 'game', g)
      .reopen(ID, loaded)
      .wait(700)
      .ftap(tool('hint'))
      .toast('Pip points: the 5 of this row can only go here.')
      .fok(function (d) { return sel(d) === 0 && SK.text(sq(0)) === '' || 'square ' + sel(d); }, 'it points at the square, and fills nothing in')
      .ftap(tool('hint'))
      .fok(shows(0, '5'), 'the next tap fills it')
      .ftap(tool('hint'))
      .toast('Pip points: the 3 of this column can only go here.')
      .fok(function (d) { return sel(d) === 1 && SK.text(sq(1)) === '' || 'square ' + sel(d); }, 'the next one')
      .kv(ID, 'game', hints(1));
    // four squares that could be swapped: nothing is sure, so it says where it would look
    t.seed(ID, 'game', game([3, 4, 30, 31]))
      .reopen(ID, loaded)
      .wait(700)
      .ftap(tool('hint'))
      .toast('Pip would look here next.')
      .fok(function (d) { return sel(d) === 3 && SK.text(sq(3)) === '' || 'square ' + sel(d); }, 'it chooses a square, and fills nothing in')
      .kv(ID, 'game', hints(0));
    // a wrong number shuts the right one out: it has nothing to point at, and Hint is the old one
    var w = game([0, 1]);
    w.vals[1] = 5;
    t.seed(ID, 'game', w)
      .reopen(ID, loaded)
      .wait(700)
      .ftap(tool('hint'))
      .kv(ID, 'game', hints(1));
    // nobody: Hint fills in a square at once
    P.tidy(t);
    t.seed(ID, 'game', game(OPEN))
      .reopen(ID, loaded)
      .wait(700)
      .ftap(tool('hint'))
      .kv(ID, 'game', hints(1));
  }, { timeout: 120000 });

  SK.coverageTest(SUITE, ID);
})();

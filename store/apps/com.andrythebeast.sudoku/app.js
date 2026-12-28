/*
 * Sudoku for KindleOS — ES5 only.
 * Puzzles come from a built-in generator: fill a random solved grid by
 * backtracking, then remove clues one by one while the puzzle still has
 * exactly one solution. Only the cells that change are redrawn (E-Ink).
 */
(function () {
  'use strict';

  var CLUES = { easy: 38, medium: 30, hard: 24 };
  var LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  // ---- Grid geometry ---------------------------------------------------
  var ROW = [], COL = [], BOX = [], PEERS = [];
  (function () {
    var i, j;
    for (i = 0; i < 81; i++) {
      ROW[i] = Math.floor(i / 9);
      COL[i] = i % 9;
      BOX[i] = Math.floor(ROW[i] / 3) * 3 + Math.floor(COL[i] / 3);
    }
    for (i = 0; i < 81; i++) {
      PEERS[i] = [];
      for (j = 0; j < 81; j++) {
        if (j !== i && (ROW[j] === ROW[i] || COL[j] === COL[i] || BOX[j] === BOX[i])) PEERS[i].push(j);
      }
    }
  })();

  function bitCount(m) { var n = 0; while (m) { m &= m - 1; n++; } return n; }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /*
   * Backtracking solver with bitmasks and "fewest candidates first".
   * Returns the number of solutions found (stops at limit). When random is
   * true candidates are tried in random order (used to make a full grid).
   * The first solution found is copied into out (if given).
   */
  function solve(grid, limit, random, out) {
    var g = grid.slice(0), rows = [], cols = [], boxes = [], i, count = 0;
    for (i = 0; i < 9; i++) { rows[i] = 0; cols[i] = 0; boxes[i] = 0; }
    for (i = 0; i < 81; i++) {
      if (g[i]) {
        var bit = 1 << g[i];
        if ((rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]) & bit) return 0;
        rows[ROW[i]] |= bit; cols[COL[i]] |= bit; boxes[BOX[i]] |= bit;
      }
    }
    function rec() {
      var best = -1, bestMask = 0, bestN = 10, k, m, n;
      for (k = 0; k < 81; k++) {
        if (g[k]) continue;
        m = ~(rows[ROW[k]] | cols[COL[k]] | boxes[BOX[k]]) & 0x3FE;
        n = bitCount(m);
        if (n === 0) return false;
        if (n < bestN) { best = k; bestMask = m; bestN = n; if (n === 1) break; }
      }
      if (best < 0) {
        count++;
        if (out && count === 1) { for (k = 0; k < 81; k++) out[k] = g[k]; }
        return count >= limit;
      }
      var vals = [];
      for (k = 1; k <= 9; k++) if (bestMask & (1 << k)) vals.push(k);
      if (random) shuffle(vals);
      for (k = 0; k < vals.length; k++) {
        var b = 1 << vals[k];
        g[best] = vals[k];
        rows[ROW[best]] |= b; cols[COL[best]] |= b; boxes[BOX[best]] |= b;
        if (rec()) return true;
        rows[ROW[best]] &= ~b; cols[COL[best]] &= ~b; boxes[BOX[best]] &= ~b;
      }
      g[best] = 0;
      return false;
    }
    rec();
    return count;
  }

  function generate(level) {
    var full = [], i, empty = [];
    for (i = 0; i < 81; i++) { empty.push(0); full.push(0); }
    solve(empty, 1, true, full);
    var puzzle = full.slice(0), order = [], clues = 81, target = CLUES[level] || 30;
    for (i = 0; i < 81; i++) order.push(i);
    shuffle(order);
    for (i = 0; i < 81 && clues > target; i++) {
      var c = order[i], keep = puzzle[c];
      puzzle[c] = 0;
      if (solve(puzzle, 2, false, null) !== 1) puzzle[c] = keep;
      else clues--;
    }
    return { puzzle: puzzle, solution: full };
  }

  // ---- State -------------------------------------------------------------
  var S = null;            // current game (saved as-is)
  var prefs = { check: true };
  var best = {};           // level -> seconds
  var undo = [];
  var sel = -1, pencil = false, timer = null, paused = true, saveTimer = null;
  var PET = null;          // the Companion, when there is one: it watches, and knows where to look next
  var cells = [], cellHtml = [], baseCls = [], padCells = [], padDone = [];

  function $(id) { return document.getElementById(id); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  function minutes(sec) { return Math.floor(sec / 60) + ' min'; }
  function times(s) { return (KOS.times || KOS.esc)(s); } // (a KindleOS from before 24 Dec 2026 has no KOS.times)
  function clock(sec) { var s = sec % 60; return Math.floor(sec / 60) + ':' + (s < 10 ? '0' : '') + s; }

  // ---- Board ---------------------------------------------------------------
  function buildBoard() {
    var board = $('board'), html = '', r, c, i;
    for (r = 0; r < 9; r++) {
      html += '<tr>';
      for (c = 0; c < 9; c++) {
        i = r * 9 + c;
        baseCls[i] = (r % 3 === 0 && r ? 'bt ' : '') + (c % 3 === 0 && c ? 'bl ' : '');
        html += '<td data-i="' + i + '" class="' + baseCls[i] + '"></td>';
      }
      html += '</tr>';
    }
    board.innerHTML = html;
    var tds = board.getElementsByTagName('td');
    for (i = 0; i < 81; i++) { cells[i] = tds[i]; cellHtml[i] = ''; }
    var p = $('pad').getElementsByTagName('td');
    for (i = 0; i < p.length; i++) { padCells[i + 1] = p[i]; padDone[i + 1] = false; }
  }

  var USER = '"Bookerly", "Caecilia", Georgia, serif'; // (style.css: td.user)
  function sizeCells(cell) {
    var size = Math.round(cell * 0.62) + 'px ', own = window.getComputedStyle(document.body).fontFamily;
    $('board').style.fontSize = size;
    // two fonts on one board: each figure in the middle of its square
    if (KOS.middle) {
      KOS.middle('#board td.given', 'bold ' + size + own, '8');
      KOS.middle('#board td.user', size + USER, '8');
    }
    for (var i = 0; i < 81; i++) {
      cells[i].style.width = cell + 'px';
      if (i % 9 === 0) cells[i].parentNode.style.height = cell + 'px';
    }
    $('board').setAttribute('data-cell', cell);
  }

  // The lines are shared by two squares. The Kindle's browser takes them out of
  // a column's width, newer ones out of a row's height: measured, and given
  // back, every square is as wide as it is tall (they were 87 to 89 px wide, 90 tall).
  // (the row has the height, not its squares: the Kindle adds to a square's
  // height the px that KOS.middle puts under its figure)
  function square(cell) {
    var w = [], t = [], i;
    for (i = 0; i < 9; i++) { w.push(2 * cell - cells[i].clientWidth); t.push(2 * cell - cells[i * 9].clientHeight); }
    for (i = 0; i < 81; i++) cells[i].style.width = w[i % 9] + 'px';
    for (i = 0; i < 9; i++) cells[i * 9].parentNode.style.height = t[i] + 'px';
  }

  // Same rules as the other games: equal gaps in whole pixels, the button
  // rows' outer edges on the page margins, the board as big as what's left,
  // and the whole block centred with the same space above and below.
  function layout() {
    fitFont();
    var fs = parseInt(document.documentElement.style.fontSize, 10) || 34;
    var gap = Math.round(fs * 0.6), sp = Math.round(fs * 0.25), side = Math.round(fs * 1.1);
    var b = document.body, H = window.innerHeight;
    b.style.paddingLeft = b.style.paddingRight = side + 'px';
    b.style.paddingTop = b.style.paddingBottom = '0';
    $('bar').style.marginBottom = gap + 'px';
    $('pad').style.borderSpacing = $('tools').style.borderSpacing = sp + 'px';
    $('keys').style.margin = (gap - sp) + 'px -' + sp + 'px 0';
    $('tools').style.marginTop = (gap - 2 * sp) + 'px';
    var lines = 20; // the frame (4 + 4), two thick lines (3 + 3) and six thin ones
    var cell = Math.floor((window.innerWidth - 2 * side - lines) / 9);
    sizeCells(cell);
    var other = b.scrollHeight - $('wrap').offsetHeight;
    var fit = Math.floor((H - other - 2 * gap - lines) / 9);
    if (fit < cell) cell = Math.max(20, fit);
    sizeCells(cell);
    square(cell);
    // the buttons' border spacing below the last row is empty: it doesn't count
    var left = Math.max(0, H - (b.scrollHeight - sp));
    b.style.paddingTop = Math.floor(left / 2) + 'px';
  }

  function notesHtml(mask) {
    var h = '<table class="notes" cellspacing="0" cellpadding="0">';
    for (var r = 0; r < 3; r++) {
      h += '<tr>';
      for (var c = 1; c <= 3; c++) {
        var n = r * 3 + c;
        h += '<td style="font-size:0.36em">' + (mask & (1 << n) ? n : '&nbsp;') + '</td>';
      }
      h += '</tr>';
    }
    return h + '</table>';
  }

  function renderCell(i) {
    if (!S) return;
    var v = S.vals[i], cls = baseCls[i];
    if (S.given[i]) cls += 'given';
    else if (v) cls += 'user';
    if (S.hinted && S.hinted[i]) cls += ' hintc';
    if (i === sel) cls += ' sel';
    if (prefs.check && v && !S.given[i] && v !== S.sol[i]) cls += ' err';
    var html = v ? String(v) : (S.notes[i] ? notesHtml(S.notes[i]) : '');
    if (cells[i].className !== cls) cells[i].className = cls;
    if (cellHtml[i] !== html) { cells[i].innerHTML = html; cellHtml[i] = html; }
  }

  function renderAll() {
    for (var i = 0; i < 81; i++) renderCell(i);
    updatePad();
    updateBar();
  }

  function updatePad() {
    if (!S) return;
    var counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], i;
    for (i = 0; i < 81; i++) if (S.vals[i] && S.vals[i] === S.sol[i]) counts[S.vals[i]]++;
    for (i = 1; i <= 9; i++) {
      var done = counts[i] >= 9;
      if (done !== padDone[i]) { padDone[i] = done; padCells[i].className = done ? 'done' : ''; }
    }
  }

  var lastBar = { lvl: '', time: '', miss: '' };
  function setText(id, key, text) {
    if (lastBar[key] !== text) { lastBar[key] = text; $(id).innerHTML = KOS.esc(text); }
  }
  function updateBar() {
    if (!S) return;
    setText('lvl', 'lvl', LEVEL_NAMES[S.level] || 'Sudoku');
    setText('time', 'time', minutes(S.elapsed));
    setText('miss', 'miss', S.mistakes ? 'Mistakes ' + S.mistakes : '');
  }

  function select(i) {
    var old = sel;
    sel = i;
    if (old >= 0) renderCell(old);
    if (i >= 0) renderCell(i);
  }

  // ---- Moves (with undo) --------------------------------------------------
  // A move is a list of {i, v, n} snapshots taken before the change.
  function snap(list, i) { list.push({ i: i, v: S.vals[i], n: S.notes[i] }); }

  function commit(changes) {
    if (!changes.length) return;
    undo.push(changes);
    if (undo.length > 300) undo.shift();
    var touched = {};
    for (var k = 0; k < changes.length; k++) touched[changes[k].i] = true;
    for (var key in touched) if (touched.hasOwnProperty(key)) renderCell(+key);
    updatePad();
    updateBar();
    scheduleSave();
    checkWin();
  }

  function placeValue(i, n) {
    var changes = [];
    snap(changes, i);
    if (S.vals[i] === n) { S.vals[i] = 0; commit(changes); return; }
    S.vals[i] = n;
    S.notes[i] = 0;
    if (n !== S.sol[i]) S.mistakes++;
    var bit = 1 << n;
    for (var k = 0; k < PEERS[i].length; k++) {
      var p = PEERS[i][k];
      if (S.notes[p] & bit) { snap(changes, p); S.notes[p] &= ~bit; }
    }
    commit(changes);
    ticked(n);
  }

  function toggleNote(i, n) {
    if (S.vals[i]) { KOS.toast('Erase the number first'); return; }
    var changes = [];
    snap(changes, i);
    S.notes[i] ^= (1 << n);
    commit(changes);
  }

  function erase(i) {
    if (!S.vals[i] && !S.notes[i]) return;
    var changes = [];
    snap(changes, i);
    S.vals[i] = 0; S.notes[i] = 0;
    commit(changes);
  }

  function doUndo() {
    var changes = undo.pop();
    if (!changes) { KOS.toast('Nothing to undo'); return; }
    for (var k = changes.length - 1; k >= 0; k--) {
      S.vals[changes[k].i] = changes[k].v;
      S.notes[changes[k].i] = changes[k].n;
    }
    for (k = 0; k < changes.length; k++) renderCell(changes[k].i);
    updatePad();
    scheduleSave();
  }

  // ---- The Companion beside you -------------------------------------------
  // The numbers that still fit a square, by what stands in its row, column and box (bit n: the number n).
  function fits(i) {
    var m = 0x3FE;
    for (var k = 0; k < PEERS[i].length; k++) { var v = S.vals[PEERS[i][k]]; if (v) m &= ~(1 << v); }
    return m;
  }
  // Where it would look next: a square only one number fits; else one whose number can go nowhere else in its
  // row, column or box; else the square with the fewest numbers left. {i, why} or null (nothing is open).
  function lookHere() {
    var open = [], i, k, m, best = -1, bestN = 10;
    for (i = 0; i < 81; i++) if (!S.vals[i]) open.push(i);
    if (!open.length) return null;
    for (k = 0; k < open.length; k++) {
      m = fits(open[k]);
      if (bitCount(m) === 1 && (m & (1 << S.sol[open[k]]))) return { i: open[k], why: 'one' };
    }
    var units = [[ROW, 'row'], [COL, 'column'], [BOX, 'box']];
    for (k = 0; k < open.length; k++) {
      var c = open[k], bit = 1 << S.sol[c];
      if (!(fits(c) & bit)) continue;
      for (var u = 0; u < units.length; u++) {
        var alone = true;
        for (i = 0; i < open.length && alone; i++) {
          if (open[i] !== c && units[u][0][open[i]] === units[u][0][c] && (fits(open[i]) & bit)) alone = false;
        }
        if (alone) return { i: c, why: units[u][1], n: S.sol[c] };
      }
    }
    for (k = 0; k < open.length; k++) {
      m = bitCount(fits(open[k]));
      if (m && m < bestN) { bestN = m; best = open[k]; }
    }
    return best < 0 ? null : { i: best, why: 'few' };
  }
  // It points at a square and says why; nothing is filled in, and it is no hint on the score.
  function point() {
    var l = lookHere();
    if (!l) return false;
    select(l.i);
    KOS.toast(l.why === 'one' ? PET.name + ' points: only one number fits here.'
      : l.why === 'few' ? PET.name + ' would look here next.'
      : PET.name + ' points: the ' + l.n + ' of this ' + l.why + ' can only go here.');
    return true;
  }
  // A number has all its nine: it ticks them off (once a number, and not the one that ends the puzzle).
  var TICKS = ['All nine %ns. %p ticks them off.', 'The %ns are done, says %p.', '%p counts nine %ns.'];
  function ticked(n) {
    if (!PET || !S) return;
    var bit = 1 << n, i, c = 0, left = 0;
    if ((S.told || 0) & bit) return;
    for (i = 0; i < 81; i++) { if (S.vals[i] === n && S.sol[i] === n) c++; if (S.vals[i] !== S.sol[i]) left++; }
    if (c < 9 || !left) return;
    S.told = (S.told || 0) | bit;
    KOS.toast(TICKS[bitCount(S.told) % TICKS.length].replace(/%n/g, n).replace(/%p/g, PET.name));
  }

  function hint() {
    var target = -1, i;
    if (sel >= 0 && !S.given[sel] && S.vals[sel] !== S.sol[sel]) target = sel;
    // with a Companion, the first tap is its own hint: where to look, and why. A tap on a square that is open fills it, as ever.
    if (target < 0 && PET && point()) return;
    if (target < 0) {
      var open = [];
      for (i = 0; i < 81; i++) if (S.vals[i] !== S.sol[i]) open.push(i);
      if (!open.length) return;
      target = open[Math.floor(Math.random() * open.length)];
    }
    S.hints++;
    if (!S.hinted) S.hinted = {};
    S.hinted[target] = 1;
    var old = sel;
    sel = target;
    if (old >= 0 && old !== target) renderCell(old);
    var changes = [];
    snap(changes, target);
    S.vals[target] = S.sol[target];
    S.notes[target] = 0;
    var bit = 1 << S.sol[target], n = S.sol[target];
    for (var k = 0; k < PEERS[target].length; k++) {
      var p = PEERS[target][k];
      if (S.notes[p] & bit) { snap(changes, p); S.notes[p] &= ~bit; }
    }
    commit(changes);
    ticked(n);
  }

  function checkWin() {
    for (var i = 0; i < 81; i++) if (S.vals[i] !== S.sol[i]) return;
    stopTimer();
    var lvl = S.level, t = S.elapsed, msg = 'Solved in ' + clock(t);
    if (S.hints) msg += ' with ' + S.hints + (S.hints === 1 ? ' hint' : ' hints');
    msg += '.';
    var isBest = !S.hints && (!best[lvl] || t < best[lvl]);
    if (isBest) {
      best[lvl] = t;
      KOS.storage.put('best', best);
      msg += ' A new best time!';
    } else if (S.hints) {
      msg += ' Hints keep it off the best-times list.';
    }
    S = null;
    KOS.storage.put('game', null);
    // with a Companion: it was there, and has a word about it
    if (!PET || !KOS.pet) return showPanel('Well done!', msg, false);
    KOS.pet.played('sudoku', {}, function (err, r) {
      if (S) return; // (a new puzzle was begun meanwhile)
      showPanel('Well done!', msg + (!err && r && r.say ? ' ' + r.say : ''), false);
    });
  }

  // ---- Timer & saving -----------------------------------------------------
  function startTimer() {
    paused = false;
    if (timer) return;
    timer = setInterval(function () {
      if (paused || !S) return;
      S.elapsed++;
      if (S.elapsed % 60 === 0) { updateBar(); scheduleSave(); }
    }, 1000);
  }
  function stopTimer() { paused = true; }

  // Kept as soon as the move is over (a game it ended is not kept): with a wait,
  // leaving right after a move lost it.
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (S) KOS.storage.put('game', S);
    }, 0);
  }

  // ---- New game / panel ---------------------------------------------------
  function showPanel(title, text, canContinue) {
    stopTimer();
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = times(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    var lv = ['easy', 'medium', 'hard'];
    for (var i = 0; i < lv.length; i++) {
      $('best-' + lv[i]).innerHTML = best[lv[i]] ? '· best ' + times(clock(best[lv[i]])) : '';
    }
    $('p-close').style.display = canContinue ? 'block' : 'none';
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function hidePanel() {
    $('panel').style.display = 'none';
    if (S) startTimer();
  }

  function newGame(level) {
    $('panel').style.display = 'none';
    $('busy').style.display = 'block';
    setTimeout(function () {
      var g = generate(level), given = [], notes = [], i;
      for (i = 0; i < 81; i++) { given.push(g.puzzle[i] ? 1 : 0); notes.push(0); }
      S = { level: level, given: given, sol: g.solution, vals: g.puzzle, notes: notes,
        elapsed: 0, mistakes: 0, hints: 0, hinted: {} };
      undo = [];
      sel = -1;
      $('busy').style.display = 'none';
      renderAll();
      KOS.storage.put('game', S);
      KOS.setTitle('Sudoku · ' + LEVEL_NAMES[level]);
      startTimer();
    }, 60);
  }

  function setPencil(on) {
    pencil = on;
    $('t-pencil').className = on ? 'on' : '';
    $('pad').className = on ? 'pad pencil' : 'pad';
  }

  function setCheck(on) {
    prefs.check = on;
    $('t-check').className = on ? 'on' : '';
    KOS.storage.put('prefs', prefs);
    if (!S) return;
    for (var i = 0; i < 81; i++) if (S.vals[i] && !S.given[i]) renderCell(i);
  }

  // ---- Events -------------------------------------------------------------
  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function bind() {
    $('board').addEventListener('click', function (e) {
      if (!S) return;
      var i = attr(e.target, 'data-i', this);
      if (i === null) return;
      i = +i;
      if (i !== sel) select(i);
    }, false);

    $('pad').addEventListener('click', function (e) {
      if (!S) return;
      var n = attr(e.target, 'data-n', this);
      if (n === null) return;
      n = +n;
      if (sel < 0) { KOS.toast('Tap a square first'); return; }
      if (S.given[sel]) return;
      if (pencil) toggleNote(sel, n); else placeValue(sel, n);
    }, false);

    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'new') { showPanel('New game', S ? 'Your current puzzle will be lost.' : '', !!S); return; }
      if (t === 'check') { setCheck(!prefs.check); return; }
      if (t === 'pencil') { setPencil(!pencil); return; }
      if (!S) return;
      if (t === 'undo') doUndo();
      else if (t === 'hint') hint();
      else if (t === 'erase' && sel >= 0 && !S.given[sel]) erase(sel);
    }, false);

    $('p-levels').addEventListener('click', function (e) {
      var l = attr(e.target, 'data-l', this);
      if (l) newGame(l);
    }, false);
    $('p-close').addEventListener('click', hidePanel, false);

    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(layout, 300);
    }, false);
  }

  function validGame(g) {
    return g && g.vals && g.vals.length === 81 && g.sol && g.sol.length === 81 && g.given && g.notes && CLUES[g.level];
  }

  buildBoard();
  layout();
  bind();
  setPencil(false);

  KOS.ready(function () {
    KOS.setTitle('Sudoku');
    KOS.storage.get('prefs', function (e1, p) {
      if (p && typeof p === 'object') prefs.check = p.check !== false;
      $('t-check').className = prefs.check ? 'on' : '';
      KOS.storage.get('best', function (e2, b) {
        best = (b && typeof b === 'object') ? b : {};
        KOS.storage.get('game', function (e3, g) {
          if (validGame(g)) {
            S = g;
            if (!S.hinted) S.hinted = {};
            renderAll();
            KOS.setTitle('Sudoku · ' + LEVEL_NAMES[S.level]);
            startTimer();
          } else {
            showPanel('Sudoku', 'Pick a difficulty to start.', false);
          }
          if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
          if (KOS.pet) KOS.pet.who(function (who) { PET = who; }); // (nor a Companion)
        }, null);
      }, {});
    }, prefs);
  });
})();

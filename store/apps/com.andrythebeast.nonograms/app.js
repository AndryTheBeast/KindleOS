/*
 * Nonograms for KindleOS — ES5 only.
 * Puzzles are made here: a random picture (noise smoothed into blobs) is
 * kept only when a line-by-line solver can finish it from the clues alone,
 * which proves it has one answer that needs no guessing. Drag along a row or
 * column to paint many squares; only squares that change are redrawn.
 */
(function () {
  'use strict';

  var LEVELS = {
    small: { name: 'Small', n: 5 },
    medium: { name: 'Medium', n: 10 },
    large: { name: 'Large', n: 15 }
  };

  // S = {level, n, sol: [0/1], cells: [0 empty, 1 filled, 2 crossed], rows, cols (clues),
  //      elapsed, hints}
  var S = null, best = {}, mode = 1, undo = [], solvedOnScreen = false;
  var cellEls = [], cellKey = [], rowClueEls = [], colClueEls = [], clueDone = {};
  var timer = null, paused = true, saveTimer = null;

  var CROSS = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function $(id) { return document.getElementById(id); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  // ---- Clues and the line solver --------------------------------------------

  function runs(line) {
    var out = [], k = 0;
    for (var i = 0; i < line.length; i++) {
      if (line[i] === 1) k++;
      else if (k) { out.push(k); k = 0; }
    }
    if (k) out.push(k);
    return out;
  }

  function rowOf(g, n, r) { return g.slice(r * n, r * n + n); }
  function colOf(g, n, c) { var out = []; for (var r = 0; r < n; r++) out.push(g[r * n + c]); return out; }

  /*
   * Given a clue and a line of -1 (unknown), 0 (empty), 1 (filled), returns
   * the line with every square that is the same in all fitting placements
   * filled in, or null when nothing fits. fit[j][i]: blocks j.. fit in i..
   */
  function solveLine(clue, line) {
    var n = line.length, k = clue.length, i, j, c;
    var fit = [];
    function placeable(jj, ii) {
      var e = ii + clue[jj];
      if (e > n) return false;
      for (var x = ii; x < e; x++) if (line[x] === 0) return false;
      return e === n || line[e] !== 1;
    }
    for (j = 0; j <= k; j++) { fit.push([]); fit[j][n] = j === k; }
    for (i = n - 1; i >= 0; i--) {
      for (j = k; j >= 0; j--) {
        var ok = line[i] !== 1 && fit[j][i + 1];
        if (!ok && j < k && placeable(j, i)) {
          var e = i + clue[j];
          ok = fit[j + 1][e < n ? e + 1 : n];
        }
        fit[j][i] = ok;
      }
    }
    if (!fit[0][0]) return null;
    var canFill = [], canEmpty = [], reach = [];
    for (i = 0; i < n; i++) { canFill.push(false); canEmpty.push(false); }
    for (j = 0; j <= k; j++) { reach.push([]); }
    reach[0][0] = true;
    for (i = 0; i <= n; i++) {
      for (j = 0; j <= k; j++) {
        if (!reach[j][i] || !fit[j][i]) continue;
        if (i < n && line[i] !== 1 && fit[j][i + 1]) { canEmpty[i] = true; reach[j][i + 1] = true; }
        if (i < n && j < k && placeable(j, i)) {
          var end = i + clue[j], next = end < n ? end + 1 : n;
          if (fit[j + 1][next]) {
            for (c = i; c < end; c++) canFill[c] = true;
            if (end < n) canEmpty[end] = true;
            reach[j + 1][next] = true;
          }
        }
      }
    }
    var out = [];
    for (i = 0; i < n; i++) out.push(canFill[i] && !canEmpty[i] ? 1 : canEmpty[i] && !canFill[i] ? 0 : -1);
    return out;
  }

  // Solves by lines alone; true when every square is decided.
  function logicSolvable(rows, cols, n) {
    var g = [], i, changed = true, r, c;
    for (i = 0; i < n * n; i++) g.push(-1);
    while (changed) {
      changed = false;
      for (r = 0; r < n; r++) {
        var lr = solveLine(rows[r], rowOf(g, n, r));
        if (!lr) return false;
        for (c = 0; c < n; c++) if (lr[c] !== -1 && g[r * n + c] === -1) { g[r * n + c] = lr[c]; changed = true; }
      }
      for (c = 0; c < n; c++) {
        var lc = solveLine(cols[c], colOf(g, n, c));
        if (!lc) return false;
        for (r = 0; r < n; r++) if (lc[r] !== -1 && g[r * n + c] === -1) { g[r * n + c] = lc[r]; changed = true; }
      }
    }
    for (i = 0; i < n * n; i++) if (g[i] === -1) return false;
    return true;
  }

  function clues(g, n) {
    var rows = [], cols = [];
    for (var i = 0; i < n; i++) { rows.push(runs(rowOf(g, n, i))); cols.push(runs(colOf(g, n, i))); }
    return { rows: rows, cols: cols };
  }

  // A random blobby picture: noise, then one majority-smoothing step.
  function randomPicture(n) {
    var g = [], out = [], i, r, c, dr, dc;
    for (i = 0; i < n * n; i++) g.push(Math.random() < 0.55 ? 1 : 0);
    for (r = 0; r < n; r++) {
      for (c = 0; c < n; c++) {
        var on = 0, all = 0;
        for (dr = -1; dr <= 1; dr++) {
          for (dc = -1; dc <= 1; dc++) {
            var rr = r + dr, cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
            all++;
            on += g[rr * n + cc];
          }
        }
        out.push(on * 2 > all ? 1 : on * 2 === all ? g[r * n + c] : 0);
      }
    }
    return out;
  }

  function generate(n) {
    var bestTry = null;
    for (var t = 0; t < 400; t++) {
      var g = n <= 5 ? (function () { var a = []; for (var i = 0; i < 25; i++) a.push(Math.random() < 0.6 ? 1 : 0); return a; })() : randomPicture(n);
      var filled = 0;
      for (var i = 0; i < g.length; i++) filled += g[i];
      if (filled < g.length * 0.4 || filled > g.length * 0.72) continue;
      var cl = clues(g, n);
      bestTry = { sol: g, rows: cl.rows, cols: cl.cols };
      if (logicSolvable(cl.rows, cl.cols, n)) return bestTry;
    }
    return bestTry;   // practically never reached
  }

  // ---- Board ---------------------------------------------------------------

  function buildBoard() {
    var n = S.n, kr = 1, kc = 1, r, c, j, html = '';
    for (r = 0; r < n; r++) { kr = Math.max(kr, S.rows[r].length); kc = Math.max(kc, S.cols[r].length); }
    S.kr = kr;
    S.kc = kc;
    html += '<tr><td></td>';
    for (c = 0; c < n; c++) {
      var cc = S.cols[c].length ? S.cols[c].join('<br>') : '0';
      html += '<td class="cc' + (Math.floor(c / 5) % 2 ? ' alt' : '') + '" data-cc="' + c + '">' + cc + '</td>';
    }
    html += '</tr>';
    for (r = 0; r < n; r++) {
      var rc = S.rows[r].length ? S.rows[r].join(' ') : '0';
      html += '<tr><td class="rc' + (Math.floor(r / 5) % 2 ? ' alt' : '') + '" data-rc="' + r + '">' + rc + '</td>';
      for (c = 0; c < n; c++) {
        var cls = 'c';
        if (c === 0) cls += ' edgeL';
        if (r === 0) cls += ' edgeT';
        if (c === n - 1) cls += ' edgeR'; else if (c % 5 === 4) cls += ' r5';
        if (r === n - 1) cls += ' edgeB'; else if (r % 5 === 4) cls += ' b5';
        html += '<td class="' + cls + '" data-i="' + (r * n + c) + '" data-base="' + cls + '"></td>';
      }
      html += '</tr>';
    }
    $('board').innerHTML = html;
    cellEls = []; cellKey = []; rowClueEls = []; colClueEls = []; clueDone = {};
    var tds = $('board').getElementsByTagName('td');
    for (j = 0; j < tds.length; j++) {
      var t = tds[j];
      if (t.getAttribute('data-i') !== null) { cellEls[+t.getAttribute('data-i')] = t; }
      else if (t.getAttribute('data-rc') !== null) rowClueEls[+t.getAttribute('data-rc')] = t;
      else if (t.getAttribute('data-cc') !== null) colClueEls[+t.getAttribute('data-cc')] = t;
    }
    for (j = 0; j < n * n; j++) cellKey.push('');
    layout();
  }

  function gaps() {
    var fs = parseInt(document.documentElement.style.fontSize, 10) || 19;
    var g = { fs: fs, gap: Math.round(fs * 0.6), sp: Math.round(fs * 0.25), side: Math.round(fs * 1.1) };
    var b = document.body;
    b.style.paddingLeft = b.style.paddingRight = g.side + 'px';
    $('bar').style.marginBottom = g.gap + 'px';
    $('tools').style.borderSpacing = g.sp + 'px';
    $('tools').parentNode.style.margin = (g.gap - g.sp) + 'px -' + g.sp + 'px 0';
    return g;
  }

  function sizeCells(cell) {
    var n = S.n, i;
    $('board').style.fontSize = Math.max(11, Math.round(cell * 0.5)) + 'px';
    for (i = 0; i < n * n; i++) {
      cellEls[i].style.width = cell + 'px';
      cellEls[i].style.height = cell + 'px';
    }
    for (i = 0; i < n; i++) { rowClueEls[i].style.height = cell + 'px'; colClueEls[i].style.width = cell + 'px'; }
  }

  // The lines are shared by two squares. The Kindle's browser takes them out of
  // a column's width, newer ones out of a row's height: measured, and given
  // back, every square is as wide as it is tall.
  function square(cell) {
    var n = S.n, w = [], t = [], i;
    for (i = 0; i < n; i++) { w.push(2 * cell - cellEls[i].clientWidth); t.push(2 * cell - cellEls[i * n].clientHeight); }
    for (i = 0; i < n * n; i++) {
      cellEls[i].style.width = w[i % n] + 'px';
      cellEls[i].style.height = t[Math.floor(i / n)] + 'px';
    }
    for (i = 0; i < n; i++) { colClueEls[i].style.width = w[i] + 'px'; rowClueEls[i].style.height = t[i] + 'px'; }
  }

  function layout() {
    fitFont();
    var g = gaps();
    if (!S) return;
    var availW = window.innerWidth - 2 * g.side;
    var availH = window.innerHeight - ($('bar').offsetHeight + $('tools').offsetHeight - 2 * g.sp + 4 * g.gap);
    // a table never gets wider than its place, it makes its squares narrower:
    // while it is measured there is room for whatever it wants
    $('wrap').style.width = 3 * window.innerWidth + 'px';
    // size once from a guess, then scale by what the clues really take
    var cell = Math.floor(Math.min(availW / (S.n + S.kr * 0.75), availH / (S.n + S.kc * 0.7)));
    for (var pass = 0; pass < 3; pass++) {
      sizeCells(cell);
      var bw = $('board').offsetWidth, bh = $('board').offsetHeight;
      var k = Math.min(availW / bw, availH / bh);
      var next = Math.floor(cell * k);
      if (k >= 1 && k < 1.04) break;
      if (next === cell) { if (k < 1) cell--; else break; } else cell = next;
    }
    sizeCells(cell);
    square(cell);
    // (the exact width: 988.3 px in a place of 988 is too wide by a third of a pixel)
    for (pass = 0; pass < 4 && ($('board').getBoundingClientRect().width > availW || $('board').offsetHeight > availH); pass++) {
      cell--;
      sizeCells(cell);
      square(cell);
    }
    $('wrap').style.width = '';
    drawn = parseInt(cellEls[0].clientWidth, 10) || cell;
    drawn = Math.round(drawn * 0.28) * 2 + drawn % 2; // (as odd or even as the square: the same room on both sides)
    for (var i = 0; i < cellKey.length; i++) cellKey[i] = '';
    clueDone = {};
    renderAll();
    var content = $('bar').offsetHeight + g.gap + $('wrap').offsetHeight + g.gap + $('tools').offsetHeight - 2 * g.sp;
    var left = Math.max(2 * g.gap, window.innerHeight - content);
    document.body.style.paddingTop = Math.floor(left / 2) + 'px';
    document.body.style.paddingBottom = '0';
  }

  var drawn = 0; // px of a cross
  function renderCell(i) {
    var v = S.cells[i], base = cellEls[i].getAttribute('data-base');
    var key = String(v);
    if (cellKey[i] === key) return;
    cellKey[i] = key;
    cellEls[i].className = base + (v === 1 ? ' f' : v === 2 ? ' x' : '');
    cellEls[i].innerHTML = v === 2 ? CROSS.replace('<svg', '<svg style="width:' + drawn + 'px;height:' + drawn + 'px"') : '';
  }

  function lineDone(kind, k) {
    var n = S.n, line = kind === 'r' ? rowOf(S.cells, n, k) : colOf(S.cells, n, k);
    for (var i = 0; i < n; i++) if (line[i] !== 1) line[i] = 0;
    var want = kind === 'r' ? S.rows[k] : S.cols[k], got = runs(line);
    return got.join(',') === want.join(',');
  }

  function renderClue(kind, k) {
    var done = lineDone(kind, k), id = kind + k;
    if (clueDone[id] === done) return;
    clueDone[id] = done;
    var el = kind === 'r' ? rowClueEls[k] : colClueEls[k];
    var cls = (kind === 'r' ? 'rc' : 'cc') + (Math.floor(k / 5) % 2 ? ' alt' : '') + (done ? ' done' : '');
    el.className = cls;
  }

  function renderAll() {
    if (!S) return;
    for (var i = 0; i < S.n * S.n; i++) renderCell(i);
    for (i = 0; i < S.n; i++) { renderClue('r', i); renderClue('c', i); }
    updateBar();
  }

  var lastBar = {};
  function setText(id, text) {
    if (lastBar[id] !== text) { lastBar[id] = text; $(id).innerHTML = KOS.esc(text); }
  }
  function times(s) { return (KOS.times || KOS.esc)(s); } // (a KindleOS from before 24 Dec 2026 has no KOS.times)
  function clock(sec) { var s = sec % 60; return Math.floor(sec / 60) + ':' + (s < 10 ? '0' : '') + s; }
  function updateBar() {
    if (!S) return;
    setText('lvl', LEVELS[S.level].name);
    setText('time', Math.floor(S.elapsed / 60) + ' min');
    setText('hints', S.hints ? S.hints + (S.hints === 1 ? ' hint' : ' hints') : '');
    var u = $('t-undo'), off = !undo.length;
    if ((u.className === 'off') !== off) u.className = off ? 'off' : '';
  }

  // ---- Moves ---------------------------------------------------------------------

  var stroke = null;   // the drag in progress: {value, changes: [{i, v}], axis, start}

  function setCell(i, v) {
    if (S.cells[i] === v) return;
    stroke.changes.push({ i: i, v: S.cells[i] });
    S.cells[i] = v;
    renderCell(i);
    var n = S.n;
    renderClue('r', Math.floor(i / n));
    renderClue('c', i % n);
  }

  function startStroke(i) {
    var cur = S.cells[i];
    // the first square decides: paint it, or clear it when it already has this mark
    var value = cur === mode ? 0 : mode;
    stroke = { value: value, changes: [], start: i, axis: '' };
    setCell(i, value);
  }

  function extendStroke(i) {
    if (!stroke || i === stroke.start) return;
    var n = S.n, r0 = Math.floor(stroke.start / n), c0 = stroke.start % n, r = Math.floor(i / n), c = i % n;
    if (!stroke.axis) stroke.axis = r === r0 ? 'r' : c === c0 ? 'c' : '';
    if (!stroke.axis) return;
    // paint the straight run from the start to here
    var a, b, k;
    if (stroke.axis === 'r') { a = Math.min(c0, c); b = Math.max(c0, c); for (k = a; k <= b; k++) paint(r0 * n + k); }
    else { a = Math.min(r0, r); b = Math.max(r0, r); for (k = a; k <= b; k++) paint(k * n + c0); }
  }

  // a stroke only paints squares that are empty or hold the mark it is clearing
  function paint(i) {
    var cur = S.cells[i], v = stroke.value;
    if (v === 0 ? cur === mode : cur === 0) setCell(i, v);
  }

  function endStroke() {
    if (!stroke) return;
    if (stroke.changes.length) {
      undo.push(stroke.changes);
      if (undo.length > 300) undo.shift();
      updateBar();
      scheduleSave();
      checkWin();
    }
    stroke = null;
  }

  function doUndo() {
    var ch = undo.pop();
    if (!ch) { KOS.toast('Nothing to undo'); return; }
    for (var k = ch.length - 1; k >= 0; k--) S.cells[ch[k].i] = ch[k].v;
    renderAll();
    scheduleSave();
  }

  function hint() {
    var wrong = [], unknown = [], i;
    for (i = 0; i < S.n * S.n; i++) {
      var want = S.sol[i] ? 1 : 0, have = S.cells[i] === 1 ? 1 : 0;
      if (want !== have) (S.cells[i] === 1 ? wrong : unknown).push(i);
    }
    var pick = wrong.length ? wrong : unknown;
    if (!pick.length) return;
    i = pick[Math.floor(Math.random() * pick.length)];
    stroke = { value: 0, changes: [], start: i, axis: '' };
    setCell(i, S.sol[i] ? 1 : 2);
    S.hints++;
    KOS.toast(wrong.length ? 'That square should be empty' : 'Here is one square');
    endStroke();
    updateBar();
  }

  function checkWin() {
    for (var k = 0; k < S.n; k++) if (!lineDone('r', k) || !lineDone('c', k)) return;
    stopTimer();
    var lvl = S.level, t = S.elapsed, msg = 'Solved in ' + clock(t);
    if (S.hints) msg += ' with ' + S.hints + (S.hints === 1 ? ' hint' : ' hints');
    msg += '.';
    if (!S.hints && (!best[lvl] || t < best[lvl])) {
      best[lvl] = t;
      KOS.storage.put('best', best);
      msg += ' A new best time!';
    }
    for (k = 0; k < S.n * S.n; k++) if (S.cells[k] === 0 && !S.sol[k]) S.cells[k] = 2;
    renderAll();
    S = null;
    undo = [];
    $('t-undo').className = 'off';
    KOS.storage.put('game', null);
    solvedOnScreen = true;
    showPanel('Solved!', msg, 'view');
  }

  // ---- Timer & saving -------------------------------------------------------------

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
      if (S) KOS.storage.put('game', { level: S.level, n: S.n, sol: S.sol, cells: S.cells, rows: S.rows, cols: S.cols, elapsed: S.elapsed, hints: S.hints });
    }, 0);
  }

  // ---- Panel / new game -------------------------------------------------------------

  function showPanel(title, text, canContinue) {
    stopTimer();
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = times(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    for (var l in LEVELS) {
      if (LEVELS.hasOwnProperty(l)) $('best-' + l).innerHTML = best[l] ? '· best ' + times(clock(best[l])) : '';
    }
    // canContinue: true (back to the puzzle) or 'view' (look at the solved picture)
    $('p-close').innerHTML = canContinue === 'view' ? 'See the picture' : 'Continue';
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
      var n = LEVELS[level].n, p = generate(n), cells = [];
      for (var i = 0; i < n * n; i++) cells.push(0);
      S = { level: level, n: n, sol: p.sol, cells: cells, rows: p.rows, cols: p.cols, elapsed: 0, hints: 0 };
      solvedOnScreen = false;
      undo = [];
      $('busy').style.display = 'none';
      setMode(1);
      buildBoard();
      scheduleSave();
      KOS.setTitle('Nonograms · ' + LEVELS[level].name);
      KOS.flash();
      startTimer();
    }, 60);
  }

  function setMode(m) {
    mode = m;
    $('t-fill').className = m === 1 ? 'on' : '';
    $('t-cross').className = m === 2 ? 'on' : '';
  }

  // ---- Input ------------------------------------------------------------------------

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function cellAt(x, y) {
    var el = document.elementFromPoint(x, y);
    var i = attr(el, 'data-i', $('board'));
    return i === null ? -1 : +i;
  }

  function bind() {
    var board = $('board'), mouse = false;
    function begin(x, y) {
      if (!S) return false;
      var i = cellAt(x, y);
      if (i < 0) return false;
      startStroke(i);
      return true;
    }
    function moveTo(x, y) {
      if (!stroke) return;
      var i = cellAt(x, y);
      if (i >= 0) extendStroke(i);
    }
    board.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      if (begin(t.clientX, t.clientY)) e.preventDefault();
    }, false);
    board.addEventListener('touchmove', function (e) {
      if (!stroke) return;
      e.preventDefault();
      var t = e.touches[0];
      moveTo(t.clientX, t.clientY);
    }, false);
    board.addEventListener('touchend', endStroke, false);
    board.addEventListener('touchcancel', endStroke, false);
    board.addEventListener('mousedown', function (e) { mouse = begin(e.clientX, e.clientY); }, false);
    document.addEventListener('mousemove', function (e) { if (mouse) moveTo(e.clientX, e.clientY); }, false);
    document.addEventListener('mouseup', function () { if (mouse) { mouse = false; endStroke(); } }, false);

    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'fill') setMode(1);
      else if (t === 'cross') setMode(2);
      else if (t === 'new') showPanel('New puzzle', S ? 'Your current puzzle will be lost.' : '', S ? true : solvedOnScreen ? 'view' : false);
      else if (!S) return;
      else if (t === 'undo') doUndo();
      else if (t === 'hint') hint();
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
    var L = g && LEVELS[g.level];
    return !!(L && g.n === L.n && g.sol && g.sol.length === L.n * L.n && g.cells && g.cells.length === L.n * L.n &&
      g.rows && g.rows.length === L.n && g.cols && g.cols.length === L.n);
  }

  fitFont();
  gaps();
  bind();

  // for tests: KOS.nonogram.solvable(rows, cols, n)
  KOS.nonogram = { solveLine: solveLine, solvable: logicSolvable, generate: generate, runs: runs };

  KOS.ready(function () {
    KOS.setTitle('Nonograms');
    KOS.storage.get('best', function (e1, b) {
      best = b && typeof b === 'object' ? b : {};
      KOS.storage.get('game', function (e2, g) {
        if (validGame(g)) {
          S = g;
          if (!S.hints) S.hints = 0;
          if (!S.elapsed) S.elapsed = 0;
          setMode(1);
          buildBoard();
          KOS.setTitle('Nonograms · ' + LEVELS[S.level].name);
          startTimer();
        } else {
          showPanel('Nonograms', 'Fill squares so each row and column has the runs its numbers give, in order. Pick a size to start.', false);
        }
        if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
      }, null);
    }, {});
  });
})();

/*
 * Minesweeper for KindleOS — ES5 only.
 * Mines are laid after the first dig, away from it, so the first tap always
 * opens ground. Long press (or Flag mode) flags; tapping an open number
 * whose mines are all flagged opens its neighbours ("chording"). Only the
 * squares that change are redrawn (E-Ink).
 */
(function () {
  'use strict';

  var LEVELS = {
    easy: { name: 'Easy', w: 9, h: 9, mines: 10 },
    medium: { name: 'Medium', w: 12, h: 12, mines: 24 },
    hard: { name: 'Hard', w: 15, h: 15, mines: 45 }
  };
  // Best times are kept by level and size: up to 1.0 Medium was 10 × 12 and
  // Hard 12 × 15, and a time on those says nothing about these.
  function bestKey(l) { return l === 'easy' ? l : l + LEVELS[l].w; }
  var LONG_PRESS = 450;

  // S = {level, w, h, n: how many mines, mines: [0/1] or null before the first dig, open: [0/1],
  //      flag: [0/1], elapsed, over: '', boom: index, prev: state before the last dig}
  var S = null, best = {}, flagMode = false;
  var cells = [], cellKey = [], timer = null, paused = true, saveTimer = null;

  var FLAG = '<svg viewBox="0 0 24 24"><path d="M7 20V4"/><path class="f" d="M7.6 4h10.4l-2.6 4.2 2.6 4.3H7.6z"/></svg>';
  var MINE = '<svg viewBox="0 0 24 24"><circle class="f" cx="12" cy="12" r="5"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18"/></svg>';
  var CROSS = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function $(id) { return document.getElementById(id); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  // ---- Rules ------------------------------------------------------------

  function neighbours(i) {
    var out = [], x = i % S.w, y = Math.floor(i / S.w), dx, dy;
    for (dy = -1; dy <= 1; dy++) {
      for (dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        var nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < S.w && ny < S.h) out.push(ny * S.w + nx);
      }
    }
    return out;
  }

  function count(i) {
    var n = 0, nb = neighbours(i);
    for (var k = 0; k < nb.length; k++) if (S.mines[nb[k]]) n++;
    return n;
  }

  function layMines(safe) {
    var keep = {}, nb = neighbours(safe), spots = [], i;
    keep[safe] = true;
    for (i = 0; i < nb.length; i++) keep[nb[i]] = true;
    for (i = 0; i < S.w * S.h; i++) if (!keep[i]) spots.push(i);
    S.mines = [];
    for (i = 0; i < S.w * S.h; i++) S.mines.push(0);
    for (i = 0; i < S.n && spots.length; i++) {
      var k = Math.floor(Math.random() * spots.length);
      S.mines[spots[k]] = 1;
      spots.splice(k, 1);
    }
  }

  function snapshot() {
    return { open: S.open.slice(0), flag: S.flag.slice(0) };
  }

  // Opens i (and the empty area around it). Returns the squares it changed.
  function openFrom(i, changed) {
    var stack = [i];
    while (stack.length) {
      var c = stack.pop();
      if (S.open[c] || S.flag[c]) continue;
      S.open[c] = 1;
      changed.push(c);
      if (!S.mines[c] && count(c) === 0) {
        var nb = neighbours(c);
        for (var k = 0; k < nb.length; k++) if (!S.open[nb[k]]) stack.push(nb[k]);
      }
    }
  }

  function dig(i) {
    if (S.flag[i]) return;
    var changed = [];
    if (S.open[i]) {
      // chord: open the neighbours when the flags around match the number
      var nb = neighbours(i), flags = 0, k;
      for (k = 0; k < nb.length; k++) if (S.flag[nb[k]]) flags++;
      if (!flags || flags !== count(i)) return;
      S.prev = snapshot();
      for (k = 0; k < nb.length; k++) if (!S.open[nb[k]] && !S.flag[nb[k]]) openFrom(nb[k], changed);
    } else {
      if (!S.mines) { layMines(i); startTimer(); }
      S.prev = snapshot();
      openFrom(i, changed);
    }
    var hit = -1;
    for (var j = 0; j < changed.length; j++) if (S.mines[changed[j]]) { hit = changed[j]; break; }
    if (hit >= 0) return lose(hit);
    redraw(changed);
    updateBar();
    scheduleSave();
    checkWin();
  }

  function toggleFlag(i) {
    if (S.open[i] || S.over) return;
    S.flag[i] = S.flag[i] ? 0 : 1;
    redraw([i]);
    updateBar();
    scheduleSave();
  }

  function minesLeft() {
    var f = 0;
    for (var i = 0; i < S.flag.length; i++) f += S.flag[i];
    return S.n - f;
  }

  function lose(hit) {
    stopTimer();
    S.over = 'lost';
    S.boom = hit;
    renderAll();
    scheduleSave();
    showPanel('Boom', 'That square hid a mine. Undo that tap to keep playing, or start again.', 'retry');
  }

  function checkWin() {
    if (!S.mines) return;
    for (var i = 0; i < S.w * S.h; i++) if (!S.mines[i] && !S.open[i]) return;
    stopTimer();
    for (i = 0; i < S.w * S.h; i++) if (S.mines[i]) S.flag[i] = 1;
    S.over = 'won';
    renderAll();
    var t = S.elapsed, lvl = bestKey(S.level), msg = 'Cleared in ' + clock(t) + (S.retries ? ' with ' + S.retries + (S.retries === 1 ? ' undo' : ' undos') : '') + '.';
    var same = S.w === LEVELS[S.level].w && S.h === LEVELS[S.level].h; // a game begun on an older board
    if (same && !S.retries && (!best[lvl] || t < best[lvl])) {
      best[lvl] = t;
      KOS.storage.put('best', best);
      msg += ' A new best time!';
    } else if (S.retries) {
      msg += ' Games with an undo stay off the best-times list.';
    }
    S = null;
    KOS.storage.put('game', null);
    showPanel('Field cleared!', msg, 'levels');
  }

  function retry() {
    if (!S || !S.prev) return;
    S.open = S.prev.open;
    S.flag = S.prev.flag;
    S.prev = null;
    S.over = '';
    S.boom = -1;
    S.retries = (S.retries || 0) + 1;
    hidePanel();
    renderAll();
    scheduleSave();
  }

  // ---- Board ---------------------------------------------------------------

  function buildBoard() {
    var html = '', x, y;
    for (y = 0; y < S.h; y++) {
      html += '<tr>';
      for (x = 0; x < S.w; x++) html += '<td data-i="' + (y * S.w + x) + '"></td>';
      html += '</tr>';
    }
    $('board').innerHTML = html;
    var tds = $('board').getElementsByTagName('td');
    cells = [];
    cellKey = [];
    for (var i = 0; i < tds.length; i++) { cells.push(tds[i]); cellKey.push(''); }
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

  // The lines are shared by two squares. The Kindle's browser takes them out of
  // a column's width, newer ones out of a row's height: measured, and given
  // back, every square is as wide as it is tall.
  // (the row has the height, not its squares: the Kindle adds to a square's
  // height the px that KOS.middle puts under its figure)
  function square(cell) {
    var w = [], t = [], i;
    for (i = 0; i < S.w; i++) w.push(2 * cell - cells[i].clientWidth);
    for (i = 0; i < S.h; i++) t.push(2 * cell - cells[i * S.w].clientHeight);
    for (i = 0; i < cells.length; i++) cells[i].style.width = w[i % S.w] + 'px';
    for (i = 0; i < S.h; i++) cells[i * S.w].parentNode.style.height = t[i] + 'px';
  }

  function layout() {
    fitFont();
    var g = gaps();
    if (!S) return;
    var w = window.innerWidth - 2 * g.side - 6;
    var used = $('bar').offsetHeight + $('tools').offsetHeight - 2 * g.sp + 4 * g.gap + 6;
    var cell = Math.floor(Math.min((w - S.w) / S.w, (window.innerHeight - used - S.h) / S.h));
    if (cell < 18) cell = 18;
    var size = Math.round(cell * 0.55) + 'px';
    $('board').style.fontSize = size;
    if (KOS.middle) KOS.middle('#board td.num', 'bold ' + size + ' ' + window.getComputedStyle(document.body).fontFamily, '8');
    for (var i = 0; i < cells.length; i++) {
      cells[i].style.width = cell + 'px';
      if (i % S.w === 0) cells[i].parentNode.style.height = cell + 'px';
      cellKey[i] = '';
    }
    square(cell);
    drawn = Math.round(cell * 0.31) * 2 + cell % 2; // (as odd or even as the square: the same room on both sides)
    renderAll();
    var content = $('bar').offsetHeight + g.gap + $('wrap').offsetHeight + g.gap + $('tools').offsetHeight - 2 * g.sp;
    var left = Math.max(2 * g.gap, window.innerHeight - content);
    document.body.style.paddingTop = Math.floor(left / 2) + 'px';
    document.body.style.paddingBottom = '0';
  }

  var drawn = 0; // px of a flag, a mine or a cross
  function drawing(svg) { return svg.replace('<svg', '<svg style="width:' + drawn + 'px;height:' + drawn + 'px"'); }

  function renderCell(i) {
    var cls = '', html = '';
    if (S.open[i]) {
      cls = 'open';
      if (S.mines && S.mines[i]) { html = drawing(MINE); if (i === S.boom) cls = 'boom'; }
      else { var n = count(i); html = n ? String(n) : ''; if (n) cls += ' num'; }
    } else if (S.over === 'lost' && S.mines[i] && !S.flag[i]) {
      cls = 'open';
      html = drawing(MINE);
    } else if (S.flag[i]) {
      html = drawing(FLAG);
      if (S.over === 'lost' && !S.mines[i]) { cls = 'open wrong'; html = drawing(CROSS); }
    }
    var key = cls + '|' + html;
    if (cellKey[i] === key) return;
    cellKey[i] = key;
    cells[i].className = cls;
    cells[i].innerHTML = html;
  }

  function redraw(list) { for (var k = 0; k < list.length; k++) renderCell(list[k]); }

  function renderAll() {
    if (!S) return;
    for (var i = 0; i < cells.length; i++) renderCell(i);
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
    var m = minesLeft();
    setText('left', m + (m === 1 ? ' mine' : ' mines'));
  }

  // ---- Timer & saving ----------------------------------------------------------

  function startTimer() {
    paused = false;
    if (timer) return;
    timer = setInterval(function () {
      if (paused || !S || !S.mines || S.over) return;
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

  // ---- Panel / new game ------------------------------------------------------------

  // mode: 'levels' (pick a size), 'retry' (after a mine), 'pause' (New tapped mid-game)
  function showPanel(title, text, mode) {
    stopTimer();
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = times(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    $('p-retry').style.display = mode === 'retry' ? 'block' : 'none';
    for (var l in LEVELS) {
      if (LEVELS.hasOwnProperty(l)) $('best-' + l).innerHTML = best[bestKey(l)] ? '· best ' + times(clock(best[bestKey(l)])) : '';
    }
    $('p-close').style.display = mode === 'pause' ? 'block' : 'none';
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function hidePanel() {
    $('panel').style.display = 'none';
    if (S && S.mines && !S.over) startTimer();
  }

  function newGame(level) {
    var L = LEVELS[level], i;
    S = { level: level, w: L.w, h: L.h, n: L.mines, mines: null, open: [], flag: [], elapsed: 0, over: '', boom: -1, prev: null, retries: 0 };
    for (i = 0; i < L.w * L.h; i++) { S.open.push(0); S.flag.push(0); }
    hidePanel();
    setFlagMode(false);
    buildBoard();
    KOS.storage.put('game', S);
    KOS.setTitle('Minesweeper · ' + L.name);
    KOS.flash();
  }

  function setFlagMode(on) {
    flagMode = on;
    $('t-dig').className = on ? '' : 'on';
    $('t-flag').className = on ? 'on' : '';
  }

  // ---- Input ------------------------------------------------------------------------

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function bind() {
    var board = $('board'), pressTimer = null, pressed = -1, longDone = false;

    function down(e) {
      if (!S || S.over) return;
      var i = attr(e.target, 'data-i', board);
      if (i === null) return;
      pressed = +i;
      longDone = false;
      if (pressTimer) clearTimeout(pressTimer);
      pressTimer = setTimeout(function () {
        pressTimer = null;
        if (pressed < 0 || S.open[pressed]) return;
        longDone = true;
        toggleFlag(pressed);
      }, LONG_PRESS);
    }
    function cancel() { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } hear(false); }
    // the mouse (all the Kindle sends): a finger that slides away, off the
    // board too, puts no flag
    var from = null;
    function moved(e) { if (Math.abs(e.clientX - from.x) > 10 || Math.abs(e.clientY - from.y) > 10) { cancel(); pressed = -1; } }
    function hear(on) {
      document.removeEventListener('mousemove', moved, true);
      document.removeEventListener('mouseup', cancel, true);
      if (on) { document.addEventListener('mousemove', moved, true); document.addEventListener('mouseup', cancel, true); }
    }

    board.addEventListener('touchstart', down, false);
    board.addEventListener('mousedown', function (e) { from = { x: e.clientX, y: e.clientY }; down(e); hear(!!pressTimer); }, false);
    board.addEventListener('touchmove', function () { cancel(); pressed = -1; }, false);
    board.addEventListener('touchend', cancel, false);
    board.addEventListener('contextmenu', function (e) { e.preventDefault(); }, false);
    board.addEventListener('click', function (e) {
      if (!S || S.over) return;
      var i = attr(e.target, 'data-i', this);
      if (i === null) return;
      i = +i;
      if (longDone) { longDone = false; return; }   // that press already flagged
      if (flagMode && !S.open[i]) toggleFlag(i); else dig(i);
    }, false);

    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'dig') setFlagMode(false);
      else if (t === 'flag') setFlagMode(true);
      else if (t === 'new') {
        if (S && S.mines && !S.over) showPanel('New game', 'Your current field will be lost.', 'pause');
        else showPanel('New game', '', S ? 'pause' : 'levels');
      }
    }, false);

    $('p-levels').addEventListener('click', function (e) {
      var l = attr(e.target, 'data-l', this);
      if (l) newGame(l);
    }, false);
    $('p-retry').addEventListener('click', retry, false);
    $('p-close').addEventListener('click', function () {
      if (S && S.over === 'lost') showPanel('Boom', 'That square hid a mine. Undo that tap to keep playing, or start again.', 'retry');
      else hidePanel();
    }, false);

    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(layout, 300);
    }, false);
  }

  function validGame(g) {
    var L = g && LEVELS[g.level], all, i;
    if (!L) return false;
    // a game under way keeps the board it was begun on, whatever the sizes are now
    if (g.w !== L.w || g.h !== L.h) { if (!g.mines || !(g.w >= 8 && g.w <= 20 && g.h >= 8 && g.h <= 20)) return false; }
    all = g.w * g.h;
    if (!g.open || g.open.length !== all || !g.flag || g.flag.length !== all || (g.mines && g.mines.length !== all)) return false;
    if (!(g.n > 0)) {
      g.n = L.mines;
      if (g.mines) for (g.n = 0, i = 0; i < all; i++) if (g.mines[i]) g.n++;
    }
    return true;
  }

  fitFont();
  gaps();
  bind();

  KOS.ready(function () {
    KOS.setTitle('Minesweeper');
    KOS.storage.get('best', function (e1, b) {
      best = b && typeof b === 'object' ? b : {};
      KOS.storage.get('game', function (e2, g) {
        if (validGame(g)) {
          S = g;
          if (S.boom === undefined) S.boom = -1;
          buildBoard();
          KOS.setTitle('Minesweeper · ' + LEVELS[S.level].name);
          if (S.over === 'lost') showPanel('Boom', 'That square hid a mine. Undo that tap to keep playing, or start again.', 'retry');
          else if (S.mines) startTimer();
        } else {
          showPanel('Minesweeper', 'Pick a size to start. Your first tap is always safe.', 'levels');
        }
        if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
      }, null);
    }, {});
  });
})();

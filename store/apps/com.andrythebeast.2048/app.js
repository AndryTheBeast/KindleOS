/*
 * 2048 for KindleOS — ES5 only.
 * Slide the tiles; equal tiles join. A new 2 (or, one time in ten, a 4)
 * appears after every move and is outlined until the next one. Only tiles
 * that change are redrawn, and nothing moves on screen (E-Ink).
 */
(function () {
  'use strict';

  var N = 4, GOAL = 2048, UNDO_MAX = 10;

  var S = null;        // {grid: [16], score, moves, won, fresh: index of the new tile, said: the biggest tile the Companion spoke of}
  var best = 0, undo = [], saveTimer = null;
  var PET = null;      // the Companion, when there is one: it watches, counts along, and knows a hint
  var cells = [], cellKey = [];

  function $(id) { return document.getElementById(id); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  // ---- Rules --------------------------------------------------------------

  function emptyCells(g) {
    var out = [];
    for (var i = 0; i < N * N; i++) if (!g[i]) out.push(i);
    return out;
  }

  function spawn(g) {
    var e = emptyCells(g);
    if (!e.length) return -1;
    var i = e[Math.floor(Math.random() * e.length)];
    g[i] = Math.random() < 0.9 ? 2 : 4;
    return i;
  }

  // The cells of line k (0..3) in the order tiles slide towards.
  function line(dir, k) {
    var out = [], j;
    for (j = 0; j < N; j++) {
      if (dir === 'left') out.push(k * N + j);
      else if (dir === 'right') out.push(k * N + (N - 1 - j));
      else if (dir === 'up') out.push(j * N + k);
      else out.push((N - 1 - j) * N + k);
    }
    return out;
  }

  // Slides g in place; returns the points made, or -1 when nothing moved.
  function slide(g, dir) {
    var moved = false, points = 0;
    for (var k = 0; k < N; k++) {
      var idx = line(dir, k), vals = [], out = [], j;
      for (j = 0; j < N; j++) if (g[idx[j]]) vals.push(g[idx[j]]);
      for (j = 0; j < vals.length; j++) {
        if (j + 1 < vals.length && vals[j] === vals[j + 1]) {
          out.push(vals[j] * 2);
          points += vals[j] * 2;
          j++;
        } else {
          out.push(vals[j]);
        }
      }
      for (j = 0; j < N; j++) {
        var v = out[j] || 0;
        if (g[idx[j]] !== v) { g[idx[j]] = v; moved = true; }
      }
    }
    return moved ? points : -1;
  }

  function canMove(g) {
    if (emptyCells(g).length) return true;
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var v = g[r * N + c];
        if (c + 1 < N && g[r * N + c + 1] === v) return true;
        if (r + 1 < N && g[(r + 1) * N + c] === v) return true;
      }
    }
    return false;
  }

  function maxTile(g) {
    var m = 0;
    for (var i = 0; i < g.length; i++) if (g[i] > m) m = g[i];
    return m;
  }

  // ---- The Companion beside you ----------------------------------------------

  // What it says when a tile is the biggest so far (from 64 on: before that every move makes one).
  function remark(tile) {
    var n = PET.name;
    if (tile === 64) return 'A 64. ' + n + ' is watching.';
    if (tile === 128) return n + ' counts along: 128!';
    if (tile === 256) return '256. ' + n + ' leans closer.';
    if (tile === 512) return '512! ' + n + ' holds its breath.';
    if (tile === 1024) return '1024: halfway there, says ' + n + '.';
    return tile + '! ' + n + ' has lost count.';
  }

  // How good a board is to go on from: room first, the big tiles in order along the edges, the biggest in a corner.
  function worth(g) {
    var v = emptyCells(g).length * 12, m = maxTile(g), r, c, a, b;
    if (g[0] === m || g[N - 1] === m || g[N * N - N] === m || g[N * N - 1] === m) v += 20;
    for (r = 0; r < N; r++) {
      for (c = 0; c < N; c++) {
        a = g[r * N + c];
        if (!a) continue;
        b = c + 1 < N ? g[r * N + c + 1] : 0;
        if (b && (a === b || a === 2 * b || b === 2 * a)) v += 2;
        b = r + 1 < N ? g[(r + 1) * N + c] : 0;
        if (b && (a === b || a === 2 * b || b === 2 * a)) v += 2;
      }
    }
    return v;
  }
  var DIRS = ['left', 'up', 'down', 'right'];
  // The way it would go: the move after which the board is worth most, looking one move further.
  function wouldGo(grid) {
    var bestDir = '', bestV = -1;
    for (var i = 0; i < DIRS.length; i++) {
      var g = grid.slice(0), pts = slide(g, DIRS[i]);
      if (pts < 0) continue;
      var v = worth(g) + pts / 4, next = 0;
      for (var j = 0; j < DIRS.length; j++) {
        var g2 = g.slice(0), p2 = slide(g2, DIRS[j]);
        if (p2 >= 0) next = Math.max(next, worth(g2) + p2 / 4);
      }
      v += next / 2;
      if (v > bestV) { bestV = v; bestDir = DIRS[i]; }
    }
    return bestDir;
  }
  function hint() {
    if (!S || !PET || $('panel').style.display === 'block') return;
    var d = wouldGo(S.grid);
    if (d) KOS.toast(PET.name + ' would go ' + d + '.');
  }
  function showPet(who) {
    PET = who;
    $('t-hint').style.display = who ? '' : 'none'; // (the keys share the row's width: nothing else moves)
  }

  // ---- Board ----------------------------------------------------------------

  function buildBoard() {
    var html = '', r, c;
    for (r = 0; r < N; r++) {
      html += '<tr>';
      for (c = 0; c < N; c++) html += '<td><div class="t" data-i="' + (r * N + c) + '"></div></td>';
      html += '</tr>';
    }
    $('board').innerHTML = html;
    var divs = $('board').getElementsByTagName('div');
    for (var i = 0; i < N * N; i++) { cells[i] = divs[i]; cellKey[i] = ''; }
  }

  // Spaces: 0.6rem everywhere (page edge, bar, buttons), in whole pixels so
  // every gap is the same; the height left over is split above and below.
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
  function centre(g) {
    var content = $('bar').offsetHeight + g.gap + $('wrap').offsetHeight + g.gap + $('tools').offsetHeight - 2 * g.sp;
    var left = Math.max(2 * g.gap, window.innerHeight - content);
    document.body.style.paddingTop = Math.floor(left / 2) + 'px';
    document.body.style.paddingBottom = '0';
  }

  function layout() {
    fitFont();
    var g = gaps(), fs = g.fs;
    var w = window.innerWidth - 2 * g.side;
    var used = $('bar').offsetHeight + $('tools').offsetHeight - 2 * g.sp + 4 * g.gap;
    var size = Math.min(w, window.innerHeight - used);
    var gap = Math.round(fs * 0.3);
    var tile = Math.floor((size - 4 - gap * (N + 1)) / N);
    if (tile < 30) tile = 30;
    var board = $('board');
    board.style.borderSpacing = gap + 'px';
    for (var i = 0; i < N * N; i++) {
      cells[i].style.width = tile + 'px';
      cells[i].style.height = tile + 'px';
      cells[i].style.lineHeight = (tile - 4) + 'px';
    }
    board.setAttribute('data-tile', tile);
    family = '';
    for (i = 0; i < N * N; i++) cellKey[i] = '';
    renderAll();
    centre(g);
  }

  // A number is centred by its line, and each font puts its figures elsewhere in
  // the line (the serif's stood 5 px low in a tile, the sans's 1.5 px high): the
  // line of a tile is made as much lower or higher as puts their ink in the middle.
  // (twice what its own figures stand below the middle, in whole px: a line can be half a px off, not more)
  // (KOS.low measures a number once and remembers it; one it could not measure is asked for again)
  var family = '';
  function lowOf(px, v) {
    if (!KOS.low) return 0;
    if (!family) family = window.getComputedStyle(document.body).fontFamily;
    return Math.round(2 * KOS.low('bold ' + px + 'px ' + family, String(v)));
  }

  function renderCell(i) {
    var v = S ? S.grid[i] : 0;
    var cls = 't' + (v ? (v >= 512 ? ' big' : ' v' + v) : '') + (S && S.fresh === i ? ' new' : '');
    var key = cls + '|' + v;
    if (cellKey[i] === key) return;
    cellKey[i] = key;
    var el = cells[i], tile = +$('board').getAttribute('data-tile') || 60;
    var digits = String(v).length;
    var scale = digits <= 2 ? 0.44 : digits === 3 ? 0.38 : digits === 4 ? 0.3 : 0.24;
    var px = Math.round(tile * scale);
    el.className = cls;
    el.style.fontSize = px + 'px';
    el.style.lineHeight = (tile - 4 - (v ? lowOf(px, v) : 0)) + 'px';
    el.innerHTML = v ? String(v) : '';
  }

  function renderAll() {
    for (var i = 0; i < N * N; i++) renderCell(i);
    updateBar();
  }

  var lastBar = {};
  function setText(id, text) {
    if (lastBar[id] !== text) { lastBar[id] = text; $(id).innerHTML = KOS.esc(text); }
  }
  function updateBar() {
    setText('score', 'Score ' + (S ? S.score : 0));
    setText('best', 'Best ' + best);
    var u = $('t-undo'), off = !undo.length;
    if ((u.className === 'off') !== off) u.className = off ? 'off' : '';
  }

  // ---- Moves ----------------------------------------------------------------

  function move(dir) {
    if (!S || $('panel').style.display === 'block') return;
    var before = { grid: S.grid.slice(0), score: S.score, moves: S.moves, won: S.won, fresh: S.fresh, said: S.said };
    var points = slide(S.grid, dir);
    if (points < 0) return;   // that way is blocked
    undo.push(before);
    if (undo.length > UNDO_MAX) undo.shift();
    S.score += points;
    S.moves++;
    S.fresh = spawn(S.grid);
    if (S.score > best) { best = S.score; scheduleSaveBest(); }
    renderAll();
    scheduleSave();
    var stuck = !canMove(S.grid), top = maxTile(S.grid), made = !S.won && top >= GOAL;
    // the Companion has a word for a tile bigger than any before (not when a panel says it anyway)
    if (PET && top >= 64 && top > (S.said || 0)) {
      S.said = top;
      if (!made && !stuck) KOS.toast(remark(top));
    }
    if (made) {
      S.won = true;
      var said = 'Score ' + S.score + ' in ' + S.moves + (S.moves === 1 ? ' move.' : ' moves.');
      if (stuck) {
        // the winning move filled the board: there is nothing to keep playing
        KOS.storage.put('game', null);
        S.over = true;
        ended('You made 2048!', said + ' No moves are left, so start a new game.');
      } else {
        scheduleSave();
        showPanel('You made 2048!', said + (PET ? ' ' + PET.name + ' counted every one.' : '') + ' Keep going for a bigger tile, or start again.', true);
      }
    } else if (stuck) {
      var msg = 'Score ' + S.score + ', biggest tile ' + top + '.';
      if (S.score >= best && S.score > 0) msg += ' A new best score!';
      KOS.storage.put('game', null);
      S.over = true;
      ended('No more moves', msg);
    }
  }

  // The game is over: with a Companion it keeps the score too, and has a word about it.
  function ended(title, msg) {
    if (!PET || !KOS.pet || !S.score) return showPanel(title, msg, false);
    var game = S;
    KOS.pet.played('2048', { score: Math.min(S.score, 4000000) }, function (err, r) {
      if (S !== game) return; // (a new game was begun meanwhile)
      showPanel(title, msg + (!err && r && r.say ? ' ' + r.say : ''), false);
    });
  }

  function doUndo() {
    var prev = undo.pop();
    if (!prev) { KOS.toast('Nothing to undo'); return; }
    S = prev;
    renderAll();
    scheduleSave();
  }

  // Kept as soon as the move is over (a game it ended is not kept): with a wait,
  // leaving right after a move lost it.
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (S && !S.over) KOS.storage.put('game', S);
    }, 0);
  }
  var bestTimer = null;
  function scheduleSaveBest() {
    if (bestTimer) clearTimeout(bestTimer);
    bestTimer = setTimeout(function () { bestTimer = null; KOS.storage.put('best', best); }, 0);
  }

  // ---- Panel / new game -------------------------------------------------------

  function showPanel(title, text, canContinue) {
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = KOS.esc(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    $('p-close').style.display = canContinue ? 'block' : 'none';
    $('p-new').className = 'btn block' + (canContinue ? '' : ' primary'); // going on is the black one, as in every game
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function hidePanel() { $('panel').style.display = 'none'; }

  function newGame() {
    var g = [];
    for (var i = 0; i < N * N; i++) g.push(0);
    spawn(g);
    var f = spawn(g);
    S = { grid: g, score: 0, moves: 0, won: false, fresh: f };
    undo = [];
    hidePanel();
    renderAll();
    KOS.storage.put('game', S);
    KOS.flash();
  }

  // ---- Input -------------------------------------------------------------------

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function bind() {
    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'new') {
        if (S && S.moves) showPanel('New game?', 'Your current game will be lost.', true);
        else newGame();
      } else if (t === 'undo') {
        if (S) doUndo();
      } else if (t === 'hint') {
        hint();
      } else if (t) {
        move(t);
      }
    }, false);
    $('p-new').addEventListener('click', newGame, false);
    $('p-close').addEventListener('click', hidePanel, false);

    // Swipes anywhere on the page (touch on the Kindle, the mouse in the simulator).
    var sx = 0, sy = 0, down = false;
    function start(x, y) { sx = x; sy = y; down = true; }
    function end(x, y) {
      if (!down) return;
      down = false;
      var dx = x - sx, dy = y - sy, min = Math.max(24, window.innerWidth / 14);
      if (Math.abs(dx) < min && Math.abs(dy) < min) return;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
      else move(dy > 0 ? 'down' : 'up');
    }
    var wrap = $('wrap');
    wrap.addEventListener('touchstart', function (e) { var t = e.touches[0]; start(t.clientX, t.clientY); }, false);
    wrap.addEventListener('touchmove', function (e) { e.preventDefault(); }, false);
    wrap.addEventListener('touchend', function (e) { var t = e.changedTouches[0]; end(t.clientX, t.clientY); }, false);
    wrap.addEventListener('mousedown', function (e) { start(e.clientX, e.clientY); }, false);
    document.addEventListener('mouseup', function (e) { end(e.clientX, e.clientY); }, false);
    document.addEventListener('keydown', function (e) {
      var k = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }[e.keyCode];
      if (k) { e.preventDefault(); move(k); }
    }, false);

    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(layout, 300);
    }, false);
  }

  function validGame(g) {
    if (!g || !g.grid || g.grid.length !== N * N || typeof g.score !== 'number') return false;
    for (var i = 0; i < N * N; i++) if (typeof g.grid[i] !== 'number') return false;
    return canMove(g.grid);
  }

  buildBoard();
  bind();
  layout();

  KOS.ready(function () {
    KOS.setTitle('2048');
    KOS.storage.get('best', function (e1, b) {
      best = typeof b === 'number' ? b : 0;
      KOS.storage.get('game', function (e2, g) {
        if (validGame(g)) {
          S = g;
          if (S.score > best) { best = S.score; scheduleSaveBest(); }
          renderAll();
        } else {
          newGame();
        }
        if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
        if (KOS.pet) KOS.pet.who(showPet); // (nor a Companion)
      }, null);
    }, 0);
  });
})();

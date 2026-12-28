/*
 * Chess for KindleOS — ES5 only.
 * The rules and the opponent live in the kernel (POST /api/chess/play): the
 * app sends the game as a move list and gets back the position, the legal
 * moves, the notation and the status, and, when asked, the engine's reply
 * or a hint. Pieces are drawn here as SVG so they don't depend on fonts.
 */
(function () {
  'use strict';

  var LEVEL_NAMES = { 1: 'Beginner', 2: 'Casual', 3: 'Club', 4: 'Strong' };
  var STATUS = {
    checkmate: 'Checkmate', stalemate: 'Stalemate', repetition: 'Draw by repetition',
    fifty: 'Draw by the 50-move rule', material: 'Draw: no one can mate'
  };

  // S (saved) = {moves: ['e2e4', …], level, you: 'w'|'b', pet: its name when the Companion plays}; R = the kernel's last answer
  var S = null, R = null, sel = -1, hintMove = '', busy = false, pickSide = 'w';
  // The Companion as an opponent: the kernel's engine at the strength of its age.
  var PET = null, PET_LEVEL = [1, 1, 2, 3, 4], PET_PLAYS = ['still learning the moves', 'plays fast and loose', 'sees a move ahead', 'thinks for 2 seconds', 'thinks for 4 seconds'];
  function opponent() { return S && S.pet ? S.pet : LEVEL_NAMES[S.level]; }
  var cells = [], cellKey = [];

  function $(id) { return document.getElementById(id); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  // ---- Pieces (45×45, drawn for this app) -------------------------------------

  var SHAPES = {
    p: '<circle cx="22.5" cy="14" r="5"/><path d="M18 21.5h9"/><path d="M17.5 33c0-6.5 2.3-10.5 5-11.2 2.7.7 5 4.7 5 11.2z"/><rect x="12" y="33" width="21" height="5" rx="1.2"/>',
    r: '<path d="M12.5 19.5v-8h4v3.2h4v-3.2h4v3.2h4v-3.2h4v8z"/><path d="M14.5 33v-13.5h16V33z"/><path d="M14.5 24h16" class="d"/><rect x="11" y="33" width="23" height="5" rx="1.2"/>',
    n: '<path d="M14.5 33c0-4.6 2.5-7.7 6.1-10.6l-5.1 1.9c-1.9.7-3.5.4-4.3-1.1-.7-1.3-.3-2.6.6-4l5.4-7.4.9-3.8 2.8 2.4c6.4 1.4 10.8 7 10.8 16.1V33z"/><circle cx="17.8" cy="15.8" r="1.3" class="e"/><path d="M27 15.5c1.6 2.9 2.4 6.5 2.4 10.5" class="d"/><rect x="11.5" y="33" width="22" height="5" rx="1.2"/>',
    b: '<circle cx="22.5" cy="9" r="2.3"/><path d="M22.5 11.5c-5.6 3.6-7.4 9.4-5.6 15h11.2c1.8-5.6 0-11.4-5.6-15z"/><path d="M24.5 15.5l-3.6 4.6" class="d"/><path d="M16.5 30c1.8-2 3.9-3.2 6-3.5 2.1.3 4.2 1.5 6 3.5V33h-12z"/><rect x="12" y="33" width="21" height="5" rx="1.2"/>',
    q: '<path d="M12 31.5L9.5 14.5l5.7 9.4 1.3-12.1 4.4 11 1.6-12.6 1.6 12.6 4.4-11 1.3 12.1 5.7-9.4L33 31.5z"/><circle cx="9.5" cy="13.5" r="1.9"/><circle cx="16.5" cy="10.8" r="1.9"/><circle cx="22.5" cy="9.3" r="1.9"/><circle cx="28.5" cy="10.8" r="1.9"/><circle cx="35.5" cy="13.5" r="1.9"/><rect x="11" y="31.5" width="23" height="6.5" rx="1.2"/><path d="M11 34.7h23" class="d"/>',
    k: '<path d="M22.5 5.5v8.5M18.7 9.2h7.6" class="x"/><path d="M22.5 16.5c-8.2 0-12.4 4.6-10.5 10.6l1.4 4.4h18.2l1.4-4.4c1.9-6-2.3-10.6-10.5-10.6z"/><path d="M13.2 27h18.6" class="d"/><rect x="11" y="31.5" width="23" height="6.5" rx="1.2"/>'
  };

  // white: white body, black lines; black: black body, white details.
  // onBlack (a king in check stands on black): the outline and cross turn white.
  function pieceSvg(ch, cls, onBlack) {
    var white = ch === ch.toUpperCase(), t = ch.toLowerCase();
    var body = white ? '#fff' : '#000', line = onBlack ? '#fff' : '#000', detail = white ? '#000' : '#fff';
    var s = SHAPES[t].replace(/class="d"/g, 'fill="none" stroke="' + detail + '"')
      .replace(/class="e"/g, 'fill="' + detail + '" stroke="none"')
      .replace(/class="x"/g, 'fill="none" stroke="' + line + '" stroke-width="2.6"');
    return '<svg class="' + (cls || 'pc') + '" viewBox="0 0 45 45"><g fill="' + body + '" stroke="' + line +
      '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">' + s + '</g></svg>';
  }

  // ---- Squares -----------------------------------------------------------------
  // index 0..63 = a8 … h1 as the kernel's board string; flipped when you play black

  function sqName(i) { return 'abcdefgh'.charAt(i % 8) + (8 - Math.floor(i / 8)); }
  function sqIndex(name) { return (8 - +name.charAt(1)) * 8 + 'abcdefgh'.indexOf(name.charAt(0)); }
  function flipped() { return S && S.you === 'b'; }
  function viewToSq(v) { return flipped() ? 63 - v : v; }

  function buildBoard() {
    var html = '', r, c;
    for (r = 0; r < 8; r++) {
      html += '<tr>';
      for (c = 0; c < 8; c++) html += '<td data-v="' + (r * 8 + c) + '" class="' + ((r + c) % 2 ? 'dk' : '') + '"></td>';
      html += '</tr>';
    }
    $('board').innerHTML = html;
    var tds = $('board').getElementsByTagName('td');
    for (var i = 0; i < 64; i++) { cells[i] = tds[i]; cellKey[i] = ''; }
  }

  function gaps() {
    var fs = parseInt(document.documentElement.style.fontSize, 10) || 19;
    var g = { fs: fs, gap: Math.round(fs * 0.6), sp: Math.round(fs * 0.25), side: Math.round(fs * 1.1) };
    var b = document.body;
    b.style.paddingLeft = b.style.paddingRight = g.side + 'px';
    $('bar').style.marginBottom = g.gap + 'px';
    $('moves').style.marginTop = Math.round(fs * 0.3) + 'px';
    $('tools').style.borderSpacing = g.sp + 'px';
    $('tools').parentNode.style.margin = Math.round(fs * 0.3) - g.sp + 'px -' + g.sp + 'px 0';
    return g;
  }

  function sizeCells(cell) {
    for (var i = 0; i < 64; i++) {
      cells[i].style.width = cell + 'px';
      cells[i].style.height = cell + 'px';
    }
  }

  // The board takes what the bar, the move line and the buttons leave; the
  // block is then centred, with the same gap above and below.
  function layout() {
    fitFont();
    var g = gaps(), b = document.body, H = window.innerHeight;
    b.style.paddingTop = '0';
    b.style.paddingBottom = '0';
    var cell = Math.floor((window.innerWidth - 2 * g.side - 6) / 8);
    sizeCells(cell);
    // what isn't board, measured: then fit the board in the rest, less a gap at each end
    var other = b.scrollHeight - $('wrap').offsetHeight;
    var fit = Math.floor((H - other - 2 * g.gap - 6) / 8);
    if (fit < cell) cell = Math.max(24, fit);
    sizeCells(cell);
    for (var i = 0; i < 64; i++) cellKey[i] = null;   // null never matches: every square is drawn again, empty ones too
    renderAll();
    // the buttons' border spacing below the last row is empty: it doesn't count
    var left = Math.max(0, H - (b.scrollHeight - g.sp));
    b.style.paddingTop = Math.floor(left / 2) + 'px';
  }

  function targets() {
    var out = {};
    if (sel < 0 || !R) return out;
    var from = sqName(sel);
    for (var k = 0; k < R.legal.length; k++) if (R.legal[k].substr(0, 2) === from) out[sqIndex(R.legal[k].substr(2, 2))] = true;
    return out;
  }

  function renderCell(v, tg) {
    var sq = viewToSq(v), ch = R ? R.board.charAt(sq) : '.', html = '';
    var last = S && S.moves.length ? S.moves[S.moves.length - 1] : '';
    var kingInCheck = R && R.check && ch === (R.turn === 'w' ? 'K' : 'k');
    if (kingInCheck) html += '<div class="chk"></div>';
    if (last && (sqName(sq) === last.substr(0, 2) || sqName(sq) === last.substr(2, 2))) html += '<div class="last"></div>';
    if (hintMove && (sqName(sq) === hintMove.substr(0, 2) || sqName(sq) === hintMove.substr(2, 2))) html += '<div class="hint"></div>';
    if (ch !== '.') html += pieceSvg(ch, 'pc', kingInCheck);
    if (sq === sel) html += '<div class="sel"></div>';
    if (tg[sq]) html += ch === '.' ? '<div class="dot"></div>' : '<div class="ring"></div>';
    // coordinates on the edge squares, as on a real board
    var row = Math.floor(v / 8), col = v % 8;
    if (row === 7) html += '<span class="co f">' + sqName(sq).charAt(0) + '</span>';
    if (col === 0) html += '<span class="co r">' + sqName(sq).charAt(1) + '</span>';
    if (cellKey[v] === html) return;
    cellKey[v] = html;
    cells[v].innerHTML = html;
  }

  function renderAll() {
    var tg = targets();
    for (var v = 0; v < 64; v++) renderCell(v, tg);
    updateBar();
  }

  var lastBar = {};
  function setText(id, text) {
    if (lastBar[id] !== text) { lastBar[id] = text; $(id).innerHTML = KOS.esc(text); }
  }

  function moveText(n) {
    // the last n plies in notation: "12. Nf3 e5 13. Bc4"
    if (!R || !R.san.length) return '';
    var start = Math.max(0, R.san.length - n), out = [];
    for (var i = start; i < R.san.length; i++) {
      if (i % 2 === 0) out.push((i / 2 + 1) + '. ' + R.san[i]);
      else out.push(i === start ? (Math.floor(i / 2) + 1) + '… ' + R.san[i] : R.san[i]);
    }
    return out.join(' ');
  }

  function statusText() {
    if (!R) return '';
    if (R.status !== 'playing') {
      if (R.status === 'checkmate') return R.winner === S.you ? 'You win' : 'You lose';
      return 'Draw';
    }
    if (busy) return 'Thinking…';
    if (R.turn === S.you) return R.check ? 'Check: your move' : 'Your move';
    return 'Waiting';
  }

  function updateBar() {
    if (!S) return;
    setText('lvl', opponent());
    setText('status', statusText());
    setText('side', S.you === 'w' ? 'You: white' : 'You: black');
    setText('moves', moveText(6) || 'No moves yet');
    var canUndo = !busy && S.moves.length > (S.you === 'b' ? 1 : 0);
    var u = $('t-undo'), h = $('t-hint');
    if ((u.className === 'off') === canUndo) u.className = canUndo ? '' : 'off';
    var canHint = !busy && R && R.status === 'playing' && R.turn === S.you;
    if ((h.className === 'off') === !!canHint) h.className = canHint ? '' : 'off';
  }

  // ---- Talking to the kernel ----------------------------------------------------------

  function call(extra, cb) {
    var body = { moves: S.moves, level: S.level };
    for (var k in extra) if (extra.hasOwnProperty(k)) body[k] = extra[k];
    KOS.chess(body, function (err, res) {
      if (err) { KOS.toast(err.message === 'KindleOS service not running' ? 'The chess engine isn’t running' : err.message); }
      cb(err, res);
    });
  }

  function save() { KOS.storage.put('game', S); }

  // Refresh R from the move list; let the engine move when it's its turn.
  // (Every question about the board is counted: after Undo a move can be made
  // before the board of the undo has come, and that older board, arriving
  // last, stood there without the move, and the engine never replied.)
  var asked = 0;
  function sync(then) {
    var mine = ++asked;
    call({}, function (err, res) {
      if (err || mine !== asked) return;
      R = res;
      renderAll();
      if (then) then();
      engineTurn();
    });
  }

  function engineTurn() {
    if (!R || R.status !== 'playing' || R.turn === S.you || busy) { checkOver(); return; }
    busy = true;
    updateBar();
    // (the game this answer belongs to: New and a level can be tapped while it
    // thinks, and its late answer put the old game back on the new board,
    // moves and all, and kept it: 27 Dec 2026. The new game's own turn was
    // passed over while this one was busy: it is taken now.)
    var game = S;
    asked++;
    call({ think: true }, function (err, res) {
      busy = false;
      if (S !== game) { updateBar(); engineTurn(); return; }
      if (err) { updateBar(); return; }
      R = res;
      S.moves = res.moves;
      save();
      renderAll();
      checkOver();
    });
  }

  function checkOver() {
    if (!R || R.status === 'playing' || S.shown === S.moves.length) return;
    S.shown = S.moves.length;
    save();
    var title, text, result = 'draw', again = '';
    if (R.status === 'checkmate') {
      result = R.winner === S.you ? 'won' : 'lost';
      title = R.winner === S.you ? 'Checkmate. You win!' : 'Checkmate';
      if (R.winner !== S.you) again = ' Undo to try another way, or start again.';
      text = R.winner === S.you ? 'Well played against ' + opponent() + '.' : opponent() + ' won this one.' + again;
    } else {
      title = STATUS[R.status] || 'Draw';
      text = 'The game is a draw after ' + Math.ceil(S.moves.length / 2) + ' moves.';
    }
    // against the Companion: it keeps the score, and has a word about the game (once a game, whatever is taken back afterwards)
    if (S.pet && !S.counted && KOS.pet) {
      S.counted = true;
      save();
      var game = S;
      KOS.pet.played('chess', { result: result }, function (err, r) {
        if (S !== game) return; // (a new game was begun meanwhile)
        showPanel(title, !err && r && r.say ? r.say + again : text, 'view');
      });
      return;
    }
    showPanel(title, text, 'view');
  }

  // ---- Your moves --------------------------------------------------------------------

  function tapSquare(v) {
    if (!S || !R || busy || R.status !== 'playing' || R.turn !== S.you) return;
    var sq = viewToSq(v), ch = R.board.charAt(sq);
    var mine = ch !== '.' && (ch === ch.toUpperCase()) === (S.you === 'w');
    if (sel >= 0 && targets()[sq]) { tryMove(sqName(sel) + sqName(sq)); return; }
    var old = sel;
    sel = mine && sq !== sel ? sq : -1;
    if (sel !== old) renderAll();
  }

  function tryMove(uci) {
    var promos = [];
    for (var k = 0; k < R.legal.length; k++) if (R.legal[k].substr(0, 4) === uci) promos.push(R.legal[k]);
    if (!promos.length) return;
    if (promos.length > 1) { askPromotion(uci); return; }
    play(promos[0]);
  }

  function play(uci) {
    sel = -1;
    hintMove = '';
    S.moves = S.moves.concat([uci]);
    save();
    busy = true;   // until the board comes back: no double taps
    var game = S;
    asked++;
    call({}, function (err, res) {
      busy = false;
      if (S !== game) { updateBar(); engineTurn(); return; } // (another game was begun meanwhile: this answer is not its board)
      if (err) { S.moves.pop(); renderAll(); return; }
      R = res;
      renderAll();
      engineTurn();
    });
  }

  function askPromotion(uci) {
    var tds = $('promo-pick').getElementsByTagName('td');
    for (var i = 0; i < tds.length; i++) {
      var p = tds[i].getAttribute('data-p');
      tds[i].innerHTML = pieceSvg(S.you === 'w' ? p.toUpperCase() : p, 'pp');
    }
    $('promo').setAttribute('data-uci', uci);
    $('promo').style.display = 'block';
  }

  function doUndo() {
    if (busy || !S) return;
    // take back your last move and the reply to it
    var n = S.moves.length, keep = n;
    if (n && (n % 2 === 1) === (S.you === 'w')) keep = n - 1;   // the last move was yours
    else keep = n - 2;
    if (S.you === 'b' && keep < 1) keep = 1;                      // the engine's first move stays
    if (keep < 0) keep = 0;
    if (keep === n) return;
    S.moves = S.moves.slice(0, keep);
    S.shown = -1;
    S.undos = (S.undos || 0) + 1;
    sel = -1;
    hintMove = '';
    save();
    sync();
  }

  function hint() {
    if (busy || !R || R.status !== 'playing' || R.turn !== S.you) return;
    busy = true;
    updateBar();
    var game = S;
    KOS.toast(S.pet ? S.pet + ' looks at the board with you…' : 'Looking for a good move…');
    call({ hint: true }, function (err, res) {
      busy = false;
      if (err || S !== game) { updateBar(); return; }
      hintMove = res.hint;
      sel = sqIndex(res.hint.substr(0, 2));
      renderAll();
      KOS.toast(S.pet ? S.pet + ' whispers: try ' + res.hintSan : 'Try ' + res.hintSan);
    });
  }

  // as tall as the screen has room for, the newest moves in sight
  function fitList() {
    if (KOS.scroll && $('list').style.display === 'block') KOS.scroll($('list-body'), { sheet: $('list-body').parentNode, end: true });
  }

  function showList() {
    var html = '<table>';
    for (var i = 0; R && i < R.san.length; i += 2) {
      html += '<tr><td class="n">' + (i / 2 + 1) + '.</td><td>' + KOS.esc(R.san[i]) + '</td><td>' + KOS.esc(R.san[i + 1] || '') + '</td></tr>';
    }
    html += '</table>';
    $('list-body').innerHTML = R && R.san.length ? html : '<p class="muted">No moves yet.</p>';
    $('list').style.display = 'block';
    fitList();
  }

  // ---- Panel / new game ------------------------------------------------------------------

  // mode: 'setup' (no game), 'pause' (New tapped mid-game), 'view' (the game is over)
  function showPanel(title, text, mode) {
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = KOS.esc(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    $('p-close').innerHTML = mode === 'view' ? 'See the board' : 'Continue';
    $('p-close').style.display = mode === 'setup' ? 'none' : 'block';
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function setSide(s) {
    pickSide = s;
    var tds = $('p-side').getElementsByTagName('td');
    for (var i = 0; i < tds.length; i++) tds[i].className = tds[i].getAttribute('data-s') === s ? 'on' : '';
    KOS.storage.put('side', s);
  }

  function newGame(level, pet) {
    var you = pickSide === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : pickSide;
    S = { moves: [], level: level, you: you, shown: -1 };
    if (pet) S.pet = pet;
    R = null;
    sel = -1;
    hintMove = '';
    $('panel').style.display = 'none';
    save();
    for (var i = 0; i < 64; i++) cellKey[i] = null;   // redraw all: an empty square ('') must be cleared too
    KOS.setTitle('Chess · ' + opponent());
    KOS.flash();
    sync();
  }

  // The Companion among the opponents, first: with how it plays, or why it cannot just now.
  function showPet(who) {
    PET = who;
    var row = $('p-pet');
    if (!who) { row.style.display = 'none'; return; }
    var how = who.busy ? who.busy.replace(/\.$/, '').replace(who.name + ' ', '') : PET_PLAYS[who.level] || PET_PLAYS[0];
    row.innerHTML = KOS.esc(who.name) + ' <span class="small">· ' + KOS.esc(how) + '</span>';
    row.style.display = 'block';
    if (KOS.sheet && $('panel').style.display === 'block') KOS.sheet($('panel'));
  }

  // ---- Input ---------------------------------------------------------------------------------

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function bind() {
    $('board').addEventListener('click', function (e) {
      var v = attr(e.target, 'data-v', this);
      if (v !== null) tapSquare(+v);
    }, false);
    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'new') {
        if (S && R && R.status === 'playing' && S.moves.length > 1) showPanel('New game', 'Your current game will be lost.', 'pause');
        else showPanel('New game', '', S ? 'pause' : 'setup');
      } else if (t === 'undo') doUndo();
      else if (t === 'hint') hint();
      else if (t === 'list') showList();
    }, false);
    $('p-side').addEventListener('click', function (e) {
      var s = attr(e.target, 'data-s', this);
      if (s) setSide(s);
    }, false);
    $('p-levels').addEventListener('click', function (e) {
      var l = attr(e.target, 'data-l', this);
      if (l === 'pet') {
        if (!PET) return;
        if (PET.busy) { KOS.toast(PET.busy); return; }
        newGame(PET_LEVEL[PET.level] || 1, PET.name);
      } else if (l) newGame(+l);
    }, false);
    $('p-close').addEventListener('click', function () { $('panel').style.display = 'none'; }, false);
    $('promo-pick').addEventListener('click', function (e) {
      var p = attr(e.target, 'data-p', this);
      if (!p) return;
      $('promo').style.display = 'none';
      play($('promo').getAttribute('data-uci') + p);
    }, false);
    $('promo-cancel').addEventListener('click', function () {
      $('promo').style.display = 'none';
      sel = -1;
      renderAll();
    }, false);
    $('list-close').addEventListener('click', function () { $('list').style.display = 'none'; }, false);

    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(function () { layout(); fitList(); }, 300);
    }, false);
  }

  function validGame(g) {
    if (!g || !g.moves || !LEVEL_NAMES[g.level] || (g.you !== 'w' && g.you !== 'b')) return false;
    if (g.pet !== undefined && (typeof g.pet !== 'string' || !g.pet || g.pet.length > 40)) return false;
    for (var i = 0; i < g.moves.length; i++) if (typeof g.moves[i] !== 'string') return false;
    return true;
  }

  buildBoard();
  bind();
  layout();

  KOS.ready(function () {
    KOS.setTitle('Chess');
    KOS.storage.get('side', function (e1, s) {
      setSide(s === 'b' || s === 'r' ? s : 'w');
      KOS.storage.get('game', function (e2, g) {
        if (validGame(g)) {
          S = g;
          KOS.setTitle('Chess · ' + opponent());
          sync();
        } else {
          showPanel('Chess', 'Choose your colour and opponent.', 'setup');
        }
        if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
        if (KOS.pet) KOS.pet.who(showPet); // (nor a Companion)
      }, null);
    }, 'w');
  });
})();

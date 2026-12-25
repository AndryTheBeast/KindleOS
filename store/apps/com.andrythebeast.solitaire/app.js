/*
 * Klondike solitaire for KindleOS — ES5 only, no drag: tap a card, then tap
 * where it goes. Double-tap sends a card to a foundation. After every action
 * only the piles whose content changed are redrawn (E-Ink friendly).
 */
(function () {
  'use strict';

  var SUITS = ['♠', '♥', '♦', '♣']; // spade heart diamond club
  var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var PILES = ['stock', 'waste', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];

  var G = null;          // game state {p: {pile: [cards]}, draw, moves}
  var sel = null;        // {p, x}
  var history = [];
  var lastTap = null;
  var pileEls = {}, pileSig = {};
  var L = {};            // layout numbers
  var saveTimer = null;
  var drawPref = 1;

  function $(id) { return document.getElementById(id); }
  function isRed(c) { return c.s === 1 || c.s === 2; }
  function top(p) { var a = G.p[p]; return a.length ? a[a.length - 1] : null; }
  function isTab(p) { return p.charAt(0) === 't'; }
  function isFound(p) { return p.charAt(0) === 'f'; }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  // ---- Deal ---------------------------------------------------------------
  function deal(draw) {
    var deck = [], s, r, i, j;
    for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) deck.push({ s: s, r: r, u: false });
    for (i = deck.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
    }
    G = { p: {}, draw: draw, moves: 0 };
    for (i = 0; i < PILES.length; i++) G.p[PILES[i]] = [];
    for (i = 0; i < 7; i++) {
      for (j = 0; j <= i; j++) G.p['t' + i].push(deck.pop());
      top('t' + i).u = true;
    }
    G.p.stock = deck;
    history = [];
    sel = null;
  }

  // ---- Layout -------------------------------------------------------------
  function layout() {
    fitFont();
    var board = $('board'), b = document.body;
    // the shared game layout: page margins, equal gaps in whole pixels
    var fs = parseInt(document.documentElement.style.fontSize, 10) || 19;
    var side = Math.round(fs * 1.1), g = Math.round(fs * 0.6), sp = Math.round(fs * 0.25);
    b.style.padding = g + 'px ' + side + 'px 0';
    $('bar').style.marginBottom = g + 'px';
    $('tools').style.borderSpacing = sp + 'px';
    $('tools-wrap').style.margin = (g - sp) + 'px -' + sp + 'px 0';
    var w = window.innerWidth - 2 * side;
    var gap = Math.max(4, Math.floor(w * 0.014));
    var cw = Math.floor((w - gap * 6) / 7);
    var ch = Math.floor(cw * 1.42);
    // what the columns don't use is shared out equally at both sides
    var spare = w - (cw * 7 + gap * 6);
    board.style.marginLeft = Math.floor(spare / 2) + 'px';
    board.style.width = (cw * 7 + gap * 6) + 'px';
    var h = window.innerHeight - g - $('bar').offsetHeight - g - (g - sp) - $('tools').offsetHeight + sp - g;
    L = { w: w, gap: gap, cw: cw, ch: ch, tabTop: ch + gap * 3, h: h };
    board.style.height = h + 'px';
    board.style.fontSize = Math.max(12, Math.round(cw * 0.27)) + 'px';
    if (!pileEls.stock) {
      for (var i = 0; i < PILES.length; i++) {
        var d = document.createElement('div');
        d.className = 'pile';
        d.setAttribute('data-p', PILES[i]);
        board.appendChild(d);
        pileEls[PILES[i]] = d;
      }
    }
    for (var k = 0; k < PILES.length; k++) {
      var p = PILES[k], el = pileEls[p], col, y = 0;
      if (p === 'stock') col = 0;
      else if (p === 'waste') col = 1;
      else if (isFound(p)) col = 3 + (+p.charAt(1));
      else { col = +p.charAt(1); y = L.tabTop; }
      el.style.left = (col * (cw + gap)) + 'px';
      el.style.top = y + 'px';
      el.style.width = (p === 'waste' ? cw * 2 + gap : cw) + 'px';
      el.style.height = (isTab(p) ? h - y : ch) + 'px';
    }
    pileSig = {};
    refresh();
  }

  // ---- Rendering ----------------------------------------------------------
  function box(top, left) {
    return 'top:' + top + 'px;left:' + left + 'px;width:' + L.cw + 'px;height:' + L.ch + 'px';
  }

  function cardHtml(c, p, x, top, left, selected) {
    var at = ' data-p="' + p + '" data-x="' + x + '" style="' + box(top, left) + '"';
    if (!c.u) return '<div class="cd down"' + at + '><div class="back"></div></div>';
    var cls = 'cd' + (isRed(c) ? ' red' : '') + (selected ? ' sel' : '');
    return '<div class="' + cls + '"' + at + '><div class="ix">' + RANKS[c.r] + SUITS[c.s] +
      '</div><div class="pip">' + SUITS[c.s] + '</div></div>';
  }

  // the system's own "again" (a sign of the font's stood 4 px low, and another font has another)
  var AROUND = '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 01-13.3 4.8M4.5 12a7.5 7.5 0 0113.3-4.8"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/></svg>';
  function slotHtml(p, label, extra) { // (its frame is 2 px each side: the line is what is left)
    return '<div class="slot' + (extra ? ' ' + extra : '') + '" data-p="' + p + '" data-x="-1" style="' + box(0, 0) +
      ';line-height:' + (L.ch - 4) + 'px">' + label + '</div>';
  }

  function renderPile(p) {
    var a = G.p[p], html = '', i, n = a.length;
    var selX = sel && sel.p === p ? sel.x : -1;
    if (p === 'stock') {
      html = n ? cardHtml(a[n - 1], p, n - 1, 0, 0, false) : slotHtml(p, AROUND, 'stock-empty');
      if (n) html += '<div class="small" style="position:absolute;left:0;top:' + (L.ch + 2) + 'px;width:' + L.cw + 'px;text-align:center;font-size:0.7em">' + n + '</div>';
    } else if (p === 'waste') {
      html = slotHtml(p, '');
      var show = G.draw === 3 ? Math.min(3, n) : Math.min(1, n);
      for (i = n - show; i < n; i++) {
        html += cardHtml(a[i], p, i, 0, (i - (n - show)) * Math.floor(L.cw * 0.32), i === n - 1 && selX >= 0);
      }
    } else if (isFound(p)) {
      html = n ? cardHtml(a[n - 1], p, n - 1, 0, 0, selX >= 0) : slotHtml(p, 'A');
    } else {
      html = slotHtml(p, 'K');
      var down = 0, up = 0;
      for (i = 0; i < n; i++) { if (a[i].u) up++; else down++; }
      var dOff = Math.floor(L.ch * 0.13), uOff = Math.floor(L.ch * 0.3);
      var room = L.h - L.tabTop - L.ch - down * dOff;
      if (up > 1 && (up - 1) * uOff > room) uOff = Math.max(Math.floor(L.ch * 0.12), Math.floor(room / (up - 1)));
      var y = 0;
      for (i = 0; i < n; i++) {
        html += cardHtml(a[i], p, i, y, 0, selX >= 0 && i >= selX);
        y += a[i].u ? uOff : dOff;
      }
    }
    pileEls[p].innerHTML = html;
  }

  function signature(p) {
    var a = G.p[p], s = (sel && sel.p === p ? 's' + sel.x : '') + '|' + a.length + '|';
    var from = p === 'stock' ? Math.max(0, a.length - 1) : 0;
    for (var i = from; i < a.length; i++) s += a[i].s + '.' + a[i].r + (a[i].u ? 'u' : 'd') + ',';
    return s;
  }

  var lastInfo = '';
  function refresh() {
    if (!G) return;
    for (var i = 0; i < PILES.length; i++) {
      var p = PILES[i], sig = signature(p);
      if (pileSig[p] !== sig) { pileSig[p] = sig; renderPile(p); }
    }
    var info = G.moves === 1 ? '1 move' : G.moves + ' moves';
    if (G.draw + info !== lastInfo) {
      lastInfo = G.draw + info;
      $('info').innerHTML = KOS.esc(info);
      $('mode').innerHTML = KOS.esc('Draw ' + G.draw);
    }
    var can = !G.won;
    $('t-undo').className = can ? '' : 'off';
    $('t-auto').className = can ? '' : 'off';
  }

  // ---- Rules --------------------------------------------------------------
  function fitsTableau(card, p) {
    var t = top(p);
    if (!t) return card.r === 13;
    return t.u && isRed(t) !== isRed(card) && t.r === card.r + 1;
  }
  function fitsFoundation(card, p) {
    var t = top(p);
    if (!t) return card.r === 1;
    return t.s === card.s && t.r === card.r - 1;
  }

  function remember() {
    history.push(JSON.stringify(G));
    if (history.length > 150) history.shift();
  }

  function afterMove(from) {
    if (from && isTab(from)) {
      var t = top(from);
      if (t && !t.u) t.u = true;
    }
    G.moves++;
    sel = null;
    refresh();
    save();
    checkWin();
  }

  function move(from, x, to) {
    var cards = G.p[from].slice(x);
    if (!cards.length || !cards[0].u) return false;
    if (from === to) return false;
    if (isFound(to)) { if (cards.length !== 1 || !fitsFoundation(cards[0], to)) return false; }
    else if (isTab(to)) { if (!fitsTableau(cards[0], to)) return false; }
    else return false;
    remember();
    G.p[from] = G.p[from].slice(0, x);
    G.p[to] = G.p[to].concat(cards);
    afterMove(from);
    return true;
  }

  function toFoundation(from) {
    var c = top(from);
    if (!c || !c.u) return false;
    for (var i = 0; i < 4; i++) {
      if (fitsFoundation(c, 'f' + i)) return move(from, G.p[from].length - 1, 'f' + i);
    }
    return false;
  }

  function drawStock() {
    var st = G.p.stock, w = G.p.waste;
    if (!st.length && !w.length) return;
    remember();
    if (!st.length) {
      while (w.length) { var c = w.pop(); c.u = false; st.push(c); }
    } else {
      for (var i = 0; i < G.draw && st.length; i++) { var d = st.pop(); d.u = true; w.push(d); }
    }
    G.moves++;
    sel = null;
    refresh();
    save();
  }

  function autoPlay() {
    var moved = 0, again = true, srcs = ['waste', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
    sel = null;
    var snapshot = JSON.stringify(G);
    while (again) {
      again = false;
      for (var i = 0; i < srcs.length; i++) {
        var c = top(srcs[i]);
        if (!c || !c.u) continue;
        for (var f = 0; f < 4; f++) {
          if (fitsFoundation(c, 'f' + f)) {
            G.p['f' + f].push(G.p[srcs[i]].pop());
            var t = top(srcs[i]);
            if (t && !t.u && isTab(srcs[i])) t.u = true;
            moved++; again = true;
            break;
          }
        }
      }
    }
    if (!moved) { KOS.toast('No cards can go up yet'); refresh(); return; }
    history.push(snapshot);
    G.moves += moved;
    refresh();
    save();
    checkWin();
  }

  function doUndo() {
    var s = history.pop();
    if (!s) { KOS.toast('Nothing to undo'); return; }
    G = JSON.parse(s);
    sel = null;
    refresh();
    save();
  }

  function checkWin() {
    for (var i = 0; i < 4; i++) if (G.p['f' + i].length !== 13) return;
    var moves = G.moves;
    KOS.storage.get('stats', function (e, st) {
      st = st && typeof st === 'object' ? st : { wins: 0, best: 0 };
      st.wins = (st.wins || 0) + 1;
      if (!st.best || moves < st.best) st.best = moves;
      KOS.storage.put('stats', st);
      showPanel('You won!', 'Finished in ' + moves + ' moves. Games won: ' + st.wins + ' · fewest moves: ' + st.best + '.', false);
    }, null);
    KOS.storage.put('game', null);
    G.won = true;
    refresh();   // Undo and Auto are off now
  }

  // ---- Taps ---------------------------------------------------------------
  function selectAt(p, x) {
    var a = G.p[p];
    if (x < 0 || !a.length) { sel = null; refresh(); return; }
    if (p === 'waste' || isFound(p) || x >= a.length) x = a.length - 1;
    if (isTab(p) && !a[x].u) {
      if (x === a.length - 1) { remember(); a[x].u = true; G.moves++; refresh(); save(); }
      return;
    }
    sel = { p: p, x: x };
    refresh();
  }

  function tap(p, x) {
    if (!G || G.won) return;
    var now = new Date().getTime();
    var dbl = lastTap && lastTap.p === p && lastTap.x === x && now - lastTap.t < 550;
    lastTap = { p: p, x: x, t: now };
    if (p === 'stock') { drawStock(); return; }
    var a = G.p[p];
    if (dbl && x >= 0 && (p === 'waste' || (isTab(p) && x === a.length - 1))) {
      sel = null;
      if (toFoundation(p)) { lastTap = null; return; }
    }
    if (sel) {
      if (sel.p === p) {
        if (x === sel.x || p === 'waste' || isFound(p)) { sel = null; refresh(); }
        else selectAt(p, x);
        return;
      }
      if (move(sel.p, sel.x, p)) { lastTap = null; return; }
    }
    selectAt(p, x);
  }

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  // ---- Saving & panel -----------------------------------------------------
  // Kept as soon as the move is over (a game it ended is not kept): with a wait,
  // leaving right after a move lost it.
  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (G && !G.won) KOS.storage.put('game', G);
    }, 0);
  }

  function showPanel(title, text, canContinue) {
    $('p-title').innerHTML = KOS.esc(title);
    $('p-text').innerHTML = KOS.esc(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    $('p-close').style.display = canContinue ? 'block' : 'none';
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function newGame(draw) {
    drawPref = draw;
    KOS.storage.put('prefs', { draw: draw });
    $('panel').style.display = 'none';
    deal(draw);
    pileSig = {};
    refresh();
    KOS.flash();
    save();
  }

  function bind() {
    $('board').addEventListener('click', function (e) {
      var p = attr(e.target, 'data-p', this);
      if (!p) return;
      var x = attr(e.target, 'data-x', this);
      tap(p, x === null ? -1 : +x);
    }, false);
    $('tools').addEventListener('click', function (e) {
      var a = attr(e.target, 'data-a', this);
      if (a === 'new') showPanel('New game', G && !G.won ? 'The current game will be lost.' : '', !!(G && !G.won));
      else if (!G || G.won) return;
      else if (a === 'undo') doUndo();
      else if (a === 'auto') autoPlay();
    }, false);
    $('p-modes').addEventListener('click', function (e) {
      var d = attr(e.target, 'data-d', this);
      if (d) newGame(+d);
    }, false);
    $('p-close').addEventListener('click', function () { $('panel').style.display = 'none'; }, false);
    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(layout, 300);
    }, false);
  }

  function validGame(g) {
    if (!g || !g.p || (g.draw !== 1 && g.draw !== 3)) return false;
    var total = 0;
    for (var i = 0; i < PILES.length; i++) {
      if (Object.prototype.toString.call(g.p[PILES[i]]) !== '[object Array]') return false;
      total += g.p[PILES[i]].length;
    }
    return total === 52;
  }

  fitFont();
  bind();

  KOS.ready(function () {
    KOS.setTitle('Solitaire');
    KOS.storage.get('prefs', function (e1, pr) {
      if (pr && (pr.draw === 1 || pr.draw === 3)) drawPref = pr.draw;
      KOS.storage.get('game', function (e2, g) {
        if (validGame(g)) G = g;
        else { deal(drawPref); save(); }   // keep the new deal: reopening shows the same cards
        layout();
        if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
      }, null);
    }, null);
  });
})();

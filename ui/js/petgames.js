/*
 * Games with the Companion (item 75, part 7).
 *
 * Games with turns, each on a page of its own in its app: rock, paper,
 * scissors; noughts and crosses; pairs; catch; guess the word; hide and seek
 * in the apps; fetch in the garden; the riddle of the day. The game is played
 * here; the kernel keeps what is the pet's (kernel/petgames.go): whether it
 * can play now, how strong it plays (by its age), the scores, the leaves, the
 * riddle, and where it hides.
 *
 * E-Ink: nothing moves and nothing waits on a timer. A tap changes a key or a
 * line, and where something must be looked at before it goes (two cards that
 * are no pair, the throws to remember) it stays until the next tap.
 *
 * It never gloats and never blames: its words are the kernel's, and those of
 * a turn here keep to what happened.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var G = KOS.petgames = {};

  // ---------------------------------------------------------------- chance

  // Chance is Math.random; the Self-test lays down what comes next instead
  // (G.rig([0, 0.5, …]): each number is used once, then chance again).
  var rig = [];
  G.rig = function (list) { rig = list ? list.slice() : []; };
  function rnd() { return rig.length ? +rig.shift() : Math.random(); }
  function upTo(n) { return Math.min(n - 1, Math.floor(rnd() * n)); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = upTo(i + 1), x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  // What only the game knows (the cards' faces, the word, the throws): for the
  // Self-test, which plays as a person would but cannot guess.
  var secret = null;
  G.peek = function () { return secret; };

  var ICON = { rps: 'scissors', ttt: 'grid', pairs: 'cards', 'catch': 'ball', word: 'text', hide: 'door', fetch: 'stick', riddle: 'bulb', chess: 'chess', '2048': 'tiles', sudoku: 'sudoku' };
  G.icons = ICON;

  function css() {
    if (document.getElementById('ptg-css')) return;
    var s = document.createElement('style');
    s.id = 'ptg-css';
    s.appendChild(document.createTextNode(
      // its face and its line, as on the Ask page; here they are the first thing on the page
      '.ptg-says{margin-top:0}' +
      // a board is a table of keys (os.css .keys). Their outer gaps are taken back: the keys' edges stand on the page's
      '.ptg-wrap{margin:0.5rem -0.5rem 0}' +
      '.keys.ptg td{height:3.4rem;overflow:hidden}' +
      // (a pictogram alone on its key: a block in the middle of it. In a line of text it stood 5 px low)
      '.keys.ptg td .ic{display:block;margin:0 auto;width:1.45rem;height:1.45rem}' +
      // (a key that has had its turn: the grey of a key at rest, os.css .pin-keys.resting)
      '.keys.ptg td.off{color:#767676;border-color:#777}' +
      '.keys.ptg td.off:active{background:none;color:#767676}' +
      // (a key that takes no tap just now, and looks as it is: no black under the finger)
      '.keys.ptg td.dead:active{background:none;color:inherit}' +
      '.keys.ptg td.op.dead:active{background:#000;color:#fff}' +
      // sixteen cards, the two who play and the way on, on one screen
      '.keys.ptg-cards td{height:3rem}' +
      // rock, paper, scissors, and the four ways to throw a ball: a pictogram over its word
      '.keys.ptg-named td{height:5rem;font-size:0.85rem;line-height:1.3}' +
      '.keys.ptg-named td .ic{margin:0 auto 0.3rem;width:1.7rem;height:1.7rem}' +
      '.keys.ptg-named td>span{display:block}' +
      // the letters
      '.keys.ptg-abc{border-spacing:0.3rem}' +
      '.ptg-wrap.abc{margin:0.7rem -0.3rem 0}' +
      '.keys.ptg-abc td{height:2.6rem;font-size:1.1rem}' +
      // the word to guess: a line under each letter
      '.ptg-word{display:table;table-layout:fixed;margin:1rem auto 0;border-collapse:separate;border-spacing:0.3rem 0}' +
      '.ptg-word>span{display:table-cell;height:2.4rem;vertical-align:middle;text-align:center;font-size:1.4rem;font-weight:bold;border-bottom:2px solid #000}' +
      // the throws to remember, and how far a stick has gone: in a box of their own
      '.ptg-box{margin-top:1rem;border:2px solid #000;border-radius:0.55rem;padding:0.8rem 0.9rem;text-align:center;line-height:1.5}' +
      '.ptg-box .ic{width:1.45rem;height:1.45rem;margin:0 0.25rem;vertical-align:middle}' +
      '.ptg-box .mid-b{font-weight:bold}' +
      '.ptg-track{width:100%;margin-top:0.6rem;border-collapse:separate;border-spacing:0.2rem 0;table-layout:fixed}' +
      '.ptg-track td{height:0.9rem;border:2px solid #000;border-radius:0.2rem}' +
      '.ptg-track td.on{background:#000}' +
      '.ptg-track td.hedge{border-style:dashed}' +
      '.ptg-list{margin-top:1rem}' +
      '.ptg-note{margin:0.8rem 0 0}' +
      '.ptg-btns{margin-top:1rem}' +
      '.ptg-btns .btn.block{margin-top:0}' +
      '.ptg-ask{font-size:1.15rem;font-weight:bold;line-height:1.4;margin:1rem 0 0.2rem;word-wrap:break-word}' +
      '.ptg-quote{margin-top:1rem;border:2px solid #000;border-radius:0.55rem;padding:0.8rem 0.9rem;font-size:1.1rem;line-height:1.45;word-wrap:break-word}' +
      'body.t-ink .ptg-word>span,body.t-ink .ptg-box,body.t-ink .ptg-quote,body.t-ink .ptg-track td{border-color:#fff}' +
      'body.t-ink .ptg-track td.on{background:#fff}' +
      'body.t-ink .keys.ptg td.off{color:#767676;border-color:#777}' +
      'body.t-ink .keys.ptg td.op.dead:active{background:#fff;color:#000}'));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 19; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function count(n, one, many) { return n === 1 ? '1 ' + one : n + ' ' + many; }
  var NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  function num(n) { return NUM[n] || String(n); }

  // ---------------------------------------------------------------- the parts of a game's page

  // Its face and what it says, as on the Ask page (os.css .ask-says).
  function speaker(alive) {
    var face = h('div', { cls: 'ask-face' }), words = ui.mid(''), el = h('div', { cls: 'ask-says ptg-says' }, [face, h('div', { cls: 'ask-line' }, [words])]);
    KOS.get('/api/pet/glance?w=' + Math.round(2.4 * rem() * ui.panelRatio()), function (err, r) {
      if (!alive()) return;
      if (err || !r || !r.pet || !r.pet.picture) { face.innerHTML = KOS.icon('pet'); return; }
      face.innerHTML = r.pet.picture;
      var svg = face.firstChild;
      if (!svg || !svg.getAttribute) return;
      svg.style.width = (+svg.getAttribute('width') / ui.panelRatio()) + 'px';
      svg.style.height = (+svg.getAttribute('height') / ui.panelRatio()) + 'px';
      if (r.pet.label) face.setAttribute('aria-label', r.pet.label);
    });
    return { el: el, say: function (t) { t = ui.said(t || ''); if (words.textContent !== t) words.textContent = t; } };
  }

  // A board: rows of keys. cells: [[{ label | icon, word (under a pictogram), cls, kind, tap }]]
  function board(rows, cls) {
    var t = h('table', { cls: 'keys ptg' + (cls ? ' ' + cls : '') }), tb = h('tbody'), cells = [];
    U.each(rows, function (r) {
      var tr = h('tr');
      U.each(r, function (c) {
        var td = h('td');
        if (c) {
          td.kosCell = c;
          cells.push(td);
          ui.tap(td, function () { if (td.kosCell.tap && !td.kosCell.dead && !U.hasClass(td, 'off')) td.kosCell.tap(td); });
          put(td, c);
        } else td.style.visibility = 'hidden';
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var wrap = h('div', { cls: 'ptg-wrap' + (/ptg-abc/.test(cls || '') ? ' abc' : '') }, [t]);
    wrap.cells = cells;
    wrap.centre = function () { ui.inkCentreKeys(t.querySelectorAll('td > span.ptg-l')); };
    return wrap;
  }
  // what a key shows and says
  function put(td, c) {
    td.kosCell = c;
    td.className = (c.cls || '') + (c.dead ? ' dead' : '');
    td.innerHTML = '';
    if (c.icon) td.innerHTML = KOS.icon(c.icon);
    if (c.word) td.appendChild(h('span', { text: c.word }));
    if (c.label !== undefined && !c.icon) td.appendChild(h('span', { cls: 'ptg-l', text: c.label }));
    // (is: what it is just now, for who cannot see it; kind: what kind of key, one name for a whole board of them)
    td.setAttribute('aria-label', c.is || c.kind || c.word || c.label || '');
    td.setAttribute('data-kind', c.kind || c.word || c.label || '');
  }

  // A line of its own in a box: on the middle of its room by its ink, in every
  // font (os.css .mid, the font's own lift), and across once it is on the page.
  function boxLine(text, bold) { return h('div', {}, [ui.mid(text, bold)]); }
  function across(root) { U.each(root.querySelectorAll('.mid'), function (m) { ui.midAcross([m]); }); }

  // A game's page: its face and line on top, the game under them.
  function table(ctx, name) {
    css();
    var p = ui.page({ title: name }), t = { page: p, gone: false };
    var sp = speaker(function () { return !t.gone; });
    p.onClose = function () { t.gone = true; secret = null; };
    p.body.appendChild(sp.el);
    t.say = sp.say;
    t.body = h('div');
    p.body.appendChild(t.body);
    t.fresh = function (part) { p.refreshPager(); KOS.screen.changed(part || 0.3); };
    t.clear = function () { ui.clear(t.body); p.scroller.scrollTop = 0; };
    ctx.show(p);
    return t;
  }

  // The game is over: the kernel keeps it, and says its word. then(r): what it answered (null: it didn't).
  function over(t, id, result, score, then) {
    KOS.post('/api/pet/games', { game: id, result: result || '', score: score || 0 }, function (err, r) {
      if (KOS.pet && KOS.pet.changed) KOS.pet.changed();
      if (t.gone) return;
      if (err || !r) { t.say(err && err.message || 'That game couldn\u2019t be counted.'); return then && then(null); }
      t.say(r.say);
      if (then) then(r);
    });
  }
  // what stands under a game that is over: a leaf if it brought one, and the two ways on
  function ending(t, r, again) {
    if (r && r.leaves) t.body.appendChild(h('p', { cls: 'small muted ptg-note', text: count(r.leaves, 'leaf', 'leaves') + ' for playing.' }));
    t.body.appendChild(h('div', { cls: 'btn-row ptg-btns' }, [
      h('button', { cls: 'btn', text: 'Enough', onclick: function () { KOS.shell.back(); } }),
      h('button', { cls: 'btn primary', text: 'Again', onclick: again })
    ]));
    t.fresh(0.4);
  }
  // the two who play, each with a pictogram and a number at the end of its row
  function tally(you, it, name) {
    var list = h('div', { cls: 'list boxed ptg-list' });
    var a = ui.row({ icon: you.icon || 'user', title: 'You', end: String(you.n) }), b = ui.row({ icon: it.icon || 'pet', title: name, end: String(it.n) });
    a.setAttribute('data-who', 'you');
    b.setAttribute('data-who', 'pet');
    list.appendChild(a);
    list.appendChild(b);
    return list;
  }

  // ---------------------------------------------------------------- rock, paper, scissors

  var RPS = ['rock', 'paper', 'scissors'], RPS_BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
  var RPS_WHY = { rock: 'Rock blunts scissors', paper: 'Paper wraps rock', scissors: 'Scissors cut paper' };
  var RPS_TWO = { rock: 'Two rocks', paper: 'Two sheets of paper', scissors: 'Two pairs of scissors' };
  // what it throws: a baby likes what it threw last; a grown one watches what its owner throws most
  function rpsThrow(level, last, mine) {
    if (level === 0 && last && rnd() < 0.6) return last;
    if (level >= 3) {
      var most = null, n = 0, k;
      for (k in mine) if (mine.hasOwnProperty(k) && mine[k] > n) { n = mine[k]; most = k; }
      if (most && n >= 2 && rnd() < (level === 4 ? 0.5 : 0.35)) { for (k in RPS_BEATS) if (RPS_BEATS[k] === most) return k; }
    }
    return RPS[upTo(3)];
  }
  G.rpsThrow = rpsThrow;
  function rps(ctx, v) {
    var t = table(ctx, 'Rock, paper, scissors');
    function game() {
      var you = 0, it = 0, last = null, mine = {}, yours = null, done = false;
      function draw(line) {
        t.clear();
        t.say(line);
        if (!done) {
          var b = board([RPS.map(function (k) { return { icon: k, word: cap(k), kind: cap(k), tap: function () { thrown(k); } }; })], 'ptg-named');
          t.body.appendChild(b);
        }
        t.body.appendChild(tally({ icon: yours, n: you }, { icon: last, n: it }, v.name));
        t.fresh();
      }
      function thrown(k) {
        var its = rpsThrow(v.level, last, mine), line;
        mine[k] = (mine[k] || 0) + 1;
        yours = k;
        last = its;
        if (its === k) line = RPS_TWO[k] + '. Again!';
        else if (RPS_BEATS[k] === its) { you++; line = RPS_WHY[k] + '. One to you.'; }
        else { it++; line = RPS_WHY[its] + '. One to ' + v.name + '.'; }
        if (you < 3 && it < 3) return draw(line);
        done = true;
        draw(line);
        over(t, 'rps', you === 3 ? 'won' : 'lost', 0, function (r) { ending(t, r, game); });
      }
      draw('First to three. Rock, paper or scissors?');
    }
    game();
  }

  // ---------------------------------------------------------------- noughts and crosses

  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  function tttLine(b) {
    for (var i = 0; i < LINES.length; i++) { var l = LINES[i]; if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return l; }
    return null;
  }
  function tttFree(b) { var out = []; for (var i = 0; i < 9; i++) if (!b[i]) out.push(i); return out; }
  function tttWin(b, who) {
    var free = tttFree(b);
    for (var i = 0; i < free.length; i++) { b[free[i]] = who; var l = tttLine(b); b[free[i]] = ''; if (l) return free[i]; }
    return -1;
  }
  // the best there is (for a wise one: it cannot be beaten): +1 O wins, -1 X wins.
  // What a position is worth is worked out once (there are fewer than six
  // thousand of them): the Kindle thinks about each for a moment only.
  var tttKnown = {};
  function tttBest(b, who) {
    var key = b.join('-') + who, got = tttKnown[key];
    if (got) return got;
    var l = tttLine(b), free = tttFree(b), best = { at: -1, v: who === 'O' ? -2 : 2 };
    if (l) best = { at: -1, v: b[l[0]] === 'O' ? 1 : -1 };
    else if (!free.length) best = { at: -1, v: 0 };
    else {
      for (var i = 0; i < free.length; i++) {
        b[free[i]] = who;
        var r = tttBest(b, who === 'O' ? 'X' : 'O');
        b[free[i]] = '';
        if (who === 'O' ? r.v > best.v : r.v < best.v) best = { at: free[i], v: r.v };
        if (best.v === (who === 'O' ? 1 : -1)) break; // (no better than a win)
      }
    }
    tttKnown[key] = best;
    return best;
  }
  // where it puts its nought: by chance as a baby, and wiser with every age
  function tttMove(b, level) {
    var free = tttFree(b), at;
    // (a wise one's first nought needs no thinking: the middle, or a corner if the middle is taken)
    if (level >= 4) return free.length >= 8 ? (b[4] ? [0, 2, 6, 8][upTo(4)] : 4) : tttBest(b, 'O').at;
    if (level >= 1 && (at = tttWin(b, 'O')) >= 0) return at;
    if (level >= 2 && (at = tttWin(b, 'X')) >= 0) return at;
    if (level >= 3) {
      if (!b[4]) return 4;
      var corners = [0, 2, 6, 8].filter(function (i) { return !b[i]; });
      if (corners.length) return corners[upTo(corners.length)];
    }
    return free[upTo(free.length)];
  }
  G.tttMove = tttMove;
  function ttt(ctx, v) {
    var t = table(ctx, 'Noughts and crosses'), games = 0;
    function game() {
      var b = ['', '', '', '', '', '', '', '', ''], done = false, first = games % 2 === 1; // (turn about: who begins)
      games++;
      if (first) b[tttMove(b, v.level)] = 'O';
      function draw(line, won) {
        t.clear();
        t.say(line);
        var rows = [], i;
        for (i = 0; i < 9; i += 3) rows.push([i, i + 1, i + 2].map(cell));
        function cell(k) {
          return { label: b[k], kind: 'a square', is: b[k] ? (b[k] === 'X' ? 'your cross' : 'its nought') : 'an empty square', cls: won && won.indexOf(k) >= 0 ? 'op' : '', dead: !!b[k] || done,
            tap: function () { play(k); } };
        }
        var bd = board(rows);
        t.body.appendChild(bd);
        bd.centre();
        t.fresh();
      }
      function end(result, line, won) {
        done = true;
        draw(line, won);
        over(t, 'ttt', result, 0, function (r) { ending(t, r, game); });
      }
      function play(k) {
        if (done || b[k]) return;
        b[k] = 'X';
        var l = tttLine(b);
        if (l) return end('won', 'Three in a row!', l);
        if (!tttFree(b).length) return end('draw', 'Every square is taken.');
        b[tttMove(b, v.level)] = 'O';
        l = tttLine(b);
        if (l) return end('lost', 'Three noughts in a row.', l);
        if (!tttFree(b).length) return end('draw', 'Every square is taken.');
        draw('Your turn.');
      }
      draw(first ? v.name + ' began this time. You have the crosses.' : 'You have the crosses, and you begin.');
    }
    game();
  }

  // ---------------------------------------------------------------- pairs

  var FACES = ['leaf', 'star', 'heart', 'moon', 'sun', 'bell', 'book', 'ball'];
  var FACE_MANY = { leaf: 'leaves', star: 'stars', heart: 'hearts', moon: 'moons', sun: 'suns', bell: 'bells', book: 'books', ball: 'balls' };
  var MEMORY = [0.25, 0.45, 0.65, 0.85, 1]; // how much of what it has seen it keeps in mind, by its age
  function pairs(ctx, v) {
    var t = table(ctx, 'Pairs');
    function game() {
      var deck = shuffle(FACES.concat(FACES)), cards = deck.map(function (f) { return { face: f, by: 0, up: false }; });
      var you = 0, it = 0, open = [], wait = false, shown = [], known = {}, done = false;
      secret = { cards: deck.slice() };
      function seen(i) { if (rnd() < MEMORY[v.level]) known[i] = cards[i].face; }
      function left() { var out = []; for (var i = 0; i < 16; i++) if (!cards[i].by) out.push(i); return out; }
      function draw(line) {
        t.clear();
        t.say(line);
        var rows = [], i;
        function cell(k) {
          var c = cards[k], face = c.by || c.up;
          return { icon: face ? c.face : '', label: '', kind: 'a card', is: c.by === 1 ? 'your ' + c.face : c.by === 2 ? 'its ' + c.face : c.up ? 'a ' + c.face : 'a card, face down',
            cls: c.by === 1 ? 'op' : c.by === 2 ? 'fn' : '', dead: !!face || wait || done, tap: function () { flip(k); } };
        }
        for (i = 0; i < 16; i += 4) rows.push([i, i + 1, i + 2, i + 3].map(cell));
        t.body.appendChild(board(rows, 'ptg-cards'));
        t.body.appendChild(tally({ n: you }, { n: it }, v.name));
        if (wait) {
          t.body.appendChild(h('div', { cls: 'ptg-btns' }, h('button', { cls: 'btn primary block', text: 'Go on', onclick: its })));
        }
        t.fresh();
      }
      function end(line) {
        done = true;
        secret = null;
        draw(line);
        over(t, 'pairs', you > it ? 'won' : you < it ? 'lost' : 'draw', you, function (r) { ending(t, r, game); });
      }
      function flip(k) {
        if (done || wait || cards[k].by || cards[k].up) return;
        // (what it turned and was no pair has been looked at: it goes back)
        U.each(shown, function (i) { cards[i].up = false; });
        shown = [];
        cards[k].up = true;
        seen(k);
        open.push(k);
        if (open.length < 2) return draw('And the second one?');
        var a = open[0], b = open[1];
        open = [];
        if (cards[a].face === cards[b].face) {
          cards[a].by = cards[b].by = 1;
          cards[a].up = cards[b].up = false;
          you++;
          delete known[a]; delete known[b];
          if (!left().length) return end('The last pair is yours.');
          return draw('A pair: the ' + FACE_MANY[cards[a].face] + '. Go on, it is still your turn.');
        }
        wait = true;
        draw('No pair. Have a good look, then it is ' + v.name + '\u2019s turn.');
      }
      // its turn: every pair it knows of, then two cards
      function its() {
        var found = [], i, j, free, a, b, line;
        wait = false;
        for (i = 0; i < 16; i++) cards[i].up = false;
        function take(x, y) { cards[x].by = cards[y].by = 2; it++; found.push(cards[x].face); delete known[x]; delete known[y]; }
        function knownPair() {
          var by = {}, k;
          for (k in known) if (known.hasOwnProperty(k) && !cards[k].by) { if (by[known[k]] !== undefined) return [+by[known[k]], +k]; by[known[k]] = k; }
          return null;
        }
        for (;;) {
          var kp = knownPair();
          if (kp) { take(kp[0], kp[1]); if (!left().length) break; continue; }
          free = left();
          if (!free.length) break;
          // a card it doesn't know, if there is one
          var fresh = free.filter(function (x) { return known[x] === undefined; });
          a = (fresh.length ? fresh : free)[upTo((fresh.length ? fresh : free).length)];
          b = -1;
          for (j in known) if (known.hasOwnProperty(j) && +j !== a && !cards[j].by && known[j] === cards[a].face) b = +j;
          if (b < 0) {
            var rest = free.filter(function (x) { return x !== a && known[x] === undefined; });
            if (!rest.length) rest = free.filter(function (x) { return x !== a; });
            b = rest[upTo(rest.length)];
          }
          if (cards[a].face === cards[b].face) { take(a, b); continue; }
          cards[a].up = cards[b].up = true;
          shown = [a, b];
          seen(a); seen(b);
          break;
        }
        if (!left().length) return end(found.length ? v.name + ' found the last of them.' : 'That was the last pair.');
        line = found.length === 1 ? v.name + ' found a pair: the ' + FACE_MANY[found[0]] + '. ' : found.length ? v.name + ' found ' + num(found.length) + ' pairs. ' : '';
        if (shown.length) line += (found.length ? 'Then a ' : v.name + ' turned a ') + cards[shown[0]].face + ' and a ' + cards[shown[1]].face + '. Your turn.';
        draw(line || 'Your turn.');
      }
      draw('Sixteen cards, eight pairs. Turn two of them.');
    }
    game();
  }

  // ---------------------------------------------------------------- catch

  var WAYS = [{ id: 'left', icon: 'back', word: 'Left' }, { id: 'high', icon: 'up', word: 'High' }, { id: 'low', icon: 'down', word: 'Low' }, { id: 'right', icon: 'forward', word: 'Right' }];
  var CATCH_MOST = 40;
  function catchGame(ctx, v) {
    var t = table(ctx, 'Catch');
    function game() {
      var seq = [], at = 0, run = 0, phase = 'show', done = false;
      function more() { seq.push(upTo(4)); secret = { throws: seq.map(function (i) { return WAYS[i].id; }) }; at = 0; phase = 'show'; }
      function draw(line) {
        t.clear();
        t.say(line);
        var box = h('div', { cls: 'ptg-box', 'data-kind': 'the throws' });
        if (phase === 'show') {
          box.appendChild(boxLine(count(seq.length, 'throw', 'throws'), true));
          // (in words, as its keys are named: a row of arrows has its ink to one side, by the arrows in it)
          box.appendChild(h('div', { cls: 'ptg-ways', text: ui.facts(seq.map(function (i) { return WAYS[i].word; })) }));
        } else box.appendChild(boxLine(done ? count(run, 'throw', 'throws') + ' in a row' : 'Throw ' + (at + 1) + ' of ' + seq.length, true));
        t.body.appendChild(box);
        across(box);
        if (phase === 'show') t.body.appendChild(h('div', { cls: 'ptg-btns' }, h('button', { cls: 'btn primary block', text: 'Ready', onclick: function () { phase = 'play'; draw('Now you: throw them back, in the same order.'); } })));
        else if (!done) t.body.appendChild(board([WAYS.map(function (w, i) { return { icon: w.icon, word: w.word, kind: w.word, tap: function () { thrown(i); } }; })], 'ptg-named'));
        t.fresh();
      }
      function end(line) {
        done = true;
        secret = null;
        draw(line);
        over(t, 'catch', '', run, function (r) { ending(t, r, game); });
      }
      function thrown(i) {
        if (done || phase !== 'play') return;
        if (i !== seq[at]) return end('That one went ' + WAYS[seq[at]].word.toLowerCase() + '. ' + (run ? cap(num(run)) + ' in a row: well thrown.' : 'It rolls away, and ' + v.name + ' runs after it.'));
        at++;
        if (at < seq.length) return draw('Caught. And the next?');
        run = seq.length;
        if (run >= CATCH_MOST) return end('Forty in a row. ' + v.name + ' has never seen the like.');
        more();
        draw('Caught, all of them! One more: watch.');
      }
      more();
      draw(v.name + ' throws, and you throw it back the same way. Watch.');
    }
    game();
  }

  // ---------------------------------------------------------------- guess the word

  var WORDS = [
    ['An animal', 'otter badger heron salmon rabbit donkey falcon lizard beetle walrus magpie weasel pigeon turtle spider parrot mouse goose'],
    ['Something to eat', 'carrot butter cheese pepper walnut muffin noodle radish cherry pickle biscuit pancake apricot honey bread plum'],
    ['Something in the house', 'pillow candle mirror carpet kettle drawer basket window blanket cushion ladder bucket spoon shelf clock'],
    ['Something out of doors', 'meadow puddle pebble forest garden breeze stream island harbour valley thunder orchard river cloud hedge'],
    ['Something from a book', 'chapter margin legend riddle author sequel library fable heroine villain journey mystery story page'],
    ['Something to wear', 'jacket mitten sandal ribbon button pocket collar scarf apron slipper bonnet glove'],
    ['Something that makes music', 'fiddle trumpet guitar whistle cymbal violin banjo organ flute piano drum harp']
  ];
  var MISSES = 7, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // the longest word it thinks of, by its age
  function wordMost(level) { return [5, 6, 7, 8, 12][level] || 12; }
  // one to guess: now and then one of the words its owner kept while reading, else one of its own
  function wordPick(v, kept) {
    var most = wordMost(v.level), mine = [];
    U.each(kept || [], function (k) { var w = String(k && k.w || '').toLowerCase(); if (/^[a-z]{4,10}$/.test(w) && w.length <= Math.max(most, 6)) mine.push(w); });
    if (mine.length >= 3 && rnd() < 0.4) return { word: mine[upTo(mine.length)], hint: 'One of the words you kept while reading' };
    var th = WORDS[upTo(WORDS.length)], list = th[1].split(' ').filter(function (w) { return w.length <= most; });
    return { word: list[upTo(list.length)], hint: th[0] };
  }
  G.wordPick = wordPick;
  G.wordLists = WORDS;
  function word(ctx, v) {
    var t = table(ctx, 'Guess the word'), kept = null;
    function game() {
      var w = wordPick(v, kept), tried = {}, misses = 0, done = false;
      secret = { word: w.word };
      function has(c) { return w.word.indexOf(c) >= 0; }
      function open() { for (var i = 0; i < w.word.length; i++) if (!tried[w.word.charAt(i)]) return false; return true; }
      function draw(line) {
        t.clear();
        t.say(line);
        var row = h('div', { cls: 'ptg-word', 'data-kind': 'the word', style: 'width:' + Math.min(100, w.word.length * 11) + '%' });
        for (var i = 0; i < w.word.length; i++) {
          var c = w.word.charAt(i);
          row.appendChild(h('span', {}, [ui.mid(tried[c] || done ? c.toUpperCase() : '\u00a0', true)]));
        }
        t.body.appendChild(row);
        across(row);
        t.body.appendChild(h('p', { cls: 'small muted ptg-note', 'data-kind': 'misses', style: 'text-align:center', text: done ? '\u00a0' : misses ? count(MISSES - misses, 'miss', 'misses') + ' left' : cap(num(MISSES)) + ' misses are allowed' }));
        if (!done) {
          var rows = [], r, i2;
          for (r = 0; r < 26; r += 7) {
            var line2 = [];
            for (i2 = r; i2 < r + 7; i2++) line2.push(i2 < 26 ? key(ABC.charAt(i2)) : null);
            rows.push(line2);
          }
          var bd = board(rows, 'ptg-abc');
          t.body.appendChild(bd);
          bd.centre();
        }
        t.fresh();
      }
      function key(L) {
        var c = L.toLowerCase();
        return { label: L, kind: 'a letter', is: 'the letter ' + L, cls: tried[c] ? (has(c) ? 'op' : 'off') : '', dead: !!tried[c], tap: function () { guess(c); } };
      }
      function end(result, line) {
        done = true;
        secret = null;
        draw(line);
        over(t, 'word', result, result === 'won' ? MISSES - misses : 0, function (r) { ending(t, r, game); });
      }
      function guess(c) {
        if (done || tried[c]) return;
        tried[c] = true;
        var n = w.word.split(c).length - 1, L = c.toUpperCase();
        if (!n) {
          misses++;
          if (misses >= MISSES) return end('lost', 'It was \u201c' + w.word + '\u201d. A hard one.');
          return draw('No ' + L + ' in it.');
        }
        if (open()) return end('won', '\u201c' + cap(w.word) + '\u201d it is!');
        draw(n === 1 ? 'Yes, one ' + L + '.' : 'Yes: ' + num(n) + ' of them.');
      }
      draw(w.hint + ', with ' + num(w.word.length) + ' letters.');
    }
    // (the words kept while reading are asked for once; without them it thinks of its own)
    KOS.get('/api/pet/words', function (err, r) {
      if (t.gone) return;
      kept = !err && r && r.words instanceof Array ? r.words : [];
      game();
    });
  }

  // ---------------------------------------------------------------- fetch

  var HEDGE = 12, THROWS = 3;
  function fetchGame(ctx, v) {
    var t = table(ctx, 'Fetch');
    function game() {
      var got = [], far = 0, done = false, lost = false;
      function total() { var n = 0; U.each(got, function (x) { n += x; }); return n; }
      function draw(line) {
        t.clear();
        t.say(line);
        var box = h('div', { cls: 'ptg-box', 'data-kind': 'the throw' });
        box.appendChild(boxLine(done ? count(total(), 'step', 'steps') + ' in all' : lost ? 'In the hedge' : far ? count(far, 'step', 'steps') : 'Throw ' + (got.length + 1) + ' of ' + THROWS, true));
        if (!done) { // (how far this stick has gone, up to the hedge: the dashed one)
          var tr = h('tr');
          for (var i = 1; i <= HEDGE + 1; i++) tr.appendChild(h('td', { cls: i > HEDGE ? 'hedge' + (lost ? ' on' : '') : i <= far && !lost ? 'on' : '' }));
          box.appendChild(h('table', { cls: 'ptg-track', 'aria-label': 'How far: ' + far + ' of ' + HEDGE + ' steps to the hedge' }, h('tbody', {}, tr)));
        }
        t.body.appendChild(box);
        across(box);
        var list = h('div', { cls: 'list boxed ptg-list' });
        for (var k = 0; k < THROWS; k++) {
          list.appendChild(ui.row({ icon: 'stick', title: 'Throw ' + (k + 1), end: k < got.length ? (got[k] ? count(got[k], 'step', 'steps') : 'In the hedge') : '\u2014' }));
        }
        t.body.appendChild(list);
        if (!done) {
          t.body.appendChild(lost || !far
            ? h('div', { cls: 'ptg-btns' }, h('button', { cls: 'btn primary block', text: lost ? 'Another stick' : 'Swing', onclick: lost ? next : swing }))
            : h('div', { cls: 'btn-row ptg-btns' }, [h('button', { cls: 'btn', text: 'Swing more', onclick: swing }), h('button', { cls: 'btn primary', text: 'Throw', onclick: thrown })]));
        }
        t.fresh();
      }
      function end(line) {
        done = true;
        draw(line);
        over(t, 'fetch', '', total(), function (r) { ending(t, r, game); });
      }
      function next() { lost = false; far = 0; draw('A new stick. Swing your arm.'); }
      function bank(steps, line) {
        got.push(steps);
        if (got.length >= THROWS) return end(line);
        if (steps) { far = 0; return draw(line + ' Again?'); }
        lost = true;
        draw(line);
      }
      function swing() {
        if (done || lost) return;
        far += 1 + upTo(5);
        if (far > HEDGE) return bank(0, 'Too far: it is in the hedge. ' + v.name + ' looks at it for a while.');
        draw(far === HEDGE ? 'Twelve steps: right up to the hedge. Throw it!' : cap(num(far)) + (far === 1 ? ' step' : ' steps') + ' of swing. More, or throw?');
      }
      function thrown() {
        if (done || lost || !far) return;
        bank(far, cap(num(far)) + (far === 1 ? ' step' : ' steps') + ', and ' + v.name + ' has it back already.');
      }
      draw('Swing your arm, then throw. Past twelve steps it lands in the hedge.');
    }
    game();
  }

  // ---------------------------------------------------------------- the riddle of the day

  function riddle(ctx, v) {
    var t = table(ctx, 'Riddle of the day');
    function draw(rd, line) {
      t.clear();
      t.say(line);
      t.body.appendChild(h('div', { cls: 'ptg-ask', text: rd.text }));
      var done = rd.picked >= 0, list = h('div', { cls: 'list boxed ptg-list' });
      U.each(rd.options, function (o, i) {
        var mark = h('span', { cls: 'pq-mark' });
        if (done && i === rd.right) mark.innerHTML = KOS.icon('check');
        else if (done && i === rd.picked) mark.innerHTML = KOS.icon('close');
        var r = ui.row({ title: o, titleWrap: true, end: mark, endCls: 'chev', onclick: done ? null : function () { answer(rd, i); } });
        r.setAttribute('data-kind', 'an answer');
        if (done && i === rd.right) r.setAttribute('data-is', 'right');
        else if (done && i === rd.picked) r.setAttribute('data-is', 'not');
        list.appendChild(r);
      });
      t.body.appendChild(list);
      if (done) {
        t.body.appendChild(h('p', { cls: 'small muted ptg-note', text: 'Tomorrow there is another.' }));
        t.body.appendChild(h('div', { cls: 'ptg-btns' }, h('button', { cls: 'btn primary block', text: 'Done', onclick: function () { KOS.shell.back(); } })));
      }
      t.fresh();
    }
    function answer(rd, i) {
      KOS.post('/api/pet/games', { game: 'riddle', pick: i }, function (err, r) {
        if (KOS.pet && KOS.pet.changed) KOS.pet.changed();
        if (t.gone) return;
        if (err || !r) return t.say(err && err.message || 'The answer couldn\u2019t be taken.');
        rd.picked = r.picked;
        rd.right = r.right;
        draw(rd, r.say);
      });
    }
    var rd = v.riddle || { text: '', options: [], picked: -1 };
    draw(rd, rd.picked < 0 ? 'I know one. Which is it?' : rd.picked === rd.right ? 'You knew today\u2019s.' : 'Today\u2019s is answered.');
  }

  // ---------------------------------------------------------------- hide and seek

  var hiding = false; // it hides in one of the apps: each one opened is a look
  function seeking() { var g = KOS.pet && KOS.pet.peek ? KOS.pet.peek() : null; return hiding || !!(g && g.hiding); }
  function stopSeeking() { hiding = false; if (KOS.pet && KOS.pet.changed) KOS.pet.changed(); }
  // An app was opened (shell.js): is it there?
  G.looked = function (id) {
    if (!seeking() || id === 'pet' || id === 'settings' || id === 'selftest') return;
    KOS.post('/api/pet/games', { game: 'hide', look: id }, function (err, r, status) {
      if (err || !r) { if (status === 409) stopSeeking(); return; } // (it has come out by itself meanwhile)
      if (r.over) stopSeeking();
      if (!r.say) return;
      var left = (r.most || 0) - (r.looks || 0);
      if (r.over) return ui.toast(r.say, { action: 'Its room', ms: 7000, onaction: function () { KOS.shell.launch('pet'); } });
      ui.toast(r.say + ' ' + cap(count(left, 'look', 'looks')) + ' left.', { ms: 4000 });
    });
  };
  /** Called out of its hiding place, from its empty room: then(what it says, or nothing). */
  G.callOut = function (then) {
    KOS.post('/api/pet/games', { game: 'hide', giveUp: true }, function (err, r) {
      stopSeeking();
      then(!err && r ? r.say : '');
    });
  };
  function candidates() {
    var out = [];
    U.each(KOS.apps.list(), function (a) { if (a.id !== 'pet' && a.id !== 'settings' && !KOS.appLock.locked(a.id)) out.push(a.id); });
    return out;
  }
  function hide(ctx, v) {
    var t = table(ctx, 'Hide and seek');
    function name(id) { var a = KOS.apps.get(id); return a ? a.name : id; }
    function draw(hd, line) {
      t.clear();
      t.say(line);
      if (!hd) {
        t.body.appendChild(h('p', { cls: 'muted ptg-note', text: v.name + ' hides in one of your apps and gives you a clue. Every app you open is a look, and you have ' + num(v.hideLooks || 5) + '.' }));
        t.body.appendChild(h('div', { cls: 'ptg-btns' }, h('button', { cls: 'btn primary block', text: 'Count to ten', onclick: start })));
        return t.fresh();
      }
      t.body.appendChild(h('div', { cls: 'ptg-quote', 'data-kind': 'its clue' }, [ui.mid('\u201c' + hd.clue + '\u201d')]));
      var looked = hd.looked || [];
      if (looked.length) {
        var list = h('div', { cls: 'list boxed ptg-list' });
        U.each(looked, function (id) { var a = KOS.apps.get(id); list.appendChild(ui.row({ icon: a && a.icon || 'grid', title: name(id), end: 'Not here' })); });
        t.body.appendChild(list);
      }
      t.body.appendChild(h('p', { cls: 'small muted ptg-note', text: 'Go Home and open the app you think it is in. ' + cap(count(hd.most - hd.looks, 'look', 'looks')) + ' left; after half an hour it comes out by itself.' }));
      t.body.appendChild(h('div', { cls: 'btn-row ptg-btns' }, [
        h('button', { cls: 'btn', text: 'Give up', onclick: giveUp }),
        h('button', { cls: 'btn primary', text: 'Go Home', onclick: function () { KOS.shell.home(); } })
      ]));
      t.fresh();
    }
    function start() {
      KOS.post('/api/pet/games', { game: 'hide', start: true, apps: candidates() }, function (err, r) {
        if (t.gone) return;
        if (err || !r) return t.say(err && err.message || 'It couldn\u2019t hide just now.');
        hiding = true;
        if (KOS.pet && KOS.pet.changed) KOS.pet.changed();
        draw({ clue: r.clue, looks: 0, most: r.most, looked: [] }, 'Ready or not! Where am I?');
      });
    }
    function giveUp() {
      KOS.post('/api/pet/games', { game: 'hide', giveUp: true }, function (err, r) {
        stopSeeking();
        if (t.gone) return;
        if (err || !r) return draw(null, err && err.message || 'It has come out already.');
        t.clear();
        t.say(r.say);
        ending(t, r, function () { draw(null, 'Shall I hide again?'); });
      });
    }
    if (v.hiding) { hiding = true; draw(v.hiding, 'I am hiding. Where am I?'); } else draw(null, 'Shall I hide? Close your eyes.');
    // back on this page after a look somewhere: how it stands now
    t.page.onShow = function () {
      KOS.get('/api/pet/games', function (err, g) {
        if (t.gone || err || !g) return;
        if (g.hiding) { hiding = true; return draw(g.hiding, 'Still hiding. Where am I?'); }
        if (hiding) hiding = false;
        draw(null, 'Here I am. Shall I hide again?');
      });
    };
  }

  // ---------------------------------------------------------------- the games, and the scores

  var PLAY = { rps: rps, ttt: ttt, pairs: pairs, 'catch': catchGame, word: word, hide: hide, fetch: fetchGame, riddle: riddle };

  // how a game stands, in a few words: "Won 3, lost 1 · best 9 throws in a row"
  function record(g) {
    var parts = [], wld = [];
    if (!g.played) return '';
    if (g.won) wld.push('won ' + g.won);
    if (g.lost) wld.push('lost ' + g.lost);
    if (g.drawn) wld.push('drawn ' + g.drawn);
    parts.push(wld.length ? cap(wld.join(', ')) : 'Played ' + (g.played === 1 ? 'once' : g.played === 2 ? 'twice' : g.played + ' times'));
    if (g.bestWord) parts.push('best ' + g.bestWord);
    return parts.join('  \u00B7  ');
  }
  G.record = record;

  /** The games' page, from its room. */
  G.open = function (ctx) {
    css();
    var p = ui.page({ title: 'Games', actions: [{ icon: 'graph', label: 'Scores', onclick: function () { scores(ctx); } }] }), gone = false;
    function draw() {
      KOS.get('/api/pet/games', function (err, v) {
        if (gone) return;
        ui.clear(p.body);
        if (err || !v || !(v.games instanceof Array)) {
          p.body.appendChild(ui.empty('game', 'The games didn\u2019t open', err && err.message || 'Something went wrong.', { icon: 'refresh', label: 'Try again', onclick: draw }));
          return p.refreshPager();
        }
        hiding = !!v.hiding;
        p.setTitle('Games', 'With ' + v.name);
        var sp = speaker(function () { return !gone; });
        p.body.appendChild(sp.el);
        sp.say(v.can || (v.hiding ? 'I am hiding! \u201c' + v.hiding.clue + '\u201d' : v.lively || 'What shall we play?'));
        var list = h('div', { cls: 'list boxed ptg-list' });
        U.each(v.games, function (g) {
          var tired = !v.can && g.lively && v.lively, sub = record(g) || g.sub;
          if (g.id === 'riddle' && v.riddle && v.riddle.picked >= 0) sub = 'Answered today' + (v.riddle.picked === v.riddle.right ? ', and right' : '') + '  \u00B7  ' + (record(g) || '');
          if (g.id === 'hide' && v.hiding) sub = 'It is hiding now  \u00B7  ' + count(v.hiding.most - v.hiding.looks, 'look', 'looks') + ' left';
          else if (tired) sub = 'Too tired to run just now';
          var r = ui.row({ icon: ICON[g.id] || 'game', title: g.name, sub: sub, wrap: true, chevron: true, onclick: function () {
            if (v.can) return ui.toast(v.can);
            if (v.hiding && g.id !== 'hide') return ui.toast(v.name + ' is hiding. Find it first, or give up.');
            if (tired) return ui.toast(v.lively);
            PLAY[g.id](ctx, v);
          } });
          r.setAttribute('data-game', g.id);
          list.appendChild(r);
        });
        p.body.appendChild(list);
        if (v.leaves) {
          p.body.appendChild(h('p', { cls: 'small muted ptg-note', text: 'A leaf for each game, ' + num(v.leaves.most) + ' a day at most. Today:\u00a0' + v.leaves.today + '\u00a0of\u00a0' + v.leaves.most + '.' }));
        }
        p.refreshPager();
      });
    }
    p.onClose = function () { gone = true; };
    p.onShow = draw; // back from a game: its line under the game's name is another
    ctx.show(p);
    draw();
  };

  // High scores together: every game it has played, here and beside its owner in the Store's games.
  function scores(ctx) {
    var p = ui.page({ title: 'Scores' }), gone = false;
    function when(ms) { return KOS.time.dateLong(KOS.time.of(ms), 'other').replace(/^\S+, /, ''); }
    KOS.get('/api/pet/games', function (err, v) {
      if (gone) return;
      if (err || !v || !(v.games instanceof Array)) {
        p.body.appendChild(ui.empty('graph', 'The scores didn\u2019t open', err && err.message || 'Something went wrong.'));
        return p.refreshPager();
      }
      p.setTitle('Scores', 'You and ' + v.name);
      var all = v.games.concat(v.store || []), played = all.filter(function (g) { return g.played > 0; });
      if (!played.length) {
        p.body.appendChild(ui.empty('graph', 'No games yet', 'What you and ' + v.name + ' play together is kept here: who won how often, and the best of each game.'));
        return p.refreshPager();
      }
      function part(title, games) {
        if (!games.length) return;
        p.body.appendChild(h('div', { cls: 'caps section-title', text: title }));
        var list = h('div', { cls: 'list boxed' });
        U.each(games, function (g) {
          var facts = [];
          if (g.won || g.lost || g.drawn) facts.push('You ' + (g.won || 0), v.name + ' ' + (g.lost || 0));
          if (g.drawn) facts.push('Drawn ' + g.drawn);
          if (g.bestWord) { facts.push('Best: ' + g.bestWord); if (g.bestAt) facts.push(when(g.bestAt)); }
          var r = ui.row({ icon: ICON[g.id] || 'game', title: g.name, sub: facts.join('  \u00B7  ') || 'Played together', wrap: true, end: g.played === 1 ? '1 game' : g.played + ' games' });
          r.setAttribute('data-game', g.id);
          list.appendChild(r);
        });
        p.body.appendChild(list);
      }
      part('Its own games', v.games.filter(function (g) { return g.played > 0; }));
      part('Beside you, in the Store\u2019s games', (v.store || []).filter(function (g) { return g.played > 0; }));
      p.refreshPager();
    });
    p.onClose = function () { gone = true; };
    ctx.show(p);
  }
  G.scores = scores;
})(window.KOS);

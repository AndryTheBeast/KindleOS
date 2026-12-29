/* Companion games (ui/js/petgames.js, kernel/petgames.go): the games with
 * turns, each played through as a person would play it. Rock, paper,
 * scissors; noughts and crosses; pairs; catch; guess the word; fetch; the
 * riddle of the day; hide and seek in the apps, with its empty room; the
 * scores; when it cannot play; the leaves; and every page in the widest
 * letters at the biggest size.
 *
 * Chance is laid down (KOS.petgames.rig), so every run plays the same games,
 * and what only the game knows (the cards, the word, the throws) is read from
 * KOS.petgames.peek(): the test taps what a person would tap, but cannot
 * guess. The pet's clock is the kernel's test clock, and the pet the test's
 * own. Not checked here: the pixels (the scenes), and the rules the kernel
 * keeps (kernel/petgames_test.go).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.pet || !KOS.petgames) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, A = ST.sa, G = KOS.petgames;
  var T = function (name, fn, o) { ST.test('Companion games', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var SET = ['pet', 'scrollMode', 'textScale', 'bigTargets', 'font'];
  var BABY = { kind: 'fox', name: 'Pip', out: true, days: 1, at: '10:00' };
  var WON = /^(You win! Pip claps\.|Well played, says Pip\.|Pip bows: that one was yours\.)/;
  var LOST = /^(Pip wins this one, and is glad you played\.|Pip got that one\. Again\?|This one goes to Pip\. A close thing\.)/;
  var DRAW = /^(A draw\. Pip shakes your hand\.|Nobody wins, and Pip liked it all the same\.)/;
  var ALONE = /^(Pip liked that\.|That was fun, says Pip\.)/;
  var LIST = 'Games With Pip';

  // ------------------------------------------------------------ helpers

  function L() { return ST.layer(); }
  function txt(el) { return el ? ST.norm(el.textContent.replace(/\u00a0/g, ' ')) : ''; }
  function line() { return txt(L().querySelector('.ask-says .ask-line')); }
  function cells() { return L().querySelectorAll('.keys.ptg td'); }
  function is(n) { var c = cells()[n]; return c ? c.getAttribute('aria-label') : '(no key ' + n + ')'; }
  function board() { var o = []; U.each(cells(), function (c) { o.push(c.getAttribute('aria-label')); }); return o.join(','); }
  function keyEl(name) { return L().querySelector('.keys.ptg td[aria-label="' + name + '"]'); }
  function tapKey(t, name) { return A.tapEl(t, 'the key \u201c' + name + '\u201d', function () { return keyEl(name); }); }
  function tapCell(t, n, what) { return A.tapEl(t, what || 'key ' + (n + 1) + ' of the board', function () { return cells()[n]; }); }
  function btn(label) { var b = L().querySelectorAll('.btn'), i; for (i = 0; i < b.length; i++) if (txt(b[i]) === label) return b[i]; return null; }
  function press(t, label) { return A.tapEl(t, 'the button \u201c' + label + '\u201d', function () { return btn(label); }); }
  function tally() { var a = L().querySelector('.row[data-who="you"] .r-end'), b = L().querySelector('.row[data-who="pet"] .r-end'); return a && b ? txt(a) + ':' + txt(b) : '(no tally)'; }
  function says(t, want, what, ms) {
    return t.until(function () { var l = line(); return (want instanceof RegExp ? want.test(l) : l === want) || '\u201c' + l + '\u201d'; }, what || 'it says: ' + want, ms || 6000);
  }
  function rowOf(id) { return L().querySelector('.row[data-game="' + id + '"]'); }
  function subOf(id) { var r = rowOf(id); return r ? txt(r.querySelector('.r-sub')) : '(no row)'; }
  function endOf(id) { var r = rowOf(id); return r ? txt(r.querySelector('.r-end')) : '(no row)'; }
  function notes() { var o = []; U.each(L().querySelectorAll('.ptg-note'), function (x) { o.push(txt(x)); }); return o.join(' | '); }
  function box() { var b = L().querySelector('.ptg-box'), o = []; U.each(b ? b.childNodes : [], function (n) { if (n.tagName !== 'TABLE' && txt(n)) o.push(txt(n)); }); return o.join(' '); }
  function rows() { var o = []; U.each(L().querySelectorAll('.row'), function (r) { o.push(txt(r.querySelector('.r-title')) + (r.querySelector('.r-end') ? ' ' + txt(r.querySelector('.r-end')) : '')); }); return o.join('; '); }
  function rig(t, list) { return t['do']('chance laid down: ' + (list.length > 6 ? list.length + ' numbers' : JSON.stringify(list)), function () { G.rig(list); }); }
  function many(v, n) { var o = []; for (var i = 0; i < n; i++) o.push(v); return o; }
  function care() { return P.care(); }

  function seed(t, o) {
    K.save(t, [], SET);
    K.set(t, { pet: { quiet: false }, scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' });
    P.given(t, o || BABY);
    return t['do']('chance is chance', function () { G.rig([]); });
  }
  function done(t) {
    t['do']('chance is chance again, and no message stands', function () { G.rig([]); KOS.ui.untoast(); KOS.ui.closeSheets(); });
    t.home();
    K.restore(t);
    return P.tidy(t);
  }
  // its room, Play, Games
  function games(t) {
    t.home().launch('pet');
    A.tapEl(t, 'the tile \u201cPlay\u201d', function () { return document.querySelector('#view .pt-care .qs-tile[aria-label="Play"]'); });
    t.tap(/^Games/);
    return t.until(function () { return /^Games/.test(D.bar()) && !!rowOf('rps') || D.bar(); }, 'the games\u2019 page', 9000);
  }
  // (back from a game the page stands as it was until its new figures have come: on a busy computer a test
  // read "Today: 0 of 3" there, 29 Dec 2026. The rows of before are marked, and listed() waits for others)
  function open(t, id, title) {
    t['do']('the rows of now are marked', function () { U.each(L().querySelectorAll('.row[data-game]'), function (r) { r.setAttribute('data-before', '1'); }); });
    A.tapEl(t, 'the game \u201c' + title + '\u201d', function () { return rowOf(id); });
    return t.until(function () { return D.bar() === title || D.bar(); }, 'the page \u201c' + title + '\u201d', 6000);
  }
  function listed(t) {
    return t.until(function () { var r = rowOf('rps'); return /^Games/.test(D.bar()) && !!r && !r.getAttribute('data-before') || D.bar() + (r ? ', with its rows of before' : ''); }, 'the games\u2019 page again, drawn anew', 12000);
  }
  function leave(t) { t.back(); return listed(t); }
  // the game is over: its word, and the two ways on
  function ended(t, re, what) {
    return t.until(function () { return re.test(line()) && !!btn('Again') && !!btn('Enough') || '\u201c' + line() + '\u201d' + (btn('Again') ? '' : ', and no way on'); }, what, 8000);
  }
  function enough(t) { press(t, 'Enough'); return listed(t); }
  // a wise one: hatched long ago
  function wise(t) { return P.shape(t, 'it is wise: out of its egg two hundred days ago', function (v, now) { P.well(v, now); v.hatched = now - 200 * P.DAY; v.egg = v.hatched - 3600000; }); }

  // ------------------------------------------------------------ the page

  T('The games\u2019 page, from its room: eight games in their order, each with what it is; no scores yet; a leaf a game', function (t) {
    var errs = K.noErrors(t);
    seed(t);
    games(t);
    says(t, 'What shall we play?').ok(function () { return D.bar() === LIST || D.bar(); }, 'the page is \u201cGames\u201d, with whom');
    t.ok(function () {
      var ids = [], r = L().querySelectorAll('.row[data-game]');
      U.each(r, function (x) { ids.push(x.getAttribute('data-game')); });
      return ids.join(',') === 'rps,ttt,pairs,catch,word,hide,fetch,riddle' || ids.join(',');
    }, 'rock paper scissors, noughts and crosses, pairs, catch, the word, hide and seek, fetch, the riddle')
      .ok(function () {
        var want = { rps: 'First to three', ttt: 'Three in a row', pairs: 'Sixteen cards, eight pairs', 'catch': 'Throw the ball back the way it came', word: 'Letter by letter',
          hide: 'It hides in one of your apps', fetch: 'In the garden: how far dare you throw?', riddle: 'One a day' }, k;
        for (k in want) if (want.hasOwnProperty(k) && subOf(k) !== want[k]) return k + ': \u201c' + subOf(k) + '\u201d';
        return true;
      }, 'a game never played says what it is')
      .ok(function () { return notes() === 'A leaf for each game, three a day at most. Today: 0 of 3.' || notes(); }, 'and what a game brings');
    A.tapEl(t, 'Scores, in the title bar', function () { return L().querySelector('button[aria-label="Scores"]'); });
    t.until(function () { return /^Scores/.test(D.bar()) && /No games yet/.test(ST.textIn(L())) || D.bar() + ': ' + ST.textIn(L()).slice(0, 80); }, 'the scores: none yet, and it says what will stand there', 6000);
    leave(t);
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ rock, paper, scissors

  T('Rock, paper, scissors: first to three; a throw each, who it goes to and why; two alike count for nobody; won, played again, lost; the games\u2019 page keeps both', function (t) {
    var errs = K.noErrors(t);
    seed(t);
    games(t);
    open(t, 'rps', 'Rock, paper, scissors');
    says(t, 'First to three. Rock, paper or scissors?');
    t.ok(function () { return tally() === '0:0' && board() === 'Rock,Paper,Scissors' || tally() + ' ' + board(); }, 'three keys, and nobody has a point');
    rig(t, [0]);
    tapKey(t, 'Paper');
    says(t, 'Paper wraps rock. One to you.').ok(function () { return tally() === '1:0' || tally(); }, 'one to you');
    rig(t, [0.1]); // (a baby likes what it threw last)
    tapKey(t, 'Rock');
    says(t, 'Two rocks. Again!').ok(function () { return tally() === '1:0' || tally(); }, 'two alike: nobody');
    rig(t, [0.1]);
    tapKey(t, 'Paper');
    says(t, 'Paper wraps rock. One to you.');
    rig(t, [0.1]);
    tapKey(t, 'Paper');
    ended(t, WON, 'three to you: it says so gladly, and there are two ways on')
      .ok(function () { return tally() === '3:0' && !cells().length || tally() + ', keys: ' + board(); }, 'the keys are gone, the tally stays')
      .ok(function () { return notes() === '1 leaf for playing.' || notes(); }, 'a leaf for playing');
    press(t, 'Again');
    says(t, 'First to three. Rock, paper or scissors?').ok(function () { return tally() === '0:0' || tally(); }, 'again: from nothing');
    rig(t, [0]);
    tapKey(t, 'Scissors');
    says(t, 'Rock blunts scissors. One to Pip.');
    rig(t, [0.1]);
    tapKey(t, 'Scissors');
    rig(t, [0.1]);
    tapKey(t, 'Scissors');
    ended(t, LOST, 'three to it: it is glad you played, and never gloats').ok(function () { return tally() === '0:3' || tally(); }, 'the tally');
    enough(t);
    t.ok(function () { return subOf('rps') === 'Won 1, lost 1' || subOf('rps'); }, 'the games\u2019 page: won 1, lost 1')
      .ok(function () { return /Today: 2 of 3\.$/.test(notes()) || notes(); }, 'and two leaves of today\u2019s three');
    // how it throws, by its age
    t.ok(function () {
      var out = [];
      G.rig([0.1]);
      if (G.rpsThrow(0, 'paper', {}) !== 'paper') out.push('a baby with 0.1 does not repeat its paper');
      G.rig([0.9, 0.99]);
      if (G.rpsThrow(0, 'paper', {}) !== 'scissors') out.push('a baby with 0.9 does not throw by chance');
      G.rig([0.1]);
      if (G.rpsThrow(4, 'rock', { paper: 3, rock: 1 }) !== 'scissors') out.push('a wise one that watches does not cut the paper its owner likes');
      G.rig([0.9, 0]);
      if (G.rpsThrow(4, 'rock', { paper: 3 }) !== 'rock') out.push('a wise one throws by chance too');
      G.rig([0]);
      if (G.rpsThrow(4, null, { paper: 1 }) !== 'rock') out.push('one throw seen is nothing to go by');
      G.rig([]);
      return out.length ? out.join('; ') : true;
    }, 'a baby likes what it threw last; a wise one watches what its owner throws most, now and then');
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ noughts and crosses

  T('Noughts and crosses: three in a row wins, a taken square takes no tap, turn about who begins, lost and drawn; a wise one takes its win, stops yours, and cannot be beaten', function (t) {
    var errs = K.noErrors(t);
    seed(t);
    games(t);
    open(t, 'ttt', 'Noughts and crosses');
    says(t, 'You have the crosses, and you begin.');
    t.ok(function () { return board() === many('an empty square', 9).join(',') || board(); }, 'nine empty squares');
    rig(t, [0.99]);
    tapCell(t, 0);
    says(t, 'Your turn.').ok(function () { return is(0) === 'your cross' && is(8) === 'its nought' || board(); }, 'your cross, and its nought');
    tapCell(t, 8, 'its nought');
    t.ok(function () { return is(8) === 'its nought' && line() === 'Your turn.' || board(); }, 'a taken square takes no tap');
    rig(t, [0.99]);
    tapCell(t, 1);
    t.ok(function () { return is(7) === 'its nought' || board(); }, 'its second nought');
    tapCell(t, 2);
    ended(t, WON, 'three crosses in a row: won')
      .ok(function () { var c = cells(); return /\bop\b/.test(c[0].className) && /\bop\b/.test(c[1].className) && /\bop\b/.test(c[2].className) && !/\bop\b/.test(c[8].className) || 'the row is not marked'; }, 'the row is marked');
    tapCell(t, 3, 'an empty square of a game that is over');
    t.ok(function () { return is(3) === 'an empty square' || board(); }, 'a game that is over takes no cross');
    // again: it begins this time, and wins
    rig(t, [0.5]);
    press(t, 'Again');
    says(t, 'Pip began this time. You have the crosses.').ok(function () { return is(4) === 'its nought' || board(); }, 'turn about: it began, in the middle');
    rig(t, [0.153]);
    tapCell(t, 0);
    rig(t, [0.41]);
    tapCell(t, 1);
    ended(t, LOST, 'three noughts in a row: lost, and it never gloats')
      .ok(function () { var c = cells(); return /\bop\b/.test(c[2].className) && /\bop\b/.test(c[4].className) && /\bop\b/.test(c[6].className) || board(); }, 'its row is marked');
    // and a third, with every square taken
    rig(t, [0, 0.677, 0, 0]);
    press(t, 'Again');
    says(t, 'You have the crosses, and you begin.');
    U.each([4, 1, 6, 5, 8], function (k) { tapCell(t, k); });
    ended(t, DRAW, 'every square taken, and nobody has three: a draw');
    enough(t);
    t.ok(function () { return subOf('ttt') === 'Won 1, lost 1, drawn 1' || subOf('ttt'); }, 'the games\u2019 page: won 1, lost 1, drawn 1');
    // how it plays, by its age
    t.ok(function () {
      var out = [];
      if (G.tttMove(['O', 'O', '', 'X', 'X', '', '', '', ''], 1) !== 2) out.push('a child does not take its win');
      if (G.tttMove(['X', 'X', '', '', 'O', '', '', '', ''], 2) !== 2) out.push('a young one does not stop its owner\u2019s row');
      if (G.tttMove(['X', '', '', '', '', '', '', '', ''], 3) !== 4) out.push('a grown one does not take the middle');
      if (G.tttMove(['', '', '', '', 'X', '', '', '', ''], 4) % 2 !== 0) out.push('a wise one answers the middle with a side, not a corner');
      // every game its owner can play against a wise one: none is won
      var won = 0, played = 0;
      (function play(b) {
        for (var i = 0; i < 9; i++) {
          if (b[i]) continue;
          var c = b.slice(), l;
          c[i] = 'X';
          l = lineOf(c);
          if (l) { won++; played++; continue; }
          if (c.join('').length === 9) { played++; continue; }
          c[G.tttMove(c, 4)] = 'O';
          if (lineOf(c) || c.join('').length === 9) { played++; continue; }
          play(c);
        }
      })(['', '', '', '', '', '', '', '', '']);
      if (won || played < 50) out.push('of ' + played + ' games against a wise one its owner won ' + won);
      return out.length ? out.join('; ') : true;
    }, 'a child takes its win, a young one stops yours, a grown one takes the middle, and a wise one is never beaten, whatever is played');
    done(t);
    errs.check();
  });
  function lineOf(b) {
    var W = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    for (var i = 0; i < W.length; i++) if (b[W[i][0]] && b[W[i][0]] === b[W[i][1]] && b[W[i][1]] === b[W[i][2]]) return W[i];
    return null;
  }

  // ------------------------------------------------------------ pairs

  T('Pairs: two cards turned, a pair is kept and the turn goes on, no pair stays to be looked at until \u201cGo on\u201d; its turn, what it turned stays until the next card; all eight; a wise one remembers', function (t) {
    var errs = K.noErrors(t), cards = null;
    function face(i) { return cards[i]; }
    seed(t);
    games(t);
    rig(t, many(0.99, 15)); // (the cards as they come out of their box: card 9 is the first one's pair)
    open(t, 'pairs', 'Pairs');
    says(t, 'Sixteen cards, eight pairs. Turn two of them.');
    t.ok(function () {
      cards = G.peek() && G.peek().cards;
      if (!cards || cards.length !== 16) return 'no cards';
      for (var i = 0; i < 8; i++) if (cards[i] !== cards[i + 8]) return 'card ' + (i + 1) + ' is a ' + cards[i] + ', card ' + (i + 9) + ' a ' + cards[i + 8];
      return board() === many('a card, face down', 16).join(',') && tally() === '0:0' || board();
    }, 'sixteen cards face down, eight pairs among them, nobody has one');
    rig(t, [0.99]);
    tapCell(t, 0);
    says(t, 'And the second one?').ok(function () { return is(0) === 'a ' + face(0) || is(0); }, 'the first card is turned');
    tapCell(t, 0, 'the card that is turned already');
    t.ok(function () { return line() === 'And the second one?' || line(); }, 'a turned card takes no tap');
    rig(t, [0.99]);
    tapCell(t, 8);
    says(t, 'A pair: the leaves. Go on, it is still your turn.')
      .ok(function () { return is(0) === 'your leaf' && is(8) === 'your leaf' && /\bop\b/.test(cells()[0].className) && tally() === '1:0' || board() + ' ' + tally(); }, 'the pair is yours, and marked');
    rig(t, [0.99]);
    tapCell(t, 1);
    rig(t, [0.99]);
    tapCell(t, 2);
    says(t, 'No pair. Have a good look, then it is Pip\u2019s turn.')
      .ok(function () { return is(1) === 'a star' && is(2) === 'a heart' && !!btn('Go on') || board(); }, 'the two stay to be looked at, and the way on is \u201cGo on\u201d');
    tapCell(t, 3, 'a card, while it waits for \u201cGo on\u201d');
    t.ok(function () { return is(3) === 'a card, face down' && is(1) === 'a star' || board(); }, 'no card is turned before \u201cGo on\u201d');
    rig(t, many(0.99, 4));
    press(t, 'Go on');
    says(t, 'Pip turned a ball and a book. Your turn.')
      .ok(function () { return is(1) === 'a card, face down' && is(2) === 'a card, face down' && is(15) === 'a ball' && is(14) === 'a book' && !btn('Go on') && tally() === '1:0' || board(); }, 'yours are face down again, its two stay to be looked at');
    // the other seven, all yours
    U.each([1, 2, 3, 4, 5, 6, 7], function (i) {
      rig(t, [0.99]);
      tapCell(t, i);
      if (i === 1) t.ok(function () { return is(15) === 'a card, face down' && is(14) === 'a card, face down' || board(); }, 'what it turned has gone back with your next card');
      rig(t, [0.99]);
      tapCell(t, i + 8);
    });
    ended(t, /^(You win! Pip claps\.|Well played, says Pip\.|Pip bows: that one was yours\.) 8 pairs of 8\.$/, 'the last pair: won, and the first best is said')
      .ok(function () { return tally() === '8:0' && cells().length === 16 || tally(); }, 'the board stays, the tally says 8 to 0');
    enough(t);
    t.ok(function () { return subOf('pairs') === 'Won 1 \u00B7 best 8 pairs of 8' || subOf('pairs'); }, 'the games\u2019 page: won 1, best 8 pairs of 8');
    // a wise one keeps in mind what was turned
    t.home();
    wise(t);
    games(t);
    rig(t, many(0.99, 15));
    open(t, 'pairs', 'Pairs');
    says(t, 'Sixteen cards, eight pairs. Turn two of them.');
    rig(t, many(0.99, 2));
    tapCell(t, 0);
    tapCell(t, 1);
    says(t, 'No pair. Have a good look, then it is Pip\u2019s turn.');
    rig(t, many(0.99, 4));
    press(t, 'Go on');
    says(t, 'Pip turned a ball and a book. Your turn.');
    rig(t, many(0.99, 2));
    tapCell(t, 8); // (the first one's pair: but its owner turns another with it)
    tapCell(t, 2);
    says(t, 'No pair. Have a good look, then it is Pip\u2019s turn.');
    rig(t, many(0.99, 4));
    press(t, 'Go on');
    says(t, 'Pip found a pair: the leaves. Then a bell and a sun. Your turn.')
      .ok(function () { return is(0) === 'its leaf' && is(8) === 'its leaf' && /\bfn\b/.test(cells()[0].className) && tally() === '0:1' || board() + ' ' + tally(); }, 'it knew where both leaves lay: the pair is its own, and marked as its own');
    leave(t);
    t.ok(function () { return subOf('pairs') === 'Won 1 \u00B7 best 8 pairs of 8' || subOf('pairs'); }, 'a game left in the middle is not counted');
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ catch

  T('Catch: its throws are shown, then thrown back in their order on four keys; one more each time; a wrong one ends it, and the longest row is the best', function (t) {
    var errs = K.noErrors(t);
    function ready(t) { press(t, 'Ready'); return says(t, 'Now you: throw them back, in the same order.'); }
    seed(t);
    games(t);
    rig(t, [0]);
    open(t, 'catch', 'Catch');
    says(t, 'Pip throws, and you throw it back the same way. Watch.')
      .ok(function () { return box() === '1 throw Left' && !cells().length && G.peek().throws.join() === 'left' || box(); }, 'one throw to watch, and no keys yet');
    ready(t).ok(function () { return box() === 'Throw 1 of 1' && board() === 'Left,High,Low,Right' || box() + ' / ' + board(); }, 'the throws are hidden, and four keys are there');
    rig(t, [0.3]);
    tapKey(t, 'Left');
    says(t, 'Caught, all of them! One more: watch.').ok(function () { return box() === '2 throws Left \u00B7 High' || box(); }, 'two to watch');
    ready(t);
    rig(t, [0.6]);
    tapKey(t, 'Left');
    says(t, 'Caught. And the next?').ok(function () { return box() === 'Throw 2 of 2' || box(); }, 'one caught, one to go');
    tapKey(t, 'High');
    t.until(function () { return box() === '3 throws Left \u00B7 High \u00B7 Low' || box(); }, 'three to watch', 5000);
    ready(t);
    rig(t, [0.9]);
    tapKey(t, 'Left'); tapKey(t, 'High'); tapKey(t, 'Low');
    t.until(function () { return box() === '4 throws Left \u00B7 High \u00B7 Low \u00B7 Right' || box(); }, 'four to watch', 5000);
    ready(t);
    rig(t, [0]);
    tapKey(t, 'Left'); tapKey(t, 'High'); tapKey(t, 'Low'); tapKey(t, 'Right');
    t.until(function () { return /^5 throws /.test(box()) || box(); }, 'five to watch', 5000);
    ready(t);
    tapKey(t, 'High'); // (the first went left)
    ended(t, /^(Pip liked that\.|That was fun, says Pip\.) 4 throws in a row\.$/, 'a wrong one ends it: four in a row, the first best')
      .ok(function () { return box() === '4 throws in a row' && !cells().length || box(); }, 'the keys are gone');
    rig(t, [0]);
    press(t, 'Again');
    says(t, 'Pip throws, and you throw it back the same way. Watch.');
    ready(t);
    tapKey(t, 'Right');
    ended(t, /^(Pip liked that\.|That was fun, says Pip\.)$/, 'missed at once: it liked the game all the same, and names no best')
      .ok(function () { return box() === '0 throws in a row' || box(); }, 'none in a row');
    enough(t);
    t.ok(function () { return subOf('catch') === 'Played twice \u00B7 best 4 throws in a row' || subOf('catch'); }, 'the games\u2019 page: played twice, best 4 throws in a row');
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ guess the word

  T('Guess the word: a hint and its length; a letter that is in it shows everywhere, one that is not costs a miss; a used letter takes no tap; guessed, and missed seven times; one of the words kept while reading', function (t) {
    var errs = K.noErrors(t);
    function shown() { var o = []; U.each(L().querySelectorAll('.ptg-word > span'), function (s) { o.push(/\S/.test(s.textContent.replace(/\u00a0/g, '')) ? s.textContent : '_'); }); return o.join(''); }
    function letter(c) { return keyEl('the letter ' + c); }
    function tapLetter(t, c) { return A.tapEl(t, 'the letter ' + c, function () { return letter(c); }); }
    seed(t);
    games(t);
    rig(t, [0, 0]);
    open(t, 'word', 'Guess the word');
    says(t, 'An animal, with five letters.')
      .ok(function () { return G.peek().word === 'otter' && shown() === '_____' && cells().length === 28 && notes() === 'Seven misses are allowed' || shown() + ' ' + notes() + ' ' + (G.peek() && G.peek().word); }, 'five empty places, the letters A to Z, seven misses allowed');
    tapLetter(t, 'Z');
    says(t, 'No Z in it.').ok(function () { return notes() === '6 misses left' && /\boff\b/.test(letter('Z').className) && shown() === '_____' || notes(); }, 'a miss: six left, and the Z is used');
    tapLetter(t, 'Z');
    t.ok(function () { return notes() === '6 misses left' || notes(); }, 'a used letter takes no tap');
    tapLetter(t, 'T');
    says(t, 'Yes: two of them.').ok(function () { return shown() === '_TT__' && /\bop\b/.test(letter('T').className) || shown(); }, 'both Ts show, and the T is marked');
    tapLetter(t, 'O');
    says(t, 'Yes, one O.');
    tapLetter(t, 'E');
    tapLetter(t, 'R');
    ended(t, /^(You win! Pip claps\.|Well played, says Pip\.|Pip bows: that one was yours\.) 6 misses to spare\.$/, 'guessed with six misses to spare: the first best')
      .ok(function () { return shown() === 'OTTER' && !cells().length || shown(); }, 'the word stands whole, the letters are gone');
    rig(t, [0, 0.99]);
    press(t, 'Again');
    says(t, 'An animal, with five letters.').ok(function () { return G.peek().word === 'goose' || G.peek().word; }, 'another word');
    U.each(['A', 'B', 'C', 'D', 'F', 'H'], function (c) { tapLetter(t, c); });
    t.until(function () { return notes() === '1 miss left' || notes(); }, 'six misses: one left', 5000);
    tapLetter(t, 'I');
    ended(t, LOST, 'the seventh miss: it says the word, and never blames')
      .ok(function () { return shown() === 'GOOSE' || shown(); }, 'the word is shown');
    enough(t);
    t.ok(function () { return subOf('word') === 'Won 1, lost 1 \u00B7 best 6 misses to spare' || subOf('word'); }, 'the games\u2019 page: won 1, lost 1, best 6 misses to spare');
    // the words its owner kept while reading
    t.step('three words kept while reading', function (d) {
      var w = [['quay', 'a landing place for ships'], ['ember', 'a glowing piece of coal'], ['gorse', 'a thorny shrub with yellow flowers']], n = 0;
      (function next() {
        if (n >= w.length) return d();
        P.post('/api/pet/words', { add: { w: w[n][0], g: w[n][1], from: 'A book' } }, function (e) { if (e) return d('keeping \u201c' + w[n][0] + '\u201d: ' + e.message); n++; next(); });
      })();
    });
    rig(t, [0.1, 0]);
    open(t, 'word', 'Guess the word');
    says(t, /^One of the words you kept while reading, with (four|five) letters\.$/)
      .ok(function () { var w = G.peek().word; return ['quay', 'ember', 'gorse'].indexOf(w) >= 0 && shown().length === w.length || w; }, 'it is one of the three');
    // how long a word it thinks of, by its age
    t.ok(function () {
      var out = [], i, lists = G.wordLists, seen = {};
      for (i = 0; i < lists.length; i++) U.each(lists[i][1].split(' '), function (w) {
        if (!/^[a-z]{4,8}$/.test(w)) out.push('\u201c' + w + '\u201d is no word for this game');
        if (seen[w]) out.push('\u201c' + w + '\u201d stands twice');
        seen[w] = 1;
      });
      for (i = 0; i < lists.length; i++) if (!lists[i][1].split(' ').filter(function (w) { return w.length <= 5; }).length) out.push(lists[i][0] + ': no word short enough for a baby');
      G.rig([0.99, 0.5]);
      var b = G.wordPick({ level: 0 }, []);
      if (b.word.length > 5) out.push('a baby thinks of \u201c' + b.word + '\u201d');
      G.rig([]);
      return out.length ? out.slice(0, 4).join('; ') : true;
    }, 'every word is one for this game, none twice, and every kind has short ones for a baby');
    leave(t);
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ fetch

  T('Fetch: a swing adds steps, a throw keeps them, past twelve the stick is in the hedge; three throws, the steps of all are the score; right up to the hedge', function (t) {
    var errs = K.noErrors(t);
    function track() { var o = 0; U.each(L().querySelectorAll('.ptg-track td.on'), function () { o++; }); return o; }
    seed(t);
    games(t);
    open(t, 'fetch', 'Fetch');
    says(t, 'Swing your arm, then throw. Past twelve steps it lands in the hedge.')
      .ok(function () { return box() === 'Throw 1 of 3' && track() === 0 && !!btn('Swing') && !btn('Throw') && /Throw 1 \u2014; Throw 2 \u2014; Throw 3 \u2014/.test(rows()) || box() + ' ' + rows(); }, 'three throws to come, and one way on: Swing');
    rig(t, [0.99]);
    press(t, 'Swing');
    says(t, 'Five steps of swing. More, or throw?').ok(function () { return box() === '5 steps' && track() === 5 && !!btn('Swing more') && !!btn('Throw') || box() + ' ' + track(); }, 'five steps, drawn as five');
    rig(t, [0.99]);
    press(t, 'Swing more');
    says(t, 'Ten steps of swing. More, or throw?');
    press(t, 'Throw');
    says(t, 'Ten steps, and Pip has it back already. Again?').ok(function () { return /^Throw 1 10 steps; Throw 2 \u2014/.test(rows()) && box() === 'Throw 2 of 3' && track() === 0 || rows(); }, 'ten steps kept, and the second throw begins at nothing');
    rig(t, [0.99, 0.99, 0.99]);
    press(t, 'Swing'); press(t, 'Swing more'); press(t, 'Swing more');
    says(t, 'Too far: it is in the hedge. Pip looks at it for a while.')
      .ok(function () { return box() === 'In the hedge' && /Throw 2 In the hedge/.test(rows()) && !!btn('Another stick') && !btn('Throw') || box() + ' ' + rows(); }, 'fifteen is past the hedge: that throw counts nothing, and the way on is another stick');
    press(t, 'Another stick');
    says(t, 'A new stick. Swing your arm.');
    rig(t, [0]);
    press(t, 'Swing');
    says(t, 'One step of swing. More, or throw?');
    press(t, 'Throw');
    ended(t, /^(Pip liked that\.|That was fun, says Pip\.) 11 steps\.$/, 'three throws: eleven steps in all, the first best')
      .ok(function () { return box() === '11 steps in all' && /Throw 1 10 steps; Throw 2 In the hedge; Throw 3 1 step$/.test(rows()) && !L().querySelector('.ptg-track') || box() + ' ' + rows(); }, 'each throw stands with its steps');
    rig(t, [0.99, 0.99, 0.2, 0, 0]);
    press(t, 'Again');
    press(t, 'Swing'); press(t, 'Swing more'); press(t, 'Swing more');
    says(t, 'Twelve steps: right up to the hedge. Throw it!').ok(function () { return track() === 12 || track(); }, 'twelve is right up to it, and not past');
    press(t, 'Throw');
    press(t, 'Swing'); press(t, 'Throw');
    press(t, 'Swing'); press(t, 'Throw');
    ended(t, /^(Pip liked that\.|That was fun, says Pip\.) A new best: 14 steps\.$/, 'fourteen steps: a new best, and it says so');
    enough(t);
    t.ok(function () { return subOf('fetch') === 'Played twice \u00B7 best 14 steps' || subOf('fetch'); }, 'the games\u2019 page: played twice, best 14 steps');
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ the riddle of the day

  T('The riddle of the day: one a day with three answers; answered once, the right one is marked and a wrong one gets a kind word; another the next day, six days running', function (t) {
    var errs = K.noErrors(t), asked = [], out = { right: 0, not: 0 };
    function ask() { return txt(L().querySelector('.ptg-ask')); }
    function answers() { return L().querySelectorAll('.row[data-kind="an answer"]'); }
    function marks() { var r = 0, n = 0; U.each(answers(), function (a) { if (a.getAttribute('data-is') === 'right') r++; if (a.getAttribute('data-is') === 'not') n++; }); return r + ' right, ' + n + ' not'; }
    seed(t);
    U.each([0, 1, 2, 3, 4, 5], function (d) {
      if (d) {
        t.home();
        P.clock(t, { add: P.DAY });
        P.shape(t, 'a day on, and it is well', P.well);
      }
      games(t);
      if (!d) t.ok(function () { return subOf('riddle') === 'One a day' || subOf('riddle'); }, 'not answered yet');
      open(t, 'riddle', 'Riddle of the day');
      says(t, 'I know one. Which is it?')
        .ok(function () {
          var q = ask();
          if (!/\?$/.test(q) || answers().length !== 3) return q + ' (' + answers().length + ' answers)';
          if (asked.indexOf(q) >= 0) return 'asked before: ' + q;
          asked.push(q);
          return marks() === '0 right, 0 not' || marks();
        }, 'day ' + (d + 1) + ': a riddle not asked before, three answers, none marked');
      A.tapEl(t, 'the first answer', function () { return answers()[0]; });
      t.until(function () {
        var first = answers()[0].getAttribute('data-is'), l = line();
        if (first === 'right') return l === 'Right! Pip knew you would know.' && marks() === '1 right, 0 not' || l + ' (' + marks() + ')';
        if (first === 'not') return /^It was \u201c[a-z].*\u201d\. A good guess, says Pip\.$/.test(l) && marks() === '1 right, 1 not' || l + ' (' + marks() + ')';
        return 'not answered yet';
      }, 'the right one is marked; a wrong one is marked too and gets \u201cA good guess\u201d', 6000)
        .ok(function () { out[answers()[0].getAttribute('data-is')]++; return notes() === 'Tomorrow there is another.' && !!btn('Done') || notes(); }, 'tomorrow there is another');
      if (!d) {
        A.tapEl(t, 'another answer, afterwards', function () { return answers()[1]; });
        t.ok(function () { var m = marks(); return m === '1 right, 0 not' || m === '1 right, 1 not' || m; }, 'answered is answered: a second tap changes nothing');
        press(t, 'Done');
        listed(t).ok(function () { return /^Answered today/.test(subOf('riddle')) || subOf('riddle'); }, 'the games\u2019 page says it is answered');
        open(t, 'riddle', 'Riddle of the day');
        says(t, /^(You knew today\u2019s\.|Today\u2019s is answered\.)$/).ok(function () { return /^1 right/.test(marks()) && ask() === asked[0] || marks(); }, 'opened again the same day: the same riddle, as it was answered');
        leave(t);
      } else {
        press(t, 'Done');
        listed(t);
      }
    });
    t.ok(function () { return out.right >= 1 && out.not >= 1 && out.right + out.not === 6 || JSON.stringify(out); }, 'in six days the first answer was the right one on some days and not on others: the answers change places');
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ hide and seek

  T('Hide and seek: it hides in one of the apps and gives a clue; its room stands empty; an app opened is a look, the same app twice is one; found, called out of its room, given up, and five wrong looks', function (t) {
    var errs = K.noErrors(t), hide = null;
    function where(t) { return t.step('where it hides', function (d) { KOS.get('/api/kv/pet/state', function (e, v) { hide = v && v.hide || null; d(); }); }); }
    function inClock(t) {
      return P.shape(t, 'it is in the Clock (for the test)', function (v, now) { v.hide = { app: 'clock', clue: 'I am where the time is kept, and something rings.', since: now }; });
    }
    function count(t) {
      press(t, 'Count to ten');
      return says(t, 'Ready or not! Where am I?');
    }
    function quote() { return txt(L().querySelector('.ptg-quote')); }
    seed(t);
    games(t);
    open(t, 'hide', 'Hide and seek');
    says(t, 'Shall I hide? Close your eyes.').ok(function () { return /hides in one of your apps and gives you a clue/.test(notes()) && !!btn('Count to ten') || notes(); }, 'what the game is, and one way on');
    count(t);
    where(t);
    t.ok(function () {
      if (!hide || !hide.app || !KOS.apps.get(hide.app)) return 'it hides in ' + JSON.stringify(hide);
      return quote() === '\u201c' + hide.clue + '\u201d' && /^I am /.test(hide.clue) && /5 looks left/.test(notes()) && !!btn('Give up') && !!btn('Go Home') || quote() + ' / ' + notes();
    }, 'it is in one of the apps that are here, and its clue stands on the page with five looks');
    press(t, 'Go Home');
    t.until(function () { return KOS.shell.current === 'home' || !KOS.shell.current || String(KOS.shell.current); }, 'Home', 5000);
    // its room is empty, and nothing can be done for somebody who isn't there
    inClock(t);
    t.launch('pet');
    t.until(function () { return P.said() === '\u201cI am where the time is kept, and something rings.\u201d' && /^Pip\s*is hiding$/.test(ST.norm(document.querySelector('#view .page:last-child .bar-t').textContent)) && care() === 'Call out,Games' || P.said() + ' [' + care() + '] ' + document.querySelector('#view .page:last-child .bar-t').textContent; }, 'its room: it says where Pip is, and offers to call it out, or the games', 9000);
    t.api('POST', '/api/pet/do', { what: 'feed', food: 'apple' }, function (d, st, err) { return st === 409 && /is hiding\. Find it first/.test(err && err.message) || st + ' ' + (err && err.message); });
    // a wrong look, and the same one again
    t.home().launch('todo').toast(/Pip isn\u2019t here\. 4 looks left\./);
    t.home().launch('todo').wait(600);
    where(t);
    t.ok(function () { return hide && hide.looks && hide.looks.join() === 'todo' || JSON.stringify(hide); }, 'the same app twice is one look');
    // the games' page while it hides
    t.home().launch('pet');
    A.tapEl(t, 'the tile \u201cGames\u201d', function () { return document.querySelector('#view .pt-care .qs-tile[aria-label="Games"]'); });
    listed(t);
    says(t, /^I am hiding! \u201cI am where the time is kept/).ok(function () { return subOf('hide') === 'It is hiding now \u00B7 4 looks left' || subOf('hide'); }, 'the games\u2019 page says it hides, with the looks left');
    A.tapEl(t, 'another game, while it hides', function () { return rowOf('rps'); });
    t.toast('Pip is hiding. Find it first, or give up.').ok(function () { return D.bar() === LIST || D.bar(); }, 'no other game while it hides');
    open(t, 'hide', 'Hide and seek');
    says(t, 'I am hiding. Where am I?').ok(function () { return /To.Do Not here/.test(rows()) && /4 looks left/.test(notes()) || rows() + ' / ' + notes(); }, 'the page lists where it was looked for');
    // found
    t.home().launch('clock').toast(/^You found Pip! Found at look 2\./);
    A.tapEl(t, 'the message\u2019s \u201cIts room\u201d', function () { return document.querySelector('.toast-act'); });
    K.isApp(t, 'pet');
    t.until(function () { return /Feed/.test(care()) && !/hiding/.test(P.said()) || P.said() + ' [' + care() + ']'; }, 'it is back in its room, and can be looked after again', 9000);
    // called out of its room
    games(t);
    open(t, 'hide', 'Hide and seek');
    says(t, 'Shall I hide? Close your eyes.');
    count(t);
    t.home().launch('pet');
    t.until(function () { return care() === 'Call out,Games' || care(); }, 'its room is empty again', 9000);
    A.tapEl(t, 'the tile \u201cCall out\u201d', function () { return document.querySelector('#view .pt-care .qs-tile[aria-label="Call out"]'); });
    t.toast(/^Here I am! I was in /).until(function () { return /Feed/.test(care()) || care(); }, 'called out: it says where it was, and is back', 9000);
    // given up, on the game's own page
    games(t);
    open(t, 'hide', 'Hide and seek');
    count(t);
    press(t, 'Give up');
    ended(t, /^Here I am! I was in /, 'given up: it comes out and says where it was');
    press(t, 'Again');
    says(t, 'Shall I hide again?');
    // five wrong looks
    count(t);
    inClock(t);
    U.each(['todo', 'calendar', 'weather', 'notes'], function (id, i) { t.home().launch(id).toast(new RegExp('Pip isn\u2019t here\\. ' + (4 - i) + ' looks? left\\.')); });
    t.home().launch('habits').toast(/^Not here either\. Here I am! I was in the Clock\./);
    t.home().launch('clock').wait(600);
    games(t);
    t.ok(function () { return subOf('hide') === 'Won 1, lost 3 \u00B7 best found at look 2' || subOf('hide'); }, 'the games\u2019 page: found once at the second look, and three times it came out by itself');
    done(t);
    errs.check();
  }, { timeout: 360000 });

  // ------------------------------------------------------------ when it cannot, the leaves, the scores

  T('When it cannot play, it says so: asleep, no game; tired, no running but a quiet game; three leaves a day and no more; the scores, with the Store\u2019s games beside its own', function (t) {
    var errs = K.noErrors(t);
    function quick(t, last) {
      rig(t, [0, 0.1, 0.1]);
      tapKey(t, 'Paper'); tapKey(t, 'Paper'); tapKey(t, 'Paper');
      return ended(t, WON, 'a quick game, won');
    }
    seed(t);
    P.shape(t, 'asleep', function (v, now) { P.well(v, now); v.bed = now - 600000; v.tucked = true; }, '23:30');
    games(t);
    says(t, 'Pip is asleep.');
    A.tapEl(t, 'a game, while it sleeps', function () { return rowOf('pairs'); });
    t.toast('Pip is asleep').ok(function () { return D.bar() === LIST || D.bar(); }, 'no game while it sleeps');
    t.home();
    P.shape(t, 'awake, and tired', function (v, now) { P.well(v, now); v.rest = 12; }, '10:00');
    games(t);
    says(t, 'Pip is too tired to run. A quiet game?')
      .ok(function () {
        var tired = 'Too tired to run just now';
        return subOf('catch') === tired && subOf('hide') === tired && subOf('fetch') === tired && subOf('pairs') === 'Sixteen cards, eight pairs' || subOf('catch') + ' / ' + subOf('pairs');
      }, 'the three games with running say so, the quiet ones are as they were');
    A.tapEl(t, 'a game with running, while it is tired', function () { return rowOf('fetch'); });
    t.toast('Pip is too tired to run').ok(function () { return D.bar() === LIST || D.bar(); }, 'no running while it is tired');
    // a quiet one, four times: three leaves and no more
    open(t, 'rps', 'Rock, paper, scissors');
    quick(t).ok(function () { return notes() === '1 leaf for playing.' || notes(); }, 'the first game of the day: a leaf');
    press(t, 'Again');
    quick(t).ok(function () { return notes() === '1 leaf for playing.' || notes(); }, 'the second: a leaf');
    press(t, 'Again');
    quick(t).ok(function () { return notes() === '1 leaf for playing.' || notes(); }, 'the third: a leaf');
    press(t, 'Again');
    quick(t).ok(function () { return notes() === '' || notes(); }, 'the fourth: none, and nothing is said about it');
    enough(t);
    t.ok(function () { return /Today: 3 of 3\.$/.test(notes()) && subOf('rps') === 'Won 4' || notes() + ' ' + subOf('rps'); }, 'the games\u2019 page: three of three, won 4');
    // the Store's games tell their results too (the SDK's kos.pet.played)
    t.api('POST', '/api/pet/games', { game: '2048', score: 2048 }, function (d, st) { return st === 200 && d.bestWord === '2048 points' || st + ' ' + JSON.stringify(d); });
    t.api('POST', '/api/pet/games', { game: 'chess', result: 'lost' }, function (d, st) { return st === 200 && LOST.test(d.say) || st + ' ' + JSON.stringify(d); });
    A.tapEl(t, 'Scores, in the title bar', function () { return L().querySelector('button[aria-label="Scores"]'); });
    t.until(function () { return D.bar() === 'Scores You and Pip' || D.bar(); }, 'the scores', 6000)
      .ok(function () {
        var heads = [];
        U.each(L().querySelectorAll('.section-title'), function (s) { heads.push(txt(s)); });
        if (heads.join('|').toLowerCase() !== 'its own games|beside you, in the store\u2019s games') return 'the parts are: ' + heads.join('|');
        if (subOf('rps') !== 'You 4 \u00B7 Pip 0' || endOf('rps') !== '4 games') return 'rock paper scissors: ' + subOf('rps') + ' ' + endOf('rps');
        if (!/^Best: 2048 points \u00B7 \d+ [A-Z][a-z]+( \d{4})?$/.test(subOf('2048')) || endOf('2048') !== '1 game') return '2048: ' + subOf('2048') + ' ' + endOf('2048');
        if (subOf('chess') !== 'You 0 \u00B7 Pip 1') return 'chess: ' + subOf('chess');
        return !rowOf('pairs') || 'a game never played stands in the scores';
      }, 'its own games and the Store\u2019s, each with who won how often, its best and when; none that was never played');
    leave(t);
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ the widest letters at the biggest size

  T('Every game in Mono at 140 % with larger targets, page by page: no key out of the page, no word of a key, a row or a button cut, and the way on can be reached', function (t) {
    var errs = K.noErrors(t);
    // nothing cut and nothing out of the page; what is under the fold has the page buttons to get there
    function whole() {
      var sc = L().querySelector('.body'), b = sc.getBoundingClientRect(), bad = [], i, r, k = cells(), w;
      for (i = 0; i < k.length; i++) {
        r = k[i].getBoundingClientRect();
        if (!r.width) continue;
        if (r.left < b.left - 1 || r.right > b.right + 1) bad.push('the key \u201c' + k[i].getAttribute('aria-label') + '\u201d is out of the page');
        w = k[i].querySelector('span');
        if (w && w.getBoundingClientRect().width > r.width - 4) bad.push('the word of the key \u201c' + k[i].getAttribute('aria-label') + '\u201d is wider than its key');
      }
      w = L().querySelectorAll('.r-title, .r-sub, .r-end, .btn, .ptg-box, .ptg-quote, .ptg-ask, .ask-line, .ptg-word, .ptg-note');
      for (i = 0; i < w.length; i++) {
        if (!w[i].offsetWidth) continue;
        if (w[i].scrollWidth > w[i].clientWidth + 1) bad.push('\u201c' + txt(w[i]).slice(0, 30) + '\u201d is cut');
        r = w[i].getBoundingClientRect();
        if (r.right > b.right + 1) bad.push('\u201c' + txt(w[i]).slice(0, 30) + '\u201d runs out of the page');
      }
      if (sc.scrollHeight > sc.clientHeight + 1) {
        var pg = L().querySelector('.pager');
        if (!pg || !pg.offsetHeight) bad.push('the page is ' + sc.scrollHeight + ' high in ' + sc.clientHeight + ', and has no page buttons');
      }
      return bad.length ? bad.slice(0, 3).join('; ') : true;
    }
    function look(t, what) { return t.wait(250).ok(whole, what + ': whole'); }
    seed(t);
    K.set(t, { scrollMode: 'pages', textScale: 1.4, bigTargets: true, font: 'mono' });
    games(t);
    look(t, 'the games\u2019 page');
    open(t, 'rps', 'Rock, paper, scissors');
    look(t, 'rock, paper, scissors');
    rig(t, [0, 0.1, 0.1]);
    tapKey(t, 'Paper'); tapKey(t, 'Paper'); tapKey(t, 'Paper');
    ended(t, WON, 'won');
    look(t, 'its end');
    enough(t);
    open(t, 'ttt', 'Noughts and crosses');
    rig(t, [0.99]);
    tapCell(t, 4);
    look(t, 'noughts and crosses');
    leave(t);
    rig(t, many(0.99, 17));
    open(t, 'pairs', 'Pairs');
    tapCell(t, 0); tapCell(t, 1);
    says(t, 'No pair. Have a good look, then it is Pip\u2019s turn.');
    look(t, 'pairs, with the way on');
    leave(t);
    rig(t, [0, 0.3, 0.6, 0.9]);
    open(t, 'catch', 'Catch');
    look(t, 'catch: the throw to watch');
    press(t, 'Ready');
    look(t, 'catch: the four keys');
    leave(t);
    rig(t, [0, 0]);
    open(t, 'word', 'Guess the word');
    says(t, 'An animal, with five letters.');
    look(t, 'guess the word');
    A.tapEl(t, 'the letter T', function () { return keyEl('the letter T'); });
    look(t, 'guess the word, a letter in');
    leave(t);
    open(t, 'fetch', 'Fetch');
    rig(t, [0.99]);
    press(t, 'Swing');
    look(t, 'fetch');
    leave(t);
    open(t, 'riddle', 'Riddle of the day');
    look(t, 'the riddle');
    leave(t);
    open(t, 'hide', 'Hide and seek');
    look(t, 'hide and seek, before');
    press(t, 'Count to ten');
    says(t, 'Ready or not! Where am I?');
    look(t, 'hide and seek, its clue');
    press(t, 'Give up');
    ended(t, /^Here I am! I was in /, 'given up');
    look(t, 'hide and seek, given up');
    enough(t);
    A.tapEl(t, 'Scores, in the title bar', function () { return L().querySelector('button[aria-label="Scores"], .bar-r button'); });
    t.until(function () { return /^Scores/.test(D.bar()) || D.bar(); }, 'the scores', 6000);
    look(t, 'the scores');
    leave(t);
    done(t);
    errs.check();
  });

  // ------------------------------------------------------------ in the Kids profile

  T('In the Kids profile a child plays the games too, and they count; it hides only where a child may look: with too few apps it says so and hides nowhere, with enough it is in one of them', function (t) {
    var errs = K.noErrors(t), hide = null;
    function where(t) { return t.step('where it hides', function (d) { KOS.get('/api/kv/pet/state', function (e, v) { hide = v && v.hide || null; d(); }); }); }
    function kids(apps) {
      return t.api('POST', '/api/kids/pin', { pin: A.KIDS_PIN }, function (d, st) { return st === 200 || 'pin: ' + st; })
        .api('POST', '/api/kids/start', { apps: apps }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
        ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: apps } }); });
    }
    seed(t);
    kids(['clock', 'pet']);
    games(t);
    says(t, 'What shall we play?');
    open(t, 'rps', 'Rock, paper, scissors');
    rig(t, [0]);
    tapKey(t, 'Paper');
    says(t, 'Paper wraps rock. One to you.');
    rig(t, [0.1]);
    tapKey(t, 'Paper');
    rig(t, [0.1]);
    tapKey(t, 'Paper');
    ended(t, WON, 'a child wins a game, and it says so gladly')
      .ok(function () { return notes() === '1 leaf for playing.' || notes(); }, 'a leaf for playing, as for anyone');
    enough(t);
    t.ok(function () { return subOf('rps') === 'Won 1' || subOf('rps'); }, 'the game is counted');
    // one app besides its own: nowhere to hide
    open(t, 'hide', 'Hide and seek');
    press(t, 'Count to ten');
    says(t, 'There are too few apps to hide in.', 'with one app to look into, it says that there are too few');
    where(t);
    t.ok(function () { return !hide || 'it hides in ' + JSON.stringify(hide); }, 'and it hides nowhere')
      .ok(function () { return !!btn('Count to ten') || 'the page: ' + notes(); }, 'the way to try again is still there');
    leave(t);
    t.home();
    A.adult(t);
    // four apps a child may open: it is in one of those, never in one of the owner's
    K.set(t, { pet: { quiet: false }, scrollMode: 'finger', textScale: 1, bigTargets: false, font: 'sans' });
    kids(['clock', 'calculator', 'calendar', 'weather', 'pet']);
    games(t);
    open(t, 'hide', 'Hide and seek');
    press(t, 'Count to ten');
    says(t, 'Ready or not! Where am I?');
    where(t);
    t.ok(function () {
      return !!hide && ['clock', 'calculator', 'calendar', 'weather'].indexOf(hide.app) >= 0 || 'it hides in ' + JSON.stringify(hide);
    }, 'it is in one of the four apps a child may open');
    press(t, 'Give up');
    ended(t, /^Here I am! I was in (the Clock|the Calculator|the Calendar|Weather)\./, 'given up: it says where it was');
    enough(t);
    t.home();
    A.adult(t);
    done(t);
    errs.check();
  });
})();

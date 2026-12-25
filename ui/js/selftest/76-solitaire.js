/* Store app: Solitaire (store/apps/com.andrythebeast.solitaire). Klondike
 * by taps: selecting, moving single cards and runs, kings to empty columns,
 * turning face-down cards, the foundations (by tap, double-tap and Auto),
 * the stock in Draw 1 and Draw 3 and turning the waste over, undo, a win and
 * its stats, new deals, and the saved game. Deals are seeded in the app's
 * storage so each state is reached for sure.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.solitaire', SUITE = 'Store app: Solitaire';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '.slot.stock-empty', name: 'the empty stock (turn the waste over)' },
    { sel: '.cd[data-p=stock], .pile[data-p=stock]', name: 'the stock' },
    { sel: '.cd[data-p=waste]', name: 'a waste card' },
    { sel: '.slot[data-p=waste]', name: 'the empty waste' },
    { sel: '.cd[data-p^=f]', name: 'a foundation card' },
    { sel: '.slot[data-p^=f]', name: 'an empty foundation' },
    { sel: '.cd.down[data-p^=t]', name: 'a face-down card' },
    { sel: '.cd[data-p^=t]', name: 'a face-up card in a column' },
    { sel: '.slot[data-p^=t]', name: 'an empty column' },
    { sel: '#tools td[data-a]', name: function (el) { return 'button ' + el.getAttribute('data-a'); } },
    { sel: '#p-modes [data-d]', name: function (el) { return 'Draw ' + el.getAttribute('data-d'); } },
    { sel: '#p-close', name: 'panel: Continue' }
  ]);

  var SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  // 'K♠' → {s, r, u}; a leading '_' is face down
  function c(name) {
    var down = name.charAt(0) === '_', n = down ? name.slice(1) : name;
    return { s: SUITS.indexOf(n.slice(-1)), r: RANKS.indexOf(n.slice(0, -1)), u: !down };
  }
  function cards(list) { var out = []; for (var i = 0; i < list.length; i++) out.push(c(list[i])); return out; }
  // a game: the named piles, everything else face down in the stock
  function deal(piles, draw, moves) {
    var used = {}, p = { stock: [], waste: [], f0: [], f1: [], f2: [], f3: [], t0: [], t1: [], t2: [], t3: [], t4: [], t5: [], t6: [] };
    for (var k in piles) {
      if (!piles.hasOwnProperty(k)) continue;
      p[k] = cards(piles[k]);
      for (var i = 0; i < p[k].length; i++) used[p[k][i].s + '.' + p[k][i].r] = true;
    }
    if (!piles.stock) for (var s = 0; s < 4; s++) for (var r = 1; r <= 13; r++) if (!used[s + '.' + r]) p.stock.push({ s: s, r: r, u: false });
    return { p: p, draw: draw || 1, moves: moves || 0 };
  }
  function suitRun(s, from, to) { var out = []; for (var r = from; r <= to; r++) out.push(RANKS[r] + SUITS[s]); return out; }
  function sel(p, x) { return '#board .cd[data-p=' + p + '][data-x="' + x + '"]'; }
  function slot(p) { return '#board .slot[data-p=' + p + ']'; }
  // a pile as text: "K♠ Q♥ _" (_ = face down; selected cards end in *)
  function pile(d, p) {
    var out = [], cs = d.querySelectorAll('#board .pile[data-p=' + p + '] .cd');
    for (var i = 0; i < cs.length; i++) {
      var ix = cs[i].querySelector('.ix');
      out.push((ix ? SK.norm(ix.textContent) : '_') + (/ sel/.test(cs[i].className) ? '*' : ''));
    }
    return out.join(' ');
  }
  function is(p, want) { return function (d) { var h = pile(d, p); return h === want ? true : p + ' is “' + h + '”'; }; }
  function stockCount(d) { var n = d.querySelector('#board .pile[data-p=stock] .small'); return n ? +n.textContent : 0; }
  function panelUp(d) { return d.getElementById('panel').style.display === 'block'; }
  function panelDown(d) { return d.getElementById('panel').style.display === 'none'; }
  function loaded(d) { return d.querySelectorAll('#board .pile').length === 13 && SK.text('#info').length > 0; }
  function dbl(p, x) {
    return function (d) { var el = d.querySelector(sel(p, x)); el.click(); d.querySelector(sel(p, x)).click(); };
  }

  var S1 = { t0: ['K♠'], t1: ['_5♣', 'Q♥'], t2: ['J♣'], t3: ['A♦'], t4: ['_2♦', '_3♠'], t5: [], t6: ['10♥', '9♣'], waste: ['A♠'] };

  T('A new deal on first start; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'prefs', null).seed(ID, 'stats', null)
      .openApp(ID, loaded)
      .fsee('#mode', 'Draw 1').fsee('#info', '0 moves')
      .fok(function (d) {
        for (var i = 0; i < 7; i++) {
          var cs = d.querySelectorAll('#board .pile[data-p=t' + i + '] .cd');
          if (cs.length !== i + 1) return 't' + i + ' has ' + cs.length + ' cards';
          for (var j = 0; j < cs.length; j++) if (/down/.test(cs[j].className) !== (j < i)) return 't' + i + ': only the last card is face up';
        }
        return stockCount(d) === 24 && pile(d, 'waste') === '' ? true : 'stock ' + stockCount(d);
      }, 'seven columns of 1 to 7, the last card up, 24 in the stock')
      .kv(ID, 'game', function (v) { return v && v.draw === 1 && v.moves === 0 && v.p.stock.length === 24; })
      .shellBar(ID, 'Solitaire');
  });

  T('Moves: turning a card, foundations, a run, a king to an empty column, wrong moves, Auto and Undo', function (t) {
    t.seed(ID, 'game', deal(S1)).seed(ID, 'prefs', { draw: 1 })
      .openApp(ID, loaded)
      .fok(is('t4', '_ _'), 't4 is face down')
      // Auto, then undo it
      .ftap('#tools td[data-a=auto]')
      .fok(function (d) { return pile(d, 'f0') === 'A♠' && pile(d, 'f1') === 'A♦' && pile(d, 'waste') === '' && pile(d, 't3') === ''; }, 'Auto sent both aces up')
      .fsee('#info', '2 moves')
      .ftap('#tools td[data-a=auto]')
      .toast('No cards can go up yet')
      .ftap('#tools td[data-a=undo]')
      .fok(function (d) { return pile(d, 'f0') === '' && pile(d, 'waste') === 'A♠' && pile(d, 't3') === 'A♦'; }, 'Undo put them back')
      .fsee('#info', '0 moves')
      // a face-down card: only the top one turns
      .ftap(sel('t4', 0))
      .fok(is('t4', '_ _'), 'a face-down card under another doesn’t turn')
      .ftap(sel('t4', 1))
      .fok(is('t4', '_ 3♠'), 'the top face-down card turned over').fsee('#info', '1 move')
      // a card to an empty foundation by tap, tap
      .ftap(sel('t3', 0))
      .fok(is('t3', 'A♦*'), 'the ace is selected')
      .ftap(slot('f0'))
      .fok(is('f0', 'A♦'), 'A♦ went up').fok(is('t3', ''), 't3 is empty')
      .fsee('#info', '2 moves')
      // double-tap: to its foundation
      .fdo('double-tap A♠ on the waste', dbl('waste', 0))
      .fok(is('f1', 'A♠'), 'A♠ went up').fok(is('waste', ''), 'the waste is empty')
      .ftap(slot('waste'))
      .fok(function (d) { return !d.querySelector('#board .sel'); }, 'tapping the empty waste selects nothing')
      // tableau moves
      .ftap(sel('t1', 1)).ftap(sel('t0', 0))
      .fok(is('t0', 'K♠ Q♥'), 'Q♥ on K♠').fok(is('t1', '5♣'), 'the card under it turned over')
      .ftap(sel('t2', 0)).ftap(sel('t0', 1))
      .fok(is('t0', 'K♠ Q♥ J♣'), 'J♣ on Q♥')
      .ftap(sel('t0', 0)).ftap(slot('t5'))
      .fok(is('t5', 'K♠ Q♥ J♣'), 'the king took its run to the empty column').fok(is('t0', ''), 't0 is empty')
      // wrong moves
      .ftap(sel('t6', 1)).ftap(sel('t1', 0))
      .fok(function (d) { return pile(d, 't6') === '10♥ 9♣' && pile(d, 't1') === '5♣*'; }, '9♣ can’t go on 5♣: 5♣ is selected instead')
      .wait(600)
      .ftap(sel('t1', 0))
      .fok(is('t1', '5♣'), 'a second tap deselects')
      .ftap(sel('t6', 0))
      .fok(is('t6', '10♥* 9♣*'), 'tapping a card in a run selects it and the cards on it')
      .ftap(sel('t6', 1))
      .fok(is('t6', '10♥ 9♣*'), 'tapping higher in the same column selects from there')
      .ftap(sel('t6', 0)).ftap(sel('t5', 2))
      .fok(is('t5', 'K♠ Q♥ J♣ 10♥ 9♣'), 'the run 10♥ 9♣ went on J♣').fok(is('t6', ''), 't6 is empty')
      .ftap(sel('f1', 0)).ftap(slot('t0'))
      .fok(function (d) { return pile(d, 'f1') === 'A♠' && pile(d, 't0') === '' && !d.querySelector('#board .sel'); }, 'an ace can’t go to an empty column')
      .ftap(sel('f1', 0)).ftap(sel('f1', 0))
      .fok(function (d) { return !d.querySelector('#board .sel'); }, 'tapping a selected foundation card again deselects')
      .ftap(sel('t5', 4)).ftap(slot('f2'))
      .fok(is('t5', 'K♠ Q♥ J♣ 10♥ 9♣'), 'a 9 can’t go to an empty foundation')
      // the stock (draw 1)
      .fdo('note the stock', function (d) { return stockCount(d) === 42; })
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(function (d) { return stockCount(d) === 41 && pile(d, 'waste') === 'K♣'; }, 'Draw 1: one card to the waste')
      .ftap(sel('waste', 0))
      .fok(function (d) { return /\*$/.test(pile(d, 'waste')); }, 'the waste card is selected')
      .wait(600)
      .ftap(sel('waste', 0))
      .fok(function (d) { return !/\*/.test(pile(d, 'waste')); }, 'tapped again: deselected')
      .kv(ID, 'game', function (v) { return v && v.p.waste.length === 1 && v.p.t5.length === 5 && v.p.stock.length === 41; })
      // undo, step by step
      .ftap('#tools td[data-a=undo]')
      .fok(function (d) { return stockCount(d) === 42 && pile(d, 'waste') === ''; }, 'Undo put the card back in the stock')
      .ftap('#tools td[data-a=undo]')
      .fok(function (d) { return pile(d, 't6') === '10♥ 9♣' && pile(d, 't5') === 'K♠ Q♥ J♣'; }, 'Undo took the run back')
      .fdo('undo everything', function (d) { for (var i = 0; i < 12; i++) d.querySelector('#tools td[data-a=undo]').click(); })
      .fok(function (d) { return pile(d, 't4') === '_ _' && pile(d, 'waste') === 'A♠' && pile(d, 't3') === 'A♦'; }, 'back to the deal')
      .fsee('#info', '0 moves')
      .ftap('#tools td[data-a=undo]')
      .toast('Nothing to undo');
  }, { timeout: 120000 });

  // Draw 3 and a win: only clubs 9 to K are left, in the stock
  var CLUBS = { f0: suitRun(0, 1, 13), f1: suitRun(1, 1, 13), f2: suitRun(2, 1, 13), f3: suitRun(3, 1, 8),
    stock: ['_Q♣', '_K♣', '_9♣', '_10♣', '_J♣'] };
  T('Draw 3, turning the waste over, and a win with its stats', function (t) {
    t.seed(ID, 'game', deal(CLUBS, 3, 40)).seed(ID, 'stats', { wins: 4, best: 30 })
      .openApp(ID, loaded)
      .fsee('#mode', 'Draw 3').fsee('#info', '40 moves')
      .fok(function (d) { return stockCount(d) === 5; }, '5 in the stock')
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(is('waste', 'J♣ 10♣ 9♣'), 'Draw 3: three cards, fanned, the last one on top')
      .fok(function (d) { return stockCount(d) === 2; }, '2 left')
      .ftap(sel('waste', 2))
      .fok(is('waste', 'J♣ 10♣ 9♣*'), 'only the top card is picked')
      .ftap('#tools td[data-a=auto]')
      .fok(function (d) { return pile(d, 'waste') === '' && pile(d, 'f3') === 'J♣'; }, 'Auto sent 9, 10 and J up')
      .fsee('#info', '44 moves')
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(is('waste', 'K♣ Q♣'), 'the last two cards')
      .fok(function (d) { return !!d.querySelector('#board .slot.stock-empty') && !!d.querySelector('#board .slot.stock-empty svg'); }, 'the empty stock shows the round arrow')
      .fok(SK.inMiddle('#board .slot'), 'it and the letters of the empty piles stand in the middle')
      .ftap('#board .slot.stock-empty')
      .fok(function (d) { return pile(d, 'waste') === '' && stockCount(d) === 2 && pile(d, 'stock') === '_'; }, 'the waste turned over into the stock, face down')
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(is('waste', 'K♣ Q♣'), 'drawn again')
      .ftap('#board .slot.stock-empty')
      .ftap('#board .pile[data-p=stock] .cd')
      .fdo('double-tap Q♣', dbl('waste', 1))
      .fok(is('f3', 'Q♣'), 'Q♣ went up')
      .fdo('double-tap K♣', dbl('waste', 0))
      .funtil(panelUp, 'You won!')
      .fsee('#p-title', 'You won!')
      .fsee('#p-text', 'Finished in 51 moves. Games won: 5 · fewest moves: 30.')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Continue after a win')
      .kv(ID, 'stats', function (v) { return v && v.wins === 5 && v.best === 30; })
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .fok(function (d) { return d.getElementById('t-undo').className === 'off' && d.getElementById('t-auto').className === 'off'; }, 'Undo and Auto are off')
      .ftap('#tools td[data-a=undo]')
      .fok(panelUp, 'Undo does nothing after the win')
      // a faster win: the fewest moves
      .seed(ID, 'game', deal({ f0: suitRun(0, 1, 13), f1: suitRun(1, 1, 13), f2: suitRun(2, 1, 13), f3: suitRun(3, 1, 12), waste: ['K♣'], stock: [] }, 1, 7))
      .reopen(ID, loaded)
      .fok(function (d) { return !!d.querySelector('#board .slot.stock-empty'); }, 'an empty stock')
      .ftap('#board .slot.stock-empty')
      .fok(function (d) { return pile(d, 'waste') === '' && stockCount(d) === 1; }, 'the one waste card turned over')
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(is('waste', 'K♣'), 'and drawn again')
      .fdo('double-tap K♣', dbl('waste', 0))
      .funtil(panelUp, 'You won!')
      .fsee('#p-text', 'Finished in 10 moves. Games won: 6 · fewest moves: 10.')
      .kv(ID, 'stats', function (v) { return v && v.wins === 6 && v.best === 10; })
      .ftap('#tools td[data-a=new]')
      .fok(function (d) { return SK.text('#p-title') === 'New game' && !SK.visible(d.getElementById('p-close')) && !SK.visible(d.getElementById('p-text')); }, 'New after a win: just the modes')
      .ftap('#p-modes [data-d="1"]')
      .funtil(panelDown, 'a new deal')
      .fsee('#mode', 'Draw 1').fsee('#info', '0 moves');
  }, { timeout: 120000 });

  T('New game: the panel, Continue, Draw 1 and Draw 3, and the choice is kept', function (t) {
    t.seed(ID, 'game', deal(S1)).seed(ID, 'prefs', { draw: 1 })
      .openApp(ID, loaded)
      .ftap(sel('t3', 0)).ftap(slot('f0'))
      .ftap('#tools td[data-a=new]')
      .funtil(panelUp, 'the panel')
      .fsee('#p-title', 'New game').fsee('#p-text', 'The current game will be lost.')
      .fsee('#panel .help', 'Tap a card, then tap where it should go.')
      .ftap('#p-close')
      .funtil(panelDown, 'Continue closed it')
      .fok(is('f0', 'A♦'), 'the game is as it was')
      .ftap('#tools td[data-a=new]')
      .ftap('#p-modes [data-d="3"]')
      .funtil(panelDown, 'dealt')
      .fsee('#mode', 'Draw 3').fsee('#info', '0 moves')
      .fok(function (d) { return stockCount(d) === 24 && pile(d, 't6').split(' ').length === 7; }, 'a full new deal')
      .kv(ID, 'prefs', function (v) { return v && v.draw === 3; })
      .ftap('#board .pile[data-p=stock] .cd')
      .fok(function (d) { return pile(d, 'waste').split(' ').length === 3 && stockCount(d) === 21; }, 'three drawn')
      .kv(ID, 'game', function (v) { return v && v.draw === 3 && v.p.waste.length === 3; })
      .seed(ID, 'game', null)
      .reopen(ID, loaded)
      .fsee('#mode', 'Draw 3')
      .fok(function (d) { return stockCount(d) === 24; }, 'without a saved game: a new deal in the kept mode');
  });

  T('The game is kept after closing; a broken save deals again', function (t) {
    var saved = {};
    t.seed(ID, 'game', deal(S1, 1, 12)).seed(ID, 'prefs', { draw: 1 })
      .openApp(ID, loaded)
      .ftap(sel('t1', 1)).ftap(sel('t0', 0))
      .ftap('#board .pile[data-p=stock] .cd')
      .fdo('remember the piles', function (d) { var ps = ['t0', 't1', 'waste', 'stock']; for (var i = 0; i < ps.length; i++) saved[ps[i]] = pile(d, ps[i]); saved.n = stockCount(d); })
      .kv(ID, 'game', function (v) { return v && v.moves === 14 && v.p.t0.length === 2; })
      .reopen(ID, loaded)
      .fok(function (d) { for (var k in saved) if (saved.hasOwnProperty(k) && k !== 'n' && pile(d, k) !== saved[k]) return k + ' differs'; return stockCount(d) === saved.n; }, 'the same piles after reopening')
      .fsee('#info', '14 moves')
      .seed(ID, 'game', { p: { stock: [] }, draw: 1 })
      .reopen(ID, loaded)
      .fok(function (d) { return stockCount(d) === 24; }, 'a broken save: a new deal')
      .seed(ID, 'game', deal({ t0: ['K♠'] }, 2))
      .reopen(ID, loaded)
      .fok(function (d) { return stockCount(d) === 24; }, 'an unknown draw mode: a new deal');
  });

  SK.coverageTest(SUITE, ID);
})();

/* Store app: 2048 (store/apps/com.andrythebeast.2048). Every move, joining,
 * the score and best, undo, blocked moves, the arrow keys and swipes, the
 * win and game-over panels, and the saved game after reopening. Boards are
 * seeded in the app's storage so each state is reached for sure.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.2048', SUITE = 'Store app: 2048';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-new', name: 'panel: New game' },
    { sel: '#p-close', name: 'panel: Keep playing' },
    { sel: '#wrap', name: 'swipe on the board' }
  ]);

  // the 16 tiles as numbers (0 = empty)
  function tiles(d) {
    var els = d.querySelectorAll('#board .t'), out = [];
    for (var i = 0; i < els.length; i++) out.push(+els[i].innerHTML || 0);
    return out;
  }
  function count(g) { var n = 0; for (var i = 0; i < g.length; i++) if (g[i]) n++; return n; }
  function game(grid, extra) {
    var g = { grid: grid, score: 0, moves: 0, won: false, fresh: -1 };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) g[k] = extra[k];
    return g;
  }
  function loaded(d) { return count(tiles(d)) > 0; }
  // the cells a seeded grid must show, all others may hold only the one new tile
  function shows(want) {
    return function (d) {
      var g = tiles(d), extra = 0;
      for (var i = 0; i < 16; i++) {
        if (want[i]) { if (g[i] !== want[i]) return 'tile ' + i + ' is ' + g[i] + ', not ' + want[i] + ' (board ' + g.join(',') + ')'; }
        else if (g[i]) { extra++; if (g[i] !== 2 && g[i] !== 4) return 'a new tile of ' + g[i]; }
      }
      return extra === 1 ? true : extra + ' new tiles (board ' + g.join(',') + ')';
    };
  }
  function exactly(want) {
    return function (d) { var g = tiles(d); return g.join(',') === want.join(',') ? true : 'board ' + g.join(','); };
  }
  function panel(d) { return d.getElementById('panel').style.display === 'block'; }
  var START = [2, 2, 0, 0, 0, 0, 0, 0, 4, 0, 4, 0, 0, 0, 0, 0];

  T('A first start deals two tiles; the title bar’s Refresh and Back', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fok(function (d) { var g = tiles(d); return count(g) === 2 && g.join(',').replace(/[0,]/g, '').replace(/[24]/g, '') === '' ? true : g.join(','); }, 'two tiles of 2 or 4')
      .fsee('#score', 'Score 0').fsee('#best', 'Best 0')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'Undo is off')
      .fok(function (d) { return !panel(d); }, 'no panel')
      .kv(ID, 'game', function (v) { return v && v.moves === 0 && v.score === 0 && count(v.grid) === 2; })
      .shellBar(ID, '2048');
  });

  T('Each arrow slides and joins tiles; score, best, the new tile and undo', function (t) {
    t.seed(ID, 'game', game(START)).seed(ID, 'best', 0)
      .openApp(ID, loaded)
      .fok(exactly(START), 'the seeded board')
      .ftap('#tools td[data-t=left]')
      .fok(shows([4, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0]), 'Left joined 2+2 and 4+4 at the left edge')
      .fsee('#score', 'Score 12').fsee('#best', 'Best 12')
      .fok(function (d) { var n = d.querySelectorAll('#board .t.new'); return n.length === 1 && (+n[0].innerHTML === 2 || +n[0].innerHTML === 4); }, 'the one new tile is outlined')
      .fok(function (d) { return d.getElementById('t-undo').className === ''; }, 'Undo is on')
      .ftap('#tools td[data-t=undo]')
      .fok(exactly(START), 'Undo brought the board back')
      .fsee('#score', 'Score 0').fsee('#best', 'Best 12')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'Undo is off again')
      .ftap('#tools td[data-t=undo]')
      .toast('Nothing to undo')
      .ftap('#tools td[data-t=right]')
      .fok(shows([0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0]), 'Right joined them at the right edge')
      .ftap('#tools td[data-t=undo]')
      .ftap('#tools td[data-t=up]')
      .fok(shows([2, 2, 4, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'Up slid the columns up (nothing to join)')
      .fsee('#score', 'Score 0')
      .ftap('#tools td[data-t=undo]')
      .ftap('#tools td[data-t=down]')
      .fok(shows([0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 4, 2, 4, 0]), 'Down slid the columns down')
      .ftap('#tools td[data-t=undo]')
      .fok(exactly(START), 'back to the start')
      // the keyboard and swipes
      .fdo('the left arrow key', function (d) { var e = d.createEvent('Events'); e.initEvent('keydown', true, true); e.keyCode = 37; e.which = 37; d.dispatchEvent(e); })
      .fok(shows([4, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0]), 'the left arrow key moved left')
      .ftap('#tools td[data-t=undo]')
      .fdo('a swipe to the right', function (d) {
        var w = d.getElementById('wrap'), r = w.getBoundingClientRect(), y = r.top + r.height / 2;
        SK.fire(w, 'mousedown', r.left + 10, y);
        SK.fire(d.body, 'mouseup', r.right - 10, y);
      })
      .fok(shows([0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0]), 'a swipe right moved right')
      .ftap('#tools td[data-t=undo]')
      .fdo('a swipe down', function (d) {
        var w = d.getElementById('wrap'), r = w.getBoundingClientRect(), x = r.left + r.width / 2;
        SK.fire(w, 'mousedown', x, r.top + 10);
        SK.fire(d.body, 'mouseup', x, r.bottom - 10);
      })
      .fok(shows([0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 4, 2, 4, 0]), 'a swipe down moved down')
      .ftap('#tools td[data-t=undo]')
      .fdo('a tap on the board (too short for a swipe)', function (d) {
        var w = d.getElementById('wrap'), r = w.getBoundingClientRect();
        SK.fire(w, 'mousedown', r.left + 50, r.top + 50);
        SK.fire(d.body, 'mouseup', r.left + 55, r.top + 52);
      })
      .fok(exactly(START), 'a short tap moved nothing')
      .ftap('#tools td[data-t=left]')
      .kv(ID, 'game', function (v) { return v && v.score === 12 && v.moves === 1 && v.grid[0] === 4 && v.grid[8] === 8; })
      .kv(ID, 'best', function (v) { return v === 12; });
  });

  T('A blocked move does nothing', function (t) {
    var B = [2, 4, 8, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    t.seed(ID, 'game', game(B, { score: 40, moves: 9 })).seed(ID, 'best', 40)
      .openApp(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .ftap('#tools td[data-t=up]')
      .fok(exactly(B), 'Left and Up are blocked: no new tile')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'nothing to undo')
      .fsee('#score', 'Score 40')
      .ftap('#tools td[data-t=down]')
      .fok(shows([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 8, 16]), 'Down is not blocked');
  });

  T('Making 2048: the win panel, Keep playing, then a new game', function (t) {
    t.seed(ID, 'game', game([1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { score: 3000, moves: 200 })).seed(ID, 'best', 5000)
      .openApp(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .funtil(panel, 'the panel opened')
      .fsee('#p-title', 'You made 2048!')
      .fsee('#p-text', 'Score 5048 in 201 moves. Keep going for a bigger tile, or start again.')
      .fsee('#best', 'Best 5048')
      .kv(ID, 'game', function (v) { return v && v.won === true && v.grid[0] === 2048; })
      .ftap('#p-close')
      .fok(function (d) { return !panel(d); }, 'Keep playing closed the panel')
      .ftap('#tools td[data-t=down]')
      .fok(function (d) { return !panel(d) && tiles(d).indexOf(2048) > 0; }, 'playing on after the win: no second panel')
      .ftap('#tools td[data-t=new]')
      .funtil(panel, 'New asks first')
      .fsee('#p-title', 'New game?').fsee('#p-text', 'Your current game will be lost.')
      .ftap('#p-close')
      .fok(function (d) { return !panel(d) && tiles(d).indexOf(2048) > 0; }, 'Keep playing kept the game')
      .ftap('#tools td[data-t=new]')
      .ftap('#p-new')
      .fok(function (d) { return !panel(d) && count(tiles(d)) === 2; }, 'a new game with two tiles')
      .fsee('#score', 'Score 0').fsee('#best', 'Best 5048')
      .kv(ID, 'game', function (v) { return v && v.moves === 0 && v.won === false; })
      .kv(ID, 'best', function (v) { return v === 5048; })
      // a single move counts as one move
      .seed(ID, 'game', game([1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))
      .reopen(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .fsee('#p-text', 'Score 2048 in 1 move. Keep going');
  });

  T('Making 2048 with the last move: the panel offers only a new game', function (t) {
    t.seed(ID, 'game', game([1024, 1024, 16, 8, 32, 64, 32, 64, 128, 256, 128, 256, 512, 8, 512, 16], { score: 100, moves: 50 })).seed(ID, 'best', 100)
      .openApp(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .funtil(panel, 'the panel opened')
      .fsee('#p-title', 'You made 2048!')
      .fsee('#p-text', 'No moves are left')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Keep playing: nothing could move')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .ftap('#p-new')
      .fok(function (d) { return !panel(d) && count(tiles(d)) === 2; }, 'a new game');
  });

  T('No moves left: game over, the saved game is cleared', function (t) {
    var over = '';
    t.seed(ID, 'game', game([0, 8, 16, 8, 32, 64, 32, 64, 128, 256, 128, 256, 512, 1024, 512, 1024], { score: 500, moves: 70 })).seed(ID, 'best', 9999)
      .openApp(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .funtil(panel, 'the panel opened')
      .fsee('#p-title', 'No more moves')
      .fsee('#p-text', 'Score 500, biggest tile 1024.')
      .fok(function (d) { return SK.text('#p-text').indexOf('best') < 0; }, 'not a new best')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Keep playing')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .fdo('remember the board', function (d) { over = tiles(d).join(','); })
      .ftap('#tools td[data-t=right]')
      .fok(function (d) { return tiles(d).join(',') === over; }, 'the board no longer moves under the panel')
      .ftap('#p-new')
      .fok(function (d) { return !panel(d) && count(tiles(d)) === 2; }, 'a new game')
      // a game over with the best score says so
      .seed(ID, 'game', game([0, 8, 16, 8, 32, 64, 32, 64, 128, 256, 128, 256, 512, 1024, 512, 1024], { score: 500, moves: 70 })).seed(ID, 'best', 100)
      .reopen(ID, loaded)
      .ftap('#tools td[data-t=left]')
      .fsee('#p-text', 'A new best score!');
  });

  T('The game and best score are kept after closing; a broken save starts over', function (t) {
    var before = '';
    t.seed(ID, 'game', game(START, { score: 8, moves: 3 })).seed(ID, 'best', 30)
      .openApp(ID, loaded)
      .ftap('#tools td[data-t=down]')
      .fdo('remember the board', function (d) { before = tiles(d).join(','); })
      .kv(ID, 'game', function (v) { return v && v.moves === 4 && v.grid.join(',') === before; })
      .reopen(ID, loaded)
      .fok(function (d) { return tiles(d).join(',') === before ? true : tiles(d).join(','); }, 'the same board after reopening')
      .fsee('#score', 'Score 8').fsee('#best', 'Best 30')
      .fok(function (d) { return d.getElementById('t-undo').className === 'off'; }, 'undo history is not kept (Undo off)')
      // a saved score above the best raises the best
      .seed(ID, 'game', game(START, { score: 64 })).seed(ID, 'best', 30)
      .reopen(ID, loaded)
      .fsee('#best', 'Best 64')
      .kv(ID, 'best', function (v) { return v === 64; })
      // broken saves
      .seed(ID, 'game', { grid: [2, 2], score: 0 })
      .reopen(ID, loaded)
      .fok(function (d) { return count(tiles(d)) === 2; }, 'a broken save: a new game')
      .seed(ID, 'game', game([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]))
      .reopen(ID, loaded)
      .fok(function (d) { return count(tiles(d)) === 2; }, 'a save with no moves left: a new game');
  });

  SK.coverageTest(SUITE, ID);
})();

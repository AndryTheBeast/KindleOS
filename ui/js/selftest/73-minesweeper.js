/* Store app: Minesweeper (store/apps/com.andrythebeast.minesweeper). The
 * three sizes, the safe first tap, digging and the open area spreading,
 * flags by mode and by long press, chording, losing and “Undo that tap”,
 * winning (best times, and games with an undo kept off the list), the timer
 * and its pause, and the saved field. Fields are seeded in the app's storage
 * so each state is reached for sure.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.minesweeper', SUITE = 'Store app: Minesweeper';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#board td[data-i]', name: 'a square of the field' },
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-levels [data-l]', name: function (el) { return 'size ' + el.getAttribute('data-l'); } },
    { sel: '#p-retry', name: 'panel: Undo that tap' },
    { sel: '#p-close', name: 'panel: Continue' }
  ]);

  function at(x, y) { return y * 9 + x; }
  function sqr(i) { return '#board td[data-i="' + i + '"]'; }
  function field(mineList, extra) {
    var g = { level: 'easy', w: 9, h: 9, mines: [], open: [], flag: [], elapsed: 30, over: '', boom: -1, prev: null, retries: 0 }, i;
    for (i = 0; i < 81; i++) { g.mines.push(0); g.open.push(0); g.flag.push(0); }
    for (i = 0; i < mineList.length; i++) g.mines[mineList[i]] = 1;
    for (var k in extra || {}) {
      if (!extra.hasOwnProperty(k)) continue;
      if (k === 'openList') { for (i = 0; i < extra.openList.length; i++) g.open[extra.openList[i]] = 1; } else g[k] = extra[k];
    }
    return g;
  }
  // the bottom row and the last square above it: one tap anywhere else clears the field
  var EDGE = [71, 72, 73, 74, 75, 76, 77, 78, 79, 80];
  // a walled corner (row 3, columns 0–4 and column 4, rows 0–3) and two far mines
  var WALL = [at(0, 3), at(1, 3), at(2, 3), at(3, 3), at(4, 3), at(4, 0), at(4, 1), at(4, 2), at(8, 8), at(7, 8)];
  function opened(d) { return d.querySelectorAll('#board td.open').length; }
  function flagged(i) { return function (d) { return !!d.querySelector(sqr(i) + ' svg') && d.querySelector(sqr(i)).className === ''; }; }
  function panelUp(d) { return d.getElementById('panel').style.display === 'block'; }
  function panelDown(d) { return d.getElementById('panel').style.display === 'none'; }
  function loaded(d) { return SK.visible(d.getElementById('panel')) || d.querySelectorAll('#board td').length > 0; }

  T('A first start asks for a size; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .funtil(panelUp, 'the size panel')
      .fsee('#p-title', 'Minesweeper').fsee('#p-text', 'Pick a size to start. Your first tap is always safe.')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')) && !SK.visible(d.getElementById('p-retry')); }, 'no Continue, no Undo')
      .fok(function (d) { return SK.text('#best-easy') === '' && SK.text('#best-hard') === ''; }, 'no best times yet')
      .shellBar(ID, 'Minesweeper');
  });

  T('Every size: the field, the mine count, and a safe first tap', function (t) {
    function size(l, name, w, h, mines) {
      return function (t) {
        t.ftap('#p-levels [data-l=' + l + ']')
          .funtil(panelDown, 'the panel closed')
          .until(function () { return SK.titled('Minesweeper', name); }, 'the title says ' + name)
          .fok(function (d) { return d.querySelectorAll('#board td').length === w * h && d.querySelectorAll('#board tr').length === h; }, w + ' × ' + h + ' squares')
          .fok(SK.squares('#board td'), 'every square as wide as it is tall, no gap between the rows')
          .fsee('#lvl', name).fsee('#left', mines + ' mines').fsee('#time', '0 min')
          .kv(ID, 'game', function (v) { return v && v.level === l && v.mines === null; })
          .ftap(function (d) { return d.querySelector(sqr(Math.floor(h / 2) * w + Math.floor(w / 2))); }, 'dig in the middle')
          .fok(function (d) { return opened(d) >= 1 && !panelUp(d); }, 'the first tap opened ground')
          .kv(ID, 'game', function (v) {
            if (!v || !v.mines) return 'no mines laid';
            var n = 0, c = Math.floor(h / 2) * w + Math.floor(w / 2);
            for (var i = 0; i < v.mines.length; i++) n += v.mines[i];
            var cx = c % w, cy = Math.floor(c / w);
            for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (v.mines[(cy + dy) * w + cx + dx]) return 'a mine next to the first tap';
            return n === mines ? true : n + ' mines';
          });
      };
    }
    t.seed(ID, 'game', null)
      .openApp(ID, loaded);
    size('medium', 'Medium', 12, 12, 24)(t);
    t.ftap('#tools td[data-t=new]')
      .funtil(panelUp, 'New asks first')
      .fsee('#p-text', 'Your current field will be lost.')
      .ftap('#p-close').funtil(panelDown, 'Continue went back to the field')
      .ftap('#tools td[data-t=new]');
    size('hard', 'Hard', 15, 15, 45)(t);
    t.ftap('#tools td[data-t=new]');
    size('easy', 'Easy', 9, 9, 10)(t);
    // New before the first tap: nothing to lose
    t.ftap('#tools td[data-t=new]').ftap('#p-levels [data-l=easy]')
      .ftap('#tools td[data-t=new]')
      .funtil(panelUp, 'the panel')
      .fok(function (d) { return !SK.visible(d.getElementById('p-text')) && SK.visible(d.getElementById('p-close')); }, 'no warning before the first tap, with Continue')
      .ftap('#p-close');
  }, { timeout: 90000 });

  T('Flags by mode and by long press, chording, a wrong flag, losing and Undo that tap', function (t) {
    var before = 0;
    t.seed(ID, 'game', field(WALL, { openList: [at(1, 2)] })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#left', '10 mines')
      .fok(function (d) { return opened(d) === 1 && SK.text(sqr(at(1, 2))) === '3'; }, 'the open square shows 3')
      .ftap(sqr(at(1, 2)))
      .fok(function (d) { return opened(d) === 1; }, 'tapping a number without flags around does nothing')
      // Flag mode
      .ftap('#tools td[data-t=flag]')
      .fok(function (d) { return d.getElementById('t-flag').className === 'on' && d.getElementById('t-dig').className === ''; }, 'Flag is on')
      .ftap(sqr(at(0, 3)))
      .funtil(flagged(at(0, 3)), 'a flag').fsee('#left', '9 mines')
      .ftap(sqr(at(0, 3)))
      .funtil(function (d) { return !d.querySelector(sqr(at(0, 3)) + ' svg'); }, 'tapped again: the flag is gone').fsee('#left', '10 mines')
      .ftap(sqr(at(0, 3))).funtil(flagged(at(0, 3)), 'flagged again')
      .ftap(sqr(at(1, 2)))
      .fok(function (d) { return opened(d) === 1; }, 'Flag mode on an open number: a chord, but the flags don’t match yet')
      .ftap('#tools td[data-t=dig]')
      .fok(function (d) { return d.getElementById('t-dig').className === 'on'; }, 'Dig is on')
      // long press flags in Dig mode; the click after it doesn't dig
      .fpress(sqr(at(1, 3)), 650)
      .funtil(flagged(at(1, 3)), 'a long press flagged it').fsee('#left', '8 mines')
      .fpress(sqr(at(1, 2)), 650)
      .fok(function (d) { return SK.text(sqr(at(1, 2))) === '3' && opened(d) === 1; }, 'a long press on an open square does nothing')
      .ftap(sqr(at(0, 3)))
      .fok(flagged(at(0, 3)), 'digging a flagged square does nothing')
      .ftap(sqr(at(1, 2)))
      .fok(function (d) { return opened(d) === 1; }, 'two flags around a 3: no chord')
      .fpress(sqr(at(2, 3)), 650)
      .fsee('#left', '7 mines')
      .ftap(sqr(at(1, 2)))
      .fok(function (d) { return opened(d) === 12 ? true : opened(d) + ' open'; }, 'the chord opened the corner (12 squares)')
      .fok(function (d) { return SK.text(sqr(at(0, 0))) === '' && SK.text(sqr(at(3, 1))) === '3' && SK.text(sqr(at(3, 2))) === '5'; }, 'numbers count the mines around')
      .kv(ID, 'game', function (v) { return v && v.open[at(0, 0)] === 1 && v.flag[at(2, 3)] === 1; })
      // a wrong flag, then a mine
      .fpress(sqr(at(6, 6)), 650)
      .ftap(sqr(at(8, 8)))
      .funtil(panelUp, 'Boom')
      .fsee('#p-title', 'Boom').fsee('#p-text', 'That square hid a mine. Undo that tap to keep playing, or start again.')
      .fok(function (d) { return SK.visible(d.getElementById('p-retry')) && !SK.visible(d.getElementById('p-close')); }, 'Undo that tap, and the sizes')
      .fok(function (d) { return d.querySelector(sqr(at(8, 8))).className === 'boom'; }, 'the mine that went off is marked')
      .fok(function (d) { return d.querySelector(sqr(at(7, 8))).className === 'open' && d.querySelector(sqr(at(4, 0))).className === 'open'; }, 'the other mines are shown')
      .fok(function (d) { return d.querySelector(sqr(at(6, 6))).className === 'open wrong'; }, 'the wrong flag is crossed out')
      .fok(flagged(at(0, 3)), 'right flags stay flags')
      .fok(SK.inMiddle('#board td'), 'every number, flag, mine and cross in the middle of its square')
      .kv(ID, 'game', function (v) { return v && v.over === 'lost' && v.boom === at(8, 8); })
      .ftap(sqr(at(5, 5)))
      .fok(function (d) { return d.querySelector(sqr(at(5, 5))).className === ''; }, 'the field is closed after a loss')
      .ftap('#p-retry')
      .funtil(panelDown, 'Undo that tap closed the panel')
      .fok(function (d) { return d.querySelector(sqr(at(8, 8))).className === '' && d.querySelector(sqr(at(7, 8))).className === '' && opened(d) === 12; }, 'the field is back as it was')
      .fok(flagged(at(6, 6)), 'the wrong flag is a flag again')
      .kv(ID, 'game', function (v) { return v && v.over === '' && v.retries === 1; })
      // lose again; New and Continue come back to Boom; the lost field survives reopening
      .ftap(sqr(at(7, 8)))
      .funtil(panelUp, 'Boom again')
      .ftap('#tools td[data-t=new]')
      .fsee('#p-title', 'New game')
      .fok(function (d) { return SK.visible(d.getElementById('p-close')) && !SK.visible(d.getElementById('p-retry')); }, 'New: Continue, no Undo')
      .ftap('#p-close')
      .fsee('#p-title', 'Boom')
      .fok(function (d) { return SK.visible(d.getElementById('p-retry')); }, 'Continue went back to Boom')
      .kv(ID, 'game', function (v) { return v && v.over === 'lost'; })
      .reopen(ID, loaded)
      .funtil(panelUp, 'reopened: Boom')
      .fsee('#p-title', 'Boom')
      .funtil(function (d) { return d.querySelector(sqr(at(7, 8))).className === 'boom'; }, 'the lost field is shown')
      .ftap('#p-retry')
      .kv(ID, 'game', function (v) { return v && v.over === '' && v.retries === 2; })
      .fpress(sqr(at(6, 6)), 650)
      .funtil(function (d) { return !d.querySelector(sqr(at(6, 6)) + ' svg'); }, 'a long press takes a flag off')
      // the open ground spreads from a blank square: the field is cleared
      .ftap(sqr(at(0, 6)))
      .funtil(panelUp, 'Field cleared!')
      .fsee('#p-title', 'Field cleared!')
      .fsee('#p-text', /^Cleared in \d+:\d\d with 2 undos\. Games with an undo stay off the best-times list\.$/)
      .fok(function (d) { return d.querySelectorAll('#board td.open').length === 71; }, 'every safe square is open')
      .fok(function (d) { return flagged(at(8, 8))(d) && flagged(at(4, 0))(d); }, 'every mine is flagged')
      .fsee('#left', '0 mines')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .kv(ID, 'best', function (v) { return !v || !v.easy; })
      .fok(function (d) { return SK.visible(d.getElementById('p-levels')) && !SK.visible(d.getElementById('p-close')); }, 'only the sizes');
  }, { timeout: 120000 });

  T('A win without undo sets the best time; with one undo it doesn’t', function (t) {
    t.seed(ID, 'game', field(EDGE, { elapsed: 75 })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#time', '1 min').fsee('#left', '10 mines')
      .ftap(sqr(0))
      .funtil(panelUp, 'Field cleared!')
      .fsee('#p-text', /^Cleared in 1:1\d\. A new best time!$/)
      .fsee('#best-easy', /^· best 1:1\d$/)
      .kv(ID, 'best', function (v) { return v && v.easy >= 75 && v.easy < 80; })
      .ftap('#tools td[data-t=new]')
      .fok(function (d) { return SK.text('#p-title') === 'New game' && !SK.visible(d.getElementById('p-close')); }, 'after a win New shows only the sizes')
      // slower: not a best time
      .seed(ID, 'game', field(EDGE, { elapsed: 200 }))
      .reopen(ID, loaded)
      .ftap(sqr(40))
      .funtil(panelUp, 'cleared')
      .fsee('#p-text', /^Cleared in 3:2\d\.$/)
      .kv(ID, 'best', function (v) { return v && v.easy < 80; })
      // faster with one undo: still not on the list
      .seed(ID, 'game', field(EDGE, { elapsed: 5, retries: 1 }))
      .reopen(ID, loaded)
      .ftap(sqr(10))
      .funtil(panelUp, 'cleared')
      .fsee('#p-text', /^Cleared in 0:0\d with 1 undo\. Games with an undo stay off the best-times list\.$/)
      .kv(ID, 'best', function (v) { return v && v.easy >= 75; })
      // faster without: a new best
      .seed(ID, 'game', field(EDGE, { elapsed: 10 }))
      .reopen(ID, loaded)
      .ftap(sqr(20))
      .funtil(panelUp, 'cleared')
      .fsee('#p-text', 'A new best time!')
      .fsee('#best-easy', /^· best 0:1\d$/)
      .kv(ID, 'best', function (v) { return v && v.easy < 20; });
  }, { timeout: 90000 });

  // Medium was 10 × 12 up to version 1.0: a game under way goes on there, and
  // its time is not one for the 12 × 12 board
  T('A game begun on an older, smaller board goes on; its time is no best time', function (t) {
    var g = { level: 'medium', w: 10, h: 12, mines: [], open: [], flag: [], elapsed: 20, over: '', boom: -1, prev: null, retries: 0 };
    for (var i = 0; i < 120; i++) { g.mines.push(i > 98 ? 1 : 0); g.open.push(0); g.flag.push(0); }
    t.seed(ID, 'game', g).seed(ID, 'best', { medium: 300, medium12: 500 })
      .openApp(ID, loaded)
      .fok(function (d) { return d.querySelectorAll('#board tr').length === 12 && d.querySelectorAll('#board td').length === 120; }, 'the board it was begun on')
      .fsee('#left', '21 mines')
      .ftap(sqr(0))
      .funtil(panelUp, 'cleared')
      .fsee('#p-text', /^Cleared in 0:2\d\.$/)
      .fsee('#best-medium', '· best 8:20')
      .kv(ID, 'best', function (v) { return v && v.medium === 300 && v.medium12 === 500; })
      // one not begun yet starts on the new board
      .step('a field with no mines laid', function (done) { g.mines = null; done(); })
      .seed(ID, 'game', g)
      .reopen(ID, loaded)
      .funtil(panelUp, 'the sizes');
  });

  T('The timer runs while playing, stops on a panel, and the field is kept', function (t) {
    var e0 = 0;
    t.seed(ID, 'game', field(WALL, { elapsed: 57, openList: [at(1, 2)] })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#time', '0 min')
      .fsee('#time', '1 min', 6000)
      .kv(ID, 'game', function (v) { return v && v.elapsed >= 60; })
      .seed(ID, 'game', field(WALL, { elapsed: 300, openList: [at(1, 2)], flag: (function () { var f = []; for (var i = 0; i < 81; i++) f.push(i === at(0, 3) ? 1 : 0); return f; })() }))
      .reopen(ID, loaded)
      .fsee('#time', '5 min').fsee('#left', '9 mines')
      .fok(flagged(at(0, 3)), 'the saved flag')
      .do('note the time', function () { e0 = Date.now(); })
      .ftap('#tools td[data-t=new]')
      .wait(8000)
      .ftap('#p-close')
      .fpress(sqr(at(8, 0)), 650)
      .kv(ID, 'game', function (v) {
        // 8 s of the time since then were behind the panel; 2 s for the start
        var wall = (Date.now() - e0) / 1000, most = 300 + wall - 8 + 2;
        return v && v.flag[at(8, 0)] === 1 && v.elapsed >= 300 && v.elapsed <= most ? true : 'elapsed ' + (v && v.elapsed) + ', at most ' + Math.floor(most) + ' (the clock ran behind the panel)';
      })
      .reopen(ID, loaded)
      .fok(function (d) { return flagged(at(8, 0))(d) && flagged(at(0, 3))(d) && opened(d) === 1; }, 'the field after reopening')
      .fsee('#time', '5 min')
      // one mine left is said so
      .seed(ID, 'game', field(WALL, { flag: (function () { var f = []; for (var i = 0; i < 81; i++) f.push(i < 9 ? 1 : 0); return f; })() }))
      .reopen(ID, loaded)
      .fsee('#left', /^1 mine$/)
      // a broken save asks for a size
      .seed(ID, 'game', { level: 'easy', w: 9, h: 8, open: [], flag: [] })
      .reopen(ID, loaded)
      .funtil(panelUp, 'the size panel')
      .fsee('#p-title', 'Minesweeper');
  }, { timeout: 90000 });

  SK.coverageTest(SUITE, ID);
})();

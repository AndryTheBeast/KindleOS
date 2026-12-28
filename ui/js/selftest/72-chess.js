/* Store app: Chess (store/apps/com.andrythebeast.chess). The rules and the
 * engine are the kernel's (POST /api/chess/play): every colour and level,
 * selecting and moving, the engine's replies, the move list, hints, undo,
 * promotion (and its Cancel), check, both checkmates, the draws, the saved
 * game, and a broken save.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.chess', SUITE = 'Store app: Chess';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#board td[data-v]', name: 'a square of the board' },
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-side td[data-s]', name: function (el) { return 'play as ' + el.getAttribute('data-s'); } },
    { sel: '#p-levels [data-l]', name: function (el) { return 'level ' + el.getAttribute('data-l'); } },
    { sel: '#p-close', name: 'panel: Continue / See the board' },
    { sel: '#promo-pick td[data-p]', name: function (el) { return 'promote to ' + el.getAttribute('data-p'); } },
    { sel: '#promo-cancel', name: 'promotion: Cancel' },
    { sel: '#list-close', name: 'moves: Back to the board' }
  ]);

  // a square's cell on screen (the board is turned round when you play black)
  function sq(name) { return (8 - +name.charAt(1)) * 8 + 'abcdefgh'.indexOf(name.charAt(0)); }
  function cell(name, black) { var i = sq(name); return '#board td[data-v="' + (black ? 63 - i : i) + '"]'; }
  function has(sel, what) { return function (d) { var el = d.querySelector(sel); return !!(el && el.querySelector(what)); }; }
  function shown(id) { return function (d) { return d.getElementById(id).style.display === 'block'; }; }
  function hidden(id) { return function (d) { return d.getElementById(id).style.display === 'none'; }; }
  function status(want) { return function () { return SK.text('#status') === want; }; }
  function moves(n) { return function (v) { return v && v.moves && v.moves.length === n ? true : 'moves: ' + JSON.stringify(v && v.moves); }; }
  function off(id) { return function (d) { return d.getElementById(id).className === 'off'; }; }
  function on(id) { return function (d) { return d.getElementById(id).className === ''; }; }
  function game(mv, extra) {
    var g = { moves: mv, level: 1, you: 'w', shown: -1 };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) g[k] = extra[k];
    return g;
  }
  // the move list's rows: "1.|e4|e5"
  function rows(d) {
    var out = [], trs = d.querySelectorAll('#list-body tr');
    for (var i = 0; i < trs.length; i++) {
      var tds = trs[i].getElementsByTagName('td'), a = [];
      for (var j = 0; j < tds.length; j++) a.push(SK.norm(tds[j].textContent));
      out.push(a.join('|'));
    }
    return out;
  }
  function loaded(d) { return SK.visible(d.getElementById('panel')) || SK.text('#status').length > 0; }
  // the piece on a square: its letter as in FEN, from how it is drawn
  function piece(d, name, black) {
    var td = d.querySelector(cell(name, black)), svg = td && td.querySelector('svg.pc');
    if (!svg) return '.';
    return svg.querySelector('g').getAttribute('fill') === '#fff' ? 'W' : 'B';
  }

  // The letters and digits in the corners of the edge squares stand inside whatever frame their square has
  // (the "b" of a selected b1 ran into its frame, black on black: 27 Dec 2026). must: there is such a square.
  function letters(must) {
    return function (d) {
      var cos = d.querySelectorAll('#board .co'), w = d.defaultView, n = 0;
      for (var i = 0; i < cos.length; i++) {
        var fr = cos[i].parentNode.querySelectorAll('.sel, .last, .hint'), c = cos[i].getBoundingClientRect();
        for (var j = 0; j < fr.length; j++) {
          var f = fr[j].getBoundingClientRect(), b = parseFloat(w.getComputedStyle(fr[j]).borderTopWidth) || 0;
          n++;
          if (c.left < f.left + b - 0.5 || c.top < f.top + b - 0.5 || c.right > f.right - b + 0.5 || c.bottom > f.bottom - b + 0.5) {
            return 'the “' + cos[i].textContent + '” stands on the frame of its square (' + fr[j].className + ', ' + b + ' px): ' +
              [Math.round(c.left - f.left), Math.round(c.top - f.top), Math.round(f.right - c.right), Math.round(f.bottom - c.bottom)].join(', ') + ' from its edges';
          }
        }
      }
      return n >= (must || 0) || 'only ' + n + ' framed squares with a letter, ' + must + ' expected';
    };
  }

  T('A first start asks for a colour and an opponent; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'side', null)
      .openApp(ID, loaded)
      .funtil(shown('panel'), 'the setup panel')
      .fsee('#p-title', 'Chess').fsee('#p-text', 'Choose your colour and opponent.')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Continue without a game')
      .fok(function (d) { return d.querySelector('#p-side td.on').getAttribute('data-s') === 'w'; }, 'White is picked')
      .fok(function (d) { return d.querySelectorAll('#board td').length === 64; }, 'an 8×8 board')
      .fok(SK.squares('#board td'), 'every square as wide as it is tall, no gap between the rows')
      .shellBar(ID, 'Chess');
  });

  T('White against Beginner: select, targets, move, the reply, the move list, a hint, undo', function (t) {
    var hintTo = null;
    t.seed(ID, 'game', null).seed(ID, 'side', null)
      .openApp(ID, loaded)
      .ftap('#p-side td[data-s=b]').ftap('#p-side td[data-s=w]')
      .kv(ID, 'side', function (v) { return v === 'w'; })
      .ftap('#p-levels [data-l="1"]')
      .funtil(hidden('panel'), 'the panel closed')
      .until(function () { return SK.titled('Chess', 'Beginner'); }, 'the title is Chess · Beginner')
      .until(status('Your move'), 'your move')
      .fsee('#lvl', 'Beginner').fsee('#side', 'You: white').fsee('#moves', 'No moves yet')
      .fok(off('t-undo'), 'Undo is off').fok(on('t-hint'), 'Hint is on')
      .fok(function (d) { return piece(d, 'e1') === 'W' && piece(d, 'e8') === 'B' && piece(d, 'e4') === '.'; }, 'the start position, white below')
      .fok(function (d) { return SK.text(cell('a1')) === '1a' || (SK.text(cell('a1')).indexOf('a') >= 0 && SK.text(cell('a1')).indexOf('1') >= 0); }, 'a1 is labelled')
      .kv(ID, 'game', function (v) { return v && v.level === 1 && v.you === 'w' && v.moves.length === 0; })
      // tapping things that aren't yours does nothing
      .ftap(cell('e7')).fok(function (d) { return !d.querySelector('#board .sel'); }, 'a black piece can’t be picked')
      .ftap(cell('e4')).fok(function (d) { return !d.querySelector('#board .sel'); }, 'an empty square can’t be picked')
      // select, deselect, select another, move
      .ftap(cell('e2'))
      .fok(has(cell('e2'), '.sel'), 'e2 is selected')
      .fok(function (d) { return d.querySelector(cell('e3') + ' .dot') && d.querySelector(cell('e4') + ' .dot') && d.querySelectorAll('#board .dot').length === 2; }, 'its two moves are dotted')
      .ftap(cell('e2')).fok(function (d) { return !d.querySelector('#board .sel') && !d.querySelector('#board .dot'); }, 'a second tap deselects')
      .ftap(cell('g1')).fok(function (d) { return d.querySelectorAll('#board .dot').length === 2; }, 'the knight has two moves')
      .fok(letters(1), 'the g of the selected g1 stands inside its frame')
      .ftap(cell('e2')).fok(has(cell('e2'), '.sel'), 'tapping another own piece selects it')
      .ftap(cell('e5')).fok(function (d) { return !d.querySelector('#board .sel') && !d.querySelector('#board .dot'); }, 'a square it can’t reach drops the selection')
      .ftap(cell('e2')).ftap(cell('e4'))
      .kv(ID, 'game', function (v) { return v && v.moves[0] === 'e2e4' && v.moves.length === 2 ? true : JSON.stringify(v && v.moves); })
      .until(status('Your move'), 'Beginner replied, your move again')
      .fok(function (d) { return piece(d, 'e4') === 'W' && piece(d, 'e2') === '.'; }, 'the pawn is on e4')
      .fsee('#moves', /^1\. e4 \S+$/)
      .fok(function (d) { return d.querySelectorAll('#board .last').length === 2; }, 'the last move is marked')
      .fok(on('t-undo'), 'Undo is on')
      .ftap('#tools td[data-t=list]')
      .funtil(shown('list'), 'the move list')
      .fok(function (d) { var r = rows(d); return r.length === 1 && /^1\.\|e4\|\S+$/.test(r[0]) ? true : r.join(' / '); }, 'the list: 1. e4 and the reply')
      .ftap('#list-close').funtil(hidden('list'), 'the list closed')
      .ftap('#tools td[data-t=hint]')
      .toast('Looking for a good move…')
      .toast(/^Try \S+/, 9000)
      .funtil(function (d) { return d.querySelectorAll('#board .hint').length === 2 && d.querySelectorAll('#board .sel').length === 1; }, 'the hint’s squares are marked and its piece selected')
      .fok(letters(0), 'no corner letter stands on a frame of the hint')
      .fdo('find the hint’s target', function (d) {
        var hs = d.querySelectorAll('#board .hint');
        for (var i = 0; i < hs.length; i++) if (!hs[i].parentNode.querySelector('.sel')) hintTo = hs[i].parentNode;
        return !!hintTo;
      })
      .ftap(function () { return hintTo; }, 'play the hint')
      .kv(ID, 'game', moves(4))
      .until(status('Your move'), 'your move after the reply', 12000)
      .fok(function (d) { return !d.querySelector('#board .hint'); }, 'the hint marks are gone')
      .fsee('#moves', /^1\. e4 \S+ 2\. \S+ \S+$/)
      .ftap('#tools td[data-t=undo]')
      .kv(ID, 'game', function (v) { return v && v.moves.length === 2 && v.undos === 1; })
      .until(status('Your move'), 'your move after Undo')
      .ftap('#tools td[data-t=undo]')
      .kv(ID, 'game', function (v) { return v && v.moves.length === 0 && v.undos === 2; })
      .fsee('#moves', 'No moves yet')
      .fok(off('t-undo'), 'nothing left to undo')
      .ftap('#tools td[data-t=list]')
      .fok(function (d) { return rows(d).length === 0 && SK.text('#list-body') === 'No moves yet.'; }, 'the list says No moves yet.')
      .ftap('#list-close');
  }, { timeout: 120000 });

  // a long game the engine played against itself
  var LONG = ('b1c3 b8c6 g1f3 g8f6 e2e4 d7d5 e4e5 f6e4 f1b5 c8f5 f3d4 d8d7 c3e4 f5e4 e1g1 a7a6 b5c6 b7c6 d2d3 e4g6 c1e3 c6c5 d4b3 d7f5 f2f4 d5d4 g2g4 f5c8 e3d4 c5d4' +
    ' f4f5 g6f5 g4f5 c8d7 e5e6 f7e6 d1h5 e8d8 h5f3 d7d5 f5e6 d5f3 f1f3 a8b8 a1b1 b8b4 a2a3 b4b6 b3d4 c7c5 d4b3 b6e6 b1f1 e6g6 g1h1 d8e8 b3c5 g6c6 d3d4 e7e5').split(' ');
  function drag(d, el, from, to) {
    var w = d.defaultView, x = el.getBoundingClientRect().left + 40;
    function fire(type, y) { var e = d.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, w, 1, x, y, x, y, false, false, false, false, 0, null); el.dispatchEvent(e); }
    fire('mousedown', from);
    for (var i = 1; i <= 6; i++) fire('mousemove', from + (to - from) * i / 6);
    fire('mouseup', to);
  }
  // is row n of the list whole on the screen? (or how far off it is)
  function rowSeen(d, n) {
    var tr = d.querySelectorAll('#list-body tr'), r = tr[n < 0 ? tr.length + n : n].getBoundingClientRect(), b = d.getElementById('list-body').getBoundingClientRect();
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 || 'row ' + n + ' from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ', the list from ' + Math.round(b.top) + ' to ' + Math.round(b.bottom);
  }
  T('A long game: the list of moves scrolls to its first and its last, by finger and page by page', function (t) {
    function pull(what, up, times) {
      t.fdo(what, function (d) {
        var el = d.getElementById('list-body'), b = el.getBoundingClientRect();
        for (var i = 0; i < times; i++) drag(d, el, up ? b.top + 20 : b.bottom - 20, up ? b.bottom - 20 : b.top + 20);
      });
    }
    ST.kit.save(t, [], ['scrollMode']);
    ST.kit.set(t, { scrollMode: 'finger' });
    t.seed(ID, 'game', game(LONG, { shown: LONG.length })).openApp(ID, loaded)
      .funtil(function () { return SK.text('#moves').indexOf('30.') >= 0; }, 'the whole game')
      .ftap('#tools td[data-t=list]')
      .fok(function (d) { return rows(d).length === 30 || rows(d).length; }, 'a row for each two moves')
      .fok(function (d) { return rowSeen(d, -1); }, 'the newest move is in sight')
      .fok(function (d) {
        var h = d.defaultView.innerHeight, r = d.getElementById('list-close').getBoundingClientRect(), s = d.getElementById('list-close').parentNode.getBoundingClientRect();
        return r.bottom < h && Math.abs(s.top - (h - s.bottom)) <= 2 || 'the button ends at ' + r.bottom + ' of ' + h + ', the box stands ' + s.top + ' from the top and ' + (h - s.bottom) + ' from the foot';
      }, 'the way back is on the screen, the box as far from the top as from the foot')
      .fok(function (d) { var b = d.querySelector('#list-body .kos-bar'); return b && b.offsetHeight > 20 && b.getBoundingClientRect().top - b.parentNode.getBoundingClientRect().top > 20 || 'no bar' + (b ? ': ' + b.offsetHeight + ' px long, ' + Math.round(b.getBoundingClientRect().top - b.parentNode.getBoundingClientRect().top) + ' px down' : ''); }, 'a bar says how far down it is');
    pull('the finger pulls it down to the beginning', true, 6);
    t.fok(function (d) { return rowSeen(d, 0); }, 'the first move')
      .ftap('#list-close').fok(hidden('list'), 'closed');
    ST.kit.set(t, { scrollMode: 'pages' });
    t.ftap('#tools td[data-t=list]').fok(function (d) { return rowSeen(d, -1); }, 'at the end again');
    pull('one swipe back', true, 1);
    t.fok(function (d) { var b = d.getElementById('list-body'), s = b.scrollTop; return s < b.scrollHeight - b.clientHeight - b.clientHeight / 2 && s >= b.scrollHeight - 2 * b.clientHeight - 60 || 'at ' + s + ' of ' + b.scrollHeight; }, 'a page back');
    pull('to the beginning', true, 5);
    t.fok(function (d) { return rowSeen(d, 0); }, 'the first move, page by page');
    pull('to the end', false, 5);
    t.fok(function (d) { return rowSeen(d, -1); }, 'and the last')
      .ftap('#list-close');
    ST.kit.restore(t);
  }, { timeout: 60000 });

  T('Black against Casual: the engine opens, the board is turned round', function (t) {
    t.seed(ID, 'game', game([], { level: 1 }))
      .openApp(ID, loaded)
      .until(status('Your move'), 'the saved game')
      .ftap('#tools td[data-t=new]')
      .funtil(shown('panel'), 'New opens the panel')
      .fsee('#p-title', 'New game')
      .fok(function (d) { return !SK.visible(d.getElementById('p-text')); }, 'no warning: there is nothing to lose yet')
      .fok(function (d) { return SK.visible(d.getElementById('p-close')); }, 'with Continue')
      .ftap('#p-side td[data-s=b]')
      .ftap('#p-levels [data-l="2"]')
      .until(function () { return SK.titled('Chess', 'Casual'); }, 'the title is Chess · Casual')
      .kv(ID, 'game', function (v) { return v && v.you === 'b' && v.level === 2 && v.moves.length === 1 ? true : JSON.stringify(v); }, 12000)
      .until(status('Your move'), 'your move as black', 10000)
      .fsee('#side', 'You: black').fsee('#lvl', 'Casual')
      .fok(function (d) { return piece(d, 'e8', true) === 'B' && SK.text('#board td[data-v="63"]').indexOf('a') >= 0; }, 'black is below: a8 at the bottom right')
      .fok(function (d) { return piece(d, 'h1', true) === 'W' && piece(d, 'a1', true) === 'W' && piece(d, 'a8', true) === 'B' ? true : 'top left ' + piece(d, 'h1', true) + ', ' + SK.text(cell('h1', true)); }, 'h1 is at the top left')
      .fok(off('t-undo'), 'the engine’s first move can’t be undone')
      .ftap(cell('e7', true))
      .fok(function (d) { return d.querySelector(cell('e5', true) + ' .dot') && d.querySelector(cell('e6', true) + ' .dot') ? true : 'selected ' + d.querySelectorAll('#board .sel').length + ', dots ' + d.querySelectorAll('#board .dot').length + ', status ' + SK.text('#status') + ', e7 cell ' + d.querySelector(cell('e7', true)).innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, 'SVG'); }, 'e7’s moves are dotted (turned round)')
      .ftap(cell('e5', true))
      .kv(ID, 'game', function (v) { return v && v.moves.length === 3 && v.moves[1] === 'e7e5'; }, 12000)
      .until(status('Your move'), 'your move again', 10000)
      .fok(on('t-undo'), 'Undo is on')
      .ftap('#tools td[data-t=undo]')
      .kv(ID, 'game', moves(1))
      .until(status('Your move'), 'back to your first move')
      .kv(ID, 'side', function (v) { return v === 'b'; });
  }, { timeout: 120000 });

  T('Random colour against Club, White against Strong: both engines answer', function (t) {
    var black = false, asks = [];
    // every request the app sends, with what the screen said at that moment
    function spy(d, w) {
      asks = [];
      var real = w.KOS.chess;
      w.KOS.chess = function (req, cb) {
        asks.push({ think: !!req.think, level: req.level, status: SK.text('#status'),
          hint: d.getElementById('t-hint').className, undo: d.getElementById('t-undo').className });
        return real(req, cb);
      };
    }
    function asked(level) {
      return function () {
        for (var i = 0; i < asks.length; i++) {
          var a = asks[i];
          if (a.think && a.level === level && a.status === 'Thinking…' && a.hint === 'off' && a.undo === 'off') return true;
        }
        return false;
      };
    }
    t.seed(ID, 'game', game([], { level: 1 })).seed(ID, 'side', 'w')
      .openApp(ID, loaded)
      .until(status('Your move'), 'your move')
      .ftap('#tools td[data-t=new]')
      .ftap('#p-close')
      .funtil(hidden('panel'), 'Continue closed the panel')
      .kv(ID, 'game', function (v) { return v && v.level === 1; })
      .ftap('#tools td[data-t=new]')
      .ftap('#p-side td[data-s=r]')
      .kv(ID, 'side', function (v) { return v === 'r'; })
      .ftap('#p-levels [data-l="3"]')
      .until(function () { return SK.titled('Chess', 'Club'); }, 'the title is Chess · Club')
      .until(status('Your move'), 'your move (Club moved first if you’re black)', 12000)
      .fdo('which side', function () { black = SK.text('#side') === 'You: black'; })
      .kv(ID, 'game', function (v) { return v && v.you === (black ? 'b' : 'w') && v.moves.length === (black ? 1 : 0); })
      .fdo('watch what the app asks the kernel', spy)
      .fdo('play a pawn two squares', function (d) {
        var a = d.querySelector(black ? cell('e7', true) : cell('e2')), b = d.querySelector(black ? cell('e5', true) : cell('e4'));
        a.click(); b.click();
      })
      .until(asked(3), 'the app asked Club to think (and said “Thinking…”)', 15000)
      .until(status('Your move'), 'Club answered', 15000)
      .kv(ID, 'game', function (v) { return v && v.moves.length === (black ? 3 : 2); })
      .ftap('#tools td[data-t=new]')
      .fsee('#p-text', 'Your current game will be lost.')
      .ftap('#p-side td[data-s=w]')
      .ftap('#p-levels [data-l="4"]')
      .until(function () { return SK.titled('Chess', 'Strong'); }, 'the title is Chess · Strong')
      .until(status('Your move'), 'your move')
      .fdo('watch what the app asks the kernel', spy)
      .ftap(cell('d2')).ftap(cell('d4'))
      .until(asked(4), 'the app asked Strong to think (and said “Thinking…”, Hint and Undo off)', 15000)
      .until(status('Your move'), 'Strong answered', 20000)
      .kv(ID, 'game', function (v) { return v && v.level === 4 && v.moves.length === 2 && v.moves[0] === 'd2d4'; });
  }, { timeout: 120000 });

  // a8 and b8 are free for the pawn on b7: four promotions, each one undone
  var PROMO = ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6'];
  T('Promotion: the piece picker, Cancel, and every piece', function (t) {
    t.seed(ID, 'game', game(PROMO))
      .openApp(ID, loaded)
      .until(status('Your move'), 'your move')
      .ftap(cell('b7'))
      .fok(function (d) { return d.querySelector(cell('b8') + ' .dot') && d.querySelector(cell('a8') + ' .ring') ? true : 'b7: ' + d.querySelector(cell('b7')).innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, 'SVG') + ' b8: ' + d.querySelector(cell('b8')).innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, 'SVG') + ' status ' + SK.text('#status'); }, 'b8 (empty) and a8 (a capture) are targets')
      .ftap(cell('b8'))
      .funtil(shown('promo'), 'the promotion picker')
      .fok(function (d) { var p = d.querySelectorAll('#promo-pick td svg'); return p.length === 4; }, 'four pieces to pick')
      .ftap('#promo-cancel')
      .funtil(hidden('promo'), 'Cancel closed it')
      .fok(function (d) { return !d.querySelector('#board .sel') && piece(d, 'b7') === 'W'; }, 'nothing moved, nothing selected')
      .kv(ID, 'game', moves(8));
    var picks = [['a8', 'n', '=N'], ['b8', 'b', '=B'], ['a8', 'r', '=R'], ['b8', 'q', '=Q']];
    KOS.util.each(picks, function (p, i) {
      t.ftap(cell('b7')).ftap(cell(p[0]))
        .funtil(shown('promo'), 'the picker')
        .ftap('#promo-pick td[data-p=' + p[1] + ']')
        .kv(ID, 'game', function (v) { return v && v.moves[8] === 'b7' + p[0] + p[1] ? true : JSON.stringify(v && v.moves); })
        .until(function () { return SK.text('#status') === 'Your move' || /Draw|win|lose/.test(SK.text('#status')); }, 'the engine answered')
        .fsee('#moves', p[2])
        .ftap('#tools td[data-t=undo]')
        .kv(ID, 'game', moves(8))
        .until(status('Your move'), 'undone');
    });
  }, { timeout: 120000 });

  T('Check, checkmate either way, and Undo after losing', function (t) {
    t.seed(ID, 'game', game(['e2e4', 'f7f6', 'd1h5'], { you: 'b' }))
      .openApp(ID, loaded)
      .until(status('Check: your move'), 'Check: your move')
      .fok(has(cell('e8', true), '.chk'), 'the king in check is marked')
      .fok(function (d) { var g = d.querySelector(cell('e8', true) + ' svg.pc g'); return g.getAttribute('stroke') === '#fff'; }, 'its outline turns white on the black mark')
      // Scholar's mate: you win
      .seed(ID, 'game', game(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Checkmate. You win!').fsee('#p-text', 'Well played against Beginner.')
      .fsee('#p-close', 'See the board')
      .ftap('#p-close')
      .fsee('#status', 'You win')
      .fok(off('t-hint'), 'no hint after the game')
      .kv(ID, 'game', function (v) { return v && v.shown === 7; })
      .reopen(ID, loaded)
      .until(status('You win'), 'still won after reopening')
      .fok(hidden('panel'), 'the panel isn’t shown twice')
      // Fool's mate: you lose
      .seed(ID, 'game', game(['f2f3', 'e7e5', 'g2g4', 'd8h4']))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', /^Checkmate$/).fsee('#p-text', 'Beginner won this one. Undo to try another way, or start again.')
      .ftap('#p-close')
      .fsee('#status', 'You lose')
      .fok(has(cell('e1'), '.chk'), 'the mated king is marked')
      .ftap(cell('e2')).fok(function (d) { return !d.querySelector('#board .sel'); }, 'nothing can be picked after the game')
      .ftap('#tools td[data-t=undo]')
      .kv(ID, 'game', function (v) { return v && v.moves.join(' ') === 'f2f3 e7e5' && v.undos === 1 && v.shown === -1; })
      .until(status('Your move'), 'your move again after Undo')
      .ftap('#tools td[data-t=new]')
      .fsee('#p-text', 'Your current game will be lost.')
      .ftap('#p-close');
  }, { timeout: 120000 });

  T('Draws: stalemate, repetition, the 50-move rule and bare kings', function (t) {
    var LOYD = ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6', 'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6'];
    function startFrom(fen) {
      return function (d, w) {
        var real = w.KOS.chess.real || w.KOS.chess;
        w.KOS.chess = function (req, cb) { req.start = fen; return real(req, cb); };
        w.KOS.chess.real = real;
      };
    }
    t.seed(ID, 'game', game(LOYD))
      .openApp(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Stalemate').fsee('#p-text', 'The game is a draw after 10 moves.')
      .ftap('#p-close').fsee('#status', 'Draw')
      .seed(ID, 'game', game(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Draw by repetition').fsee('#p-text', 'after 4 moves')
      // positions a game from the start would take long to reach: the app's
      // requests start from them (the kernel still decides)
      .seed(ID, 'game', game([]))
      .reopen(ID, loaded)
      .fdo('start from a position with 100 quiet half-moves', startFrom('8/8/8/8/8/8/R7/K6k w - - 100 80'))
      .ftap('#tools td[data-t=new]').ftap('#p-side td[data-s=w]').ftap('#p-levels [data-l="1"]')
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Draw by the 50-move rule')
      .ftap('#p-close')
      .fdo('start from bare kings', startFrom('8/8/8/4k3/8/8/8/4K3 w - - 0 1'))
      .ftap('#tools td[data-t=new]').ftap('#p-levels [data-l="1"]')
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Draw: no one can mate').fsee('#p-text', 'The game is a draw after 0 moves.')
      .ftap('#p-close')
      .fok(function (d) { return piece(d, 'e1') === 'W' && piece(d, 'e5') === 'B' && d.querySelectorAll('#board svg.pc').length === 2 ? true : 'e1 ' + piece(d, 'e1') + ' e5 ' + piece(d, 'e5') + ' pieces ' + d.querySelectorAll('#board svg.pc').length + ' side ' + SK.text('#side') + ' at ' + (function () { var a = [], tds = d.querySelectorAll('#board td'); for (var i = 0; i < tds.length; i++) if (tds[i].querySelector('svg.pc')) a.push(i); return a.join(','); })() + ' title ' + SK.text('#p-title') + ' status ' + SK.text('#status'); }, 'the two kings are drawn');
  }, { timeout: 120000 });

  T('The corner letters stand inside every frame: of the last move, of a selected square', function (t) {
    t.seed(ID, 'side', 'w').seed(ID, 'game', game(['e2e4', 'e7e5', 'g1f3', 'a7a6']))
      .openApp(ID, loaded)
      .until(status('Your move'), 'your move')
      .fok(function (d) { return has(cell('a7'), '.last')(d) && has(cell('a6'), '.last')(d) && SK.text(cell('a7')) === '7' && SK.text(cell('a6')) === '6'; }, 'the last move is marked on a7 and a6, squares with a digit')
      .fok(letters(2), 'the 7 and the 6 stand inside the dashed frames')
      .ftap(cell('a2')).fok(has(cell('a2'), '.sel'), 'a2 is selected')
      .fok(letters(3), 'the 2 stands inside the frame of the selected a2')
      .ftap(cell('h1')).fok(has(cell('h1'), '.sel'), 'h1 is selected')
      .fok(letters(3), 'the h stands inside the frame of the selected h1')
      .ftap(cell('h1')).fok(function (d) { return !d.querySelector('#board .sel'); }, 'and put down again');
  });

  T('The game is kept after closing; a broken save asks for a new game', function (t) {
    var line = '';
    t.seed(ID, 'game', game([])).seed(ID, 'side', 'w')
      .openApp(ID, loaded)
      .until(status('Your move'), 'your move')
      .ftap(cell('g1')).ftap(cell('f3'))
      .until(function () { return SK.text('#status') === 'Your move' && /^1\. Nf3 \S+$/.test(SK.text('#moves')); }, 'Beginner answered')
      .fdo('remember the moves', function () { line = SK.text('#moves'); })
      .kv(ID, 'game', moves(2))
      .reopen(ID, loaded)
      .until(function () { return SK.text('#moves') === line && SK.text('#status') === 'Your move'; }, 'the same game after reopening')
      .until(function () { return SK.titled('Chess', 'Beginner'); }, 'its level in the title')
      .fok(function (d) { return piece(d, 'f3') === 'W' && piece(d, 'g1') === '.'; }, 'the knight is on f3')
      .seed(ID, 'game', { moves: 'e2e4', level: 9, you: 'x' })
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'a broken save: the setup panel')
      .fsee('#p-text', 'Choose your colour and opponent.')
      // a save the kernel refuses (an illegal move): the error is shown, and New still works
      .seed(ID, 'game', game(['e2e5']))
      .reopen(ID, function (d) { return d.readyState === 'complete'; })
      .toast("move 1 (e2e5) isn't legal")
      .ftap('#tools td[data-t=new]')
      .funtil(shown('panel'), 'New opens the panel')
      .ftap('#p-levels [data-l="1"]')
      .until(status('Your move'), 'a fresh game');
  }, { timeout: 120000 });

  // (New and a level can be tapped while the engine thinks: its answer came
  // after the new game's board and was drawn over it, with the old game's
  // moves, and kept. Found by looking for the class of the Companion's late
  // look, 27 Dec 2026.)
  T('A new game begun while the engine still thinks: its late answer is not put on the new board, the new game is what is kept, and it goes on', function (t) {
    var held = null, real = null;
    t.seed(ID, 'game', null).seed(ID, 'side', null)
      .openApp(ID, loaded)
      .ftap('#p-side td[data-s=w]').ftap('#p-levels [data-l="1"]')
      .funtil(hidden('panel'), 'the panel closed')
      .until(status('Your move'), 'your move')
      .fok(function (d) {
        var w = d.defaultView;
        real = w.KOS.chess;
        w.KOS.chess = function (body, cb) {
          if (!body.think || held) return real.apply(w.KOS, arguments);
          return real.call(w.KOS, body, function (err, res) { held = function () { cb(err, res); }; });
        };
        return true;
      }, 'the engine\u2019s next answer is kept back on its way')
      .ftap(cell('e2')).ftap(cell('e4'))
      .until(function () { return !!held || 'it still thinks'; }, 'the engine has answered e4, and its answer has not arrived', 20000)
      .fok(function (d) { return piece(d, 'e4') === 'W' && piece(d, 'e2') === '.'; }, 'the pawn stands on e4')
      // another game meanwhile
      .ftap('#tools td[data-t=new]').funtil(shown('panel'), 'the panel for a new game')
      .ftap('#p-levels [data-l="2"]')
      .funtil(hidden('panel'), 'the panel closed')
      .until(function () { return SK.titled('Chess', 'Casual'); }, 'the title is Chess \u00B7 Casual')
      .funtil(function (d) { return piece(d, 'e2') === 'W' && piece(d, 'e4') === '.' || 'e2 ' + piece(d, 'e2') + ', e4 ' + piece(d, 'e4'); }, 'the new board: every piece at home')
      .kv(ID, 'game', function (v) { return v && v.level === 2 && v.moves.length === 0 || JSON.stringify(v); })
      // the old game's answer arrives now
      .fok(function (d) { d.defaultView.KOS.chess = real; held(); return true; }, 'the old game\u2019s answer arrives')
      .wait(600)
      .fok(function (d) { return piece(d, 'e2') === 'W' && piece(d, 'e4') === '.' && piece(d, 'e7') === 'B' && piece(d, 'e5') === '.' || 'e2 ' + piece(d, 'e2') + ', e4 ' + piece(d, 'e4') + ', e7 ' + piece(d, 'e7') + ', e5 ' + piece(d, 'e5'); }, 'the board is still the new game\u2019s')
      .kv(ID, 'game', function (v) { return v && v.level === 2 && v.moves.length === 0 || 'kept: ' + JSON.stringify(v); })
      .until(status('Your move'), 'and it is your move, not \u201cthinking\u201d')
      .fsee('#lvl', 'Casual').fsee('#moves', 'No moves yet')
      .fok(on('t-hint'), 'Hint is on again')
      // and the new game goes on
      .ftap(cell('d2')).ftap(cell('d4'))
      .until(function () { return SK.text('#status') === 'Your move' && SK.text('#moves') !== 'No moves yet' || SK.text('#status') + ': ' + SK.text('#moves'); }, 'a move in the new game, and its reply', 30000)
      .kv(ID, 'game', function (v) { return v && v.level === 2 && v.moves.length === 2 && v.moves[0] === 'd2d4' || 'kept: ' + JSON.stringify(v); });
    return t;
  }, { timeout: 120000 });

  T('A move made right after Undo, before the board of the undo has come: that older board is not drawn over the move, and the engine replies', function (t) {
    var held = null, real = null;
    t.seed(ID, 'game', game(['e2e4', 'e7e5'])).seed(ID, 'side', 'w')
      .openApp(ID, loaded)
      .until(status('Your move'), 'your move')
      .fok(function (d) { return piece(d, 'e4') === 'W' && piece(d, 'e5') === 'B'; }, 'the kept game: e4, e5')
      .fok(function (d) {
        var w = d.defaultView;
        real = w.KOS.chess;
        w.KOS.chess = function (body, cb) {
          if (body.think || held) return real.apply(w.KOS, arguments);
          return real.call(w.KOS, body, function (err, res) { held = function () { cb(err, res); }; });
        };
        return true;
      }, 'the next board is kept back on its way')
      .ftap('#tools td[data-t=undo]')
      .until(function () { return !!held || 'not asked'; }, 'the board of the undo has been answered, and has not arrived', 10000)
      .ftap(cell('d2')).ftap(cell('d4'))
      .until(function () { return SK.text('#status') === 'Your move' && /d4/.test(SK.text('#moves')) || SK.text('#status') + ': ' + SK.text('#moves'); }, 'the move, and the engine\u2019s reply', 30000)
      .fok(function (d) { d.defaultView.KOS.chess = real; held(); return true; }, 'the older board arrives now')
      .wait(600)
      .fok(function (d) { return piece(d, 'd4') === 'W' && piece(d, 'd2') === '.' || 'd2 ' + piece(d, 'd2') + ', d4 ' + piece(d, 'd4'); }, 'the pawn still stands on d4')
      .until(status('Your move'), 'your move')
      .kv(ID, 'game', function (v) { return v && v.moves.length === 2 && v.moves[0] === 'd2d4' || 'kept: ' + JSON.stringify(v); })
      // and it goes on
      .ftap(cell('g1')).ftap(cell('f3'))
      .until(function () { return SK.text('#status') === 'Your move' && /Nf3/.test(SK.text('#moves')) || SK.text('#status') + ': ' + SK.text('#moves'); }, 'the next move and its reply', 30000)
      .kv(ID, 'game', function (v) { return v && v.moves.length === 4 || 'kept: ' + JSON.stringify(v); });
    return t;
  }, { timeout: 120000 });

  T('With a Companion: it is the first opponent and plays at the strength of its age, a hint is its whisper, it has a word at the end and keeps the score once; asleep it says so; without one, four levels', function (t) {
    var P = ST.pet;
    function pet(d) { return d.getElementById('p-pet'); }
    function row(want) { return function (d) { return SK.visible(pet(d)) && SK.text('#p-pet') === want || SK.text('#p-pet'); }; }
    function score(want) {
      return function (d) {
        var g = null;
        for (var i = 0; i < (d.store || []).length; i++) if (d.store[i].id === 'chess') g = d.store[i];
        return JSON.stringify([g && g.played || 0, g && g.won || 0, g && g.lost || 0]) === JSON.stringify(want) || JSON.stringify(g);
      };
    }
    P.given(t, { kind: 'fox', name: 'Pip', out: true, days: 1, at: '10:00' });
    t.seed(ID, 'game', null).seed(ID, 'side', 'w')
      .openApp(ID, loaded)
      .funtil(row('Pip \u00B7 still learning the moves'), 'Pip is among the opponents, with how a baby plays', 6000)
      .fok(function (d) { return d.querySelector('#p-levels [data-l]') === pet(d) && d.querySelectorAll('#p-levels [data-l]').length === 5; }, 'the first of five')
      .fok(function (d) { var s = d.querySelector('#panel .sheet'), r = s.getBoundingClientRect(); return r.bottom <= d.documentElement.clientHeight + 1 || 'the sheet ends at ' + r.bottom; }, 'the sheet is whole on the screen')
      .ftap('#p-pet')
      .funtil(hidden('panel'), 'the game began')
      .fsee('#lvl', 'Pip')
      .kv(ID, 'game', function (v) { return v && v.pet === 'Pip' && v.level === 1 && v.you === 'w' || JSON.stringify(v); })
      .until(status('Your move'), 'your move')
      .ftap('#tools td[data-t=hint]')
      .toast(/^Pip whispers: try [A-Za-z]/, 15000)
      // Scholar's mate against it: its word, and the score
      .seed(ID, 'game', game(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], { pet: 'Pip' }))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', 'Checkmate. You win!').fsee('#p-text', /^(You win! Pip claps\.|Well played, says Pip\.|Pip bows: that one was yours\.)$/)
      .kv(ID, 'game', function (v) { return v && v.counted === true && v.shown === 7; })
      .api('GET', '/api/pet/games', null, score([1, 1, 0]))
      .reopen(ID, loaded)
      .until(status('You win'), 'still won after reopening')
      .fok(hidden('panel'), 'the panel isn\u2019t shown twice')
      .api('GET', '/api/pet/games', null, score([1, 1, 0]))
      // Fool's mate: it wins, and is kind about it; taking back doesn't count the game again
      .seed(ID, 'game', game(['f2f3', 'e7e5', 'g2g4', 'd8h4'], { pet: 'Pip' }))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-title', /^Checkmate$/)
      .fsee('#p-text', /^(Pip wins this one, and is glad you played\.|Pip got that one\. Again\?|This one goes to Pip\. A close thing\.) Undo to try another way, or start again\.$/)
      .api('GET', '/api/pet/games', null, score([2, 1, 1]))
      .ftap('#p-close')
      .ftap('#tools td[data-t=undo]')
      .until(status('Your move'), 'your move again after Undo')
      .kv(ID, 'game', function (v) { return v && v.counted === true && v.pet === 'Pip' && v.moves.length === 2 || JSON.stringify(v); })
      // a game against a level is not the Companion's
      .seed(ID, 'game', game(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']))
      .reopen(ID, loaded)
      .funtil(shown('panel'), 'the panel')
      .fsee('#p-text', 'Well played against Beginner.')
      .api('GET', '/api/pet/games', null, score([2, 1, 1]));
    // wise: it thinks for four seconds
    t.home();
    P.shape(t, 'it is wise: out of its egg two hundred days ago', function (v, now) { P.well(v, now); v.hatched = now - 200 * P.DAY; v.egg = v.hatched - 3600000; });
    t.seed(ID, 'game', null)
      .reopen(ID, loaded)
      .funtil(row('Pip \u00B7 thinks for 4 seconds'), 'a wise one thinks for four seconds', 6000)
      .ftap('#p-pet')
      .funtil(hidden('panel'), 'the game began')
      .kv(ID, 'game', function (v) { return v && v.pet === 'Pip' && v.level === 4 || JSON.stringify(v); });
    // asleep: it is on the list, and says why not
    t.home();
    P.shape(t, 'asleep', function (v, now) { P.well(v, now); v.bed = now - 600000; v.tucked = true; }, '23:30');
    t.seed(ID, 'game', null)
      .reopen(ID, loaded)
      .funtil(row('Pip \u00B7 is asleep'), 'asleep, the list says so', 6000)
      .ftap('#p-pet')
      .toast('Pip is asleep.')
      .fok(shown('panel'), 'and the choice stays open')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; });
    // nobody: the four levels
    P.tidy(t);
    t.reopen(ID, loaded)
      .wait(700)
      .fok(function (d) { return !SK.visible(pet(d)) && SK.visible(d.querySelector('#p-levels [data-l="1"]')); }, 'no Companion: the list begins with Beginner');
  }, { timeout: 180000 });

  SK.coverageTest(SUITE, ID);
})();

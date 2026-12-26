/* Store app: Word Search (store/apps/com.andrythebeast.wordsearch). Every
 * theme and size makes a puzzle whose words really are in the grid (in the
 * size's directions), finding words both ways, lines that aren't straight
 * or aren't words, hints, the win (best times, hints keep it off), and the
 * saved puzzle.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.storeKit) return;
  var SK = ST.storeKit, ID = 'com.andrythebeast.wordsearch', SUITE = 'Store app: Word Search';
  var T = function (name, fn, o) { ST.test(SUITE, name, function (t) { return fn(SK.on(t)); }, o); };

  SK.controls(ID, [
    { sel: '#grid td[data-i]', name: 'a letter of the grid' },
    { sel: '#tools td[data-t]', name: function (el) { return 'button ' + el.getAttribute('data-t'); } },
    { sel: '#p-themes [data-t]', name: function (el) { return 'theme ' + el.getAttribute('data-t'); } },
    { sel: '#p-levels [data-l]', name: function (el) { return 'size ' + el.getAttribute('data-l'); } },
    { sel: '#p-close', name: 'panel: Continue / See the puzzle' }
  ]);

  var THEMES = ['Animals', 'Fruit', 'Space', 'Ocean', 'Weather', 'Kitchen', 'Garden', 'Music', 'Sports', 'Travel'];
  // 8 × 8: APPLE →, KIWI ↓, LIME ← (on the bottom row), FIG ↘; the rest X
  function board(found, extra) {
    var g = [], i;
    for (i = 0; i < 64; i++) g.push('X');
    var words = [{ w: 'APPLE', r: 0, c: 0, dr: 0, dc: 1 }, { w: 'FIG', r: 2, c: 2, dr: 1, dc: 1 }, { w: 'KIWI', r: 1, c: 0, dr: 1, dc: 0 }, { w: 'LIME', r: 7, c: 7, dr: 0, dc: -1 }];
    for (i = 0; i < words.length; i++) {
      var wd = words[i];
      for (var k = 0; k < wd.w.length; k++) g[(wd.r + wd.dr * k) * 8 + wd.c + wd.dc * k] = wd.w.charAt(k);
      wd.f = found && found.indexOf(wd.w) >= 0 ? 1 : 0;
    }
    var s = { lvl: 'easy', theme: 'Fruit', size: 8, grid: g.join(''), words: words, elapsed: 20 };
    for (var x in extra || {}) if (extra.hasOwnProperty(x)) s[x] = extra[x];
    return s;
  }
  function cell(r, c) { return '#grid td[data-i="' + (r * 8 + c) + '"]'; }
  function cls(r, c) { return function (d) { return d.querySelector(cell(r, c)).className; }; }
  function found(list) {
    return function (d) {
      for (var i = 0; i < list.length; i++) if (cls(list[i][0], list[i][1])(d) !== 'found') return 'square ' + list[i] + ' is “' + cls(list[i][0], list[i][1])(d) + '”';
      return true;
    };
  }
  function chip(w) { return function (d) { var s = d.querySelectorAll('#words span'); for (var i = 0; i < s.length; i++) if (SK.text(s[i]) === w) return s[i].className; return 'none'; }; }
  function panelUp(d) { return d.getElementById('panel').style.display === 'block'; }
  function panelDown(d) { return d.getElementById('panel').style.display === 'none'; }
  function loaded(d) { return SK.visible(d.getElementById('panel')) || d.querySelectorAll('#grid td').length > 0; }
  // every saved word lies in the grid along its direction
  function inGrid(v) {
    for (var i = 0; i < v.words.length; i++) {
      var wd = v.words[i], s = '';
      for (var k = 0; k < wd.w.length; k++) {
        var r = wd.r + wd.dr * k, c = wd.c + wd.dc * k;
        if (r < 0 || c < 0 || r >= v.size || c >= v.size) return wd.w + ' runs off the grid';
        s += v.grid.charAt(r * v.size + c);
      }
      if (s !== wd.w) return wd.w + ' isn’t where it is said to be';
    }
    return true;
  }

  T('A first start asks for a theme and a size; the title bar', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'best', null).seed(ID, 'prefs', null)
      .openApp(ID, loaded)
      .funtil(panelUp, 'the panel')
      .fsee('#p-title', 'Word Search').fsee('#p-text', 'Choose a theme and a size to start.')
      .fok(function (d) { return d.querySelectorAll('#p-themes .chip').length === 11 && SK.text('#p-themes .chip.on') === 'Random'; }, 'Random and ten themes, Random picked')
      .fok(function (d) { return !SK.visible(d.getElementById('p-close')); }, 'no Continue')
      .shellBar(ID, 'Word Search');
  });

  T('Every theme and size makes a puzzle with its words in the grid', function (t) {
    t.seed(ID, 'game', null).seed(ID, 'prefs', null)
      .openApp(ID, loaded);
    KOS.util.each(THEMES, function (th, n) {
      if (n) t.ftap('#tools td[data-t=new]').funtil(panelUp, 'the panel');
      t.ftap('#p-themes [data-t=' + th + ']')
        .fok(function (d) { return SK.text('#p-themes .chip.on') === th && d.querySelectorAll('#p-themes .chip.on').length === 1; }, th + ' is picked')
        .ftap('#p-levels [data-l=easy]')
        .funtil(panelDown, 'a puzzle')
        .fsee('#theme', th + ' · Easy')
        .kv(ID, 'game', function (v) {
          if (!v || v.theme !== th || v.lvl !== 'easy') return 'not saved';
          if (v.size !== 8 || v.words.length !== 6) return v.words.length + ' words';
          for (var i = 0; i < v.words.length; i++) if (!((v.words[i].dr === 0 && v.words[i].dc === 1) || (v.words[i].dr === 1 && v.words[i].dc === 0))) return 'Easy goes only right and down';
          return inGrid(v);
        })
        .fok(function (d) { return d.querySelectorAll('#grid td').length === 64 && d.querySelectorAll('#words span').length === 6; }, '8 × 8 letters and six words')
        .fok(SK.inMiddle('#grid td'), 'every letter in the middle of its square')
        .fsee('#count', '0 of 6')
        .kv(ID, 'prefs', function (v) { return v && v.theme === th; });
    });
    t.ftap('#tools td[data-t=new]')
      .fsee('#p-text', 'The current puzzle will be lost.')
      .ftap('#p-close').funtil(panelDown, 'Continue went back')
      .ftap('#tools td[data-t=new]')
      .ftap('#p-themes [data-t=Random]')
      .ftap('#p-levels [data-l=medium]')
      .funtil(panelDown, 'a medium puzzle')
      .fsee('#theme', ' · Medium')
      .fok(SK.inMiddle('#grid td'), 'every letter in the middle of its square')
      .kv(ID, 'game', function (v) {
        if (!v || v.lvl !== 'medium' || THEMES.indexOf(v.theme) < 0) return 'not saved';
        if (v.size !== 11 || v.words.length !== 9) return v.words.length + ' words';
        for (var i = 0; i < v.words.length; i++) if (v.words[i].dc < 0 || (v.words[i].dr < 0 && v.words[i].dc !== 1)) return 'Medium goes right, down and the forward diagonals';
        return inGrid(v);
      })
      .kv(ID, 'prefs', function (v) { return v && v.theme === 'Random'; })
      .fok(function (d) { return d.querySelectorAll('#grid td').length === 121; }, '11 × 11')
      .fok(SK.squares('#grid td'), 'every square as wide as it is tall, no gap between the rows')
      .ftap('#tools td[data-t=new]')
      .ftap('#p-levels [data-l=hard]')
      .funtil(panelDown, 'a hard puzzle')
      .kv(ID, 'game', function (v) {
        if (!v || v.lvl !== 'hard' || v.size !== 14 || v.words.length !== 12) return 'not saved';
        return inGrid(v);
      })
      .fok(function (d) { return d.querySelectorAll('#grid td').length === 196; }, '14 × 14')
      .fok(SK.squares('#grid td'), 'every square as wide as it is tall, no gap between the rows')
      .fok(function (d) {
        var g = d.getElementById('grid').getBoundingClientRect();
        return g.right <= SK.win().innerWidth && g.bottom <= SK.win().innerHeight ? true : 'the grid runs off the screen';
      }, 'the 14 × 14 grid fits the screen');
  }, { timeout: 120000 });

  T('Finding words both ways, wrong lines, a hint, and the win', function (t) {
    var hinted = '';
    t.seed(ID, 'game', board([])).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#theme', 'Fruit · Easy').fsee('#count', '0 of 4')
      .fok(function (d) { return SK.text('#words') === 'APPLEFIGKIWILIME'; }, 'the four words, in order')
      .ftap(cell(0, 0))
      .fok(function (d) { return cls(0, 0)(d) === 'pick'; }, 'the first letter is marked')
      .ftap(cell(0, 0))
      .fok(function (d) { return cls(0, 0)(d) === ''; }, 'tapped again: unmarked')
      .ftap(cell(0, 0)).ftap(cell(0, 4))
      .fok(found([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]), 'APPLE is marked')
      .fok(function (d) { return chip('APPLE')(d) === 'w done'; }, 'and ticked off the list')
      .fsee('#status', 'Found APPLE! 3 to go.').fsee('#count', '1 of 4')
      .ftap(cell(7, 4)).ftap(cell(7, 7))
      .fok(found([[7, 4], [7, 5], [7, 6], [7, 7]]), 'LIME found tapping its letters backwards')
      .fsee('#status', 'Found LIME! 2 to go.')
      .ftap(cell(5, 0)).ftap(cell(6, 2))
      .fok(function (d) { return cls(5, 0)(d) === '' && cls(6, 2)(d) === 'pick'; }, 'not a straight line: it starts again from the second letter')
      .ftap(cell(6, 5))
      .fsee('#status', 'XXXX is not on the list.')
      .ftap(cell(0, 0)).ftap(cell(0, 4))
      .fsee('#status', 'APPLE is already found.')
      .fsee('#count', '2 of 4')
      .ftap('#tools td[data-t=hint]')
      .fsee('#status', 'A word starts on the marked letter. Tap its last letter.')
      .fdo('which word', function (d) { hinted = cls(1, 0)(d) === 'pick' ? 'KIWI' : cls(2, 2)(d) === 'pick' ? 'FIG' : ''; return !!hinted; })
      .kv(ID, 'game', function (v) { return v && v.hints === 1; })
      .ftap(function (d) { return d.querySelector(hinted === 'KIWI' ? cell(4, 0) : cell(4, 4)); }, 'tap the hinted word’s last letter')
      .fsee('#status', /^Found (KIWI|FIG)! 1 to go\.$/)
      .ftap(function (d) { return d.querySelector(hinted === 'KIWI' ? cell(2, 2) : cell(1, 0)); }, 'the other word’s first letter')
      .ftap(function (d) { return d.querySelector(hinted === 'KIWI' ? cell(4, 4) : cell(4, 0)); }, 'and its last')
      .funtil(panelUp, 'Well done!')
      .fsee('#status', 'All words found!')
      .fsee('#p-title', 'Well done!')
      .fsee('#p-text', /^You found all 4 words in \d+:\d\d\. 1 hint, so no best time\.$/)
      .fsee('#p-close', 'See the puzzle')
      .fok(function (d) { return d.getElementById('t-hint').className === 'off'; }, 'Hint is off')
      .kv(ID, 'game', function (v) { return v === null || v === undefined; })
      .kv(ID, 'best', function (v) { return !v || !v.easy; })
      .ftap('#p-close')
      .funtil(panelDown, 'See the puzzle')
      .ftap('#tools td[data-t=hint]')
      .fok(function (d) { return !d.querySelector('#grid td.pick'); }, 'no hints on a finished puzzle')
      .ftap(cell(5, 5)).ftap(cell(5, 7))
      .fok(function (d) { return !d.querySelector('#grid td.pick') && SK.text('#status') === 'All words found!'; }, 'taps on a finished puzzle do nothing')
      .ftap('#tools td[data-t=new]')
      .fok(function (d) { return SK.text('#p-close') === 'See the puzzle' && !SK.visible(d.getElementById('p-text')); }, 'New on a finished puzzle offers to see it')
      .ftap('#p-close');
  }, { timeout: 90000 });

  T('A puzzle without hints sets the best time', function (t) {
    t.seed(ID, 'game', board(['APPLE', 'FIG', 'KIWI'], { elapsed: 125 })).seed(ID, 'best', null)
      .openApp(ID, loaded)
      .fsee('#count', '3 of 4').fsee('#time', '2 min')
      .fok(found([[0, 0], [0, 4], [2, 2], [4, 4], [1, 0], [4, 0]]), 'the found words are marked')
      .ftap(cell(7, 7)).ftap(cell(7, 4))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^You found all 4 words in 2:0\d\. A new best time!$/)
      .fsee('#best-easy', /^· best 2:0\d$/)
      .kv(ID, 'best', function (v) { return v && v.easy >= 125 && v.easy < 130; })
      .seed(ID, 'game', board(['APPLE', 'FIG', 'KIWI'], { elapsed: 400 }))
      .reopen(ID, loaded)
      .ftap(cell(7, 7)).ftap(cell(7, 4))
      .funtil(panelUp, 'Well done!')
      .fsee('#p-text', /^You found all 4 words in 6:4\d\. Best: 2:0\d\.$/);
  });

  T('The puzzle and found words are kept after closing', function (t) {
    t.seed(ID, 'game', board([], { elapsed: 57 })).seed(ID, 'prefs', { theme: 'Space' })
      .openApp(ID, loaded)
      .fsee('#time', '1 min', 6000)
      .ftap(cell(1, 0)).ftap(cell(4, 0))
      .kv(ID, 'game', function (v) { return v && v.words[2].w === 'KIWI' && v.words[2].f === 1 && v.elapsed >= 60; })
      .reopen(ID, loaded)
      .fok(found([[1, 0], [2, 0], [3, 0], [4, 0]]), 'KIWI is still marked')
      .fok(function (d) { return chip('KIWI')(d) === 'w done'; }, 'and ticked')
      .fsee('#count', '1 of 4').fsee('#time', '1 min')
      .ftap('#tools td[data-t=new]')
      .fok(function (d) { return SK.text('#p-themes .chip.on') === 'Space'; }, 'the saved theme is picked')
      .ftap('#p-close')
      .seed(ID, 'game', { lvl: 'easy', theme: 'Nope', size: 8, grid: 'AB', words: [] })
      .reopen(ID, loaded)
      .funtil(panelUp, 'a broken save: the panel');
  });

  SK.coverageTest(SUITE, ID);
})();

/*
 * Word Search for KindleOS — ES5 only.
 * Puzzles are generated on the Kindle from the themed lists below (original
 * lists of common words). Tap the first letter of a word, then the last one.
 * Only the cells and words that change are redrawn (E-Ink).
 */
(function () {
  'use strict';

  var THEMES = {
    Animals: 'OTTER BADGER FALCON BEAVER RABBIT TURTLE PANDA MOOSE LIZARD HERON WALRUS FERRET BISON COYOTE GECKO LLAMA RAVEN SALMON',
    Fruit: 'APPLE BANANA CHERRY MANGO PEACH PLUM LEMON GRAPE MELON KIWI PAPAYA APRICOT FIG LIME GUAVA QUINCE DAMSON OLIVE',
    Space: 'COMET ORBIT GALAXY NEBULA PLANET ROCKET METEOR SATURN LUNAR ECLIPSE QUASAR PULSAR COSMOS MARS VENUS ASTEROID STAR PROBE',
    Ocean: 'CORAL WAVE TIDE REEF SHELL KELP WHALE SQUID OYSTER ANCHOR HARBOR LAGOON DOLPHIN CURRENT SEAWEED BUOY SHARK CRAB',
    Weather: 'CLOUD STORM THUNDER RAIN SNOW SLEET BREEZE FROST HAIL MIST DRIZZLE RAINBOW SUNNY GUST HUMID CYCLONE FOG DEW',
    Kitchen: 'KETTLE SPOON LADLE WHISK OVEN TOASTER PLATE BOWL GRATER SKILLET TEAPOT APRON FORK KNIFE BLENDER COLANDER MUG SIEVE',
    Garden: 'TULIP DAISY ROSE FERN HEDGE SHOVEL RAKE SEED ORCHID IVY LILAC POPPY COMPOST TROWEL BLOSSOM SPROUT WEED PANSY',
    Music: 'PIANO GUITAR VIOLIN DRUM FLUTE CHORD MELODY RHYTHM TEMPO CELLO HARP TRUMPET BANJO OPERA LYRIC TUBA CHOIR BASS',
    Sports: 'TENNIS SOCCER HOCKEY ROWING KARATE GOLF RUGBY CRICKET SKIING SURFING BOXING ARCHERY CYCLING POLO JUDO SAILING DIVING BOWLING',
    Travel: 'TICKET PASSPORT SUITCASE AIRPORT TRAIN HOTEL MAP CAMERA BEACH CRUISE JOURNEY BACKPACK TOURIST BORDER FERRY HOSTEL VOYAGE COMPASS'
  };
  var THEME_NAMES = ['Animals', 'Fruit', 'Space', 'Ocean', 'Weather', 'Kitchen', 'Garden', 'Music', 'Sports', 'Travel'];

  // Directions as [dr, dc].
  var DIRS = {
    easy: [[0, 1], [1, 0]],
    medium: [[0, 1], [1, 0], [1, 1], [-1, 1]],
    hard: [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]]
  };
  var LEVELS = { easy: { size: 8, words: 6 }, medium: { size: 11, words: 9 }, hard: { size: 14, words: 12 } };
  var LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  var LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWY';

  var S = null;         // {lvl, theme, size, grid, words:[{w,r,c,dr,dc,f}], elapsed}
  var best = {};
  var cells = [], wordEls = [], foundMap = [];
  var pick = -1, timer = null, paused = true, saveTimer = null, themeChoice = 'Random';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return KOS.esc(s); }

  function fitFont() {
    var fs = Math.round(window.innerWidth / 28);
    if (fs < 16) fs = 16;
    if (fs > 48) fs = 48;
    document.documentElement.style.fontSize = fs + 'px';
  }

  function attr(el, name, stop) {
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(name) !== null) return el.getAttribute(name);
      el = el.parentNode;
    }
    return null;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function minutes(sec) { return Math.floor(sec / 60) + ' min'; }
  function times(s) { return (KOS.times || KOS.esc)(s); } // (a KindleOS from before 24 Dec 2026 has no KOS.times)
  function clock(sec) { var s = sec % 60; return Math.floor(sec / 60) + ':' + (s < 10 ? '0' : '') + s; }

  // ---- Generator ----------------------------------------------------------
  function tryPlace(grid, n, w, dirs) {
    for (var attempt = 0; attempt < 300; attempt++) {
      var d = dirs[Math.floor(Math.random() * dirs.length)];
      var r = Math.floor(Math.random() * n), c = Math.floor(Math.random() * n);
      var er = r + d[0] * (w.length - 1), ec = c + d[1] * (w.length - 1);
      if (er < 0 || er >= n || ec < 0 || ec >= n) continue;
      var ok = true, k;
      for (k = 0; k < w.length; k++) {
        var ch = grid[(r + d[0] * k) * n + c + d[1] * k];
        if (ch && ch !== w.charAt(k)) { ok = false; break; }
      }
      if (!ok) continue;
      for (k = 0; k < w.length; k++) grid[(r + d[0] * k) * n + c + d[1] * k] = w.charAt(k);
      return { w: w, r: r, c: c, dr: d[0], dc: d[1], f: 0 };
    }
    return null;
  }

  function generate(lvl, theme) {
    var conf = LEVELS[lvl], n = conf.size, dirs = DIRS[lvl], bestTry = null;
    var pool = THEMES[theme].split(' ').filter(function (w) { return w.length <= n; });
    for (var tries = 0; tries < 12; tries++) {
      var grid = [], placed = [], i;
      for (i = 0; i < n * n; i++) grid.push('');
      var words = shuffle(pool.slice(0)).slice(0, conf.words + 4);
      var chosen = words.slice(0, conf.words).sort(function (a, b) { return b.length - a.length; });
      var spare = words.slice(conf.words);
      for (i = 0; i < chosen.length; i++) {
        var p = tryPlace(grid, n, chosen[i], dirs);
        while (!p && spare.length) p = tryPlace(grid, n, spare.shift(), dirs);
        if (p) placed.push(p);
      }
      if (!bestTry || placed.length > bestTry.words.length) bestTry = { grid: grid, words: placed };
      if (placed.length >= conf.words) break;
    }
    var g = bestTry.grid;
    for (var j = 0; j < g.length; j++) if (!g[j]) g[j] = LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    bestTry.words.sort(function (a, b) { return a.w < b.w ? -1 : 1; });
    return { lvl: lvl, theme: theme, size: n, grid: g.join(''), words: bestTry.words, elapsed: 0 };
  }

  // ---- Rendering ----------------------------------------------------------
  function buildGrid() {
    var n = S.size, h = '', r, c, i;
    for (r = 0; r < n; r++) {
      h += '<tr>';
      for (c = 0; c < n; c++) { i = r * n + c; h += '<td data-i="' + i + '">' + S.grid.charAt(i) + '</td>'; }
      h += '</tr>';
    }
    $('grid').innerHTML = h;
    var tds = $('grid').getElementsByTagName('td');
    cells = [];
    foundMap = [];
    for (i = 0; i < tds.length; i++) { cells.push(tds[i]); foundMap.push(0); }
    for (i = 0; i < S.words.length; i++) if (S.words[i].f) markCells(S.words[i], 1);
    var wh = '';
    for (i = 0; i < S.words.length; i++) wh += '<span class="w' + (S.words[i].f ? ' done' : '') + '">' + esc(S.words[i].w) + '</span>';
    $('words').innerHTML = wh;
    wordEls = $('words').getElementsByTagName('span');
    pick = -1;
    layout();
  }

  function layout() {
    fitFont();
    if (!S) return;
    // the shared game layout: page margins, equal gaps in whole pixels, the
    // grid as big as what's left, the whole block centred top to bottom
    var fs = parseInt(document.documentElement.style.fontSize, 10) || 34;
    var g = Math.round(fs * 0.6), sp = Math.round(fs * 0.25), side = Math.round(fs * 1.1);
    var b = document.body, H = window.innerHeight;
    b.style.paddingLeft = b.style.paddingRight = side + 'px';
    b.style.paddingTop = b.style.paddingBottom = '0';
    $('bar').style.marginBottom = g + 'px';
    $('status').style.margin = g + 'px 0';
    $('tools').style.borderSpacing = sp + 'px';
    $('tools-wrap').style.margin = (g - Math.round(fs * 0.35) - sp) + 'px -' + sp + 'px 0';   // the word chips keep 0.35rem below them
    var cell = Math.floor((window.innerWidth - 2 * side - 4) / S.size);
    sizeCells(cell);
    var fit = Math.floor((H - (b.scrollHeight - $('wrap').offsetHeight) - 2 * g - 4) / S.size);
    if (fit < cell) cell = Math.max(18, fit);
    sizeCells(cell);
    // the buttons' border spacing below the last row is empty: it doesn't count
    b.style.paddingTop = Math.floor(Math.max(0, H - (b.scrollHeight - sp)) / 2) + 'px';
  }

  function sizeCells(cell) {
    var size = Math.round(cell * 0.6) + 'px';
    $('grid').style.fontSize = size;
    if (KOS.middle) KOS.middle('#grid td', 'bold ' + size + ' "Courier New", Courier, monospace', 'H'); // (style.css: #grid td)
    // (the row has the height: the Kindle adds to a square's own height the px
    // that KOS.middle puts under its letter)
    for (var i = 0; i < cells.length; i++) { cells[i].style.width = cell + 'px'; if (i % S.size === 0) cells[i].parentNode.style.height = cell + 'px'; }
  }

  function cellClass(i) { return i === pick ? 'pick' : (foundMap[i] ? 'found' : ''); }
  function paint(i) { var c = cellClass(i); if (cells[i].className !== c) cells[i].className = c; }

  function lineCells(wd) {
    var out = [];
    for (var k = 0; k < wd.w.length; k++) out.push((wd.r + wd.dr * k) * S.size + wd.c + wd.dc * k);
    return out;
  }

  function markCells(wd, delta) {
    var l = lineCells(wd);
    for (var k = 0; k < l.length; k++) { foundMap[l[k]] += delta; if (cells[l[k]]) paint(l[k]); }
  }

  var lastBar = {};
  function setBar(id, text) { if (lastBar[id] !== text) { lastBar[id] = text; $(id).innerHTML = esc(text); } }
  function updateBar() {
    if (!S) return;
    setBar('theme', S.theme + ' · ' + LEVEL_NAMES[S.lvl]);
    setBar('time', minutes(S.elapsed));
    var found = 0;
    for (var q = 0; q < S.words.length; q++) if (S.words[q].f) found++;
    setBar('count', found + ' of ' + S.words.length);
    var h = $('t-hint'), off = S.done ? 'off' : '';
    if (h.className !== off) h.className = off;
  }

  // Hint: start a word that's still missing, so only its last letter is left to tap.
  function hint() {
    if (!S || S.done) return;
    var left = [];
    for (var w = 0; w < S.words.length; w++) if (!S.words[w].f) left.push(S.words[w]);
    if (!left.length) return;
    var wd = left[Math.floor(Math.random() * left.length)];
    if (pick >= 0) { var a = pick; pick = -1; paint(a); }
    pick = wd.r * S.size + wd.c;
    paint(pick);
    S.hints = (S.hints || 0) + 1;
    status('A word starts on the marked letter. Tap its last letter.');
    save();
  }
  function status(t) { setBar('status', t); }

  // ---- Play ---------------------------------------------------------------
  function tapCell(i) {
    if (!S || S.done) return;   // a finished puzzle is only looked at
    if (pick < 0) { pick = i; paint(i); return; }
    var a = pick;
    pick = -1;
    paint(a);
    if (a === i) return;
    var n = S.size, r1 = Math.floor(a / n), c1 = a % n, r2 = Math.floor(i / n), c2 = i % n;
    var dr = r2 - r1, dc = c2 - c1;
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) {
      pick = i; paint(i);  // not a straight line: start again from this letter
      return;
    }
    var len = Math.max(Math.abs(dr), Math.abs(dc)) + 1, sr = dr ? dr / Math.abs(dr) : 0, sc = dc ? dc / Math.abs(dc) : 0;
    var s = '';
    for (var k = 0; k < len; k++) s += S.grid.charAt((r1 + sr * k) * n + c1 + sc * k);
    var rev = s.split('').reverse().join(''), again = '';
    for (var w = 0; w < S.words.length; w++) {
      var wd = S.words[w];
      if (wd.w !== s && wd.w !== rev) continue;
      if (wd.f) { again = wd.w; continue; }   // the same word may be hidden twice: look on
      wd.f = 1;
      // Mark the letters the player actually chose (the same word might appear twice).
      markCells({ w: s, r: r1, c: c1, dr: sr, dc: sc }, 1);
      wd.r = r1; wd.c = c1; wd.dr = sr; wd.dc = sc;
      if (wd.w !== s) { wd.r = r1 + sr * (len - 1); wd.c = c1 + sc * (len - 1); wd.dr = -sr; wd.dc = -sc; }
      wordEls[w].className = 'w done';
      var left = 0;
      for (var q = 0; q < S.words.length; q++) if (!S.words[q].f) left++;
      status(left ? 'Found ' + wd.w + '! ' + left + ' to go.' : 'All words found!');
      updateBar();
      save();
      if (!left) win();
      return;
    }
    status(again ? again + ' is already found.' : s + ' is not on the list.');
  }

  function win() {
    paused = true;
    var t = S.elapsed, lvl = S.lvl, msg = 'You found all ' + S.words.length + ' words in ' + clock(t) + '.';
    if (S.hints) msg += ' ' + (S.hints === 1 ? '1 hint' : S.hints + ' hints') + ', so no best time.';
    else if (!best[lvl] || t < best[lvl]) { best[lvl] = t; KOS.storage.put('best', best); msg += ' A new best time!'; }
    else msg += ' Best: ' + clock(best[lvl]) + '.';
    S.done = true;
    updateBar();
    KOS.storage.put('game', null);
    showPanel('Well done!', msg, 'view');
  }

  // ---- Timer, saving, panel -----------------------------------------------
  function startTimer() {
    paused = false;
    if (timer) return;
    timer = setInterval(function () {
      if (paused || !S || S.done) return;
      S.elapsed++;
      if (S.elapsed % 60 === 0) { updateBar(); save(); }
    }, 1000);
  }

  // Kept as soon as the move is over (a game it ended is not kept): with a wait,
  // leaving right after a move lost it.
  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = null; if (S && !S.done) KOS.storage.put('game', S); }, 0);
  }

  function renderThemes() {
    var list = ['Random'].concat(THEME_NAMES), h = '';
    for (var i = 0; i < list.length; i++) h += '<span class="chip' + (list[i] === themeChoice ? ' on' : '') + '" data-t="' + list[i] + '">' + list[i] + '</span>';
    $('p-themes').innerHTML = h;
  }

  function showPanel(title, text, canContinue) {
    paused = true;
    $('p-title').innerHTML = esc(title);
    $('p-text').innerHTML = times(text || '');
    $('p-text').style.display = text ? 'block' : 'none';
    $('p-close').style.display = canContinue ? 'block' : 'none';
    $('p-close').innerHTML = canContinue === 'view' ? 'See the puzzle' : 'Continue';
    for (var l in LEVELS) if (LEVELS.hasOwnProperty(l)) $('best-' + l).innerHTML = best[l] ? '· best ' + times(clock(best[l])) : '';
    renderThemes();
    $('panel').style.display = 'block';
    if (KOS.sheet) KOS.sheet($('panel'));
  }

  function newGame(lvl) {
    var theme = themeChoice === 'Random' ? THEME_NAMES[Math.floor(Math.random() * THEME_NAMES.length)] : themeChoice;
    S = generate(lvl, theme);
    $('panel').style.display = 'none';
    buildGrid();
    updateBar();
    status('Find ' + S.words.length + ' words. Tap the first letter, then the last.');
    KOS.storage.put('game', S);
    KOS.storage.put('prefs', { theme: themeChoice });
    KOS.flash();
    startTimer();
  }

  function bind() {
    $('grid').addEventListener('click', function (e) {
      var i = attr(e.target, 'data-i', this);
      if (i !== null) tapCell(+i);
    }, false);
    $('tools').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t === 'hint') hint();
      else if (t === 'new') {
        var live = S && !S.done;
        showPanel('New puzzle', live ? 'The current puzzle will be lost.' : '', live ? true : S ? 'view' : false);
      }
    }, false);
    $('p-themes').addEventListener('click', function (e) {
      var t = attr(e.target, 'data-t', this);
      if (t) { themeChoice = t; renderThemes(); }
    }, false);
    $('p-levels').addEventListener('click', function (e) {
      var l = attr(e.target, 'data-l', this);
      if (l) newGame(l);
    }, false);
    $('p-close').addEventListener('click', function () {
      $('panel').style.display = 'none';
      if (S && !S.done) startTimer();
    }, false);
    var rt = null;
    window.addEventListener('resize', function () {
      if (rt) clearTimeout(rt);
      rt = setTimeout(layout, 300);
    }, false);
  }

  function validGame(g) {
    return g && LEVELS[g.lvl] && THEMES[g.theme] && typeof g.grid === 'string' && g.grid.length === g.size * g.size &&
      Object.prototype.toString.call(g.words) === '[object Array]' && g.words.length > 0;
  }

  fitFont();
  bind();

  KOS.ready(function () {
    KOS.setTitle('Word Search');
    KOS.storage.get('prefs', function (e0, p) {
      if (p && (p.theme === 'Random' || THEMES[p.theme])) themeChoice = p.theme;
      KOS.storage.get('best', function (e1, b) {
        best = b && typeof b === 'object' ? b : {};
        KOS.storage.get('game', function (e2, g) {
          if (validGame(g)) {
            S = g;
            buildGrid();
            updateBar();
            startTimer();
          } else {
            showPanel('Word Search', 'Choose a theme and a size to start.', false);
          }
          if (KOS.shown) KOS.shown(); // (an older KindleOS has no such thing)
        }, null);
      }, {});
    }, null);
  });
})();

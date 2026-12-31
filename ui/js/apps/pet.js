/*
 * Companion: the pet that lives in KindleOS (item 75).
 *
 * The kernel knows how it is and draws it (kernel/pet.go, petcare.go,
 * petdraw.go, petprops.go): this page shows its room, takes the finger to it,
 * offers what can be done for it, and asks again when the kernel says its look
 * changes by itself ("next"), never else. Nothing here runs while the page is
 * not in front. Its things (kernel/petthings.go, petwear.go) have a page of
 * their own: the shop and its wardrobe in one, and where its leaves came from.
 *
 * A picture comes as an SVG whose numbers are the panel's own pixels, so the
 * dots of its tones are whole pixels: it is shown at exactly that size, and
 * the page asks for the size its room has. What can be touched in the room
 * (its head, its tummy, the lamp, what lies on the floor) comes with the
 * picture, as places in it.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // A timer never waits longer than this: the Kindle's browser fires a very
  // long one at once.
  var MOST = 6 * 3600 * 1000;

  var NEEDS = ['food', 'rest', 'clean', 'fun', 'close', 'health'];
  var NEED_IC = { food: 'bowl', rest: 'bolt', clean: 'drop', fun: 'ball', close: 'heart', health: 'aid' };
  var TASTE = { '2': 'Loves it', '1': 'Likes it', '0': 'Not tried', '-1': 'No thanks' };
  // what a place in its room is, whatever the pet is called
  var SPOT = { egg: 'the egg', head: 'its head', tummy: 'its tummy', lamp: 'the lamp', mess: 'what lies on the floor', rub: 'it, in the tub', asleep: 'it, asleep' };

  function css() {
    if (document.getElementById('pt-css')) return;
    var s = document.createElement('style');
    s.id = 'pt-css';
    s.appendChild(document.createTextNode(
      // a picture's frame: paper in every theme, as a board that is a picture
      '.pt-pic{border:2px solid #000;border-radius:0.55rem;background:#fff;overflow:hidden;line-height:0;-webkit-box-sizing:border-box;box-sizing:border-box}' +
      '.pt-pic svg{display:block}' +
      // its room, and the places in it a finger can go to
      // (the room is placed, for what can be touched in it: there the Kindle's browser cuts a drawing
      // straight, over the frame's own corners; in a round box of its own it is cut round)
      '.pt-room{position:relative}' +
      '.pt-in{border-radius:0.47rem;overflow:hidden}' +
      '.pt-spot{position:absolute}' +
      // so many to a row, as the pictures of Backgrounds
      '.pt-grid{font-size:0;margin-top:1rem}' +
      '.pt-tile{display:inline-block;width:31%;margin:0 3.5% 1.1rem 0;vertical-align:top;font-size:1rem}' +
      '.pt-tile:nth-child(3n){margin-right:0}' +
      // (not .pt-name: that is the shell's, the name in Home's category picker)
      // The words under a picture are the OS's own (an age, a date, a taste): never cut short. Where a
      // tile is too narrow for them (Mono at the biggest text) they go on to a second line.
      '.pt-cap{font-size:0.8rem;font-weight:bold;line-height:1.3;margin-top:0.36rem;word-wrap:break-word}' +
      // (its colour is the shell's .muted, which every theme knows: a grey of its own stayed grey in High contrast)
      '.pt-sub{font-size:0.72rem;line-height:1.3;word-wrap:break-word}' +
      '.pt-big{margin:0 auto 0.9rem}' +
      // its things: a kind of them under its heading, as near to the next heading as that one is to its own tiles' words
      '.pt-shop{margin-top:0;margin-bottom:-1.1rem}' +
      '.pt-shop:last-child{margin-bottom:0}' +
      // (what it has on says so in the ink of a name, not in the grey of a price)
      '.pt-on{font-weight:bold}' +
      // (what a thing takes, under the line about it: as far from that as the way on is from it)
      '.pt-take{margin-top:0.7rem}' +
      // the larder: a shelf is a row, its name in bold above it; a food is a low box, its picture on
      // the left, its name and what it thinks of it in the middle of the room beside that
      '.pt-larder .section-title{margin:1rem 0 0.45rem}' +
      '.pt-larder .section-title:first-child{margin-top:0.5rem}' +
      '.pt-foods{font-size:0;white-space:nowrap}' +
      '.pt-foods+.pt-foods{margin-top:0.55rem}' + // (as far under each other as beside)
      '.pt-food{display:inline-block;position:relative;vertical-align:top;font-size:1rem;white-space:normal;border:2px solid #000;border-radius:0.55rem;overflow:hidden;-webkit-box-sizing:border-box;box-sizing:border-box}' +
      '.pt-food>.pt-fpic{position:absolute;left:0;top:0;bottom:0;background:#fff;line-height:0}' +
      '.pt-fpic svg{display:block;margin:0 auto}' +
      // (on Paper nobody sees where the picture’s square ends, only its drawing, half a letter’s height
      // before that: the middle is that much, halved, further to the left)
      '.pt-fwords{display:table;position:relative;left:-0.25rem;width:100%;height:100%;-webkit-box-sizing:border-box;box-sizing:border-box}' +
      '.pt-fwords>div{display:table-cell;vertical-align:middle;text-align:center;padding:0 0.25rem}' +
      '.pt-food .pt-cap{margin-top:0;white-space:nowrap}' +
      '.pt-food .pt-sub{white-space:nowrap;height:1.3em}' +
      // (a heart as high as the line it stands in, under the middle of the name)
      '.pt-food .pt-sub .ic{display:block;width:0.9rem;height:1.3em;margin:0 auto;fill:currentColor}' +
      // (big letters: the picture above, the words under it)
      '.pt-larder.tall .pt-fwords{height:auto;left:0}' +
      '.pt-larder.tall .pt-fwords>div{padding:0 0.1rem}' +
      'body.t-ink .pt-food{border-color:#fff}' +
      // (on Ink the picture has a white ground, and the word keeps off its edge)
      'body.t-ink .pt-fwords{left:0}' +
      'body.t-ink .pt-larder:not(.tall) .pt-fwords>div{padding:0 0.4rem}' +
      // what it does just now, in the middle of the room two lines take: nothing under it moves
      '.pt-line{display:table;width:100%;height:2.7em;margin:0.6rem 0;line-height:1.35}' +
      '.pt-line>span{display:table-cell;vertical-align:middle;text-align:center}' +
      '.pt-line>span>span{position:relative;display:inline-block}' +
      '.pt-tk{display:none!important;position:absolute;right:0.75rem;top:50%;margin-top:-0.6rem;line-height:0}.pt-tk .ic{width:1.2rem;height:1.2rem}' +
      '.pt-says{border:2px solid #000;border-radius:0.55rem;position:relative;padding:0 2.3rem;-webkit-box-sizing:border-box;box-sizing:border-box;height:3em}' +
      '.pt-says .pt-tk{display:block!important}' +
      '.pt-says:active{background:#000;color:#fff}' +
      'body.t-ink .pt-says{border-color:#fff}body.t-ink .pt-says:active{background:#fff;color:#000}' +
      '.pt-acts{margin-top:0}' +
      '.pt-mean{margin:0 0 0.6rem;line-height:1.4;word-wrap:break-word}' +
      '.pt-wacts{margin-bottom:0.9rem}' +
      '.pt-wacts .btn.block{margin-top:0}' +
      '.pt-wnote{margin:0 0 0.7rem}' +
      '.btn.pt-wall{margin-top:1rem}' +
      // how it is: six levels in a row, each under its pictogram, as wide as the tiles under them
      '.pt-needs{margin:0 -0.3rem 0.3rem}' +
      '.pt-needs>div{display:table;width:100%;table-layout:fixed}' +
      '.pt-need{display:table-cell;padding:0 0.3rem;vertical-align:top;line-height:0}' +
      '.pt-need .ic{display:block;margin:0 auto;width:1.1rem;height:1.1rem}' +
      '.pt-need .meter{margin-top:0.3rem}' +
      '.pt-care{margin-bottom:-0.3rem}' +
      '.pt-how .meter{margin:0.4rem 0 0.1rem}' +
      '.pt-how .r-main{padding-top:0.59rem;padding-bottom:0.81rem}' + // (a bar ends in ink, a line of words in air: without this the two stood 4 px low between the hairlines)
      // the growth chart: the same bars as Battery's and Focus's
      '.pt-chart{width:100%;border-collapse:collapse;table-layout:fixed}' +
      '.pt-chart td{vertical-align:bottom;padding:0 0.1rem}' +
      '.pt-col{position:relative;height:6rem;border-bottom:2px solid #000}' +
      '.pt-col i{position:absolute;left:8%;right:8%;bottom:0;background:#000;border-radius:0.2rem 0.2rem 0 0}' +
      '.pt-axis{display:table;width:100%;table-layout:fixed;font-size:0.72rem;font-weight:bold;padding-top:0.3rem}' +
      '.pt-axis span{display:table-cell;text-align:center}' +
      '.pt-axis span:first-child{text-align:left}' +
      '.pt-axis span:last-child{text-align:right}' +
      '.pt-ch{margin:1.2rem 0 0.5rem}' +
      // (a line down the left with a dot at each day: 0.7rem dots, the 2px line through their middle, from the first to the last)
      '.pt-st{position:relative;padding:0 0 1.1rem 1.4rem}.pt-st:last-child{padding-bottom:0}.pt-stt{line-height:1.45;margin-top:0.25rem}' +
      '.pt-st:before,.pt-st:after{content:"";position:absolute;background:#000}.pt-st:before{left:0;top:0.15rem;width:0.7rem;height:0.7rem;border-radius:50%}' +
      '.pt-st:after{left:0.35rem;margin-left:-1px;top:0.5rem;bottom:-0.5rem;width:2px}.pt-st:last-child:after{display:none}body.t-ink .pt-st:before,body.t-ink .pt-st:after{background:#fff}' +
      // its diary: a card a day (its date in small capitals, then the day as it wrote it; a Sunday's letter
      // under a rule, each of its lines on a line of its own), and what it knows about its owner
      '.pt-day .caps{margin-bottom:0.45rem}.pt-daytext{line-height:1.45}' +
      '.pt-letter{white-space:pre-line;font-style:italic;line-height:1.45;border-top:1px solid #000;margin-top:0.7rem;padding-top:0.7rem}' +
      '.pt-kn-top{margin-bottom:0.8rem}.pt-kn-none{margin-top:0.8rem}.pt-struck .r-title{text-decoration:line-through}' +
      '.pt-whole{white-space:nowrap}' + // a name in a list of names: whole on one line
      'body.t-ink .pt-pic{border-color:#fff}' +
      // its friends: the one it is with beside two lines; a postcard's picture in the middle of its card
      '.pt-who{display:table;width:100%}.pt-whoc{display:table-cell;width:1px;vertical-align:middle;padding-right:0.9rem}.pt-whot{display:table-cell;vertical-align:middle;line-height:1.35}' +
      '.pt-whoface{display:inline-block;vertical-align:top}' +
      '.pt-why{margin:0 0 0.6rem}' +
      '.pt-post{margin:0 auto 0.7rem}.pt-card .caps{margin-bottom:0.3rem}' +
      'body.t-ink .pt-letter{border-top-color:#fff}' +
      'body.t-ink .pt-col{border-color:#fff}' +
      'body.t-ink .pt-col i{background:#fff}'));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function ratio() { return ui.panelRatio(); }
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 19; }

  // Puts a picture into its frame, at the panel's own size.
  function put(box, svg) {
    box.innerHTML = svg || '';
    var el = box.firstChild;
    if (!el || !el.getAttribute) return;
    el.style.width = (+el.getAttribute('width') / ratio()) + 'px';
    el.style.height = (+el.getAttribute('height') / ratio()) + 'px';
  }

  // "3 days": how long it has been out of its egg.
  function days(n) { return n === 1 ? '1 day' : n + ' days'; }
  // "03-14" → "14 March"
  // "03-14" (a day of the year, as its owner's birthday is kept) → "14 March"
  function yearDay(md) { var m = /^(\d\d)-(\d\d)$/.exec(md || ''); return m && KOS.time.MONTHS[+m[1] - 1] ? +m[2] + ' ' + KOS.time.MONTHS[+m[1] - 1] : ''; }
  function dateOf(ms) { return KOS.time.dateLong(KOS.time.of(ms), 'other').replace(/^\S+, /, ''); }
  // "23 Sep", with its year where that is another one: under a picture, where
  // a long month did not fit beside its year at the biggest text, and the year
  // was cut in two ("13 October 20", "25": 27 Dec 2026). The year may go on to
  // a line of its own; the day stays with its month.
  function dayOf(ms) {
    var d = KOS.time.of(ms), s = KOS.time.dateShort(d).replace(/^\S+ /, '').replace(' ', '\u00A0');
    return d.getFullYear() !== KOS.time.now().getFullYear() ? s + ' ' + d.getFullYear() : s;
  }
  function leavesOf(n) { return n === 1 ? '1 leaf' : n + ' leaves'; }
  var WORN = { hat: 1, glasses: 1, neck: 1 };
  // what stands under a thing's name
  function standing(x) {
    if (x.on) return WORN[x.slot] ? 'On' : 'In its room';
    if (x.owned) return 'Its own';
    if (!x.sold) return 'In ' + x.when;
    return leavesOf(x.price);
  }
  // A sheet's large picture: `part` of the sheet's width and `tall` times as
  // high, in whole pixels; smaller where the words take more (the biggest
  // text), so the sheet is whole on the screen and the way on is never under
  // its edge. Gives its width and height.
  function bigIn(el, big, part, tall) {
    var w = Math.floor(el.getBoundingClientRect().width * part), sh = el.parentNode;
    if (!(w > 0)) return null;
    var high = Math.round((w - 4) * tall) + 4;
    big.style.width = w + 'px';
    big.style.height = high + 'px';
    var over = sh.scrollHeight - sh.clientHeight;
    if (over > 0) {
      high = Math.max(Math.round(high * 0.4), high - over);
      w = Math.round((high - 4) / tall) + 4;
      high = Math.round((w - 4) * tall) + 4;
      big.style.width = w + 'px';
      big.style.height = high + 'px';
    }
    return { w: w, h: high };
  }
  function meter(v) { return h('div', { cls: 'meter' }, h('i', { style: 'width:' + Math.max(0, Math.min(100, v)) + '%' })); }

  // So many tiles to a row in whole pixels (the Kindle's browser drops each
  // length's fraction: Backgrounds' evenTiles). tall: a picture's height for
  // its width. Gives a tile's width.
  function even(grid, cols, tall) {
    var W = Math.floor(grid.getBoundingClientRect().width), ts = grid.children;
    if (!W) return 0;
    var w = Math.floor(W * (cols === 4 ? 0.22 : 0.31)), spare = W - cols * w, gaps = [], i;
    for (i = 0; i < cols - 1; i++) gaps.push(Math.floor(spare / (cols - 1)) + (i < spare % (cols - 1) ? 1 : 0));
    gaps.push(0);
    for (i = 0; i < ts.length; i++) {
      ts[i].style.width = w + 'px';
      ts[i].style.marginRight = gaps[i % cols] + 'px';
      if (ts[i].firstChild) ts[i].firstChild.style.height = (Math.round((w - 4) * tall) + 4) + 'px';
    }
    return w;
  }

  // The larder's boxes: as many to a row as the longest shelf has, in whole pixels, edge to edge;
  // the picture on the left, as high as the box. Where a name has no room beside it (big letters)
  // all have it above their words. Gives the picture's width.
  function foodBoxes(box, rows, cols) {
    var W = Math.floor(box.getBoundingClientRect().width), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    if (!W) return 0;
    // (the picture's ground is round where the box is: the Kindle's browser cuts it straight, and it lay over the corner's line)
    var round = Math.round(rem * 0.55) - 2 + 'px', gap = Math.round(rem * 0.55), w = Math.floor((W - (cols - 1) * gap) / cols), spare = W - cols * w - (cols - 1) * gap, side = Math.round(rem * 2.35), fits = true; // (as high as six rows of them leave room for on one screen)
    U.each(rows, function (row) {
      U.each(row.children, function (b, i) {
        b.style.width = w + (i < spare ? 1 : 0) + 'px';
        b.style.marginRight = i < cols - 1 ? gap + 'px' : '0';
        b.style.height = side + 4 + 'px';
        b.firstChild.style.width = side + 'px';
        b.firstChild.style.borderRadius = round + ' 0 0 ' + round;
        b.lastChild.style.paddingLeft = side + 'px';
      });
    });
    U.each(box.querySelectorAll('.pt-cap, .pt-sub'), function (x) { if (x.scrollWidth > x.clientWidth + 1) fits = false; });
    // (a table grows with a word too long for it, and then its middle is no longer the box’s)
    U.each(box.querySelectorAll('.pt-fwords'), function (x) { if (x.offsetWidth > x.parentNode.clientWidth + 1) fits = false; });
    if (fits) return side;
    box.className += ' tall';
    U.each(rows, function (row) {
      var high = 0;
      U.each(row.children, function (b) {
        var pic = b.firstChild, words = b.lastChild;
        pic.style.width = '100%'; // (a band across the box: on Ink its ground is white)
        pic.style.borderRadius = round + ' ' + round + ' 0 0';
        pic.style.bottom = 'auto';
        pic.style.height = side + 'px';
        words.style.paddingLeft = '0';
        words.style.paddingTop = side + 'px';
        b.style.height = 'auto';
        high = Math.max(high, b.offsetHeight);
      });
      U.each(row.children, function (b) { b.style.height = high + Math.round(rem * 0.3) + 'px'; });
    });
    return side;
  }

  KOS.apps.register({
    id: 'pet', name: 'Companion', icon: 'pet', category: 'essentials',
    description: 'A pet that lives on this Kindle',
    open: function (ctx) {
      css();
      var p = ui.page({ title: 'Companion' });
      var toGarden = false; // opened from its talk: it goes out as soon as its room is there
      var view = null, timer = null, busy = false, asking = false, closed = false, mode = '', rubbedAt = 0, stale = false;
      var room = null, restEl = null, picEl = null, lineEl = null, wordEl = null, talkEl = null, needEls = null, careEl = null, spare = 0, size = { w: 0, h: 0 };

      // ---------------------------------------------------------- asking

      function later(ms) {
        clearTimeout(timer);
        timer = null;
        if (closed || !(ms > 0)) return;
        timer = setTimeout(function () {
          timer = null;
          if (!ctx.front(p)) return;              // behind another page: onShow asks again
          if (busy) return later(1500);           // something is being done for it: that answer is the room, and this look waits
          if (!ui.hasOverlay()) return load();
          stale = true;                           // under a sheet: when that has gone (OVER), or looked for again
          later(15000);
        }, Math.min(ms, MOST));
      }
      // Given to each sheet of this page: once it has gone, the room is as the clock has made it meanwhile.
      var OVER = { onclose: function () {
        setTimeout(function () {
          if (closed || !stale || busy || ui.hasOverlay() || !ctx.front(p)) return; // (busy: what was chosen in the sheet brings the new look itself)
          load();
        }, 0);
      } };
      function query() { return size.w ? '?w=' + size.w + '&h=' + size.h : ''; }
      // A look and something done for it can be on their way together: the
      // room asks again by itself each time a line has been said long enough,
      // and a tap at that moment was answered first; then the older look
      // arrived and drew the room as it had been before the tap (its line gone
      // at once, its levels as before, for minutes; found by reading, while
      // looking for why a test fell now and then, and shown by a test that
      // holds a look back: 27 Dec 2026). What was done is the newer of the
      // two: a look asked for before that was answered is not drawn.
      var acts = 0;
      function load() {
        var was = acts, during = busy;
        KOS.get('/api/pet' + query(), function (err, v) {
          if (closed) return;
          if (during || busy || was !== acts) return;
          if (err || !v) return failed(err);
          show(v);
        });
      }
      // (two more of them are further down: start and what follows a new room)
      // What is done with it. A pet that would rather not ("Pip is asleep")
      // says so in its own line: only what can't be done at all comes back as
      // an error.
      // One at a time, and what is tapped meanwhile waits its turn: on the
      // Kindle a stroke takes most of a second to come back, and the stroke
      // after it, tapped before that, was dropped without a word (five leaves
      // for six strokes there, 27 Dec 2026). Up to six wait, in their order;
      // not a rub (loose: there is one for every thumb's width of the way),
      // nor what a sheet does and waits for (done). And what comes less than
      // a third of a second after the thing before it is the same touch: two
      // fingers at once, a palm on a tile and its head, one touch told twice
      // are one thing done, as they always were.
      var waiting = [], askedAt = 0;
      function act(body, done, loose) {
        var now = Date.now(), same = now - askedAt < 300;
        askedAt = now;
        if (busy) { if (!done && !loose && !same && waiting.length < 6) waiting.push(body); return; }
        send(body, done);
      }
      function send(body, done) { // (what waited is sent from here: its turn is no touch)
        busy = true;
        acts++;
        body.w = size.w;
        body.h = size.h;
        KOS.post('/api/pet/do', body, function (err, v) {
          busy = false;
          if (closed) return;
          if (err || !v) {
            waiting = [];
            if (!timer) later(1500); // (a look that came meanwhile was not drawn: the room asks once more)
            if (done) done(err || new Error('No answer')); else ui.toast(ui.said(err ? err.message : 'No answer'));
            return;
          }
          if (done) done(null, v);
          show(v);
          if (waiting.length) send(waiting.shift());
        });
      }
      function doing(what, more) {
        return function () {
          var body = { what: what }, k;
          for (k in more || {}) if (more.hasOwnProperty(k)) body[k] = more[k];
          act(body);
        };
      }
      // A list that is asked for before it is shown (its larder, its places):
      // one at a time, so a second tap while the first is on its way opens
      // nothing twice; and one that comes when something else has been opened
      // meanwhile, or the page is no longer in front, is not shown at all.
      function ask(path, cb) {
        if (asking) return;
        asking = true;
        KOS.get(path, function (err, d) {
          asking = false;
          if (closed || ui.hasOverlay() || !ctx.front(p)) return;
          cb(err, d);
        });
      }
      function failed(err) {
        room = null;
        mode = '';
        p.body.style.paddingBottom = '';
        p.setTitle('Companion');
        p.kosBar = '';
        p.setActions([]);
        ui.clear(p.body).appendChild(KOS.pet.sorry(err, 'The companion didn’t answer', start, 'pet'));
        p.refreshPager();
      }

      // ---------------------------------------------------------- its room

      // The six levels: one place to tap, which says them in words.
      function needsStrip() {
        var cells = h('div');
        needEls = {};
        U.each(NEEDS, function (id) {
          var bar = h('i', { style: 'width:0' });
          needEls[id] = bar;
          cells.appendChild(h('div', { cls: 'pt-need', 'data-need': id, html: KOS.icon(NEED_IC[id]) }, h('div', { cls: 'meter' }, bar)));
        });
        var el = h('div', { cls: 'pt-needs tap', role: 'button', 'aria-label': 'How it is', 'data-kind': 'how it is' }, cells);
        ui.tap(el, how);
        return el;
      }

      // What can be done for it: five tiles; in the tub, the bath's three.
      function tiles(f) {
        if (f && f.bath) return [
          { icon: 'bubbles', label: 'Soap', onclick: doing('soap') },
          { icon: 'drop', label: 'Rinse', onclick: doing('rinse') },
          { icon: 'towel', label: 'Dry', onclick: doing('dry') }
        ];
        // it hides in one of the apps (petgames.js): nothing can be done for somebody who isn't there
        if (f && f.hiding && KOS.petgames) return [
          { icon: 'door', label: 'Call out', onclick: function () { acts++; KOS.petgames.callOut(function (said) { if (said) ui.toast(said); load(); }); } }, // (acts: a look asked before this is not drawn after it)
          { icon: 'game', label: 'Games', onclick: function () { KOS.petgames.open(ctx); } }
        ];
        // it is at a friend's (petfriends.go): its room is empty for the hour
        if (f && f.visiting) return [
          { icon: 'door', label: 'Call home', onclick: callHome },
          { icon: 'heart', label: 'Friends', onclick: friends }
        ];
        return [
          { icon: 'bowl', label: 'Feed', onclick: larder },
          { icon: 'drop', label: 'Wash', onclick: wash },
          { icon: 'ball', label: 'Play', onclick: play },
          { icon: 'aid', label: 'Heal', onclick: heal },
          f && f.asleep ? { icon: 'sun', label: 'Wake', on: true, onclick: doing('wake') } : { icon: 'moon', label: 'Sleep', onclick: doing('sleep') }
        ];
      }
      function care(f) {
        var key = f && f.hiding ? 'hiding' : f && f.visiting ? 'visiting' : f && f.bath ? 'bath' : f && f.asleep ? 'asleep' : 'up';
        if (careEl.kosKey === key) return;
        careEl.kosKey = key;
        careEl.className = 'qs-grid pt-care ' + (key === 'bath' ? 'c3' : key === 'hiding' || key === 'visiting' ? 'c2' : 'c5');
        ui.clear(careEl);
        U.each(tiles(f), function (t) { careEl.appendChild(ui.tile(t)); });
        given();
      }
      // The biggest letters with larger targets leave the room less than a third of the page: its tiles, tall
      // then and mostly white, give what is missing (18 px on the Kindle in its serif, 30 Dec 2026), as much
      // above as below. Until then the page was a little too long there, and scrolled.
      function given() {
        U.each(careEl.querySelectorAll('.qs-tile > div'), function (b) {
          b.style.paddingTop = b.style.paddingBottom = '';
          if (!spare) return;
          var cs = window.getComputedStyle(b);
          b.style.paddingTop = Math.floor(parseFloat(cs.paddingTop)) - spare / 2 + 'px';
          b.style.paddingBottom = Math.floor(parseFloat(cs.paddingBottom)) - spare / 2 + 'px';
        });
      }
      // Its line has the height of two, whatever its name: a long one in the widest letters took a third
      // line and pushed the tiles off the page. It is written a little smaller then.
      function twoLines() {
        var em = parseFloat(window.getComputedStyle(lineEl).fontSize), most = em * (U.hasClass(lineEl, 'pt-says') ? 3 : 2.7) + 1.5, s;
        // (the size on its place, not on the words: smaller words in a place with large letters' line
        // stood 8 px above its middle)
        var cell = wordEl.parentNode;
        cell.style.fontSize = '';
        // (three smaller lines no higher than two of the usual ones: they stood a hair from the frame)
        for (s = 0.94; (lineEl.offsetHeight > most || wordEl.offsetHeight > 2.7 * em + 1.5) && s > 0.6; s -= 0.06) cell.style.fontSize = s.toFixed(2) + 'em';
      }

      // The room: its picture, a line, and what can be done. Built once for an
      // egg and once for what comes out of it; its picture is as large as the
      // page leaves, in whole pixels.
      function build(kind) {
        mode = kind;
        spare = 0;
        ui.clear(p.body);
        picEl = h('div', { cls: 'pt-in' });
        // (data-scene: a drawing of a place, for the pixel audit: nothing in it is "centred in its box")
        room = h('div', { cls: 'pt-pic pt-room', 'data-scene': 'room' }, picEl);
        // (its words in a span of their own, put on the middle of the place
        // by their ink: a serif's letters stood 2 px low, Mono's 2 px high and,
        // with the white round its full stop, 2.5 px to the left)
        wordEl = h('span');
        // (its line is the way into a talk with it, pettalk.js: its own words, in a frame of their own, and
        // the mark of a talk; an egg can't answer, and nobody who is out or hides)
        talkEl = kind === 'egg' ? null : h('span', { cls: 'pt-tk', html: KOS.icon('chat') });
        lineEl = h('div', { cls: 'pt-line' + (talkEl ? ' pt-says' : '') }, [h('span', null, wordEl), talkEl]);
        if (talkEl) {
          lineEl.setAttribute('role', 'button');
          ui.tap(lineEl, function () { if (U.hasClass(lineEl, 'pt-says')) KOS.pettalk.open(ctx); });
        }
        wordEl.kosCentre = function () {
          var cell = wordEl.parentNode;
          twoLines();
          wordEl.style.left = '0px';
          ui.inkCentre(wordEl, 'H', cell);
          // one line: across too (two lines are as wide as their place)
          if (wordEl.offsetHeight < 1.6 * (parseFloat(window.getComputedStyle(wordEl).lineHeight) || wordEl.offsetHeight)) ui.inkAcross(wordEl, cell);
        };
        var rest;
        if (kind === 'egg') {
          rest = h('div', null, [lineEl, h('div', { cls: 'btn-row pt-acts' }, h('button', { cls: 'btn primary', html: KOS.icon('heart') + 'Warm it', onclick: doing('stroke') }))]);
        } else {
          careEl = h('div');
          rest = h('div', null, [lineEl, needsStrip(), careEl]);
          care(null);
        }
        restEl = rest;
        // (nothing of it is seen before its picture is there: one drawing, not two)
        room.style.visibility = rest.style.visibility = 'hidden';
        p.body.appendChild(room);
        p.body.appendChild(rest);
        // What is left of the screen once the line and what is under it have
        // their place: measured with the room at no height (the gaps between
        // them are in it), so the page has nothing to scroll.
        var cs = window.getComputedStyle(p.body), sc = p.scroller;
        p.body.style.paddingBottom = cs.paddingTop; // as much room under it as above it (as ui.pictures does)
        var wide = Math.floor(p.body.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
        room.style.width = wide + 'px';
        room.style.height = '4px';
        var others = rest.getBoundingClientRect().bottom - room.getBoundingClientRect().bottom + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        // (its tiles end 0.3rem further down than they are seen to, and their margin takes that back, outside of
        // `rest`: not counted, there were 14 px more white under the tiles than above the room. 30 Dec 2026)
        if (careEl && kind !== 'egg') others += parseFloat(window.getComputedStyle(careEl).marginBottom) || 0;
        var free = Math.floor(sc.clientHeight - others) - 1;
        // (never lower than a good third of its width: the biggest text with larger targets leaves about that)
        var least = Math.round(wide * 0.36);
        if (careEl && kind !== 'egg' && free < least) { spare = Math.min(2 * Math.ceil((least - free) / 2), 2 * Math.floor(0.6 * rem())); given(); free += spare; }
        var tall = Math.max(least, Math.min(Math.round(wide * 0.82), free));
        room.style.height = tall + 'px';
        size = { w: Math.round((wide - 4) * ratio()), h: Math.round((tall - 4) * ratio()) };
      }

      // A finger rubbing it in the tub: each stretch of the way is one rub
      // (the soap while there is foam to make, then the towel).
      function rubbing(el) {
        var on = false, lx = 0, ly = 0, far = 0;
        function start(x, y) { on = true; lx = x; ly = y; far = 0; }
        function move(x, y) {
          if (!on) return;
          far += Math.abs(x - lx) + Math.abs(y - ly);
          lx = x; ly = y;
          if (far < 3 * rem()) return;
          far = 0;
          rubbedAt = Date.now(); // (and the tap that ends this is no rub more)
          act({ what: 'rub' }, null, true);
        }
        function stop() { on = false; }
        el.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY); }, false);
        el.addEventListener('touchmove', function (e) { if (e.touches.length) { move(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); } }, false);
        el.addEventListener('touchend', stop, false);
        el.addEventListener('touchcancel', stop, false);
        // (the mouse, all the Kindle sends, is let go anywhere: its web engine has no mouseleave, as ui.hold found)
        function up() { stop(); document.removeEventListener('mouseup', up, true); }
        el.addEventListener('mousedown', function (e) { if (e.button !== 0) return; start(e.clientX, e.clientY); document.addEventListener('mouseup', up, true); }, false);
        el.addEventListener('mousemove', function (e) { move(e.clientX, e.clientY); }, false);
      }

      // The places in its picture: built anew only when they have moved.
      function spots(list, f) {
        list = list || [];
        var key = JSON.stringify(list), r = ratio(), i;
        if (room.kosSpots === key) return;
        room.kosSpots = key;
        var old = room.querySelectorAll('.pt-spot');
        for (i = 0; i < old.length; i++) room.removeChild(old[i]);
        U.each(list, function (s) {
          var kind = f.age === 'egg' ? SPOT.egg : s['do'] === 'rub' ? SPOT.rub : s.id === 'pet' ? SPOT.asleep : SPOT[s.id];
          var el = h('div', {
            cls: 'pt-spot tap', role: 'button', 'aria-label': s.label, 'data-kind': kind, 'data-spot': s.id,
            style: 'left:' + (s.x / r) + 'px;top:' + (s.y / r) + 'px;width:' + (s.w / r) + 'px;height:' + (s.h / r) + 'px'
          });
          ui.tap(el, function () {
            // (a place that has gone with the look it belonged to does nothing more: picked up
            // by a held finger, its head is elsewhere, and the tap ending that hold stroked it)
            if (el.parentNode !== room || Date.now() - rubbedAt < 700) return;
            act({ what: s['do'] });
          });
          if (s['do'] === 'rub') rubbing(el);
          // held a while, it is picked up
          if (s.id === 'head' || s.id === 'tummy') ui.hold(el, doing('lift'));
          room.appendChild(el);
        });
      }

      function show(v) {
        view = v;
        KOS.pet.wears(!v.pet ? '' : v.pet.age === 'egg' ? 'egg' : v.pet.kind);
        if (!v.pet) { later(0); return choose(); }
        var f = v.pet, egg = f.age === 'egg', want = egg ? 'egg' : 'pet';
        if (!room || mode !== want) { // another room: its picture is asked for at that size
          build(want);
          if (size.w > 0) return load();
        }
        stale = false;
        p.setTitle(f.name, egg ? 'in its egg' : f.hiding ? 'is hiding' : f.visiting ? 'is out visiting' : 'the ' + f.kindName);
        // its leaves stand in the bar: the way to its things (an egg has none yet)
        var bar = egg ? 'egg' : 'leaves ' + (f.leaves || 0);
        if (p.kosBar !== bar) {
          p.kosBar = bar;
          // (where the bar is too narrow for all four, About goes behind "More" first, then its book, then its places: its leaves stay longest)
          p.setActions((egg ? [] : [{ icon: 'book', label: 'Its book', onclick: book }, { icon: 'door', label: 'Its places', onclick: places },
            { text: leavesOf(f.leaves || 0), label: 'Its things', onclick: things }])
            .concat([{ icon: 'info', label: 'About', onclick: about, yields: !egg }]));
        }
        if (room.kosPicture !== v.picture) { // the same look again: nothing to draw
          put(picEl, v.picture);
          room.kosPicture = v.picture;
        }
        spots(v.spots, f);
        room.setAttribute('data-age', f.age);
        room.setAttribute('data-mood', f.mood);
        room.setAttribute('data-night', v.night ? '1' : '0');
        room.setAttribute('data-place', f.where || 'room');
        var can = !!talkEl && !f.hiding && !f.visiting, says = can + f.line;
        if (talkEl) {
          U.toggleClass(lineEl, 'pt-says', can); // (first: its frame leaves its words less room)
          lineEl.setAttribute('aria-label', can ? 'Talk with ' + f.name : f.line);
        }
        if (lineEl.kosSaid !== says) { ui.put(wordEl, ui.lastTwo(ui.counts(f.line))); lineEl.kosSaid = says; ui.centreWords(wordEl); }
        if (!egg) {
          U.each(f.needs || [], function (n) {
            var bar = needEls[n.id], w = n.v + '%';
            if (!bar) return;
            if (bar.style.width !== w) bar.style.width = w;
            bar.parentNode.parentNode.setAttribute('aria-label', n.name + ': ' + n.word);
          });
          care(f);
        }
        if (room.style.visibility) room.style.visibility = restEl.style.visibility = '';
        p.refreshPager();
        later(v.next); // (counted from here, where it has been drawn: what is done or said is seen for its whole time, however long the answer took)
      }

      // ---------------------------------------------------------- caring

      // The larder: a shelf is a row under its name (until 29 Dec 2026 a column, and read as rows
      // a line said "Porridge, Apple, Nuts, Cake"). What it loves has a heart, what it was never
      // offered says "New", what it likes has its name alone. Above them, when it is hungry, the
      // one thing it would like now.
      function larder() {
        var f = view && view.pet;
        if (!f) return;
        ask('/api/pet/larder', function (err, l) {
          if (err || !l || !(l.groups instanceof Array)) return ui.toast(ui.said(err ? err.message : 'The larder is shut'));
          ui.sheet('Feed ' + f.name, function (el, close) {
            var box = h('div', { cls: 'pt-larder' }), pics = {}, rows = [], loved = [], fresh = [];
            function food(fd, wish) {
              var n = fd.taste || 0, words = [h('div', { cls: 'pt-cap', text: capital(fd.name) })];
              if (n === 2) words.push(h('div', { cls: 'pt-sub', html: KOS.icon('heart') }));
              else if (n !== 1) words.push(h('div', { cls: 'pt-sub muted', text: n ? 'No thanks' : 'New' }));
              var pic = h('div', { cls: 'pt-fpic' });
              var t = h('div', { cls: 'pt-food tap' + (wish ? ' pt-wish' : ''), role: 'button', 'aria-label': capital(fd.name) + ', ' + TASTE[String(n)].toLowerCase(), 'data-kind': 'a food', 'data-food': fd.id }, [
                pic, h('div', { cls: 'pt-fwords' }, h('div', null, words))
              ]);
              ui.tap(t, function () { close(); act({ what: 'feed', food: fd.id }); });
              (pics[fd.id] = pics[fd.id] || []).push(pic);
              return t;
            }
            function shelf(name, foods, wish) {
              // (three to a row; a shelf with more of them has a second row)
              var row = null;
              box.appendChild(h('div', { cls: 'caps section-title', text: name }));
              U.each(foods, function (fd, i) {
                if (i % 3 === 0) { row = h('div', { cls: 'pt-foods' }); rows.push(row); box.appendChild(row); }
                row.appendChild(food(fd, wish));
              });
            }
            U.each(l.groups, function (g) { U.each(g.foods, function (fd) { if (fd.taste === 2) loved.push(fd); else if (!fd.taste) fresh.push(fd); }); });
            if (!loved.length) loved = fresh; // (nothing it loves is known yet: something it never had)
            if (f.wish === 'food' && loved.length) shelf('What it would like now', [loved[KOS.time.now().getDate() % loved.length]], true);
            U.each(l.groups, function (g) { shelf(g.name, g.foods); });
            el.appendChild(box);
            var w = foodBoxes(box, rows, 3);
            if (!w) return;
            KOS.get('/api/pet/larder?w=' + Math.round(w * ratio()), function (err2, withPics) {
              if (err2 || !withPics || !box.parentNode) return;
              U.each(withPics.groups || [], function (g) { U.each(g.foods, function (fd) { U.each(pics[fd.id] || [], function (x) { put(x, fd.picture); }); }); });
            });
          }, OVER);
        });
      }
      function wash() {
        var f = view && view.pet;
        if (!f) return;
        ui.menu('Wash ' + f.name, [
          { label: 'Bath', sub: 'Soap, rinse and a towel', onclick: doing('bath') },
          { label: 'Brush teeth', sub: 'Best after a meal', onclick: doing('teeth') },
          // (what stands under these two changes with how it is: each is one control all the same)
          { label: 'Tidy up', kind: 'Tidy up', sub: !f.mess ? 'Nothing lies about' : f.mess === 1 ? 'Something lies on the floor' : f.mess + ' things lie on the floor', onclick: doing('tidy') },
          { label: 'Potty', kind: 'Potty', sub: f.trained ? f.name + ' goes by itself' : f.urgent ? f.name + ' has to go' : 'Some time after a meal', onclick: doing('toilet') }
        ], OVER);
      }
      // Its home: the places it can be sent to, each with a word about it (the
      // weather over the garden, the books in the library); where it is says so.
      function places() {
        var f = view && view.pet;
        if (!f) return;
        ask('/api/pet/places', function (err, l) {
          if (err || !l || !(l.places instanceof Array)) return ui.toast(ui.said(err ? err.message : 'No answer'));
          var items = [];
          U.each(l.places, function (pl) {
            // (what stands under a place changes with the weather, the books and where it is: one control all the same)
            items.push({ label: pl.name, kind: pl.name, sub: pl.here ? f.name + ' is here' : pl.sub, onclick: doing('go', { where: pl.id }) });
          });
          // and over to a Kindle this one knows (petfriends.go), on a page of its own
          items.push({ label: 'A friend\u2019s', kind: 'Friends', sub: f.visiting ? f.name + ' is here' : f.guest ? f.guest.name + ' is visiting' : 'Over to a Kindle you know, for an hour', onclick: friends });
          // and beside its owner: the time, with its own day under it (standby.js)
          if (KOS.standby && !KOS.kids.on()) items.push({ label: 'Beside the clock', kind: 'Beside the clock', sub: 'It keeps you company while the Kindle stands', onclick: function () { KOS.standby.show('pet'); } });
          ui.menu('Where to, ' + f.name + '?', items, OVER);
        });
      }
      // The games it knows: two from the first day, and one for each toy it has got.
      function play() {
        var f = view && view.pet;
        if (!f) return;
        var items = [];
        U.each(f.games || [], function (g) {
          // (what stands under a game changes once it is known to be its favourite: one control all the same)
          items.push({ label: g.name, kind: g.name, sub: g.fav ? 'Its favourite game' : g.sub, onclick: doing('play', { game: g.id }) });
        });
        items.push({ label: 'Tickle', sub: 'A giggle', onclick: doing('tickle') });
        items.push({ label: 'Pick up', sub: 'Up in the air, and close', onclick: doing('lift') });
        // games with turns, on a page of their own (petgames.js)
        if (KOS.petgames) items.push({ label: 'Games', kind: 'Games', sub: 'Pairs, catch, hide and seek, a riddle a day…', onclick: function () { KOS.petgames.open(ctx); } });
        ui.menu('Play with ' + f.name, items, OVER);
      }
      function heal() {
        var f = view && view.pet;
        if (!f) return;
        ui.menu('Look after ' + f.name, [
          { label: 'Thermometer', sub: 'See how it is', onclick: doing('check') },
          { label: 'Medicine', sub: 'One spoon, against a cold', onclick: doing('medicine') },
          { label: 'Tea', sub: 'Warm, and good for the tummy', onclick: doing('tea') }
        ], OVER);
      }
      // Its six levels, each with its word.
      function how() {
        var f = view && view.pet;
        if (!f || !f.needs) return;
        ui.sheet('How ' + f.name + ' is', function (el) {
          var list = h('div', { cls: 'list boxed pt-how' });
          U.each(f.needs, function (n) {
            var r = ui.row({ icon: NEED_IC[n.id], title: n.name, end: n.word });
            r.querySelector('.r-main').appendChild(meter(n.v));
            list.appendChild(r);
          });
          el.appendChild(list);
          // every bar as long as the others: the words after them have one width, the longest's
          var ends = list.querySelectorAll('.r-end'), most = 0, i;
          for (i = 0; i < ends.length; i++) most = Math.max(most, ends[i].offsetWidth);
          for (i = 0; i < ends.length; i++) ends[i].style.width = most + 'px';
        }, OVER);
      }

      // ---------------------------------------------------------- its friends
      // The Kindles this one knows (Beam, \u201cRemember this Kindle\u201d) are its neighbours: it walks over
      // for an hour, and a postcard of the two comes home with it (kernel/petfriends.go). The page
      // says who is where, whom it can visit and why not just now, and keeps the postcards.
      function callHome() {
        var f = view && view.pet;
        if (!f || !f.visiting || busy) return;
        ui.confirm('Call ' + f.name + ' home?', 'It is at ' + f.visiting.name + '\u2019s until ' + f.visiting.back + ', and comes home at once.', 'Call home', function () {
          acts++; // (a look asked before this is not drawn after it)
          KOS.post('/api/pet/friends', { home: true }, function (err) {
            if (closed) return;
            if (err) ui.toast(ui.said(err.message));
            load();
          });
        });
      }
      function friends() {
        var f = view && view.pet;
        if (!f) return;
        var fp = ui.page({ title: 'Friends' }), gone = false, sending = false;
        // the one it is with: its portrait, a line and a second one; act: a button under them
        function who(o, kind, title, sub, act) { return whoCard(o, kind, title, sub, act ? [{ icon: 'door', label: act.label, onclick: act.onclick }] : null); }
        function go(k, d) {
          if (sending) return;
          if (d.why) return ui.toast(ui.said(d.why));
          ui.confirm('Send ' + d.name + ' over?', d.name + ' walks over to \u201C' + k.name + '\u201D for an hour, with ' + leavesOf(d.gift) + ' as a present, and brings a postcard home. Its room is empty until then.', 'Send', function () {
            sending = true;
            acts++;
            KOS.post('/api/pet/friends', { visit: k.id }, function (err, now) {
              sending = false;
              if (gone) return;
              if (err) return ui.alert(d.name + ' stays at home', ui.said(err.message));
              stale = true; // (its room is another now)
              ui.toast(now && now.visiting ? d.name + ' is off to ' + now.visiting.name + '\u2019s.' : d.name + ' is on its way.');
              draw();
            });
          });
        }
        function draw() {
          var pw = Math.round(3.4 * rem());
          KOS.get('/api/pet/friends?w=' + Math.round(pw * ratio()), function (err, d) {
            if (gone) return;
            if (err || !d || !(d.list instanceof Array)) {
              ui.clear(fp.body);
              fp.body.appendChild(KOS.pet.sorry(err, 'Its friends didn\u2019t open', draw, 'heart'));
              return fp.refreshPager();
            }
            // the postcards are asked for as wide as the page is: once it is known how wide that is
            var cw = Math.max(120, Math.min(Math.round(15 * rem()), Math.floor(fp.body.clientWidth) - Math.round(2 * rem())));
            KOS.get('/api/pet/cards?w=' + Math.round((cw - 4) * ratio()), function (err2, c) {
              if (gone) return;
              paint(d, !err2 && c && c.cards instanceof Array ? c.cards : [], cw);
            });
          });
        }
        function paint(d, cards, cw) {
          var name = d.name || f.name;
          ui.clear(fp.body);
          if (d.visiting) {
            fp.body.appendChild(who(d.visiting, 'out visiting', name + ' is at ' + d.visiting.name + '\u2019s', '\u201C' + d.visiting.at + '\u201D \u00B7 back at ' + d.visiting.back,
              { label: 'Call ' + name + ' home', onclick: function () {
                acts++;
                KOS.post('/api/pet/friends', { home: true }, function (err) {
                  if (gone) return;
                  if (err) return ui.toast(ui.said(err.message));
                  stale = true;
                  ui.toast(name + ' is home again.');
                  draw();
                });
              } }));
          } else if (d.guest) {
            fp.body.appendChild(who(d.guest, 'a guest', d.guest.name + ' is here', 'From \u201C' + d.guest.at + '\u201D \u00B7 until ' + d.guest.back));
          }
          fp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Visit a friend' }));
          if (!d.list.length) {
            fp.body.appendChild(h('div', { cls: 'card soft', 'data-kind': 'no Kindle known', text: ui.said('No other Kindle is known yet. Beam something to another Kindle with KindleOS and leave \u201CRemember this Kindle\u201D on: after that, your companions can visit each other.') }));
          } else {
            if (d.why) fp.body.appendChild(h('div', { cls: 'small muted pt-why', text: ui.said(d.why) }));
            var list = h('div', { cls: 'list boxed' });
            U.each(d.list, function (k) {
              var r = ui.row({ icon: 'send', title: k.name, titleWrap: true, sub: 'An hour there, and a postcard home', wrap: true, chevron: !d.visiting && !d.guest && !d.why,
                onclick: function () {
                  if (d.visiting) return ui.toast(name + ' is out visiting already.');
                  if (d.guest) return ui.toast(name + ' has a visitor, and stays at home for them.');
                  go(k, { name: name, why: d.why, gift: d.gift });
                } });
              r.setAttribute('data-kind', 'a Kindle to visit');
              list.appendChild(r);
            });
            fp.body.appendChild(list);
          }
          fp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Postcards' }));
          if (!cards.length) {
            fp.body.appendChild(h('div', { cls: 'card soft', 'data-kind': 'no postcards', text: 'None yet. One comes home from every visit, and one stays where a visitor was.' }));
          }
          U.each(cards, function (c) {
            var pic = h('div', { cls: 'pt-pic pt-post', role: 'img', 'aria-label': c.label });
            pic.style.width = cw + 'px';
            pic.style.height = (Math.round(((cw - 4) * ratio() * 11 + 10) / 20) / ratio() + 4) + 'px';
            if (c.picture) put(pic, c.picture);
            fp.body.appendChild(h('div', { cls: 'card pt-card', 'data-kind': 'a postcard', 'data-card': c.id }, [
              pic, h('div', { cls: 'caps', text: dayName(c.day) }), h('div', { cls: 'pt-daytext', text: ui.said(c.text) })
            ]));
          });
          fp.setTitle('Friends', cards.length === 1 ? '1 postcard' : cards.length ? cards.length + ' postcards' : '');
          fp.refreshPager();
        }
        fp.onClose = function () { gone = true; };
        ctx.show(fp);
        draw();
      }

      // ---------------------------------------------------------- its book
      // What it has been and what it has found: its album, how it grew and
      // its collection. (They were rows of About until that sheet was longer
      // than the screen, and its buttons under the edge: 27 Dec 2026.)
      function book() {
        var f = view && view.pet;
        if (!f) return;
        var n = f.pictures || 0;
        var dn = f.diary || 0;
        ui.menu(f.name + '\u2019s book', [
          { label: 'Diary', kind: 'Diary', sub: dn === 1 ? '1 day' : dn ? dn + ' days' : 'Nothing written yet', onclick: diary },
          { label: 'Album', kind: 'Album', sub: n === 1 ? '1 picture' : n ? n + ' pictures' : 'No pictures yet', onclick: album },
          { label: 'Growth', kind: 'Growth', sub: f.height + ' \u00B7 ' + f.weight, onclick: growth },
          { label: 'Collection', kind: 'Collection', sub: f.finds + ' of ' + f.findsOf, onclick: collection },
          { label: 'Our story', kind: 'Story', sub: f.days ? 'From the first day to today' : 'It begins today', onclick: story },
          { label: 'Reading together', kind: 'Reading', sub: f.readPages === 1 ? '1 page' : f.readPages ? f.readPages + ' pages' : 'Nothing read yet', onclick: reading }
        ], OVER);
      }

      // ---------------------------------------------------------- our story
      // The days that counted, the oldest first, what has come together, and how
      // well they knew each other then and now (kernel/petlife.go, story).
      function story() {
        var sp = ui.page({ title: 'Our story' }), gone = false;
        function draw() {
          KOS.get('/api/pet/story', function (err, d) {
            if (gone) return;
            ui.clear(sp.body);
            if (err || !d || !(d.entries instanceof Array)) {
              sp.body.appendChild(KOS.pet.sorry(err, 'The page didn\u2019t open', draw, 'pet'));
              return sp.refreshPager();
            }
            sp.setTitle('Our story', 'Day ' + (d.days + 1));
            var list = h('div', { cls: 'pt-story', 'data-rows': d.entries.length });
            U.each(d.entries, function (e) {
              list.appendChild(kind(h('div', { cls: 'pt-st' }, [h('div', { cls: 'caps', text: dayName(e.day) }), h('div', { cls: 'pt-stt', text: ui.said(e.text) })]), 'a day of our story'));
            });
            sp.body.appendChild(list);
            if (d.now !== undefined && d.week) {
              sp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'How well I know you' }));
              sp.body.appendChild(h('div', { cls: 'list boxed' }, [
                ui.row({ title: 'After our first week', end: d.then === 1 ? '1 thing' : (d.then || 'No') + ' things' }),
                ui.row({ title: 'Today', end: d.now === 1 ? '1 thing' : (d.now || 'No') + ' things', chevron: true, onclick: knows })
              ]));
            }
            sp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'So far' }));
            var num = h('div', { cls: 'list boxed' });
            U.each(d.numbers || [], function (n) { num.appendChild(ui.row({ title: n.label, end: n.value })); });
            sp.body.appendChild(num);
            sp.refreshPager();
          });
        }
        sp.onShow = function () { if (!gone) draw(); };
        sp.onClose = function () { gone = true; };
        ctx.show(sp);
        draw();
      }

      // ---------------------------------------------------------- about it

      function about() {
        var f = view && view.pet;
        if (!f) return;
        ui.sheet(f.name, function (el, close) {
          var list = h('div', { cls: 'list boxed' });
          list.appendChild(ui.row({ title: 'Kind', end: capital(f.kindName) }));
          if (f.age === 'egg') {
            list.appendChild(ui.row({ title: 'Egg', end: f.hatched ? 'Opening' : f.warm + ' of ' + f.warmth + ' strokes' }));
            list.appendChild(ui.row({ title: 'Arrived', end: dateOf(f.egg) }));
          } else {
            // (the day it hatched stands under its age: with a line of its own About was taller than the screen once it had its page of what it knows)
            list.appendChild(ui.row({ title: 'Age', sub: 'Hatched on ' + dateOf(f.hatched), end: capital(f.age) + ' \u00B7 ' + days(f.days) }));
            if (f.shapeName) list.appendChild(ui.row({ title: f.shapeName, sub: capital(f.shapeWhy) }));
            // (its owner's to tell and to take back: not the child's, in the Kids profile)
            if (!KOS.kids.on()) list.appendChild(ui.row({ title: 'Your birthday', end: yearDay(f.yours) || 'Not told', chevron: true, onclick: function () { close(); yours(f); } }));
          }
          // what it holds about its owner, line by line (the owner's page: a child's Kindle shows none of it)
          if (f.age !== 'egg' && !KOS.kids.on()) list.appendChild(kind(ui.row({ title: 'What I know about you', chevron: true, onclick: function () { close(); knows(); } }), 'Knows'));
          // where else it shows itself, and Quiet (Settings › Companion; Settings is not a child's)
          if (!KOS.kids.on()) list.appendChild(ui.row({ title: 'Around KindleOS', end: KOS.pet.summary(), chevron: true, onclick: function () {
            close();
            KOS.shell.launch('settings', { section: 'companion', only: true }, { stack: true });
          } }));
          el.appendChild(list);
          // (to send it away or to call it otherwise is its owner's: a child looks after it)
          if (!KOS.kids.on()) el.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:1.1rem' }, [
            h('button', { cls: 'btn', html: KOS.icon('trash') + 'Say goodbye', onclick: function () { close(); goodbye(f); } }),
            h('button', { cls: 'btn primary', html: KOS.icon('edit') + 'Rename', onclick: function () { close(); rename(f); } })
          ]));
        }, OVER);
      }

      // Its owner's birthday: a day and a month, and no year. The pet keeps a
      // cake for the day; "Forget it" takes the day back.
      function yours(f) {
        ui.pickDay('Your birthday', { value: f.yours || '', none: f.yours ? 'Forget it' : '' }, function (md) {
          act({ what: 'yours', day: md }, function (err) { if (err) ui.alert('Not kept', err.message); });
        });
      }

      function nameCheck(v) {
        v = String(v).replace(/\s+/g, ' ').replace(/^ | $/g, '');
        if (!v) return 'Give it a name first.';
        return v.length > 24 ? 'A name has 24 letters at most.' : '';
      }
      function rename(f) {
        ui.prompt('Rename ' + f.name, { value: f.name, placeholder: 'Its name', max: 24, ok: 'Rename', check: nameCheck }, function (v) {
          act({ what: 'name', name: v }, function (err) { if (err) ui.alert('The name stays', err.message); });
        });
      }
      // Asked twice: the second time says what goes with it, and for how long it can be called back.
      function goodbye(f) {
        ui.confirm('Say goodbye to ' + f.name + '?', f.name + ' would move away, to a friend’s garden.', 'Go on', function () {
          ui.confirm('Really say goodbye?', 'Everything that is ' + f.name + '’s goes with it. For 30 days you can call ' + f.name + ' back; after that it stays there for good.', 'Say goodbye', function () {
            act({ what: 'goodbye', sure: true, keep: true }, function (err) {
              if (err) return ui.alert('Still here', err.message);
              ui.toast(f.name + ' has moved away');
            });
          }, true);
        }, true);
      }

      // ---------------------------------------------------------- its things

      // The shop and its wardrobe in one: every thing there is, under where it
      // goes. What it has got says so; the rest says what it takes. A thing is
      // seen on it, or in its room, before it is taken.
      function things() {
        if (!(view && view.pet)) return;
        var tp = ui.page({ title: 'Things', actions: [{ icon: 'leaf', label: 'Leaves', onclick: leaves }] }), gone = false, got = null, tiles = {};
        function mark(x) {
          var t = tiles[x.id], says = standing(x);
          if (!t || t.kosSays === says) return;
          t.kosSays = says;
          t.setAttribute('aria-label', capital(x.name) + ', ' + says.charAt(0).toLowerCase() + says.slice(1));
          t.setAttribute('data-state', x.on ? 'on' : x.owned ? 'own' : x.sold ? 'shop' : 'season');
          t.lastChild.className = 'pt-sub' + (x.on ? ' pt-on' : ' muted');
          ui.put(t.lastChild, says);
        }
        function took(t) {
          got = t;
          tp.setTitle('Things', leavesOf(t.leaves));
          U.each(t.groups, function (g) { U.each(g.things, function (x) { mark(x); }); });
        }
        // After a thing was got, put on or taken off: only what stands under the tiles changes.
        function change(body) {
          act(body, function (err) {
            if (err) return ui.alert('Not this time', err.message);
            KOS.get('/api/pet/things', function (err2, t) {
              if (gone || err2 || !t || !(t.groups instanceof Array)) return;
              took(t);
              tp.refreshPager();
            });
          });
        }
        function open(id) {
          var x = null, f = view && view.pet;
          U.each(got ? got.groups : [], function (g) { U.each(g.things, function (y) { if (y.id === id) x = y; }); });
          if (!x || !f) return;
          ui.sheet(capital(x.name), function (el, close) {
            var worn = !!WORN[x.slot], btn = null;
            var big = h('div', { cls: 'pt-pic pt-big', role: 'img', 'aria-label': worn || x.slot === 'toy' ? f.name + ' with the ' + x.name : f.name + '’s room with the ' + x.name });
            el.appendChild(big);
            el.appendChild(h('p', { text: x.line }));
            if (x.owned) {
              if (x.slot === 'toy') btn = h('button', { cls: 'btn primary block', 'data-kind': 'play with this toy', html: KOS.icon('ball') + 'Play', onclick: function () { close(); ctx.back(); act({ what: 'play', game: x.id }); } });
              else if (x.on) btn = h('button', { cls: 'btn block', 'data-kind': 'take this thing off', html: KOS.icon('close') + (worn ? 'Take it off' : 'Put it away'), onclick: function () { close(); change({ what: 'off', slot: x.slot }); } });
              else btn = h('button', { cls: 'btn primary block', 'data-kind': 'put this thing on', html: KOS.icon('check') + (worn ? 'Put it on' : 'Put it in its room'), onclick: function () { close(); change({ what: 'use', thing: x.id }); } });
            } else {
              // What it takes and what there is, as one line of words: two rows of
              // a list were more than the sheet holds at the biggest text with
              // larger targets (it scrolled, its button under the edge).
              var facts = 'It takes ' + leavesOf(x.price);
              if (!x.sold) facts += ', and the shop has it only in ' + x.when + '.';
              else {
                facts += ', and ' + f.name + ' has ' + (got.leaves || 'none') + '.';
                if (got.leaves >= x.price) btn = h('button', { cls: 'btn primary block', 'data-kind': 'get this thing', html: KOS.icon('leaf') + 'Get it', onclick: function () { close(); change({ what: 'buy', thing: x.id }); } });
                else btn = h('button', { cls: 'btn block', 'data-kind': 'how leaves come', html: KOS.icon('leaf') + 'How leaves come', onclick: function () { close(); leaves(); } });
              }
              el.appendChild(h('p', { cls: 'pt-take', text: facts }));
            }
            if (btn) el.appendChild(btn);
            // on it, half the sheet wide as a picture of the album; its room, wider than high
            var at = worn ? bigIn(el, big, 0.5, 1.1) : bigIn(el, big, 0.74, 0.8);
            if (!at) return;
            KOS.get('/api/pet/try?thing=' + encodeURIComponent(x.id) + '&w=' + Math.round((at.w - 4) * ratio()) + (worn ? '' : '&h=' + Math.round((at.h - 4) * ratio())), function (err, tried) {
              if (err || !tried || !big.parentNode) return;
              put(big, tried.picture);
            });
          });
        }
        function draw() {
          KOS.get('/api/pet/things', function (err, t) {
            if (gone) return;
            ui.clear(tp.body);
            tiles = {};
            if (err || !t || !(t.groups instanceof Array)) {
              tp.body.appendChild(KOS.pet.sorry(err, 'The shop didn’t open', draw, 'leaf'));
              return tp.refreshPager();
            }
            var grids = [], pics = {};
            U.each(t.groups, function (g, i) {
              tp.body.appendChild(h('div', { cls: 'caps pt-ch', style: i ? '' : 'margin-top:0', text: g.name }));
              var grid = h('div', { cls: 'pt-grid pt-shop' });
              U.each(g.things, function (x) {
                var pic = h('div', { cls: 'pt-pic' });
                var tile = h('div', { cls: 'pt-tile tap', role: 'button', 'data-kind': 'a thing', 'data-thing': x.id }, [pic, h('div', { cls: 'pt-cap', text: capital(x.name) }), h('div', { cls: 'pt-sub' })]);
                ui.tap(tile, function () { open(x.id); });
                tiles[x.id] = tile;
                pics[x.id] = pic;
                grid.appendChild(tile);
              });
              tp.body.appendChild(grid);
              grids.push(grid);
            });
            took(t);
            function widths() { var w = 0; U.each(grids, function (g) { w = even(g, 3, 1); }); return w; }
            // (a page that has become long enough to scroll is narrower by its bar: the widths are asked for once more)
            var w = widths();
            tp.refreshPager();
            w = widths();
            tp.refreshPager();
            if (!w) return;
            // the frames stand first, then their pictures
            KOS.get('/api/pet/things?w=' + Math.round((w - 4) * ratio()), function (err2, withPics) {
              if (gone || err2 || !withPics) return;
              U.each(withPics.groups || [], function (g) { U.each(g.things, function (x) { if (pics[x.id] && x.picture) put(pics[x.id], x.picture); }); });
              tp.refreshPager(); // (a picture can be a line higher than its frame was: the pages are counted again)
            });
          });
        }
        tp.onClose = function () { gone = true; };
        ctx.show(tp);
        draw();
      }

      // ---------------------------------------------------------- its leaves

      // Where its leaves came from, day by day, and what brings them.
      function leaves() {
        var lp = ui.page({ title: 'Leaves' }), gone = false;
        function key(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
        // (its days are its own clock's: the kernel says what it has as now)
        function when(day) {
          var now = KOS.time.of(view && view.now || Date.now()), m = /^(\d+)-(\d+)-(\d+)$/.exec(day);
          if (day === key(now)) return 'Today';
          if (day === key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
          // (a day of the calendar, at its noon: no clock's offset moves it to its neighbour)
          return m ? KOS.time.dateLong(new Date(+m[1], +m[2] - 1, +m[3], 12), 'other').replace(/^\S+, /, '') : day;
        }
        function draw() {
          KOS.get('/api/pet/leaves', function (err, l) {
            if (gone) return;
            ui.clear(lp.body);
            if (err || !l || !(l.days instanceof Array)) {
              lp.body.appendChild(KOS.pet.sorry(err, 'The list didn’t open', draw, 'leaf'));
              return lp.refreshPager();
            }
            lp.setTitle('Leaves', l.leaves + ' to spend');
            var sum = h('div', { cls: 'list boxed' });
            sum.appendChild(ui.row({ icon: 'leaf', title: 'To spend', end: String(l.leaves) }));
            sum.appendChild(ui.row({ icon: 'graph', title: 'Earned so far', end: String(l.earned) }));
            lp.body.appendChild(sum);
            lp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'Day by day' }));
            if (!l.days.length) lp.body.appendChild(h('p', { cls: 'muted', style: 'margin:0', text: 'No leaves yet. They come with what you do on this Kindle.' }));
            else {
              var days = h('div', { cls: 'list boxed', 'data-days': l.days.length });
              U.each(l.days, function (d) {
                var parts = [];
                // (a way stays whole with its number, and its dot with it: a line ends after a dot, nowhere else)
                U.each(d.from || [], function (x) { parts.push((x.name + ' ' + x.leaves).replace(/ /g, '\u00A0')); });
                days.appendChild(ui.row({ title: when(d.day), sub: parts.join('\u00A0\u00B7 '), wrap: true, end: '+' + d.total }));
              });
              lp.body.appendChild(days);
            }
            lp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'What brings them' }));
            var ways = h('div', { cls: 'list boxed' });
            U.each(l.ways || [], function (w) {
              ways.appendChild(ui.row({ title: w.name, sub: w.each === w.most ? leavesOf(w.most) + ' a day' : leavesOf(w.each) + ' each time, ' + w.most + ' a day at most', wrap: true }));
            });
            lp.body.appendChild(ways);
            lp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Leaves are counted when you look in, for up to two weeks back, and are never taken away.' }));
            lp.refreshPager();
          });
        }
        lp.onClose = function () { gone = true; };
        ctx.show(lp);
        draw();
      }

      // ---------------------------------------------------------- its album

      // One picture of each age it has been, and the ones its owner took.
      function album() {
        var ap = ui.page({ title: 'Album', actions: [{ icon: 'camera', label: 'Take a picture', onclick: snap }] }), gone = false;
        function snap() {
          act({ what: 'photo' }, function (err) {
            if (err) return ui.alert('No picture', err.message);
            ui.toast('In the album');
            draw();
          });
        }
        function caption(ph) { return ph.own ? dayOf(ph.at) : capital(ph.age); }
        function open(ph) {
          ui.sheet(caption(ph), function (el, close) {
            var big = h('div', { cls: 'pt-pic pt-big', role: 'img', 'aria-label': ph.label });
            el.appendChild(big);
            var list = h('div', { cls: 'list boxed' });
            list.appendChild(ui.row({ title: 'Age', end: capital(ph.age) + ' \u00B7 ' + (ph.days ? 'day ' + ph.days : 'its first day') }));
            list.appendChild(ui.row({ title: 'Taken', end: dateOf(ph.at) }));
            list.appendChild(ui.row({ title: 'Size', end: ph.height + ' \u00B7 ' + ph.weight }));
            el.appendChild(list);
            // (the pictures are its owner's to throw away: not the child's, in the Kids profile)
            if (ph.own && !KOS.kids.on()) el.appendChild(h('button', { cls: 'btn block', html: KOS.icon('trash') + 'Take it out', onclick: function () {
              close();
              ui.confirm('Take this picture out?', 'It leaves the album for good.', 'Take it out', function () {
                act({ what: 'unphoto', id: ph.id }, function (err) {
                  if (err) return ui.alert('Still in the album', err.message);
                  draw();
                });
              }, true);
            } }));
            // as in the chooser: half the sheet, smaller where the words take more
            var at = bigIn(el, big, 0.5, 1.1);
            if (!at) return;
            var w = at.w;
            KOS.get('/api/pet/album?w=' + Math.round((w - 4) * ratio()), function (err, got) {
              if (err || !got || !big.parentNode) return;
              U.each(got.photos || [], function (x) { if (x.id === ph.id) put(big, x.picture); });
            });
          });
        }
        function draw() {
          KOS.get('/api/pet/album', function (err, a) {
            if (gone) return;
            ui.clear(ap.body);
            if (err || !a || !(a.photos instanceof Array)) {
              ap.body.appendChild(KOS.pet.sorry(err, 'The album didn’t open', draw, 'camera'));
              return ap.refreshPager();
            }
            ap.setTitle('Album', a.photos.length === 1 ? '1 picture' : a.photos.length + ' pictures');
            if (!a.photos.length) {
              ap.body.appendChild(ui.empty('camera', 'No pictures yet', 'The first one is taken when it is out of its egg.'));
              return ap.refreshPager();
            }
            var grid = h('div', { cls: 'pt-grid', style: 'margin-top:0' }), pics = {};
            U.each(a.photos, function (ph) {
              var pic = h('div', { cls: 'pt-pic' });
              var t = h('div', { cls: 'pt-tile tap', role: 'button', 'aria-label': ph.label, 'data-kind': ph.own ? 'a picture of mine' : 'a picture of an age' }, [
                pic, h('div', { cls: 'pt-cap', text: caption(ph) }), h('div', { cls: 'pt-sub muted', text: ph.own ? capital(ph.age) + ', day ' + ph.days : ph.days ? 'Day ' + ph.days : 'Its first day' })
              ]);
              ui.tap(t, function () { open(ph); });
              pics[ph.id] = pic;
              grid.appendChild(t);
            });
            ap.body.appendChild(grid);
            // (a page that has become long enough to scroll is narrower by its bar: the widths are asked for once more)
            var w = even(grid, 3, 1.1);
            ap.refreshPager();
            w = even(grid, 3, 1.1);
            ap.refreshPager();
            if (!w) return;
            KOS.get('/api/pet/album?w=' + Math.round((w - 4) * ratio()), function (err2, withPics) {
              if (gone || err2 || !withPics) return;
              U.each(withPics.photos || [], function (x) { if (pics[x.id] && x.picture) put(pics[x.id], x.picture); });
            });
          });
        }
        ap.onClose = function () { gone = true; };
        ctx.show(ap);
        draw();
      }

      // ---------------------------------------------------------- its growth

      // Its height and weight over its days: a bar for each day its owner
      // looked in, or for as many of them as there is room.
      // Its book: what it has found so far, row by row. Nothing in it is a
      // task: what is still to find is counted, never named.
      function collection() {
        var cp = ui.page({ title: 'Collection' }), gone = false;
        function draw() {
          KOS.get('/api/pet/collection', function (err, b) {
            if (gone) return;
            ui.clear(cp.body);
            if (err || !b || !(b.groups instanceof Array)) {
              cp.body.appendChild(KOS.pet.sorry(err, 'The collection didn\u2019t open', draw, 'star'));
              return cp.refreshPager();
            }
            cp.setTitle('Collection', b.have + ' of ' + b.of);
            U.each(b.groups, function (g, i) {
              cp.body.appendChild(h('div', { cls: 'caps pt-ch', style: i ? '' : 'margin-top:0', text: g.name }));
              var list = h('div', { cls: 'list boxed', 'data-rows': (g.rows || []).length });
              U.each(g.rows || [], function (r) {
                // (a name stays whole: a line ends after a comma, nowhere else; "Half-moon glasses" broke at its hyphen, 27 Dec 2026)
                var row = ui.row({ title: r.name, sub: (r.found || []).join(', ') || 'Nothing yet', wrap: true, end: r.have + ' of ' + r.of });
                var sub = row.querySelector('.r-sub');
                if (sub && (r.found || []).length) {
                  ui.clear(sub);
                  U.each(r.found, function (n, j) {
                    sub.appendChild(h('span', { cls: 'pt-whole', text: String(n) + (j < r.found.length - 1 ? ',' : '') }));
                    if (j < r.found.length - 1) sub.appendChild(document.createTextNode(' '));
                  });
                }
                list.appendChild(row);
              });
              cp.body.appendChild(list);
            });
            cp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'It fills by living with ' + b.name + '. What is in it stays in it.' }));
            cp.refreshPager();
          });
        }
        cp.onClose = function () { gone = true; };
        ctx.show(cp);
        draw();
      }

      function growth() {
        var gp = ui.page({ title: 'Growth' }), gone = false, BARS = 24;
        function chart(marks, key) {
          var picked = [], i, n = marks.length, most = 0;
          if (n <= BARS) picked = marks.slice();
          else for (i = 0; i < BARS; i++) picked.push(marks[Math.round(i * (n - 1) / (BARS - 1))]);
          U.each(picked, function (m) { most = Math.max(most, m[key]); });
          var row = h('tr');
          for (i = 0; i < Math.max(picked.length, 12); i++) {
            row.appendChild(h('td', null, h('div', { cls: 'pt-col' }, picked[i] ? h('i', { style: 'height:' + Math.max(2, Math.round(100 * picked[i][key] / (most || 1))) + '%' }) : null)));
          }
          return h('table', { cls: 'pt-chart', 'data-bars': picked.length }, h('tbody', null, row));
        }
        function axis(marks) {
          var first = marks[0].d, last = marks[marks.length - 1].d;
          // (fewer bars than places: the last bar is not at the right edge, and no day is said there)
          return h('div', { cls: 'pt-axis muted' }, [h('span', { text: 'Day ' + first }), h('span', { text: marks.length >= 12 && last - first > 1 ? 'Day ' + Math.round((first + last) / 2) : '' }), h('span', { text: marks.length >= 12 ? 'Day ' + last : '' })]);
        }
        function draw() {
          KOS.get('/api/pet/growth', function (err, g) {
            if (gone) return;
            ui.clear(gp.body);
            if (err || !g || !(g.marks instanceof Array)) {
              gp.body.appendChild(KOS.pet.sorry(err, 'The chart didn’t open', draw, 'graph'));
              return gp.refreshPager();
            }
            if (!g.marks.length) {
              gp.body.appendChild(ui.empty('graph', 'Nothing to measure yet', 'Its height and weight are noted from the day it is out of its egg.'));
              return gp.refreshPager();
            }
            gp.setTitle('Growth', days(g.days));
            var list = h('div', { cls: 'list boxed' });
            list.appendChild(ui.row({ icon: 'ruler', title: 'Height', end: g.height }));
            list.appendChild(ui.row({ icon: 'weight', title: 'Weight', end: g.weight }));
            gp.body.appendChild(list);
            gp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'Height' }));
            gp.body.appendChild(chart(g.marks, 'mm'));
            gp.body.appendChild(axis(g.marks));
            gp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'Weight' }));
            gp.body.appendChild(chart(g.marks, 'g'));
            gp.body.appendChild(axis(g.marks));
            gp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: g.marks.length > BARS ? 'Each bar is a day you looked in; of ' + g.marks.length + ' such days, ' + BARS + ' are shown.' : 'Each bar is a day you looked in.' }));
            gp.refreshPager();
          });
        }
        gp.onClose = function () { gone = true; };
        ctx.show(gp);
        draw();
      }

      // ---------------------------------------------------------- reading together
      // (kernel/petread.go.) What KindleOS's reader counted for it: the book
      // in hand, the days in a row (one off in seven is forgiven), pages and
      // time, the words that were looked up, its notes on the books finished
      // together and its idea for the next one.
      function span(min) {
        min = Math.round(min);
        if (min < 60) return min + ' min';
        var hh = Math.floor(min / 60), m = min % 60;
        return hh + ' h' + (m && hh < 20 ? ' ' + m + ' min' : '');
      }
      function kind(row, what) { row.setAttribute('data-kind', what); return row; }

      // ------------------------------------------------------------ its diary
      // The days together, a card a day, the newest first. A day is written
      // by the kernel when it is over (petdiary.go) and never changes after;
      // today's card shows the day as far as it has come. A Sunday's card
      // ends with its letter. A tap on a card: the page can be torn out (the
      // owner's: a child reads, and tears nothing).
      function dayName(day) {
        var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day || '');
        return m ? KOS.time.dateLong(new Date(+m[1], +m[2] - 1, +m[3], 12), 'other') : String(day);
      }
      function diary() {
        var dp = ui.page({ title: 'Diary' }), gone = false, shown = [], more = false, on = [], name = '', loading = false;
        function card(pg) {
          var parts = [h('div', { cls: 'caps', text: dayName(pg.day) + (pg.today ? ' \u00B7 Today' : '') }), h('div', { cls: 'pt-daytext', text: ui.said(pg.text) })];
          if (pg.letter) parts.push(h('div', { cls: 'pt-letter', text: pg.letter }));
          var c = h('div', { cls: 'card pt-day' + (KOS.kids.on() ? '' : ' tap'), 'data-day': pg.day }, parts);
          if (!KOS.kids.on()) {
            c.setAttribute('role', 'button');
            c.setAttribute('aria-label', dayName(pg.day));
            ui.tap(c, function () { tear(pg); });
          }
          return c;
        }
        function tear(pg) {
          if (ui.hasOverlay()) return; // (a second finger on the card: one menu)
          ui.menu(dayName(pg.day), [{ icon: 'trash', label: 'Tear this page out', kind: 'Tear', sub: 'It is gone for good, and this day is not written again', onclick: function () {
            ui.confirm('Tear this page out?', 'The page of ' + dayName(pg.day) + ' is gone for good. The other days stay as they are.', 'Tear it out', function () {
              KOS.api('POST', '/api/pet/diary', { tear: pg.day }, function (err) {
                if (err) return ui.toast(err.message || 'The page is still there.');
                ui.toast('The page is out.');
                draw();
              });
            }, true);
          } }], OVER);
        }
        function paint() {
          ui.clear(dp.body);
          if (!shown.length) {
            dp.setTitle('Diary');
            dp.body.appendChild(ui.empty('book', 'Nothing written yet', name + ' writes a page at the end of each day you spend together.'));
            return dp.refreshPager();
          }
          if (on.length) {
            dp.body.appendChild(h('div', { cls: 'caps pt-ch', style: 'margin-top:0', text: 'On this day' }));
            U.each(on, function (o) {
              dp.body.appendChild(h('div', { cls: 'card soft pt-day', 'data-ago': o.ago }, [h('div', { cls: 'caps', text: o.ago + ' \u00B7 ' + dayName(o.day) }), h('div', { cls: 'pt-daytext', text: ui.said(o.text) })]));
            });
            dp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'Day by day' }));
          }
          U.each(shown, function (pg) { dp.body.appendChild(card(pg)); });
          if (more) {
            // A tap shows at once that it was taken, and a second one while the days are on their
            // way asks for nothing: asked for twice, the same thirty days stood there twice (a whole
            // run on a busy computer, 28 Dec 2026; a slow Kindle gives a finger the same time).
            var eb = h('button', { cls: 'btn', text: 'Earlier days', onclick: function () {
              if (loading) return;
              eb.disabled = true;
              load(shown[shown.length - 1].day, function () { eb.disabled = false; });
            } });
            dp.body.appendChild(h('div', { cls: 'btn-row' }, [eb]));
          }
          dp.refreshPager();
        }
        // failed: the earlier days didn't come (the page stays as it is)
        function load(before, failed) {
          loading = true;
          KOS.get('/api/pet/diary' + (before ? '?before=' + encodeURIComponent(before) : ''), function (err, d) {
            loading = false;
            if (gone) return;
            if (err || !d || !(d.pages instanceof Array)) {
              if (before && failed) failed();
              if (before) return ui.toast(err && err.message || 'The earlier days didn\u2019t open.');
              ui.clear(dp.body);
              dp.body.appendChild(KOS.pet.sorry(err, 'The diary didn\u2019t open', draw, 'book'));
              return dp.refreshPager();
            }
            name = d.name || '';
            if (!before) { shown = []; on = d.onThisDay || []; }
            shown = shown.concat(d.pages);
            more = !!d.more;
            var n = (d.count || 0) + (shown.length && shown[0].today ? 1 : 0);
            if (n) dp.setTitle('Diary', days(n));
            paint();
          });
        }
        function draw() { load(''); }
        dp.onClose = function () { gone = true; };
        ctx.show(dp);
        draw();
      }

      // ----------------------------------------------- what it knows about you
      // Every line it holds about its owner, each with where it has it from
      // (petknows.go). A tap strikes a line out; what was struck out stands
      // below and can be known again. The field tells it something new.
      function knows() {
        var kp = ui.page({ title: 'What I know' }), gone = false, whole = {}; // (the groups unfolded)
        function send(body, ok) {
          KOS.api('POST', '/api/pet/knows', body, function (err, k) {
            if (KOS.petask) KOS.petask.untold(); // (what the Ask page remembers of its answers is old now)
            if (gone) return;
            if (err) return ui.toast(err.message || 'That didn\u2019t work.');
            if (ok) ui.toast(ok);
            paint(k);
          });
        }
        function after(id, k) {
          var n = k.name, words = 0;
          U.each(k.facts, function (f) { var m = f.id === 'words' && /(\d+) word/.exec(f.text); if (m) words = +m[1]; });
          if (/^told:/.test(id)) return n + ' forgets the sentence.';
          if (/^day:/.test(id)) return n + ' won\u2019t ask how it was.';
          if (/^tip:/.test(id)) return n + ' may bring it up again.';
          return ({ name: n + ' calls you \u201Cyou\u201D from now on.', birthday: n + ' forgets the day, and keeps no cake for it.',
            bedtime: n + ' keeps its own bedtime: nine in the evening.', sky: 'Its garden gets the sky of the season.',
            book: n + ' still reads along, and keeps no book\u2019s name.', words: n + ' forgets the ' + (words === 1 ? 'word' : words + ' words') + ' it keeps, and keeps no new ones.',
            author: n + ' stops saying so.', habit: n + ' stops saying so.', focus: n + ' stops saying so.', done: n + ' stops saying so.', busy: n + ' stops saying so.',
            reads: n + ' forgets what it counted, and stops counting.', looks: n + ' forgets what it counted, and stops counting.', game: n + ' stops saying so.' })[id] || '';
        }
        function strike(id, text, k) {
          if (ui.hasOverlay()) return; // (a second finger on the line: one question)
          ui.confirm('Strike it out?', U.quote(text) + ' ' + after(id, k), 'Strike out', function () { send({ strike: id }, 'Struck out.'); }, true);
        }
        function paint(k) {
          ui.clear(kp.body);
          kp.setTitle('What I know', 'about you');
          kp.body.appendChild(h('div', { cls: 'small muted pt-kn-top', text: ui.said(k.name + ' keeps this about you and nothing else, and it stays on this Kindle. Tap a line to strike it out.') }));
          if (k.room > 0) {
            var tell = ui.adder('Tell ' + k.name + ' something', function (text) { send({ tell: text }, k.name + ' will remember.'); });
            kp.body.appendChild(tell);
            ui.hintFits(tell.querySelector('input'), 'Tell it something');
          }
          // What it was told stands in groups (people, likes, days…), what has a day of its own first,
          // and what it noticed by itself after that: 200 sentences in one list are no page to read.
          var first = true;
          function group(name, rows) {
            if (!rows.length) return;
            kp.body.appendChild(h('div', { cls: 'caps pt-ch', style: first ? 'margin-top:0.9rem' : '', text: name }));
            first = false;
            var l = h('div', { cls: 'list boxed', 'data-rows': rows.length, 'data-group': name });
            U.each(rows, function (r) { l.appendChild(r); });
            kp.body.appendChild(l);
          }
          group('Coming up', (k.days || []).map(function (d) {
            return kind(ui.row({ title: d.text, sub: d.sub, wrap: true, titleWrap: true, onclick: function () { strike('day:' + d.id, d.text, k); } }), 'day');
          }));
          U.each(k.groups || [], function (g) {
            // (a long group is folded: two hundred sentences at the largest text were over ninety screens)
            var l = k.told.filter(function (t) { return t.group === g.id; }), all = l.length, few = all > 14 && !whole[g.id];
            var rows = (few ? l.slice(0, 10) : l).map(function (t) {
              return kind(ui.row({ title: U.quote(t.text), sub: 'You told me', wrap: true, titleWrap: true, onclick: function () { strike('told:' + t.id, t.text, k); } }), 'told');
            });
            if (few) rows.push(kind(ui.row({ title: 'Show all ' + all, chevron: true, onclick: function () { whole[g.id] = true; paint(k); } }), 'show all ' + g.id));
            group(g.name, rows);
          });
          group('Noticed', k.facts.map(function (f) {
            return kind(ui.row({ title: f.text, sub: f.from, wrap: true, titleWrap: true, onclick: function () { strike(f.id, f.text, k); } }), f.id);
          }));
          var all = k.facts.length + k.told.length + (k.days || []).length;
          // (its words in the middle of their box by their ink, in every font: ui.mid)
          if (!all) kp.body.appendChild(h('div', { cls: 'card soft pt-kn-none' }, [ui.mid(ui.said(k.name + ' knows nothing about you yet.'))]));
          if (k.struck.length) {
            kp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'Struck out' }));
            var gone2 = h('div', { cls: 'list boxed', 'data-rows': k.struck.length });
            U.each(k.struck, function (s) {
              var row = kind(ui.row({ title: s.name, end: 'Know again', onclick: function () { send({ back: s.id }, k.name + ' may know it again.'); } }), 'back:' + s.id);
              U.addClass(row, 'pt-struck');
              gone2.appendChild(row);
            });
            kp.body.appendChild(gone2);
          }
          kp.body.appendChild(h('div', { cls: 'caps pt-ch', text: 'How it learns' }));
          var ways = h('div', { cls: 'list boxed' });
          ways.appendChild(ui.row({ title: 'What it looks at', sub: 'Reading, habits, your calendar: a switch each', wrap: true, chevron: true, onclick: function () { KOS.shell.launch('settings', { section: 'petlooks', only: true }, { stack: true }); } }));
          if (k.told.length) ways.appendChild(kind(ui.row({ title: 'Forget all you told it', sub: k.told.length === 1 ? 'One sentence' : k.told.length + ' sentences of ' + (k.told.length + k.room), onclick: function () {
            if (ui.hasOverlay()) return;
            ui.confirm('Forget all of it?', 'Everything you told ' + k.name + ' is gone for good. What it noticed by itself stays, and your talks stay.', 'Forget it', function () { send({ strike: 'told' }, 'Forgotten.'); }, true);
          } }), 'forget told'));
          kp.body.appendChild(ways);
          kp.refreshPager();
        }
        function draw() {
          KOS.get('/api/pet/knows', function (err, k) {
            if (gone) return;
            if (err || !k || !(k.facts instanceof Array)) {
              ui.clear(kp.body);
              kp.body.appendChild(KOS.pet.sorry(err, 'The page didn\u2019t open', draw, 'user'));
              return kp.refreshPager();
            }
            paint(k);
          });
        }
        kp.onShow = function () { if (!gone) draw(); };
        kp.onClose = function () { gone = true; };
        ctx.show(kp);
        draw();
      }

      function reading() {
        var rp = ui.page({ title: 'Reading together' }), gone = false, skip = 0;
        // (a book is a door into the Library: only where the Library may be opened, which a child's profile decides)
        var lib = KOS.kids.allows('library');
        function open(b) { KOS.shell.launch('library', { open: { path: b.path, title: b.title }, only: true }, { stack: true }); }
        function draw() {
          KOS.get('/api/pet/read' + (skip ? '?skip=' + skip : ''), function (err, r) {
            if (gone) return;
            ui.clear(rp.body);
            if (err || !r || !r.level) {
              rp.body.appendChild(KOS.pet.sorry(err, 'Its reading didn\u2019t open', draw, 'book'));
              return rp.refreshPager();
            }
            rp.setTitle('Reading together', r.level.name);
            function head(t, first) { rp.body.appendChild(h('div', { cls: 'caps pt-ch', style: first ? 'margin-top:0' : '', text: t })); }
            function box() { return rp.body.appendChild(h('div', { cls: 'list boxed' })); }
            var l, now = r.now, st = r.streak || {}, week = r.week || [], on = 0, mins = 0;
            U.each(week, function (m) { if (m > 0) on++; mins += m; });

            head('Reading now', true);
            l = box();
            if (now) {
              var left = now.left ? 'about ' + span(now.left) + ' left' : now.daysLeft ? (now.daysLeft === 1 ? 'about a day left' : 'about ' + now.daysLeft + ' days left') : '';
              l.appendChild(kind(ui.row({ icon: 'book', title: now.title, sub: Math.round(now.percent) + '%' + (left ? '  \u00B7  ' + left : ''), chevron: lib, onclick: lib ? function () { open(now); } : null }), 'the book in hand'));
            } else {
              l.appendChild(kind(ui.row({ icon: 'book', title: 'Nothing in progress', sub: 'Open a book: ' + r.name + ' reads along', chevron: lib, onclick: lib ? function () { KOS.shell.launch('library', null, { stack: true }); } : null }), 'the book in hand'));
            }
            if (r.next && lib) {
              head('What next?');
              l = box();
              l.appendChild(kind(ui.row({ icon: 'bookmark', title: r.next.title, sub: r.next.why + (r.next.author && r.next.why.indexOf(r.next.author) < 0 ? '  \u00B7  ' + r.next.author : ''), chevron: true, onclick: function () { open(r.next); } }), 'its idea for the next book'));
              l.appendChild(kind(ui.row({ icon: 'refresh', title: 'Another idea', onclick: function () { skip++; draw(); } }), 'another idea'));
            }

            head('Together');
            l = box();
            l.appendChild(kind(ui.row({ icon: 'calendar', title: 'Days in a row', sub: st.forgiven ? 'One rest day forgiven' : st.today ? 'Today is in' : st.days ? 'A few pages today keep it going' : 'A few pages start one', end: days(st.days || 0) }), 'the streak'));
            l.appendChild(ui.row({ icon: 'graph', title: 'This week', sub: on === 1 ? '1 day of 7' : on + ' days of 7', end: span(mins) }));
            l.appendChild(ui.row({ icon: 'book', title: 'Pages', end: String(r.pages) }));
            l.appendChild(ui.row({ icon: 'clock', title: 'Time', end: span(r.minutes) }));
            l.appendChild(kind(ui.row({ icon: 'star', title: r.level.name, sub: r.level.next ? (r.level.to === 1 ? '1 page' : r.level.to + ' pages') + ' to \u201C' + r.level.next + '\u201D' : 'There is no higher one' }), 'the reading level'));

            head('Words and questions');
            l = box();
            l.appendChild(kind(ui.row({ icon: 'dictionary', title: 'Words', sub: r.words ? r.known + ' of ' + r.words + ' known' : 'Look one up in a book: ' + r.name + ' keeps it', end: r.words ? String(r.words) : '', chevron: true, onclick: words }), 'its words'));
            l.appendChild(ui.row({ icon: 'quote', title: 'Chapter questions', sub: r.quizzes ? (r.quizzes === 1 ? '1 round' : r.quizzes + ' rounds') : 'Behind ' + r.name + '\u2019s button in a book\u2019s menu', end: r.asked ? r.right + ' of ' + r.asked : '' }));

            // what it makes of the names in this book (said at a chapter's end)
            var minds = h('div', { cls: 'level' });
            rp.body.appendChild(minds);
            if (r.now && r.now.path) KOS.get('/api/pet/minds?path=' + encodeURIComponent(r.now.path), function (e3, m) {
              if (gone || e3 || !m || !(m.minds || []).length || !document.body.contains(minds) || minds.firstChild) return;
              minds.appendChild(h('div', { cls: 'caps pt-ch', text: 'What I make of them' }));
              var ml = h('div', { cls: 'list boxed', 'data-rows': m.minds.length });
              U.each(m.minds, function (x) { ml.appendChild(kind(ui.row({ title: x.name, sub: x.text, wrap: true }), 'an opinion')); });
              minds.appendChild(ml);
              rp.refreshPager();
            });

            if ((r.finished || []).length) {
              head('Finished together');
              l = box();
              l.setAttribute('data-rows', r.finished.length);
              U.each(r.finished, function (b) {
                l.appendChild(kind(ui.row({ title: b.title, sub: b.note || b.author || '', wrap: true }), 'a finished book'));
              });
            }
            rp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Counted in KindleOS\u2019s own reader, a page read from top to foot. It stays on this Kindle.' }));
            rp.refreshPager();
          });
        }
        rp.onShow = function () { if (!gone) draw(); };
        rp.onClose = function () { gone = true; };
        ctx.show(rp);
        draw();
      }

      // Its words: what was looked up in a book. It asks them later, three
      // answers to choose from; right three times, a word is known.
      function words() {
        var wp = ui.page({ title: 'Words' }), gone = false;
        function btn(label, fn, cls) { return h('button', { cls: 'btn' + (cls ? ' ' + cls : ''), text: label, onclick: fn }); }
        function one(w, d) {
          ui.sheet(w.w, function (el, close) {
            el.appendChild(h('p', { cls: 'pt-mean', text: w.g }));
            var facts = [w.from ? 'From \u201C' + w.from + '\u201D' : '', w.asked ? 'Asked ' + (w.asked === 1 ? 'once' : w.asked + ' times') + ', right ' + (w.right === 1 ? 'once' : w.right + ' times') : 'Not asked yet', w.card ? 'A flashcard too' : ''].filter(function (x) { return x; });
            // (each fact whole on its line: "… · Not / asked yet" in Mono at 140 %)
            var fl = h('div', { cls: 'small muted' });
            fl.innerHTML = U.esc(ui.facts(facts));
            el.appendChild(fl);
            el.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:1.1rem' }, [
              btn('Forget it', function () {
                close();
                KOS.post('/api/pet/words', { forget: w.w }, function (err) {
                  if (gone) return;
                  if (err) return ui.toast(ui.said(err.message));
                  draw();
                  ui.toast('\u201C' + w.w + '\u201D forgotten', { action: 'Undo', onaction: function () { KOS.post('/api/pet/words', { add: { w: w.w, g: w.g, from: w.from || '' } }, function () { if (!gone) draw(); }); } });
                });
              }),
              btn('Close', close, 'primary')
            ]));
          });
        }
        // those that are no flashcards yet, into the deck the held word's cards go to ("Words", if there is none)
        function toCards(d, fresh) {
          var db = KOS.kv('cards');
          db.get('decks', function (err, l) {
            if (gone) return;
            if (err) return ui.toast('Couldn\u2019t save the cards');
            l = (l || []).slice();
            var want = d.deck || db.peek('wordDeck', ''), deck = null;
            U.each(l, function (x) { if (x.id === want) deck = x; });
            if (!deck) U.each(l, function (x) { if (!deck && x.name === 'Words') deck = x; });
            if (!deck) { deck = { id: U.uid(), name: 'Words', cards: [], created: Date.now() }; l.unshift(deck); }
            deck.cards = (deck.cards || []).concat(fresh.map(function (w) { return { id: U.uid(), front: w.w, back: w.g }; }));
            deck.updated = Date.now();
            db.put('decks', l, function (e2) {
              if (gone) return;
              if (e2) return ui.toast('Couldn\u2019t save the cards');
              db.put('wordDeck', deck.id);
              KOS.post('/api/pet/words', { cards: fresh.map(function (w) { return w.w; }), deck: deck.id }, function () {
                if (gone) return;
                draw();
                ui.toast((fresh.length === 1 ? '1 card' : fresh.length + ' cards') + ' added to ' + deck.name);
              });
            });
          }, []);
        }
        function draw() {
          KOS.get('/api/pet/words', function (err, d) {
            if (gone) return;
            ui.clear(wp.body);
            if (err || !d || !(d.words instanceof Array)) {
              wp.body.appendChild(KOS.pet.sorry(err, 'Its words didn\u2019t open', draw, 'dictionary'));
              return wp.refreshPager();
            }
            var n = d.words.length, fresh = d.words.filter(function (w) { return !w.card; });
            wp.setTitle('Words', n === 1 ? '1 word' : n ? n + ' words' : '');
            if (!n) {
              wp.body.appendChild(ui.empty('dictionary', 'No words yet', 'Hold a word in a book to see what it means. ' + d.name + ' keeps it here, and asks you later.'));
              return wp.refreshPager();
            }
            var acts = [];
            if (n >= 3) acts.push(btn('Ask me', function () { wordRound(Math.floor(Date.now() / 1000) % 100000); }, 'primary'));
            if (fresh.length && KOS.apps.get('cards') && KOS.kids.allows('cards')) acts.push(btn('To Flashcards', function () { toCards(d, fresh); }));
            if (acts.length === 2) wp.body.appendChild(h('div', { cls: 'btn-row pt-wacts' }, [acts[1], acts[0]]));
            else if (acts.length) { U.addClass(acts[0], 'block'); wp.body.appendChild(h('div', { cls: 'pt-wacts' }, acts[0])); }
            if (n < 3) wp.body.appendChild(h('div', { cls: 'small muted pt-wnote', text: 'With three words, ' + d.name + ' starts asking.' }));
            var list = h('div', { cls: 'list boxed', 'data-rows': n });
            U.each(d.words, function (w) {
              list.appendChild(kind(ui.row({ title: w.w, sub: w.g, wrap: true, end: w.right >= d.known ? 'Known' : '', chevron: true, onclick: function () { one(w, d); } }), 'a word'));
            });
            wp.body.appendChild(list);
            wp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Right three times, a word is known. Looked up again, it is asked again.' }));
            wp.body.appendChild(btn('Forget all words', function () {
              ui.confirm('Forget all words?', d.name + ' forgets ' + (n === 1 ? 'its one word' : 'all ' + n + ' words') + '. Your flashcards stay as they are.', 'Forget', function () {
                KOS.post('/api/pet/words', { forget: '*' }, function (e2) { if (gone) return; if (e2) return ui.toast(ui.said(e2.message)); draw(); });
              }, true);
            }, 'block pt-wall'));
            wp.refreshPager();
          });
        }
        wp.onShow = function () { if (!gone) draw(); };
        wp.onClose = function () { gone = true; };
        ctx.show(wp);
        draw();
      }
      function wordRound(seed) {
        var qp = ui.page({ title: 'Words' }), gone = false;
        qp.onClose = function () { gone = true; };
        ctx.show(qp);
        KOS.get('/api/pet/words?ask=1&seed=' + seed, function (err, d) {
          if (gone) return;
          var asks = !err && d && d.asks || [];
          if (!asks.length) {
            qp.body.appendChild(ui.empty('dictionary', err ? 'Its words didn\u2019t open' : 'Too few words to ask', err ? err.message : 'Three words that mean different things, and it starts asking.'));
            return qp.refreshPager();
          }
          KOS.pet.round(qp, {
            title: 'Words',
            asks: asks.map(function (a) { return { ask: 'What does \u201C' + a.w + '\u201D mean?', text: '', choices: a.choices, right: a.right }; }),
            again: function () { KOS.shell.back(); wordRound(seed + 1); },
            leave: function () { KOS.shell.back(); }, leaveLabel: 'Done',
            done: function (right, of, answers, say) {
              KOS.post('/api/pet/words', { asked: asks.map(function (a, i) { return { w: a.w, right: !!answers[i] }; }) }, function (e2, r) { if (!gone && !e2 && r) say(r.say); });
            }
          });
        });
      }

      // Somebody with its portrait: a line, a second one under it, and the
      // buttons for what can be done about it (Friends, and the garden below).
      function whoCard(o, kind, title, sub, acts) {
        var pic = h('div', { cls: 'pt-pic pt-whoface', role: 'img', 'aria-label': o.label || o.name });
        if (o.picture) put(pic, o.picture);
        var parts = [h('div', { cls: 'pt-who' }, [h('div', { cls: 'pt-whoc' }, pic), h('div', { cls: 'pt-whot' }, [h('b', { text: title }), h('div', { cls: 'small muted', text: sub })])])];
        if (acts && acts.length) {
          parts.push(h('div', { cls: 'btn-row', style: 'margin-top:0.9rem' }, acts.map(function (a) {
            return h('button', { cls: 'btn' + (a.primary ? ' primary' : ''), html: (a.icon ? KOS.icon(a.icon) : '') + U.esc(a.label), onclick: a.onclick });
          })));
        }
        return h('div', { cls: 'card', 'data-kind': kind }, parts);
      }

      // ---------------------------------------------------------- choosing

      // Nobody lives here. Whoever was said goodbye to is in a friend's garden
      // for 30 days and can be called back from there (kernel/petaway.go):
      // they stand first, then the ten to choose from.
      function choose() {
        room = null;
        mode = '';
        p.body.style.paddingBottom = '';
        p.kosBar = '';
        p.setActions([]);
        p.setTitle('Companion', 'Choose yours');
        if (!(view && view.away)) return chooser([]);
        ui.clear(p.body);
        KOS.get('/api/pet/away?w=' + Math.round(Math.round(3.4 * rem()) * ratio()), function (err, d) {
          if (closed || view && view.pet) return;
          chooser(!err && d && d.list instanceof Array ? d.list : []);
        });
      }
      // (the words and the asking are KOS.pet.garden's: Settings › Recently deleted does the same with them)
      function callBack(o) {
        if (busy) return;
        busy = true;
        acts++;
        KOS.pet.garden.back(o, function (err, v) {
          busy = false;
          if (!closed && !err) show(v);
        }, { w: size.w, h: size.h });
      }
      function letStay(o) {
        KOS.pet.garden.stay(o, function (err, d) {
          if (closed || err) return;
          if (view && !view.pet) { view.away = d.list ? d.list.length : 0; choose(); }
        });
      }
      function chooser(away) {
        ui.clear(p.body);
        if (away.length) {
          p.body.appendChild(h('div', { cls: 'caps section-title', text: 'In a friend\u2019s garden' }));
          U.each(away, function (o) {
            var acts = [{ icon: 'door', label: 'Call back', primary: true, onclick: function () { callBack(o); } }];
            // (to let one go for good is its owner's, as the goodbye was)
            if (!KOS.kids.on()) acts.unshift({ label: 'Let it stay', onclick: function () { letStay(o); } });
            var c = whoCard(o, 'in a friend\u2019s garden', o.name, capital(o.kind) + ' \u00B7 ' + (o.days === 1 ? 'today is the last day to call it back' : o.days + ' days to call it back'), acts);
            c.setAttribute('data-away', o.id);
            p.body.appendChild(c);
          });
          p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Somebody new' }));
        }
        p.body.appendChild(h('p', { text: 'Who will live on this Kindle with you? It comes in an egg, grows with what you do here, and stays.' }));
        var grid = h('div', { cls: 'pt-grid' });
        p.body.appendChild(grid);
        p.refreshPager();
        KOS.get('/api/pet/kinds', function (err, kinds) {
          if (closed || view && view.pet || !grid.parentNode) return;
          if (err || !(kinds instanceof Array)) return failed(err);
          var tiles = {};
          U.each(kinds, function (k) {
            var pic = h('div', { cls: 'pt-pic' });
            var t = h('div', { cls: 'pt-tile tap', role: 'button', 'aria-label': capital(k.name), 'data-kind': 'an animal' }, [pic, h('div', { cls: 'pt-cap', text: capital(k.name) })]);
            ui.tap(t, function () { meet(k); });
            tiles[k.id] = pic;
            grid.appendChild(t);
          });
          // (a page that has become long enough to scroll is narrower by its bar: the widths are asked for once more)
          var w = even(grid, 3, 1.1);
          p.refreshPager();
          w = even(grid, 3, 1.1);
          p.refreshPager();
          if (!w) return;
          // the frames stand first, then their pictures
          KOS.get('/api/pet/kinds?w=' + Math.round((w - 4) * ratio()), function (err2, withPics) {
            if (closed || err2 || !(withPics instanceof Array)) return;
            U.each(withPics, function (k) { if (tiles[k.id] && k.picture) { put(tiles[k.id], k.picture); tiles[k.id].kosPicture = k.picture; } });
          });
        });
      }
      // One of them in large, what it is like, and the way on.
      function meet(k) {
        ui.sheet('The ' + k.name, function (el, close) {
          var big = h('div', { cls: 'pt-pic pt-big' });
          el.appendChild(big);
          el.appendChild(h('p', { text: k.line }));
          el.appendChild(h('button', { cls: 'btn primary block', 'data-kind': 'choose this animal', html: KOS.icon('check') + 'Choose the ' + U.esc(k.name), onclick: function () { close(); name(k); } }));
          var at = bigIn(el, big, 0.56, 1.1);
          if (!at) return;
          var w = at.w;
          KOS.get('/api/pet/kinds?w=' + Math.round((w - 4) * ratio()), function (err, list) {
            if (err || !(list instanceof Array) || !big.parentNode) return;
            U.each(list, function (x) { if (x.id === k.id) put(big, x.picture); });
          });
        });
      }
      function name(k) {
        ui.prompt('Name your ' + k.name, { placeholder: 'Its name', max: 24, ok: 'Bring its egg', check: nameCheck }, function (v) {
          act({ what: 'choose', kind: k.id, name: v }, function (err) { if (err) ui.alert('No egg yet', err.message); });
        });
      }

      // ---------------------------------------------------------- start

      function start() {
        room = null;
        mode = '';
        ui.clear(p.body);
        KOS.get('/api/pet', function (err, v) {
          if (closed) return;
          if (err || !v) return failed(err);
          show(v);
          if (toGarden) { toGarden = false; if (v.pet && v.pet.age !== 'egg') act({ what: 'go', where: 'garden' }); }
        });
      }
      p.onShow = function () { if (view) load(); };
      // Somebody at the door: a guest has come, or was called home over there (the kernel says so,
      // petfriends.go). A room that is being looked at looks again and says who; behind a page
      // or under a sheet, when that has gone. Until 28 Dec 2026 a guest stood in a watched room
      // unannounced until the room's own next look, which may be an hour away.
      function door(d) {
        if (closed || !view || !d || !d.door || !ctx.front(p)) return;
        if (busy) return later(1500);            // something is being done for it: that answer first
        if (ui.hasOverlay()) { stale = true; return; }
        load();
      }
      p.onClose = function () {
        closed = true;
        KOS.events.off('pet', door);
        clearTimeout(timer);
        timer = null;
        KOS.pet.changed(); // what Home, Today and the others know of it is old now
      };
      // { page: 'reading' } (the reader's menu): that page alone, and Back returns to the book
      if (ctx.params && ctx.params.page === 'reading') return reading();
      // { page: 'knows' } (its answer to "what do you know about me"): that page alone
      if (ctx.params && ctx.params.page === 'knows' && !KOS.kids.on()) return knows();
      // { page: 'story' }: our story
      if (ctx.params && ctx.params.page === 'story') return story();
      // { page: 'garden' } (from its talk): its room, and it goes out into the garden
      if (ctx.params && ctx.params.page === 'garden') toGarden = true;
      // { page: 'talk' }: a talk with it, from any line of its around the OS
      if (ctx.params && ctx.params.page === 'talk') return KOS.pettalk.open(ctx);
      KOS.events.on('pet', door); // (its room is what is shown: the pages above are never closed by p.onClose)
      ctx.show(p);
      start();
    }
  });
})(window.KOS);

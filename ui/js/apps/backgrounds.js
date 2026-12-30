/*
 * Backgrounds: pictures for the lock screen's "Picture" style
 * (kernel/backgrounds.go). Three ways to a new one: KindleOS draws a scene
 * itself (kernel/scenes.go, without Wi-Fi), one from a few words, which KindleOS
 * draws too (kernel/drawing.go; "Draw me a fox" in Local AI's chat is the same,
 * claudetools.js: draw_picture), or Gemini or Claude (or Claude in its chat:
 * make_background; or Gemini's picture models, with billing), and photos from
 * Wikimedia Commons (kernel/commons.go). The picture is always shown first and is kept only
 * with the user's OK.
 *
 *   KOS.backgrounds.page(ctx)       the Backgrounds page (Settings › Lock screen)
 *   KOS.backgrounds.make(ctx)       "Make a background", from words
 *   KOS.backgrounds.scenes(ctx)     "Draw a scene"
 *   KOS.backgrounds.photos(ctx)     "Find a photo"
 *   KOS.backgrounds.review(d, o, cb) the preview and the three answers
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;

  function css() {
    if (document.getElementById('bg-style')) return;
    var s = document.createElement('style');
    s.id = 'bg-style';
    s.appendChild(document.createTextNode(CSS));
    document.getElementsByTagName('head')[0].appendChild(s);
  }
  // Three tiles to a row in whole pixels. The CSS's 31% + 3.5% leave the
  // row short on the Kindle, whose browser drops each length's fraction (the
  // third tile ended 4 px before the page's edge, measured 2026-12-21): the
  // widths and the two gaps are set here so the row ends on the edge.
  function evenTiles(grid) {
    // (clientWidth is rounded: up, and the third tile no longer fitted, at 140%)
    var W = Math.floor(grid.getBoundingClientRect().width), ts = grid.children;
    if (!W) return;
    var w = Math.floor(W * 0.31), spare = W - 3 * w, g1 = Math.floor(spare / 2), g2 = spare - g1;
    for (var i = 0; i < ts.length; i++) {
      ts[i].style.width = w + 'px';
      ts[i].style.marginRight = (i % 3 === 0 ? g1 : i % 3 === 1 ? g2 : 0) + 'px';
    }
  }
  var CSS =
      // three to a row; the tile is as wide as its picture, the words under it
      '.bg-grid{font-size:0;margin-top:1rem}' +
      '.bg-tile{display:inline-block;width:31%;margin:0 3.5% 1.1rem 0;vertical-align:top;font-size:1rem}' +
      '.bg-tile:nth-child(3n){margin-right:0}' +
      '.bg-tile img{display:block;width:100%;border:2px solid #000;border-radius:0.55rem;background:#fff;-webkit-box-sizing:border-box;box-sizing:border-box}' +
      '.bg-tile.on img{border-width:5px}' +
      '.bg-name{font-size:0.8rem;font-weight:bold;line-height:1.3;margin-top:0.36rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-by{font-size:0.72rem;line-height:1.2;margin-top:0.15rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-big{display:block;width:56%;margin:0 auto;border:2px solid #000;border-radius:0.55rem;background:#fff}' +
      '.bg-meta{text-align:center;margin:0.7rem 0 1rem}' +
      '.bg-review img{display:block;margin:0 auto 0.9rem;border:2px solid #000;border-radius:0.55rem;background:#fff}' +
      '.bg-review .bg-rname{text-align:center;font-weight:bold;margin-bottom:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-grid.whole .bg-name{white-space:normal}' + // KindleOS's own names, to the end
      '.bg-ideas{font-size:0;margin:0.8rem 0 0}' +
      '.bg-ideas .btn{font-size:0.85rem;margin:0 0.5rem 0.5rem 0}' +
      '.bg-wait{text-align:center;margin-top:1rem}' +
      'body.t-ink .bg-tile img,body.t-ink .bg-big,body.t-ink .bg-review img{border-color:#fff}';

  var MAKER = { you: 'You', gemini: 'Gemini', claude: 'Claude', kindleos: 'KindleOS', commons: 'Commons' };
  function makerOf(x) { return MAKER[x.maker] || 'You'; }
  function madeLine(x) {
    if (x.credit) return x.credit;
    return (x.kind === 'drawing' ? 'Drawn by ' : 'Made by ') + makerOf(x) + ' · ' + KOS.time.dateShort(new Date(x.created + KOS.time.offsetMs));
  }
  function src(x, q) { return KOS.url('/api/backgrounds/' + x.id + '.png?' + q + '&t=' + x.created); }
  function onLock(x) { return S.get('lockscreen.style', 'tab') === 'picture' && S.get('lockscreen.picture', '') === x.id; }
  // the kernel changed the lock screen's settings: read them again, then go on
  function reread(cb) { S.load(function () { if (cb) cb(); }); }

  function use(x, cb) {
    KOS.api('POST', '/api/backgrounds/use', { id: x.id }, function (err) {
      if (err) { ui.toast(err.message); return cb && cb(err); }
      reread(function () { ui.toast('On your lock screen'); if (cb) cb(); });
    });
  }

  /*
   * The preview of a draft and the user's answer. o: {maker, intro, again}: again(cb) draws
   * another one of the same words, cb(err, draft, intro).
   * cb(answer, err): 'use' (kept, and the lock screen), 'keep' or 'no'.
   * Returns close() for a request that was withdrawn (the draft stays its hour).
   */
  function review(d, o, cb) {
    css();
    o = o || {};
    // the picture has the screen's shape and a height that leaves the words
    // and the buttons on screen, at any text size: two fifths of the screen,
    // less whatever the dialog would still go past it
    var pic = h('img', { src: src(d, 'w=400'), alt: d.name }), says = h('p', { text: o.intro || (makerOf(d) + ' made this for your lock screen.') });
    function size(ht) { pic.style.height = ht + 'px'; pic.style.width = Math.round(ht * d.w / d.h) + 'px'; }
    var ht = Math.floor(window.innerHeight * 0.4);
    size(ht);
    var box = h('div', { cls: 'dialog bg-review' }, [
      h('h2', { text: ui.lastTwo('Keep this background?') }),
      says,
      pic,
      h('div', { cls: 'bg-rname', text: d.name })
    ]);
    var answered = false;
    // (Back puts the preview away: that is "Don't", and whoever asked is told)
    var close = ui.overlay(box, { dismissable: false, onclose: function () {
      if (answered) return;
      answered = true;
      KOS.api('DELETE', '/api/backgrounds/' + d.id, null, function () { cb('no'); });
    } });
    function fit() {
      var over = box.getBoundingClientRect().height - (window.innerHeight - 24);
      if (over > 0 && ht - over >= 80) size(ht = Math.floor(ht - over));
      // a tall dialog: in the middle of the screen, not from the usual 22%
      box.style.top = Math.max(12, Math.floor((window.innerHeight - box.getBoundingClientRect().height) / 2)) + 'px';
    }
    function done(a) {
      if (answered) return;
      answered = true;
      close();
      if (a === 'no') {
        return KOS.api('DELETE', '/api/backgrounds/' + d.id, null, function () { cb('no'); });
      }
      KOS.api('POST', '/api/backgrounds/keep', { id: d.id }, function (err, kept) {
        if (err) { ui.alert('Couldn’t keep it', err.message); return cb('no', err); }
        if (a === 'keep') { ui.toast('Kept in Backgrounds'); return cb('keep', null, kept); }
        use(d, function (e) { cb(e ? 'keep' : 'use', null, kept); });
      });
    }
    var more = null, no = h('button', { cls: 'btn', text: 'Don’t' }), keep = h('button', { cls: 'btn', text: 'Keep' }), yes = h('button', { cls: 'btn primary', text: 'Use it' });
    ui.tap(no, function () { done('no'); });
    ui.tap(keep, function () { done('keep'); });
    ui.tap(yes, function () { done('use'); });
    if (o.again) {
      more = h('button', { cls: 'btn block', style: 'margin-bottom:0.7rem', html: KOS.icon('refresh') + 'Another one' });
      ui.tap(more, function () {
        if (answered || more.disabled) return;
        more.disabled = yes.disabled = keep.disabled = true;
        o.again(function (err, d2, intro) {
          if (answered) { if (d2) KOS.api('DELETE', '/api/backgrounds/' + d2.id, null, null); return; }
          more.disabled = yes.disabled = keep.disabled = false;
          if (err) return ui.toast(err.message);
          KOS.api('DELETE', '/api/backgrounds/' + d.id, null, null);
          d = d2;
          pic.src = src(d, 'w=400');
          if (intro) says.textContent = intro;
          fit();
        });
      });
    }
    // (all four stay in view where the words above them scroll: "Another one" lay under the edge at 140 %)
    box.appendChild(h('div', {}, [more, h('div', { cls: 'btn-row' }, [no, keep, yes])]));
    fit();
    ui.fitDialog(box);
    return function () { if (!answered) { answered = true; close(); } };
  }

  // ------------------------------------------------------------ one picture

  function detail(ctx, x, changed) {
    css();
    var p = ui.page({ title: x.name });
    function paint() {
      var b = ui.clear(p.body);
      p.setTitle(x.name);
      b.appendChild(h('img', { cls: 'bg-big', src: src(x, 'w=500'), alt: x.name }));
      b.appendChild(h('div', { cls: 'bg-meta small muted', text: madeLine(x) + (onLock(x) ? ' · On your lock screen' : '') }));
      if (!onLock(x)) {
        b.appendChild(h('button', { cls: 'btn primary block', html: KOS.icon('lock') + 'Use on the lock screen', onclick: function () { use(x, function (e) { if (!e) { changed(); paint(); } }); } }));
      }
      b.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:0.7rem' }, [
        h('button', { cls: 'btn', html: KOS.icon('edit') + 'Rename', onclick: function () {
          ui.prompt('Rename', { value: x.name, ok: 'Rename' }, function (v) {
            KOS.api('POST', '/api/backgrounds/rename', { id: x.id, name: v }, function (err, d) {
              if (err) return ui.toast(err.message);
              x.name = d.name;
              changed();
              paint();
            });
          });
        } }),
        h('button', { cls: 'btn', html: KOS.icon('trash') + 'Delete', onclick: function () {
          ui.confirm('Delete this background?', onLock(x) ? 'It is your lock screen now: the lock screen goes back to the Tab style.' : x.name, 'Delete', function () {
            KOS.api('DELETE', '/api/backgrounds/' + x.id, null, function (err) {
              if (err) return ui.toast(err.message);
              reread(function () { ui.toast('Deleted'); changed(); KOS.shell.back(); });
            });
          }, true);
        } })
      ]));
      b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.7rem', html: KOS.icon('folder') + 'Save it to your folder', onclick: function () {
        KOS.api('POST', '/api/backgrounds/export', { id: x.id }, function (err) { ui.toast(err ? err.message : 'It is in Pictures, in your folder'); });
      } }));
      if (x.prompt) {
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Asked for' }));
        b.appendChild(h('div', { cls: 'small', text: x.prompt }));
      }
      p.refreshPager();
    }
    paint();
    ctx.show(p);
  }

  // ------------------------------------------------------------ the list

  function page(ctx) {
    css();
    var p = ui.page({ title: 'Backgrounds' });
    var data = null, failed = '';
    function load() {
      KOS.get('/api/backgrounds', function (err, d) {
        failed = err ? err.message : '';
        if (!err) shaped(data = d);
        paint();
      });
    }
    // where a new one comes from
    function newOnes(b) {
      var l = h('div', { cls: 'list boxed' });
      l.appendChild(ui.row({ icon: 'moon', title: 'Draw a scene', sub: 'Made here, without Wi-Fi', chevron: true, onclick: function () { scenes(ctx); } }));
      l.appendChild(ui.row({ icon: 'star4', title: 'Make one from words', sub: 'Say what it should show', chevron: true, onclick: function () { make(ctx); } }));
      l.appendChild(ui.row({ icon: 'image', title: 'Find a photo', sub: 'Wikimedia Commons, free', chevron: true, onclick: function () { photos(ctx); } }));
      b.appendChild(l);
    }
    function paint() {
      var b = ui.clear(p.body);
      if (!data) {
        if (failed) b.appendChild(ui.empty('image', 'Couldn’t load', failed));
        return p.refreshPager();
      }
      var items = data.items || [];
      p.setTitle('Backgrounds', items.length ? items.length + ' of ' + data.max : '');
      if (!items.length) {
        newOnes(b);
        b.appendChild(ui.empty('image', 'No backgrounds yet', 'You see each one first, and it is kept only when you say so.'));
        return p.refreshPager();
      }
      newOnes(b);
      var grid = h('div', { cls: 'bg-grid' });
      U.each(items, function (x) {
        var t = h('div', { cls: 'bg-tile tap' + (onLock(x) ? ' on' : ''), role: 'button', 'aria-label': x.name + (onLock(x) ? ', on your lock screen' : '') }, [
          h('img', { src: src(x, 'thumb=1'), alt: '' }),
          h('div', { cls: 'bg-name', text: x.name }),
          h('div', { cls: 'bg-by muted', text: onLock(x) ? 'Lock screen' : makerOf(x) })
        ]);
        ui.tap(t, function () { detail(ctx, x, load); });
        grid.appendChild(t);
      });
      b.appendChild(grid);
      b.appendChild(h('div', { cls: 'small muted', text: data.max + ' are kept at most.' }));
      lay(grid, p);
    }
    // onShow comes when the page is shown again (back from a picture's page)
    p.onShow = load;
    load();
    ctx.show(p);
  }

  // ------------------------------------------------------------ KindleOS draws a scene

  // the screen's height by its width, as the kernel says it (the page is
  // shorter than the screen on the Kindle: the browser keeps a strip)
  var shape = 1448 / 1072;
  function shaped(d) { if (d && d.width > 0 && d.height > 0) shape = d.height / d.width; }

  // three tiles to a row of pictures that aren't kept yet: {src, name, by, onclick}
  function tile(o) {
    var t = h('div', { cls: 'bg-tile tap', role: 'button', 'aria-label': o.name }, [
      h('img', { src: o.src, alt: '' }), h('div', { cls: 'bg-name', text: o.name }), o.by ? h('div', { cls: 'bg-by muted', text: o.by }) : null
    ]);
    ui.tap(t, o.onclick);
    return t;
  }
  // The tiles in their places. A picture still on its way holds its own, in
  // the screen's shape; and a page that has become long enough to scroll is
  // narrower by its bar, so the widths are asked for once more.
  function lay(grid, p) {
    for (var i = 0; i < 2; i++) {
      evenTiles(grid);
      U.each(grid.querySelectorAll('img'), function (im) { im.style.height = Math.round(im.offsetWidth * shape) + 'px'; });
      p.refreshPager();
    }
  }
  function anySeed() { return 1 + Math.floor(Math.random() * 99999); }
  function sceneSrc(id, seed, w) { return KOS.url('/api/backgrounds/scene.png?scene=' + id + '&seed=' + seed + '&w=' + w); }

  function scenes(ctx) {
    css();
    var p = ui.page({ title: 'Draw a scene' });
    KOS.get('/api/backgrounds/scenes', function (err, d) {
      var b = ui.clear(p.body);
      if (err) { b.appendChild(ui.empty('image', 'Couldn’t load', err.message)); return p.refreshPager(); }
      shaped(d);
      b.appendChild(h('p', { cls: 'small muted', style: 'margin:0', text: 'KindleOS draws these itself, a new one each time.' }));
      var grid = h('div', { cls: 'bg-grid whole' });
      U.each(d.scenes, function (x) {
        grid.appendChild(tile({ src: sceneSrc(x.id, 1, 268), name: x.name, onclick: function () { scene(ctx, x); } }));
      });
      b.appendChild(grid);
      lay(grid, p);
    });
    ctx.show(p);
  }

  // one scene: another of its kind until it is the right one
  function scene(ctx, x) {
    var p = ui.page({ title: x.name }), b = p.body, seed = 1, busy = false;
    var pic = h('img', { cls: 'bg-big', src: sceneSrc(x.id, seed, 600), alt: x.name });
    b.appendChild(pic);
    var yes = h('button', { cls: 'btn primary block', style: 'margin-top:1rem', html: KOS.icon('lock') + 'Use on the lock screen' });
    var more = h('button', { cls: 'btn', html: KOS.icon('refresh') + 'Another one' }), keep = h('button', { cls: 'btn', html: KOS.icon('check') + 'Keep' });
    b.appendChild(yes);
    b.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:0.7rem' }, [more, keep]));
    if (x.id === 'night') b.appendChild(h('p', { cls: 'small muted', style: 'text-align:center;margin:0.8rem 0 0', text: 'The Moon is as it is tonight.' }));
    pic.onload = pic.onerror = function () { more.disabled = false; };
    ui.tap(more, function () {
      if (busy || more.disabled) return;
      seed = anySeed();
      more.disabled = true; // while it is drawn, a second or two on the Kindle
      pic.src = sceneSrc(x.id, seed, 600);
    });
    function take(then) {
      if (busy) return;
      busy = true;
      KOS.api('POST', '/api/backgrounds/scene', { scene: x.id, seed: seed }, function (err, d) {
        if (err) { busy = false; return ui.alert('Couldn’t draw it', err.message); }
        KOS.api('POST', '/api/backgrounds/keep', { id: d.id }, function (err2) {
          busy = false;
          if (err2) return ui.alert('Couldn’t keep it', err2.message);
          then(d);
        });
      }, { timeout: 60000 });
    }
    ui.tap(keep, function () { take(function () { ui.toast('Kept in Backgrounds'); }); });
    ui.tap(yes, function () { take(function (d) { use(d); }); });
    pic.style.height = '1px'; // until its width is known: then the screen's shape
    ctx.show(p);
    pic.style.height = Math.round(pic.clientWidth * shape) + 'px';
    p.refreshPager();
  }

  // ------------------------------------------------------------ a photo from Wikimedia Commons

  var LOOK = ['Galaxy', 'The Moon', 'Mountains', 'Lighthouse', 'Forest', 'Birds', 'Old map', 'Woodcut'];

  function photos(ctx) {
    css();
    var p = ui.page({ title: 'Find a photo', subtitle: 'Wikimedia Commons' }), b = p.body, seq = 0, busy = false, have = {};
    var q = ui.input('', 'What should it show?');
    q.setAttribute('aria-label', 'What the photo shows');
    b.appendChild(ui.searchField(q));
    var ideas = h('div', { cls: 'bg-ideas' }), out = h('div', {});
    U.each(LOOK, function (t) {
      ideas.appendChild(h('button', { cls: 'btn small', text: t, onclick: function () { q.value = t; find(); } }));
    });
    b.appendChild(ideas);
    b.appendChild(out);
    q.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); find(); } }, false);
    function find() {
      var words = q.value.replace(/^\s+|\s+$/g, '');
      if (!words) return ui.need(q, 'Say what the photo should show');
      try { q.blur(); } catch (e) {}
      ui.clear(out).appendChild(h('div', { cls: 'bg-wait small muted', text: 'Looking…' }));
      p.refreshPager();
      get(words, 0, null);
    }
    function get(words, from, grid) {
      var mine = ++seq;
      KOS.get('/api/backgrounds/photos?q=' + encodeURIComponent(words) + '&from=' + from, function (err, d) {
        if (mine !== seq) return; // other words since
        if (err && grid) return ui.toast(err.message);
        if (!grid) ui.clear(out);
        if (err) { out.appendChild(ui.empty('image', 'No photos', err.message)); return p.refreshPager(); }
        if (!grid && !d.photos.length) { out.appendChild(ui.empty('image', 'Nothing found', 'Try other words, in English best.')); return p.refreshPager(); }
        if (!grid) { have = {}; out.appendChild(grid = h('div', { cls: 'bg-grid' })); }
        U.each(d.photos, function (x) {
          if (have[x.id]) return; // the good ones are among all of them again
          have[x.id] = true;
          var t = tile({ src: KOS.url('/api/backgrounds/photo.png?id=' + encodeURIComponent(x.id)), name: x.name, by: x.by || 'Unknown', onclick: function () { take(x); } });
          // one that doesn't come leaves its frame empty, not a broken picture
          t.firstChild.onerror = function () { this.style.visibility = 'hidden'; };
          grid.appendChild(t);
        });
        if (more && more.parentNode) out.removeChild(more);
        if (d.more) {
          var m = more = h('button', { cls: 'btn block', text: 'Show more', onclick: function () { if (m.disabled) return; m.disabled = true; get(words, d.more, grid); setTimeout(function () { m.disabled = false; }, 8000); } });
          out.appendChild(m);
        }
        lay(grid, p);
      }, { timeout: 40000 });
    }
    var more = null;
    function take(x) {
      if (busy) return;
      busy = true;
      ui.toast('Getting the photo…');
      KOS.api('POST', '/api/backgrounds/photo', { id: x.id }, function (err, d) {
        busy = false;
        if (err) return ui.alert('No photo', err.message);
        review(d, { intro: d.credit }, function () {});
      }, { timeout: 90000 });
    }
    ctx.show(p);
  }

  // ------------------------------------------------------------ from words

  var IDEAS = ['A quiet lake at dawn', 'Mountains in mist', 'A lighthouse in a storm', 'Ferns, close up', 'A city street in the rain', 'The Moon over the sea'];

  // KindleOS draws it itself. cb(err, draft, one sentence on what is in it)
  function fromWords(words, cb) {
    KOS.api('POST', '/api/backgrounds/draw', { way: 'here', prompt: words, seed: anySeed() }, function (err, d) {
      cb(err, d, d && d.says);
    }, { timeout: 120000 });
  }
  function drawn(d, words, cb) {
    return review(d, { intro: d.says, again: function (done) { fromWords(words, done); } }, cb || function () {});
  }

  function make(ctx) {
    css();
    var p = ui.page({ title: 'Make a background' });
    var b = p.body, busy = false, btns = [];
    b.appendChild(h('p', { cls: 'small muted', style: 'margin:0 0 0.8rem', text: 'Say what it should show. You see it before anything changes.' }));
    var input = h('textarea', { cls: 'input', rows: 3, placeholder: 'A quiet lake at dawn', 'aria-label': 'What the picture shows' });
    b.appendChild(ui.grows(input));
    var ideas = h('div', { cls: 'bg-ideas' });
    U.each(IDEAS, function (t) {
      ideas.appendChild(h('button', { cls: 'btn small', text: t, onclick: function () { if (!busy) { input.value = t; input.fit(); } } }));
    });
    b.appendChild(ideas);
    var out = h('div', {}), wait = h('div', { cls: 'bg-wait small muted' });
    b.appendChild(out);
    b.appendChild(wait);
    function setBusy(who) {
      busy = !!who;
      U.each(btns, function (g) { g.disabled = busy; });
      input.disabled = busy;
      ui.line(wait, who === 'KindleOS' ? 'Drawing…' : who ? who + ' is making it: this can take a minute or two.' : '');
      p.refreshPager();
    }
    // o: {label, who, url, way, intro}
    function button(o, cls) {
      var go = h('button', { cls: 'btn block' + cls, style: 'margin-top:0.7rem', html: KOS.icon(o.icon) + U.esc(o.label) });
      btns.push(go);
      ui.tap(go, function () {
        if (busy) return;
        var words = input.value.replace(/^\s+|\s+$/g, '');
        if (!words) return ui.need(input, 'Say what the picture should show');
        try { input.blur(); } catch (e) {}
        setBusy(o.who);
        if (o.here) {
          return fromWords(words, function (err, d) {
            setBusy('');
            if (err) return ui.alert('No picture', err.message);
            drawn(d, words);
          });
        }
        KOS.api('POST', '/api/backgrounds/' + o.url, { prompt: words, way: o.way }, function (err, d) {
          setBusy('');
          if (err) return ui.alert('No picture', err.message);
          review(d, { intro: o.intro }, function () {});
        }, { timeout: 180000 });
      });
      out.appendChild(go);
    }
    function paint(ways, local) {
      var to = [];
      ui.clear(out);
      btns = [];
      button({ label: 'Draw it here', icon: 'edit', who: 'KindleOS', here: true }, ' primary');
      out.appendChild(h('p', { cls: 'small muted', style: 'margin:0.5rem 0 0', text: 'KindleOS draws it at once, without Wi-Fi: animals, boats, houses, trees, the sky and the weather.' +
        (local ? ' A word that it doesn’t know goes to Local AI, on your own computer.' : '') }));
      out.appendChild(h('div', { cls: 'caps section-title', text: 'Somebody else draws it' }));
      if (!ways.length) {
        out.appendChild(h('p', { cls: 'small muted', style: 'margin:0.4rem 0 0', text: 'Claude on your computer, or Gemini with a free key from Google, draws anything. Neither is set up yet.' }));
        out.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.7rem', html: KOS.icon('laptop') + 'Connect your computer', onclick: function () {
          KOS.computer.need({ what: 'Make a background', icon: 'sparkle', line: 'kosbridge, a small program there, has Claude Code draw the picture, with your own sign-in.' }, load);
        } }));
        out.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.7rem', html: KOS.icon('star4') + 'Set up Gemini', onclick: function () { KOS.shell.launch('gemini', {}, { stack: true }); } }));
        return p.refreshPager();
      }
      var gem = false;
      U.each(ways, function (w) {
        if (w.id === 'gemini') gem = true;
        to.push(w.id === 'gemini' ? 'Google with Gemini' : w.to + ' with Claude');
        button({ label: 'Draw it with ' + w.name, icon: 'edit', who: w.name, url: 'draw', way: w.id, intro: w.name + ' drew this for your lock screen.' }, '');
      });
      if (gem) {
        button({ label: 'Make a picture with Gemini', icon: 'star4', who: 'Gemini', url: 'generate', intro: 'Gemini made this for your lock screen.' }, '');
        // until a picture has come once: Google's free plan makes none
        var plan = h('p', { cls: 'small muted', style: 'margin:0.5rem 0 0;display:none', text: 'Drawing works with a free key. A picture, like a painting or a photo, needs one with billing turned on.' });
        out.appendChild(plan);
        KOS.get('/api/ai/model?id=', function (err, d) { if (!err && d && !d.works) { plan.style.display = ''; p.refreshPager(); } });
      }
      out.appendChild(h('p', { cls: 'small muted', style: 'margin:0.5rem 0 0', text: 'Your words go to ' + to.join('; to ') + ', only when you tap.' }));
      p.refreshPager();
    }
    function load() {
      KOS.get('/api/backgrounds/scenes', function (err, d) { if (!busy) paint(!err && d.ways || [], !err && d.local); });
    }
    p.onShow = load; // back from setting one up
    load();
    ctx.show(p);
  }

  KOS.backgrounds = { page: page, make: make, scenes: scenes, photos: photos, review: review, fromWords: fromWords, drawn: drawn, makerOf: makerOf };
})(window.KOS);

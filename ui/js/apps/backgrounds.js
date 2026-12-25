/*
 * Backgrounds: pictures for the lock screen's "Picture" style
 * (kernel/backgrounds.go). Gemini makes one from a few words, Claude draws
 * one (claudetools.js: make_background); either way the picture is shown
 * first and is kept only with the user's OK.
 *
 *   KOS.backgrounds.page(ctx)       the Backgrounds page (Settings › Lock screen)
 *   KOS.backgrounds.make(ctx)       "Make a background" with Gemini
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
    var W = grid.clientWidth, ts = grid.children;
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
      '.bg-name{font-size:0.8rem;font-weight:bold;line-height:1.2;margin-top:0.4rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-by{font-size:0.72rem;line-height:1.2;margin-top:0.15rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-big{display:block;width:56%;margin:0 auto;border:2px solid #000;border-radius:0.55rem;background:#fff}' +
      '.bg-meta{text-align:center;margin:0.7rem 0 1rem}' +
      '.bg-review img{display:block;margin:0 auto 0.9rem;border:2px solid #000;border-radius:0.55rem;background:#fff}' +
      '.bg-review .bg-rname{text-align:center;font-weight:bold;margin-bottom:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.bg-ideas{font-size:0;margin:0.8rem 0 0}' +
      '.bg-ideas .btn{font-size:0.85rem;margin:0 0.5rem 0.5rem 0}' +
      '.bg-wait{text-align:center;margin-top:1rem}' +
      'body.t-ink .bg-tile img,body.t-ink .bg-big,body.t-ink .bg-review img{border-color:#fff}';

  var MAKER = { you: 'You', gemini: 'Gemini', claude: 'Claude' };
  function makerOf(x) { return MAKER[x.maker] || 'You'; }
  function madeLine(x) {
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
   * The preview of a draft and the user's answer. o: {maker, intro}.
   * cb(answer, err): 'use' (kept, and the lock screen), 'keep' or 'no'.
   * Returns close() for a request that was withdrawn (the draft stays its hour).
   */
  function review(d, o, cb) {
    css();
    o = o || {};
    // the picture has the screen's shape and a height that leaves the words
    // and the buttons on screen, at any text size: two fifths of the screen,
    // less whatever the dialog would still go past it
    var pic = h('img', { src: src(d, 'w=400'), alt: d.name });
    function size(ht) { pic.style.height = ht + 'px'; pic.style.width = Math.round(ht * d.w / d.h) + 'px'; }
    var ht = Math.floor(window.innerHeight * 0.4);
    size(ht);
    var box = h('div', { cls: 'dialog bg-review' }, [
      h('h2', { text: ui.lastTwo('Keep this background?') }),
      h('p', { text: o.intro || (makerOf(d) + ' made this for your lock screen.') }),
      pic,
      h('div', { cls: 'bg-rname', text: d.name })
    ]);
    var answered = false;
    var close = ui.overlay(box, { dismissable: false });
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
    var no = h('button', { cls: 'btn', text: 'Don’t' }), keep = h('button', { cls: 'btn', text: 'Keep' }), yes = h('button', { cls: 'btn primary', text: 'Use it' });
    ui.tap(no, function () { done('no'); });
    ui.tap(keep, function () { done('keep'); });
    ui.tap(yes, function () { done('use'); });
    box.appendChild(h('div', { cls: 'btn-row' }, [no, keep, yes]));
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
        if (!err) data = d;
        paint();
      });
    }
    function makeBtn(cls) {
      return h('button', { cls: 'btn primary' + (cls || ''), html: KOS.icon('star4') + 'Make one with Gemini', onclick: function () { make(ctx); } });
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
        b.appendChild(ui.empty('image', 'No backgrounds yet', 'Gemini can make a picture from a few words, and Claude can draw one: ask it in the Claude app. You see each one first and decide.',
          { icon: 'star4', label: 'Make one with Gemini', onclick: function () { make(ctx); } }));
        return p.refreshPager();
      }
      b.appendChild(makeBtn(' block'));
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
      evenTiles(grid);
      b.appendChild(h('div', { cls: 'small muted', text: 'Claude can draw one too: ask it in the Claude app. ' + data.max + ' are kept at most.' }));
      p.refreshPager();
    }
    // onShow comes when the page is shown again (back from a picture's page)
    p.onShow = load;
    load();
    ctx.show(p);
  }

  // ------------------------------------------------------------ Gemini makes one

  var IDEAS = ['A quiet lake at dawn', 'Mountains in mist', 'A lighthouse in a storm', 'Ferns, close up', 'A city street in the rain', 'The Moon over the sea'];

  function make(ctx) {
    css();
    var p = ui.page({ title: 'Make a background', subtitle: 'Gemini' });
    var b = p.body, busy = false;
    b.appendChild(h('p', { cls: 'small muted', style: 'margin:0 0 0.8rem', text: 'Say what the picture should show. Gemini makes it in black, white and grays for this screen; you see it before anything changes.' }));
    // until a picture has come once: Google's free plan makes none
    var plan = h('p', { cls: 'small muted', style: 'margin:0 0 0.8rem;display:none', text: 'It needs a Gemini key with billing turned on: Google’s free plan makes no pictures.' });
    b.appendChild(plan);
    KOS.get('/api/ai/model?id=', function (err, d) { if (!err && d && !d.works) { plan.style.display = ''; p.refreshPager(); } });
    var input = h('textarea', { cls: 'input', rows: 3, placeholder: 'A quiet lake at dawn', 'aria-label': 'What the picture shows' });
    b.appendChild(ui.grows(input));
    var ideas = h('div', { cls: 'bg-ideas' });
    U.each(IDEAS, function (t) {
      ideas.appendChild(h('button', { cls: 'btn small', text: t, onclick: function () { if (!busy) { input.value = t; input.fit(); } } }));
    });
    b.appendChild(ideas);
    var go = h('button', { cls: 'btn primary block', html: KOS.icon('star4') + 'Make it' });
    var wait = h('div', { cls: 'bg-wait small muted' });
    b.appendChild(go);
    b.appendChild(wait);
    function setBusy(on) {
      busy = on;
      go.disabled = on;
      input.disabled = on;
      wait.textContent = on ? 'Gemini is making it: this can take a minute.' : '';
      p.refreshPager();
    }
    ui.tap(go, function () {
      if (busy) return;
      var words = input.value.replace(/^\s+|\s+$/g, '');
      if (!words) return ui.need(input, 'Say what the picture should show');
      try { input.blur(); } catch (e) {}
      setBusy(true);
      KOS.api('POST', '/api/backgrounds/generate', { prompt: words }, function (err, d) {
        setBusy(false);
        if (err) return ui.alert('No picture', err.message);
        review(d, { intro: 'Gemini made this for your lock screen.' }, function () {});
      }, { timeout: 170000 });
    });
    ctx.show(p);
  }

  KOS.backgrounds = { page: page, make: make, review: review, makerOf: makerOf };
})(window.KOS);

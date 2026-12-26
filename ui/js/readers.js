/*
 * KOReader, a program of its own beside KindleOS (kernel/koreader.go). The
 * Store puts its tile on Home, and downloads it when it isn't on the Kindle.
 * KindleOS's own books open in KindleOS (reader.js).
 *   KOS.readers.check(cb)   asks whether it is there, and puts the tile right
 *   KOS.readers.tile(on)    on Home, or off it (setting "koreader.home")
 *   KOS.readers.openKO(cb)
 *
 * While KOReader is open it draws straight to the screen, over KindleOS, and
 * both get every touch. So KindleOS shows one still page (nothing on it ever
 * changes, so nothing is drawn over KOReader) and takes no taps until the
 * event "koreader" says it has closed. That page is what is seen while
 * KOReader starts, and again for a moment when it ends.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h, U = KOS.util;
  var there = false, cover = null, timer = null;

  // The still page itself, for whoever needs one (update.js too): o = { who, icon,
  // title, sub, text, ask: asked every `every` ms, to end it if an event is
  // missed }. (While it shows, nothing else of the shell may draw: KOS.drawn)
  function still(o) {
    if (cover) return;
    cover = h('div', { cls: 'covered-page', role: 'status' }, [
      h('div', { html: KOS.icon(o.icon) }),
      h('h1', { text: o.title }),
      h('div', { cls: 'cv-sub', text: o.sub }),
      h('p', { cls: 'muted', text: o.text })
    ]);
    U.addClass(document.body, 'covered');
    document.getElementById('os').appendChild(cover);
    ui.midInk(cover.childNodes[1], true); // in the middle by their ink
    ui.midInk(cover.childNodes[2], true);
    R.covered = true;
    R.who = o.who;
    KOS.holdDrawing(true);
    timer = setInterval(o.ask, o.every);
  }
  function show() {
    still({ who: 'koreader', icon: 'koreader', title: 'KOReader', sub: 'Is open now', text: 'To come back here, open KOReader\u2019s menu and choose Exit.', every: 30000,
      ask: function () { KOS.get('/api/koreader', function (err, d) { if (!err && d && !d.open) hide(); }); } });
  }

  function hide(error) {
    if (!cover || R.who !== 'koreader') return;
    away();
    if (error) ui.alert('KOReader didn\u2019t open', error);
  }
  function away() {
    clearInterval(timer);
    cover.parentNode.removeChild(cover);
    cover = null;
    R.covered = false;
    R.who = '';
    U.removeClass(document.body, 'covered');
    KOS.holdDrawing(false);
    KOS.screen.clean();
  }

  // before every other listener: a tap meant for KOReader does nothing here
  function swallow(e) {
    if (!R.covered || KOS.shell.alarmActive) return;
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    e.preventDefault();
  }
  U.each(['touchstart', 'touchmove', 'touchend', 'mousedown', 'mousemove', 'mouseup', 'click', 'keydown', 'keypress', 'keyup'], function (n) {
    window.addEventListener(n, swallow, true);
  });

  // its tile: like an installed app's, but the program is KOReader's own
  var TILE = {
    id: 'koreader', name: 'KOReader', icon: 'koreader', category: 'reading', outside: true,
    description: 'A reader of its own, beside KindleOS',
    open: function (ctx) {
      var p = ui.page({ title: 'KOReader' });
      p.body.appendChild(ui.empty('koreader', 'Opening KOReader…', ''));
      ctx.show(p);
      R.openKO(function (err) { if (err) KOS.shell.home(); });
    }
  };
  function put() {
    var on = there && !!KOS.settings.get('koreader.home', false), is = !!KOS.apps.get('koreader');
    if (on === is) return;
    if (on) KOS.apps.register(TILE); else KOS.apps.forget('koreader');
    KOS.events.emit('tiles');
  }

  var R = KOS.readers = {
    covered: false, who: '', // whose still page shows: 'koreader', 'update'
    still: still, away: away,
    check: function (cb) {
      KOS.get('/api/koreader', function (err, d) {
        if (!err) { there = !!(d && d.there); put(); }
        if (cb) cb(there, d);
      });
    },
    tile: function (on) { KOS.settings.set('koreader.home', !!on); put(); },
    openKO: function (cb) {
      KOS.post('/api/koreader/open', {}, function (err) {
        if (err) { ui.alert('KOReader didn\u2019t open', err.message); return cb && cb(err); }
        show();
        // under the waiting page: Home, so that is where KindleOS is afterwards
        if (KOS.shell.current === 'koreader') KOS.shell.home();
        if (cb) cb(null);
      });
    }
  };
  KOS.events.on('koreader', function (d) { if (d && d.open === false) hide(d.error); });
})(window.KOS);

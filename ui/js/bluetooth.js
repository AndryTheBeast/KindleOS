/*
 * Bluetooth (KOS.bluetooth): the tile in Quick settings and Settings › Bluetooth.
 * The kernel does it all through Amazon's own service (kernel/bluetooth.go has the
 * rules); this shows how it stands and says what is asked for. Headphones and
 * speakers so far: a timer, an alarm and Focus ring there too.
 *
 *   Steps (known().step): 2 on and off, 3 what is near, 4 pair, 5 use. The page offers what its
 *   step allows and no more: at 2 it began to look by itself and showed the kernel's No (31 Dec 2026).
 *   Short of 5 it says "Experimental". A Kindle has 2 as it comes, the simulator 5.
 *
 *   can()        there is something to show: the Kindle has it, and its owner has let
 *                KindleOS go that far (setting bluetooth.step; in the simulator always)
 *   known()      the state as last told (btState in the kernel), or null; it follows by itself
 *   ask(cb)      asked now: cb(state or null)
 *   follow(fn)   fn(state) at every change, until the function returned is called
 *   tile(make, close)   the tile, right of Wi-Fi; false: none here
 *   about(ctx)   Settings › Bluetooth; open(): that page from anywhere, Back returns
 *   summary()    a word for Settings' own list
 *   bell()       the bell, if somebody listens
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var B = KOS.bluetooth = {};
  var st = null, fans = [], pages = 0, mine = false; // mine: somebody here asked for what is going on

  function take(d) {
    if (!d || !d.mine || st && d.at < st.at && st.at - d.at < 60e6) return; // (an answer that was overtaken by an event)
    var was = st;
    st = d;
    if (mine && was && was.busy && !st.busy) {
      mine = false;
      if (st.wrong && !pages) ui.toast(st.wrong, 5000); // (its page says it in its place)
    }
    tell();
  }
  KOS.events.on('bluetooth', take);

  B.known = function () { return st; };
  B.can = function () { return !!(st && st.can && KOS.can('bluetooth') && !KOS.kids.on()); };
  B.ask = function (cb) {
    KOS.get('/api/bluetooth', function (err, d) {
      if (!err) take(d);
      if (cb) cb(err || !d ? null : st);
    }, { timeout: 15000 });
  };
  B.follow = function (fn) {
    fans.push(fn);
    return function () { for (var i = fans.length - 1; i >= 0; i--) if (fans[i] === fn) fans.splice(i, 1); };
  };
  B.open = function () { KOS.shell.launch('settings', { section: 'bluetooth', only: true }, { stack: true }); };
  B.bell = function () { if (st && st.on && st.step >= 5 && !KOS.kids.on()) KOS.post('/api/bluetooth', { bell: true }, function () {}); };
  function tell() { U.each(fans.slice(), function (f) { f(st); }); }
  // shown at once, before the kernel has answered (on the Kindle the tile stood white after a tap: 31 Dec
  // 2026); refused, it goes back to how it was
  function give(what, cb) {
    var was = st, now = null, k;
    if (st && !st.busy && !what.bell) {
      now = {};
      for (k in st) now[k] = st[k];
      now.wrong = now.about = '';
      for (k in what) { now.busy = k === 'on' ? (what.on ? 'on' : 'off') : k; if (k !== 'on' && k !== 'look') now.about = what[k]; }
      st = now;
      tell();
    }
    mine = true;
    KOS.post('/api/bluetooth', what, function (err, d) {
      if (err) {
        mine = false;
        if (now && st === now) { st = was; tell(); }
        ui.toast(err.message, 5000);
      } else take(d);
      if (cb) cb(err);
    }, { timeout: 15000 });
  }

  function there() { return st && st.mine.length && st.mine[0].on ? st.mine[0] : null; }
  // (what was asked for is shown at once, as the Wi-Fi's switch does; if it doesn't come to be, it goes back)
  function on() { return st.busy === 'on' || st.on && st.busy !== 'off'; }
  // (not whose: at large text a name beside it left "Blueto…", 31 Dec 2026)
  B.summary = function () { return !st || !on() ? 'Off' : there() ? 'Connected' : 'On'; };

  // ------------------------------------------------------------ the tile

  B.tile = function (make, close) {
    if (!B.can()) return false;
    var stop = null;
    function word() { return on() && there() ? there().name : 'Bluetooth'; }
    var t = make('bluetooth', word(), on(), function () {
      if (st.why) { close(); return B.open(); } // (its page says why)
      if (st.busy) return ui.toast('One moment\u2026');
      if (st.step < 5 && !st.on) ui.toast('Experimental: Bluetooth only turns on and off so far', 5000);
      give({ on: !st.on });
    });
    var w = t.firstChild.lastChild, said = '';
    function paint() {
      if (!document.body.contains(t)) { if (stop) stop(); return; }
      U.toggleClass(t, 'on', on());
      if (said === word() || !w.offsetWidth) return;
      said = word();
      t.setAttribute('aria-label', said);
      w.textContent = said;
      // a name too long for the tile loses its end here and not in the browser, so that what is
      // left stands in the tile's middle (10 px left of it and 17 right, 31 Dec 2026)
      for (var n = said.length - 1; n > 0 && w.scrollWidth > w.clientWidth + 1; n--) w.textContent = said.slice(0, n).replace(/[\s.,\-\u2019'\uD800-\uDBFF]+$/, '') + '\u2026';
      t.kosCentre();
    }
    t.kosShown = paint; // (as soon as the sheet has its width)
    setTimeout(function () { if (document.body.contains(t)) { stop = B.follow(paint); paint(); B.ask(); } }, 0);
    return t;
  };

  // ------------------------------------------------------------ Settings › Bluetooth

  function day(ms) { return KOS.time.dateShort(KOS.time.of(ms)).replace(/ /g, '\u00a0'); }
  var WAIT = { pair: 'Pairing\u2026', connect: 'Connecting\u2026', disconnect: 'Letting go\u2026', forget: 'Forgetting\u2026', test: 'Playing\u2026' };

  B.about = function (ctx) {
    var p = ui.page({ title: 'Bluetooth' }), b = p.body, drawn = {}, stop = null, then = null, looked = false, deaf = false;

    // ---- on or off
    var sw = ui.switchEl(false, function (v) { then = null; if (st) give({ on: v }, paint); });
    var head = ui.row({ icon: 'bluetooth', title: 'Bluetooth', sub: '\u2026', wrap: true, end: sw, endCls: 'narrow' });
    b.appendChild(h('div', { cls: 'list boxed' }, head));
    function box() { return b.appendChild(h('div', { cls: 'part' })); }
    var newBox = box(), hisBox = box(), nearBox = box(), setBox = box();

    function line() {
      return !st ? (deaf ? 'KindleOS didn\u2019t answer. Try again in a moment.' : 'Asking\u2026') : !st.can ? 'KindleOS doesn\u2019t use it on this Kindle yet' : st.why ? st.why : st.busy === 'on' ? 'Turning on\u2026' : st.busy === 'off' ? 'Turning off\u2026' : st.wrong ? st.wrong
        : !st.on ? 'Off' : there() ? 'Connected to ' + there().name : 'On, nothing connected';
    }
    // a part is drawn again only when something in it changed: the list grows while somebody reads it
    function part(name, box, sig, fn) {
      sig = JSON.stringify(sig);
      if (drawn[name] === sig) return;
      drawn[name] = sig;
      ui.clear(box);
      fn();
    }
    function heading(box, t) { box.appendChild(h('div', { cls: 'caps section-title', text: t })); }

    // ---- the owner's things
    function thing(t) {
      var items = [];
      if (t.on) {
        if (st.step >= 5) items.push({ icon: 'bell', label: 'Play a sound there', onclick: function () { give({ test: t.addr }); } });
        items.push({ icon: 'close', label: 'Disconnect', onclick: function () { give({ disconnect: t.addr }); } });
      } else items.push({ icon: 'link', label: st.on ? 'Connect' : 'Turn on and connect', onclick: function () { connect(t); } });
      if (st.on) {
        items.push({ icon: 'trash', label: 'Forget', onclick: function () {
          ui.confirm('Forget ' + t.name + '?', 'To use it again you pair it again.', 'Forget', function () { give({ forget: t.addr }); }, true);
        } });
      }
      ui.menu(t.name, items);
    }
    function connect(t) {
      if (st.on) return give({ connect: t.addr });
      then = t.addr; // (once it is on: next())
      give({ on: true }, function (err) { if (err) then = null; });
    }
    function next() {
      if (!then || !st || st.busy) return;
      var a = then;
      then = null;
      if (st.on) give({ connect: a });
    }
    function mineList() {
      if (st.step < 4) return;
      heading(hisBox, 'My devices');
      var l = h('div', { cls: 'list boxed' });
      if (!st.mine.length) l.appendChild(ui.row({ icon: 'headphones', title: 'None yet', sub: st.on ? 'Pair one from the list below' : 'Turn Bluetooth on to pair one', wrap: true }));
      U.each(st.mine, function (t) {
        var busy = st.about === t.addr && WAIT[st.busy];
        l.appendChild(ui.row({ icon: 'headphones', title: t.name, titleWrap: true, chevron: true,
          sub: busy || (t.on ? 'Connected' : 'Not connected' + (t.last ? ' \u00B7 last used ' + day(t.last) : '')), onclick: function () { if (st.why) return ui.alert('Bluetooth', st.why); if (st.busy) return ui.toast('One moment\u2026'); thing(t); } }));
      });
      hisBox.appendChild(l);
    }

    // ---- what is near
    function nearList() {
      if (!st.on || st.step < 3) return;
      heading(nearBox, 'Near you');
      var l = h('div', { cls: 'list boxed' }), n = 0;
      U.each(st.near, function (t) {
        if (t.kind !== 'sound') return; // (what KindleOS can do nothing with isn't offered)
        n++;
        l.appendChild(ui.row({ icon: 'headphones', title: t.name, titleWrap: true, sub: st.about === t.addr && WAIT[st.busy] || (st.step < 4 ? 'Not paired from here yet' : 'Tap to pair'), onclick: st.step < 4 ? null : function () {
          if (st.busy && st.busy !== 'look') return ui.toast('One moment\u2026');
          if (st.busy) return ui.toast('Still looking: a few seconds more');
          give({ pair: t.addr });
        } }));
      });
      if (st.busy === 'look') l.appendChild(ui.row({ icon: 'search', title: 'Looking\u2026', sub: 'It takes about 15 seconds' }));
      else {
        if (st.looked && !n) l.appendChild(ui.row({ icon: 'headphones', title: 'Nothing found', sub: 'Is it in pairing, and near? Most have a button to hold for some seconds.', wrap: true }));
        l.appendChild(ui.row({ icon: st.looked ? 'refresh' : 'search', title: st.looked ? 'Look again' : 'Look for devices', onclick: function () { if (st.busy) return ui.toast('One moment\u2026'); give({ look: true }); } }));
      }
      nearBox.appendChild(l);
      nearBox.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'Put your headphones or your speaker into pairing first. Only those two are listed: KindleOS can\u2019t use anything else yet.' }));
    }

    // ---- how it behaves
    function ways() {
      if (st.step >= 5) heading(setBox, 'How it behaves');
      if (st.step >= 5) setBox.appendChild(h('div', { cls: 'list boxed' }, ui.row({ icon: 'bell', title: 'Ring there too', sub: 'A timer, an alarm and Focus, when headphones or a speaker are connected. The screen shows them as ever.', wrap: true, endCls: 'narrow',
        end: ui.switchEl(S.get('bluetooth.bell', true) !== false, function (v) { S.set('bluetooth.bell', v); }) })));
      heading(setBox, 'Off by itself');
      setBox.appendChild(ui.seg([{ value: 5, label: '5 min' }, { value: 10, label: '10 min' }, { value: 30, label: '30 min' }, { value: 0, label: 'Never' }],
        S.get('bluetooth.idleMinutes', 10), function (v) { S.set('bluetooth.idleMinutes', v); }));
      setBox.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'After so long with nothing connected. On, it uses some battery.' }));
    }

    function paint() {
      ui.line(head.querySelector('.r-sub'), line());
      U.toggleClass(sw, 'hidden', !st || !st.can || !!st.why);
      U.toggleClass(sw.parentNode, 'hidden', !st || !st.can || !!st.why); // (its room too: the reason why is a long line)
      if (!st || !st.can) return p.refreshPager();
      sw.setOn(on());
      next();
      part('new', newBox, st.step < 5, function () {
        if (st.step >= 5) return;
        heading(newBox, 'Experimental');
        newBox.appendChild(h('p', { cls: 'small muted', text: st.step < 3 ? 'So far it only turns on and off. Finding your headphones, pairing them and ringing in them comes when it has been tried on a real Kindle.' : 'Still being tried on a real Kindle, one step after the other.' }));
      });
      part('mine', hisBox, [st.step, st.mine, st.on, !!st.why, st.about, st.about && st.busy], mineList);
      part('near', nearBox, [st.step, st.on && !st.why, st.near, st.busy === 'look', !!st.looked, st.about, st.about && st.busy], function () { if (!st.why) nearList(); });
      part('ways', setBox, st.step, ways);
      // just turned on here, and nothing of one's own yet: what one came for is to look
      if (st.step >= 3 && st.on && !st.busy && !st.why && !st.mine.length && !st.looked && !looked) { looked = true; give({ look: true }); }
      p.refreshPager();
    }
    paint();
    stop = B.follow(paint);
    pages++;
    function ask() { B.ask(function (d) { deaf = !d; paint(); }); }
    p.onShow = ask;
    ctx.onEnd(function () { if (stop) { stop(); pages--; } stop = null; });
    ask();
    ctx.show(p);
  };

  // (asked once, a moment after KindleOS has come up: the tile is there the first time Quick settings opens)
  setTimeout(function () { B.ask(); }, 800);
})(window.KOS);

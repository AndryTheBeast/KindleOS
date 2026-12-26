/*
 * KindleOS updates itself (kernel/update.go) - update.js
 *
 * KOS.update.page(ctx)   Settings \u203a About \u203a Update KindleOS
 * KOS.update.paint(st)   that page from a status (the self-test and the lab)
 *
 * kosd looks for a new version once a day and says so in the notifications; it
 * is installed only from this page. The download goes on while the owner does
 * something else. When it is ready kosd asks (\u201cready\u201d): with a page half filled
 * in the answer waits, or its words would be lost when the pages load anew. Then
 * a still page covers everything until the new KindleOS is there, which says once
 * what it brought, or why the old one was put back.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h, U = KOS.util;
  var last = null;    // the newest status
  var page = null;    // the page, while it is open: { draw }
  var telling = false, asked = false;

  function mb(n) { return (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB'; }
  function when(ms) {
    var d = KOS.time.of(ms), n = KOS.time.now();
    return (d.toDateString() === n.toDateString() ? 'today' : KOS.time.dateShort(d)) + ' at ' + KOS.time.clock(d);
  }
  function day(iso) { var d = U.parseYmd(iso); return isNaN(d) ? iso : KOS.time.dateLong(d, 'other'); }
  function busy(st) { return /^(fetching|unpacking|ready|saving|swapping)$/.test(st.state); }

  function take(st) {
    if (!st) return;
    // (an answer may come after the news that followed it; a kosd that has
    // begun anew counts from far away)
    if (last && st.n < last.n && last.n - st.n < 5000) return;
    last = st;
    if (st.state === 'ready') begin();
    if (st.state === 'saving' || st.state === 'swapping') cover();
    else if (KOS.readers.who === 'update') KOS.readers.away();
    if (page) page.draw(st);
    tell();
  }
  function ask(cb) {
    KOS.get('/api/update', function (err, st) { if (!err && st) take(st); if (cb) cb(err); });
  }
  // The shell has just begun. When this is the new version's first page, kosd
  // only waits to hear of it: no still page then, its verdict comes in a moment.
  function begun() {
    KOS.get('/api/update', function (err, st) { if (err || !st) return; if (st.state === 'swapping') last = st; else take(st); });
  }

  // the kernel waits for this: nothing may be half written
  function begin() {
    if (asked) return;
    asked = true;
    (function look() {
      if (!last || last.state !== 'ready') { asked = false; return; }
      if (KOS.shell.halfDone() || KOS.shell.alarmActive) return void setTimeout(look, 2000);
      KOS.post('/api/update/go', {}, function (err) { asked = false; if (err) ask(); });
    })();
  }

  function cover() {
    KOS.readers.still({ who: 'update', icon: 'refresh', title: 'Updating', sub: 'KindleOS starts again by itself', every: 15000, ask: function () { ask(); },
      text: 'This takes about a minute. Your things are safe: a backup is made first.' });
  }

  // After it: once, on a free screen, what it brought or why it was taken back.
  function tell() {
    var l = last && last.last;
    if (telling || !l || l.seen || last.state || KOS.kids.on()) return;
    if (ui.hasOverlay() || KOS.readers.covered || KOS.shell.alarmActive || !KOS.settings.get('setupDone')) return void setTimeout(tell, 4000);
    telling = true;
    // (the status may have come anew while it was read)
    function seen() {
      telling = false;
      l.seen = true;
      if (last.last && last.last.at === l.at) last.last.seen = true;
      KOS.post('/api/update/seen', {});
    }
    if (!l.ok) {
      return ui.alert(l.kind === 'back' ? 'KindleOS stayed as it was' : 'The update was taken back',
        'KindleOS ' + l.to + ' didn\u2019t come up' + (l.why ? ' (' + l.why + ')' : '') + ', so ' + l.from + ' was put back. Nothing of yours is lost.', seen);
    }
    if (l.kind === 'back') return ui.alert('KindleOS ' + l.to + ' is back', 'The version from before is in its place again.', seen);
    ui.sheet('KindleOS ' + l.to, function (el, close) {
      el.appendChild(h('p', { cls: 'muted', text: 'KindleOS is up to date. What\u2019s new:' }));
      el.appendChild(notes(l.notes));
      el.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.2rem', text: 'OK', onclick: function () { close(); } }));
    }, { after: 700, onclose: seen });
  }
  function notes(list) {
    var ul = h('ul', { cls: 'upd-new' });
    U.each(list || [], function (n) { ul.appendChild(h('li', { text: n })); });
    return ul;
  }

  function act(what, body, title) {
    KOS.post('/api/update/' + what, body || {}, function (err, st) {
      if (err) { ui.alert(title, err.message); return ask(); }
      take(st);
    }, { timeout: 90000 });
  }

  KOS.update = {
    take: take, ask: ask, begun: begun,
    status: function () { return last; },
    page: function (ctx) {
      var p = ui.page({ title: 'Update KindleOS' }), state = null, fill = null, line = null;

      function working(b, st) {
        var f = st.found || {}, t = { unpacking: 'Checking the files\u2026', ready: 'Ready. It begins when the page with something unsaved is closed.' }[st.state];
        b.appendChild(h('div', { cls: 'caps section-title', text: 'KindleOS ' + (f.version || '') }));
        fill = h('i', { style: 'width:' + (t ? 100 : part(st)) + '%' });
        line = h('div', { cls: 'small muted upd-line', text: t || far(st) });
        b.appendChild(h('div', { cls: 'card upd-card' }, [h('div', { cls: 'bold', text: t ? 'Downloaded' : 'Downloading' }), h('div', { cls: 'meter' }, [fill]), line]));
        b.appendChild(h('button', { cls: 'btn block', text: 'Stop', onclick: function () { act('stop', null, 'Can\u2019t stop'); } }));
        b.appendChild(h('p', { cls: 'small muted upd-foot', text: 'You can use KindleOS meanwhile. Nothing has changed yet.' }));
      }
      function part(st) { return st.total > 0 ? Math.min(100, Math.floor(st.done / st.total * 100)) : 0; }
      function far(st) { return st.total ? mb(st.done) + ' of ' + mb(st.total) : 'Asking GitHub\u2026'; }

      function draw(st) {
        // on its way only the number changes, not the page
        if (state === 'fetching' && st.state === 'fetching' && line) { fill.style.width = part(st) + '%'; ui.put(line, far(st)); return; }
        state = st.state;
        fill = line = null;
        var b = ui.clear(p.body), f = st.found;
        if (busy(st)) { working(b, st); return p.refreshPager(); }
        if (f) {
          b.appendChild(h('div', { cls: 'upd-head' }, [h('h2', { text: 'KindleOS ' + f.version }), h('div', { cls: 'small muted', text: day(f.date) + ' \u00b7 ' + mb(f.size) })]));
          b.appendChild(h('div', { cls: 'caps section-title', text: 'What\u2019s new' }));
          b.appendChild(notes(f.notes));
          b.appendChild(h('button', { cls: 'btn primary block upd-go', html: KOS.icon('download') + 'Update now', onclick: function () { act('start', { version: f.version }, 'Can\u2019t update now'); } }));
          b.appendChild(h('p', { cls: 'small muted upd-foot', text: 'Your notes, settings and apps stay, and a backup is made first. KindleOS starts again by itself: about a minute.' }));
        } else if (!st.can) {
          b.appendChild(ui.empty('info', 'Updates come by cable', 'This KindleOS was put together by hand, without the key that new versions are checked with. See Updating in the Manual.'));
        } else {
          b.appendChild(ui.empty('check', st.looked ? 'KindleOS is up to date' : 'Not looked yet', 'Version ' + st.version + (st.looked ? ' \u00b7 Looked ' + when(st.looked) : ''),
            { icon: 'refresh', label: st.state === 'looking' ? 'Looking\u2026' : 'Look now', onclick: function () { if (state !== 'looking') act('look', null, 'Can\u2019t look now'); } }));
        }
        var l = h('div', { cls: 'list boxed' });
        if (st.error) l.appendChild(ui.row({ icon: 'info', title: 'The last time', sub: st.error, wrap: true }));
        if (st.can) l.appendChild(ui.row({ title: 'Look every day', sub: 'With Wi-Fi on. Nothing installs by itself.', wrap: true, endCls: 'narrow',
          end: ui.switchEl(KOS.settings.get('update.look', true), function (v) { KOS.settings.set('update.look', v); }) }));
        if (st.prev) l.appendChild(ui.row({ icon: 'undo', title: (st.prev.newer ? 'Put back KindleOS ' : 'Go back to KindleOS ') + st.prev.version, sub: 'Replaced ' + when(st.prev.at), titleWrap: true, chevron: true, onclick: function () { back(st.prev); } }));
        if (l.firstChild) b.appendChild(l);
        b.appendChild(h('p', { cls: 'small muted upd-foot', text: 'This Kindle has KindleOS ' + st.version + (st.test ? ', a test build' : '') + (st.build ? ' (' + st.build.slice(0, 8) + ')' : '') + '.' }));
        p.refreshPager();
      }
      function back(v) {
        ui.confirm((v.newer ? 'Put back KindleOS ' : 'Go back to KindleOS ') + v.version + '?', v.loses
          ? 'That version can\u2019t read what the newer one keeps. So your notes, tasks and settings go back too, to ' + when(v.at) + '. What came after that stays in a backup.'
          : 'Your notes, settings and apps stay as they are. KindleOS starts again by itself: about a minute.', v.newer ? 'Put it back' : 'Go back', function () { act('back', null, 'Can\u2019t go back'); }, v.loses);
      }
      page = { draw: draw };
      p.onClose = function () { page = null; };
      ctx.show(p);
      if (last) draw(last);
      ask(function (err) { if (err && !last) { ui.clear(p.body).appendChild(ui.empty('info', 'No answer', err.message)); p.refreshPager(); } });
    }
  };

  KOS.events.on('update', take);
  // kosd is back: how did it go?
  KOS.events.on('kernel', function (st) { if (st.online) ask(); });
})(window.KOS);

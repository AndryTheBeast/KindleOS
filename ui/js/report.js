/*
 * A bug, an idea or a feature, told to KindleOS's developer (kernel/report.go).
 *
 * KOS.report.page(ctx)      Settings › Support: write one, what waits, what went
 * KOS.report.form(ctx, o)   the form; o {kind: bug|idea|feature, part, title, what,
 *                           steps, often, crashes, log}, or what was half written
 * KOS.report.seen(ctx, r)   the very text that will go, before Send
 *
 * Nothing is sent but from that last page, and it shows every word: what was
 * written, what KindleOS adds, and with the two switches the times it closed by
 * itself and those of its messages that hold nothing of the owner's.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var R = KOS.report = {};
  var KINDS = {
    bug: { icon: 'info', row: 'Report a problem', sub: 'Something that doesn’t work as it should', what: 'What happened', eg: 'e.g. The alarm rings twice' },
    idea: { icon: 'bulb', row: 'Send an idea', sub: 'How something could be better', what: 'Your idea', eg: 'e.g. Tasks in two columns' },
    feature: { icon: 'plus', row: 'Ask for a feature', sub: 'Something KindleOS can’t do yet', what: 'What it should do', eg: 'e.g. A crossword app' }
  };
  var ISSUES = 'https://github.com/AndryTheBeast/KindleOS/issues';
  var draft = {};     // what is half written, by its kind
  var open = null;    // the page of Support while it is open: its draw()

  function when(ms) { var d = KOS.time.of(ms); return KOS.time.dateShort(d) + ', ' + KOS.time.clock(d); }
  function heading(b, text) { b.appendChild(h('div', { cls: 'caps section-title', text: text })); }

  KOS.events.on('report', function (e) {
    if (e && e.n) ui.toast('Sent, thank you: report ' + e.n);
    if (open) open();
  });

  // The app in use before Settings, for the form's "Where"
  function from() { var a = KOS.apps.get(KOS.shell.before); return a && !a.hidden ? a.name : ''; }

  R.page = function (ctx) {
    var p = ui.page({ title: 'Support' }), b = p.body, box = h('div');
    b.appendChild(h('p', { cls: 'muted', text: 'Tell KindleOS’s developer what doesn’t work, or what you miss. You see every word before it goes.' }));
    b.appendChild(box);
    function draw() {
      KOS.get('/api/report', function (err, d) {
        ui.clear(box);
        if (err || !d) { box.appendChild(ui.empty('info', 'KindleOS didn’t answer', err ? ui.whole(err.message) : '')); return p.refreshPager(); }
        if (!d.can) {
          box.appendChild(h('p', { style: 'margin-top:0.8rem', text: d.why }));
          box.appendChild(h('p', { style: 'margin-top:0.6rem', html: 'On your phone or computer you can write at ' + ui.breaks('github.com/AndryTheBeast/KindleOS/issues.') }));
          box.appendChild(h('button', { cls: 'btn block', html: KOS.icon('qr') + 'Show the QR code', onclick: function () {
            KOS.qrView(ctx, { title: 'KindleOS on GitHub', sub: '', text: ISSUES, caption: 'Everybody can read what is written there' });
          } }));
        } else {
          var l = h('div', { cls: 'list boxed', style: 'margin-top:0.8rem' });
          U.each(['bug', 'idea', 'feature'], function (k) {
            l.appendChild(ui.row({ icon: KINDS[k].icon, title: KINDS[k].row, sub: !draft[k] ? KINDS[k].sub : draft[k].title ? 'Half written: “' + draft[k].title + '”' : 'Half written, without a title yet', chevron: true,
              onclick: function () { R.form(ctx, { kind: k }); } }));
          });
          box.appendChild(l);
        }
        if (d.waiting.length) {
          heading(box, 'Waiting');
          var w = h('div', { cls: 'list boxed' });
          U.each(d.waiting, function (r) {
            var online = KOS.shell.status && KOS.shell.status.online;
            w.appendChild(ui.row({ icon: 'clock', title: r.title, chevron: true, onclick: function () { waiting(ctx, r); },
              sub: r.error ? ui.said(r.error) : !online ? 'Goes when the Wi-Fi is there' : d.next > KOS.time.now().getTime() ? 'Goes at ' + KOS.time.clock(KOS.time.of(d.next)) : 'On its way' }));
          });
          box.appendChild(w);
        }
        if (d.sent.length) {
          heading(box, 'Sent');
          var s = h('div', { cls: 'list boxed' });
          U.each(d.sent, function (r) { s.appendChild(ui.row({ icon: 'check', title: r.title, sub: when(r.at) + ' · report ' + r.n })); });
          box.appendChild(s);
        }
        heading(box, 'After a crash');
        var o = h('div', { cls: 'list boxed' });
        o.appendChild(ui.row({ title: 'Offer to report it', sub: 'A notification when KindleOS closed by itself', endCls: 'narrow',
          end: ui.switchEl(S.get('reports.offer', true), function (v) { S.set('reports.offer', v); }) }));
        box.appendChild(o);
        p.refreshPager();
      });
    }
    p.onShow = function () { open = draw; draw(); };
    p.onClose = function () { if (open === draw) open = null; };
    open = draw;
    draw();
    ctx.show(p);
  };

  // One that waits: its text, and a way back
  function waiting(ctx, r) {
    var p = ui.page({ title: 'Waiting' });
    text(p.body, r);
    p.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.1rem', html: KOS.icon('undo') + 'Take it back', onclick: function () {
      KOS.post('/api/report/take', { id: r.id }, function (err, was) {
        if (err) { ui.toast(ui.whole(err.message)); return ctx.back(); }
        draft[was.kind] = was;
        ui.toast('It wasn’t sent. Change it, or leave it.');
        ctx.back();
        R.form(ctx, { kind: was.kind });
      });
    } }));
    ctx.show(p);
  }

  function text(b, r) {
    b.appendChild(h('div', { cls: 'rp-t' }, [h('b', { text: r.title }), h('div', { cls: 'rp-b md', html: ui.markdown(r.body) })]));
  }

  R.form = function (ctx, o) {
    var k = KINDS[o.kind] ? o.kind : 'bug', K = KINDS[k], bug = k === 'bug';
    // (o.fresh: what it brings is newer than what was half written)
    var d = !o.fresh && draft[k] || { kind: k, title: o.title || '', what: o.what || '', steps: '', often: '', part: o.part || from() || 'KindleOS itself', crashes: true, log: true };
    var p = ui.page({ title: K.row }), b = p.body;
    function keep() {
      d.title = title.value; d.what = what.value; d.steps = steps.value;
      if (d.title || d.what || d.steps) draft[k] = d; else delete draft[k];
    }
    function area(value, rows, hint, label) {
      var t = h('textarea', { cls: 'input', rows: rows, placeholder: hint, 'aria-label': label });
      t.value = value;
      t.addEventListener('input', keep, false);
      return t;
    }
    var title = ui.input(d.title, K.eg), what = area(d.what, 4, '', K.what), steps = area(d.steps, 3, '1. Open …', 'What to do to see it');
    title.addEventListener('input', keep, false);
    b.appendChild(ui.field('Title', title));
    b.appendChild(ui.field(K.what, what));
    if (bug) {
      b.appendChild(ui.field('What to do to see it (if you know)', steps));
      heading(b, 'How often');
      b.appendChild(ui.seg([{ value: 'Always', label: 'Always' }, { value: 'Sometimes', label: 'Sometimes' }, { value: 'Once', label: 'Once' }], d.often, function (v) { d.often = v; keep(); }));
    }
    var l = h('div', { cls: 'list boxed', style: 'margin-top:1.1rem' });
    var where = ui.row({ title: 'Where', end: d.part, endCls: 'wide', chevron: true, onclick: function () {
      var items = [{ label: 'KindleOS itself', icon: d.part === 'KindleOS itself' ? 'check' : '' }];
      U.each(KOS.apps.list(), function (a) { items.push({ label: a.name, icon: d.part === a.name ? 'check' : '' }); });
      U.each(items, function (it) { it.onclick = function () { d.part = it.label; keep(); ui.line(where.querySelector('.r-end'), it.label); }; });
      ui.menu('Where', items, { see: 'svg.ic' });
    } });
    l.appendChild(where);
    if (bug) {
      l.appendChild(ui.row({ title: 'When KindleOS closed by itself', sub: 'In the last 30 days', endCls: 'narrow', end: ui.switchEl(d.crashes, function (v) { d.crashes = v; keep(); }) }));
      l.appendChild(ui.row({ title: 'KindleOS’s last messages', sub: 'Without names, places or anything of yours', endCls: 'narrow', end: ui.switchEl(d.log, function (v) { d.log = v; keep(); }) }));
    }
    b.appendChild(l);
    b.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.1rem', text: 'See what will be sent', onclick: function () {
      keep();
      KOS.post('/api/report/preview', d, function (err, r) {
        if (err) return ui.toast(ui.whole(err.message));
        R.seen(ctx, r);
      });
    } }));
    ctx.show(p);
  };

  R.seen = function (ctx, r) {
    var p = ui.page({ title: 'What will be sent' }), b = p.body, busy = false;
    b.appendChild(h('p', { cls: 'muted', text: 'This, and nothing else, goes to KindleOS’s developer through GitHub. Leave out what is private: others might find a way to read it.' }));
    text(b, r);
    b.appendChild(h('div', { cls: 'cols tight', style: 'margin-top:1.1rem' }, [
      h('button', { cls: 'btn block', text: 'Change', onclick: function () { ctx.back(); } }),
      h('button', { cls: 'btn primary block', html: KOS.icon('send') + 'Send', onclick: function () {
        if (busy) return;
        busy = true;
        KOS.post('/api/report/send', { id: r.id }, function (err) {
          busy = false;
          if (err) return ui.toast(ui.whole(err.message));
          delete draft[r.kind];
          if (!(KOS.shell.status && KOS.shell.status.online)) ui.toast('It goes when the Wi-Fi is there');
          KOS.shell.launch('settings', { section: 'support' });
        });
      } })
    ]));
    ctx.show(p);
  };
})(window.KOS);

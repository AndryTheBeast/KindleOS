/*
 * Talking with the Companion (point 11 of the plan of December 2026): the page
 * Talk, and its earlier talks.
 *
 * The kernel does the talking (kernel/pettalk.go, petwords.go, petcurious.go):
 * it answers by its own rules at once, and for an opinion, a dream or a tale it
 * lets the Kindle's own small model end a sentence; the line says so when it did
 * ("This Kindle"), and until it has, the pet is seen thinking. This page shows
 * what was said, its portrait in the mood of its last line, the answers one can
 * tap instead of writing, and "Shall I remember that?" with its two keys.
 *
 * Only lines are added: nothing that was said is drawn again.
 *
 *   KOS.pettalk.open(ctx)    the page
 *   KOS.pettalk.past(ctx)    its earlier talks
 *   KOS.pettalk.go()         from anywhere: there, and Back leads back
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var T = KOS.pettalk = {};
  var FACE = 3.1; // rem: its portrait beside its last line

  function css() {
    if (document.getElementById('ptk-css')) return;
    var s = document.createElement('style');
    s.id = 'ptk-css';
    s.appendChild(document.createTextNode(
      '.ptk-l{position:relative;padding-left:3.9rem}' +
      '.ptk-face{position:absolute;left:0;bottom:0;border:2px solid #000;border-radius:0.55rem;background:#fff;overflow:hidden;line-height:0;-webkit-box-sizing:border-box;box-sizing:border-box}' +
      '.ptk-face svg{display:block}' +
      '.msg .m-body.ptk-b{margin-right:0;word-wrap:break-word;white-space:pre-wrap;line-height:1.4}' +
      '.msg.user .m-body.ptk-b{margin-left:3.9rem}' +
      '.ptk-think{font-style:italic;color:#444}' +
      // what stands under a line: its answers to tap, its question, its door
      '.ptk-under{margin:0 0 0.9rem 3.9rem;font-size:0}' +
      '.ptk-under .btn{margin:0 0.5rem 0.5rem 0;font-size:0.95rem}' +
      '.ptk-under .btn:last-child{margin-right:0}' +
      '.ptk-keys{margin-bottom:-0.5rem}' +
      // (a group of keys gives its last row's room back, so whatever stands under another part brings its own: as much as is between two keys)
      '.ptk-under>*+*{margin-top:0.5rem}' +
      '.ptk-keep{border:2px solid #000;border-radius:0.55rem;padding:0.7rem 0.9rem;font-size:1rem}' +
      '.ptk-keep p{margin:0}.ptk-q{font-weight:bold;margin:0.35rem 0 0.7rem;word-wrap:break-word;line-height:1.35}' +
      '.ptk-kept{font-size:0.85rem;line-height:1.35;color:#444;word-wrap:break-word}' +
      '.ptk-kept .btn{margin:0.5rem 0 0}' +
      '.ptk-note{font-size:0.85rem;line-height:1.35;margin-bottom:0.9rem}' +
      'body.t-ink .ptk-face,body.t-ink .ptk-keep{border-color:#fff}' +
      'body.t-ink .ptk-think,body.t-ink .ptk-kept{color:#bbb}'));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function rem() { return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 19; }
  function put(box, svg) {
    box.innerHTML = svg || '';
    var el = box.firstChild;
    if (!el || !el.getAttribute) return;
    el.style.width = (+el.getAttribute('width') / ui.panelRatio()) + 'px';
    el.style.height = (+el.getAttribute('height') / ui.panelRatio()) + 'px';
  }
  function trimmed(s) { return String(s).replace(/^\s+|\s+$/g, ''); }
  function iso(d) { return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
  function dayName(day) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day || '');
    return m ? KOS.time.dateLong(new Date(+m[1], +m[2] - 1, +m[3], 12), 'other') : String(day);
  }
  function key(label, icon, fn, first) { return h('button', { cls: 'btn' + (first ? ' primary' : ''), html: (icon ? KOS.icon(icon) : '') + U.esc(label), onclick: fn }); }

  // One line of a talk, as the other chats have it: who, and what was said.
  function lineEl(l, name) {
    var you = l.who === 'you', text = you ? l.text : ui.said(l.text);
    var body = h('div', { cls: 'm-body ptk-b' + (l.wait ? ' ptk-think' : ''), text: l.wait ? name + ' is thinking\u2026' : text });
    return h('div', { cls: 'msg ' + (you ? 'user' : 'ai ptk-l'), 'data-line': l.id || 0, 'data-by': l.by || '', 'data-mood': l.mood || '' },
      [h('div', { cls: 'm-who', text: you ? 'You' : l.by === 'kindle' ? name + ' \u00B7 with this Kindle\u2019s model' : name }), body]);
  }

  // From anywhere: Back leads to where one was.
  T.go = function () { KOS.shell.launch('pet', { page: 'talk' }, { stack: true }); };

  // Where a line of its own leads: a page of its room, an app, or the Kindle asked in its place.
  function door(d) {
    if (d.what === 'ask') return KOS.shell.openFind(d.arg, true);
    if (d.what === 'app') return KOS.shell.launch(d.arg, null, { stack: true });
    KOS.shell.launch('pet', { page: d.arg }, { stack: true });
  }

  T.open = function (ctx) {
    css();
    var p = ui.page({ title: 'Talk', padded: false }), closed = false, name = '', busy = false, thinking = false, poll = null, onDay = '', kids = KOS.kids.on();
    var rows = {}, last = null, under = null, face = null, faceKey = '', list = ui.words(h('div', { cls: 'chat ptk-chat' }), { from: 'Talk', when: function () { return !!last; } });
    var input = h('textarea', { cls: 'input', placeholder: 'Say something\u2026' });
    var send = h('button', { cls: 'btn-ic', html: KOS.icon('send'), 'aria-label': 'Send' });
    ui.tap(send, function () { say(input.value); });
    p.body.appendChild(list);
    var box = ui.composer(p, input, send);
    box.show(false);

    function faceW() { return Math.round(FACE * rem() * ui.panelRatio()) - Math.round(4 * ui.panelRatio()); }
    function end() { p.refreshPager(); if (p.pager && p.pager.last) p.pager.last(); }

    // Its portrait goes with its last line.
    function seat(svg, label) {
      if (!last) return;
      if (!face) face = h('div', { cls: 'ptk-face', role: 'img' });
      if (svg && faceKey !== svg) { put(face, svg); faceKey = svg; face.setAttribute('aria-label', label || name); }
      if (face.parentNode !== last) last.appendChild(face);
      // (a line lower than its portrait: as high as that, so that nothing above it is covered)
      last.style.minHeight = face.offsetHeight ? face.offsetHeight + 'px' : '';
    }
    function add(l) {
      var el = lineEl(l, name);
      if (rows[l.id] && rows[l.id].parentNode) list.replaceChild(el, rows[l.id]); else list.appendChild(el);
      rows[l.id] = el;
      if (l.who === 'pet') {
        if (last) last.style.minHeight = '';
        last = el;
        below(l);
      }
      return el;
    }
    // What stands under its last line, and only there.
    function below(l) {
      if (under && under.parentNode) under.parentNode.removeChild(under);
      under = null;
      if (l.wait) return;
      var parts = [], keys = [];
      if (l.keep) parts.push(keep(l));
      if (l.do) keys.push(key(l.do.label, l.do.icon, function () { door(l.do); }, true));
      U.each(l.quick || [], function (q) { keys.push(key(q, '', function () { say(q); })); });
      if (l.keep && !l.keep.said) keys = l.do ? keys.slice(0, 1) : []; // (its question first)
      if (keys.length) parts.push(h('div', { cls: 'ptk-keys' }, keys));
      // (its own question can always be put off, or be asked no more)
      // (a row of their own, as large as the others and as far from them as those are from one another)
      if (l.ask) parts.push(h('div', { cls: 'ptk-keys ptk-not' }, ['Not now', 'Don\u2019t ask that'].map(function (q) { return key(q, '', function () { say(q); }); })));
      if (!parts.length) return;
      under = h('div', { cls: 'ptk-under', 'data-line': l.id }, parts);
      list.appendChild(under);
    }
    // "Shall I remember that?", or what it kept of an answer, with the way back.
    function keep(l) {
      var k = l.keep;
      function answer(yes) {
        return function () {
          if (busy) return;
          busy = true;
          KOS.post('/api/pet/talk', { keep: l.id, yes: yes }, function (err, r) {
            busy = false;
            if (closed) return;
            if (err || !r || !r.line) return ui.toast(ui.said(err ? err.message : 'No answer'));
            if (KOS.petask) KOS.petask.untold(); // (what the Ask page remembers of its answers is old now)
            l.keep = r.line.keep;
            below(l);
            end();
          });
        };
      }
      if (k.said === 'yes') return h('div', { cls: 'ptk-kept' }, [h('div', { text: (k.day ? name + ' will ask you about it: ' : name + ' remembers: ') + U.quote(k.text) }), key('Forget it', '', answer(false))]);
      if (k.said === 'no') return h('div', { cls: 'ptk-kept', text: 'Not kept.' });
      return h('div', { cls: 'ptk-keep' }, [
        h('p', { text: k.day ? 'Shall I ask you how it was?' : 'Shall I remember that?' }), h('div', { cls: 'ptk-q', text: U.quote(k.text) }),
        h('div', { cls: 'ptk-keys' }, [key('No', 'close', answer(false)), key(k.day ? 'Yes, ask me' : 'Remember', 'check', answer(true), true)])
      ]);
    }

    function think(on) {
      thinking = on;
      send.disabled = on;
      box.hint(on ? name + ' is thinking\u2026' : '');
      clearTimeout(poll);
      poll = null;
      if (on) poll = setTimeout(look, 6000); // (the event says when it is done; should that be lost, this does)
    }
    // Is the sentence ended? (Also when the page comes back.)
    function look() {
      poll = null;
      if (closed || !thinking) return;
      KOS.get('/api/pet/talk?w=' + faceW(), function (err, v) {
        if (closed || !thinking) return;
        if (err || !v || v.thinking) { poll = setTimeout(look, 6000); return; }
        U.each(v.lines, function (l) { if (rows[l.id] && U.hasClass(rows[l.id].querySelector('.m-body'), 'ptk-think')) add(l); });
        think(false);
        seat(v.picture, v.label);
        end();
      });
    }
    function told(e) {
      if (closed || !e || !e.talk) return;
      if (e.talk.gone) { if (!busy) load(); return; }
      var l = e.talk.line;
      if (!l || !rows[l.id]) return;
      add(l);
      think(false);
      seat('', '');
      end();
    }

    function say(text) {
      text = trimmed(text);
      if (!text || busy || thinking) return;
      busy = true;
      send.disabled = true;
      var typed = input.value;
      // (what was said stands there at once, in the turn of the tap)
      var mine = lineEl({ who: 'you', text: text }, name);
      if (under && under.parentNode) under.parentNode.removeChild(under);
      list.appendChild(mine);
      if (trimmed(typed) === text) { input.value = ''; box.grow(); }
      end();
      KOS.post('/api/pet/talk', { say: text, w: faceW() }, function (err, r) {
        busy = false;
        send.disabled = false;
        if (closed) return;
        if (err || !r || !(r.lines instanceof Array)) {
          if (mine.parentNode) mine.parentNode.removeChild(mine);
          if (under) list.appendChild(under);
          if (!input.value) { input.value = typed; box.grow(); }
          p.refreshPager();
          return ui.toast(ui.said(err ? err.message : 'No answer'));
        }
        if (mine.parentNode) mine.parentNode.removeChild(mine);
        U.each(r.lines, add);
        think(!!r.thinking);
        seat(r.picture, r.label);
        end();
        KOS.pet.changed();
      });
    }
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13 && !e.shiftKey) { e.preventDefault(); say(input.value); } }, false);

    function failed(err) {
      box.show(false);
      ui.clear(p.body);
      p.body.appendChild(h('div', { cls: 'pad' }, KOS.pet.sorry(err, /egg/.test(err && err.message || '') ? 'Still in its egg' : 'It can\u2019t talk just now', load)));
      p.refreshPager();
    }
    function load() {
      KOS.get('/api/pet/talk?w=' + faceW(), function (err, v) {
        if (closed) return;
        if (err || !v || !(v.lines instanceof Array)) return failed(err);
        name = v.name;
        onDay = iso(KOS.time.now()); // (another day has another talk)
        rows = {};
        last = under = null;
        ui.clear(p.body).appendChild(ui.clear(list));
        p.setTitle('Talk', 'with ' + name);
        var acts = [];
        if (!kids) {
          acts.push({ icon: 'calendar', label: 'Earlier talks', onclick: function () { T.past(ctx); } });
          acts.push({ icon: 'list', label: 'What I know', onclick: function () { KOS.shell.launch('pet', { page: 'knows' }, { stack: true }); } });
        } else list.appendChild(h('div', { cls: 'ptk-note muted', text: 'What is said here is not kept.' }));
        p.setActions(acts);
        box.words('Say something to ' + name + '\u2026', 'Say something\u2026');
        box.show(true);
        U.each(v.lines, add);
        seat(v.picture, v.label);
        think(!!v.thinking);
        end();
      });
    }

    KOS.events.on('pet', told);
    p.onShow = function () { if (!name || iso(KOS.time.now()) !== onDay) load(); else if (thinking) look(); };
    p.onClose = function () {
      closed = true;
      clearTimeout(poll);
      KOS.events.off('pet', told);
      KOS.pet.changed();
    };
    ctx.show(p);
    load();
    return p;
  };

  // ------------------------------------------------------------ earlier talks

  T.past = function (ctx) {
    var p = ui.page({ title: 'Earlier talks' }), gone = false;
    function forget(what, title, text, ok) {
      ui.confirm(title, text, 'Delete', function () {
        KOS.post('/api/pet/talk', { forget: what }, function (err) {
          if (err) return ui.toast(ui.said(err.message));
          ok();
        });
      }, true);
    }
    function one(d, name) {
      css();
      var dp = ui.page({ title: 'Talk', padded: false }), over = false;
      dp.setTitle(dayName(d.day), 'with ' + name);
      dp.onClose = function () { over = true; };
      ctx.show(dp);
      KOS.get('/api/pet/talk?day=' + encodeURIComponent(d.day), function (err, v) {
        if (over) return;
        if (err || !v || !(v.lines instanceof Array)) {
          dp.body.appendChild(h('div', { cls: 'pad' }, ui.empty('chat', 'The talk didn\u2019t open', ui.said(err && err.message || 'Something went wrong.'))));
          return dp.refreshPager();
        }
        var list = h('div', { cls: 'chat ptk-chat ptk-old' });
        ui.words(list, { from: 'Talk' });
        U.each(v.lines, function (l) { var e = lineEl(l, name); U.removeClass(e, 'ptk-l'); list.appendChild(e); });
        list.appendChild(h('button', { cls: 'btn block', html: KOS.icon('trash') + 'Delete this talk', onclick: function () {
          forget(d.day, 'Delete this talk?', 'What you two said on ' + dayName(d.day) + ' is gone for good. What ' + name + ' was allowed to remember stays, on its page \u201CWhat I know\u201D.', function () { KOS.shell.back(); ui.toast('Deleted.'); });
        } }));
        dp.body.appendChild(list);
        dp.refreshPager();
      });
    }
    function draw() {
      KOS.get('/api/pet/talk?days=1', function (err, r) {
        if (gone) return;
        ui.clear(p.body);
        if (err || !r || !(r.talks instanceof Array)) {
          p.body.appendChild(ui.empty('chat', 'The talks didn\u2019t open', ui.said(err && err.message || 'Something went wrong.'), { icon: 'refresh', label: 'Try again', onclick: draw }));
          return p.refreshPager();
        }
        p.setTitle('Earlier talks', r.talks.length ? r.talks.length === 1 ? '1 day' : r.talks.length + ' days' : '');
        if (!r.talks.length) {
          p.body.appendChild(ui.empty('chat', 'Nothing said yet', 'Each day you two talk is kept here, on this Kindle, and can be deleted.'));
          return p.refreshPager();
        }
        var list = h('div', { cls: 'list boxed', 'data-rows': r.talks.length });
        U.each(r.talks, function (d) {
          var row = ui.row({ title: dayName(d.day), sub: d.first ? U.quote(d.first) : '', end: d.n === 1 ? '1 line' : d.n + ' lines', chevron: true, onclick: function () { one(d, r.name); } });
          row.setAttribute('data-kind', 'a talk');
          list.appendChild(row);
        });
        p.body.appendChild(list);
        p.body.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1rem', html: KOS.icon('trash') + 'Delete all talks', onclick: function () {
          forget('all', 'Delete all talks?', 'Everything you two said is gone for good. What ' + r.name + ' was allowed to remember stays, on its page \u201CWhat I know\u201D.', function () { ui.toast('Deleted.'); draw(); });
        } }));
        p.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'They stay on this Kindle: no computer and no cloud gets them. After ' + (r.keeps || 120) + ' days of talking the oldest go by themselves.' }));
        p.refreshPager();
      });
    }
    p.onShow = function () { if (!gone) draw(); };
    p.onClose = function () { gone = true; };
    ctx.show(p);
    draw();
    return p;
  };
})(window.KOS);

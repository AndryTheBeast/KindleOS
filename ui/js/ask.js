/*
 * Translate and Ask, for words marked anywhere (ui.words in ui.js): the small
 * AI on your own computer, Gemini with your own key, or Claude on your
 * computer through kosbridge (kernel/ask.go). Nothing leaves the Kindle before
 * Translate or Ask is tapped, and both say who gets the words. Not in the
 * Kids profile.
 *
 * KOS.ask:
 *   ways()           who can be asked: [{id, name, to}], the one asked first at the front
 *   look(cb, sure)   reads that again (a key was pasted, a computer paired); cb(true) when it changed,
 *                    with sure in any case
 *   lang()           the language to translate into, or ''
 *   langName(id)     as its own readers write it
 *   pickLang(cb)     the list of languages; kept in the setting ask.lang
 *   run(q, part, done)  one question {way, kind, text, lang, question, from}:
 *                    part(text so far) or null, done(error, text); returns stop()
 *   translate(o)     the answer in the panel of the marked words
 *   open(text, from) the page "Ask" with the words on it
 *
 * Settings: ask.lang, ask.way. The page is an app of its own that Home
 * doesn't show; params {text, from, question: written into the field, not sent}.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var ways = [], langs = [];
  function one(s) { return String(s || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }
  function rtl(id) { return /^(ar|fa|he)/.test(id || ''); }
  var ICON = { computer: 'localai', claude: 'sparkle', gemini: 'star4' };
  function base(id) { return String(id || '').split('-')[0]; }

  var A = KOS.ask = {};
  A.ways = function () {
    var first = S.get('ask.way', ''), out = [];
    U.each(ways, function (w) { if (w.id === first) out.unshift(w); else out.push(w); });
    return out;
  };
  A.look = function (cb, sure) {
    if (KOS.kids.on()) return;
    KOS.get('/api/ask', function (err, d) {
      if (err || !d) { if (cb && sure) cb(false); return; }
      var was = JSON.stringify(ways);
      ways = d.ways || [];
      A.here = !!d.here; // (a model that speaks lies on this Kindle: Local AI answers without a computer)
      langs = d.langs || [];
      if (cb && (sure || JSON.stringify(ways) !== was)) cb(JSON.stringify(ways) !== was);
    });
  };
  setTimeout(function () { A.look(); }, 4000); // so the first word held knows it at once
  A.lang = function () { return S.get('ask.lang', '') || ''; };
  A.langName = function (id) {
    for (var i = 0; i < langs.length; i++) if (langs[i].id === id) return langs[i].name;
    return id ? String(id).toUpperCase() : '';
  };
  // Only languages the Kindle's own fonts can draw are offered.
  A.pickLang = function (cb) {
    var now = A.lang(), items = [];
    function list() {
      U.each(langs, function (l) {
        if (KOS.dict && !KOS.dict.draws(base(l.id))) return;
        items.push({ icon: l.id === now ? 'check' : '', label: l.name, onclick: function () { S.set('ask.lang', l.id); cb(l.id); } });
      });
      if (!items.length) return ui.toast('KindleOS didn’t answer. Try again in a moment.');
      ui.menu('Translate into', items, { see: 'svg.ic' });
    }
    if (langs.length) list();
    else KOS.get('/api/ask', function (err, d) { if (d) { langs = d.langs || []; ways = d.ways || []; } list(); });
  };

  A.run = function (q, part, done) { return job('/api/ask', q, part, done); };
  // the kernel's one door (kernel/aidoor.go), for a page that asks for itself:
  // stage(what, ahead) says what the computer is doing while nothing is written yet
  A.door = function (q, part, done, stage) { return job('/api/ai/ask', q, part, done, stage); };
  // the Companion in its own voice (kernel/petsay.go), through the model its owner chose for it:
  // done(failed, text, first), where first is the kernel's first answer: {by, name}, or
  // {by: 'rules', why} when no model answers (then nothing is followed)
  A.pet = function (text, part, done) { return job('/api/pet/say', { text: text }, part, done); };
  function job(url, q, part, done, stage) {
    var id = null, off = false, text = '', at = 0, missed = 0, seen = '', first = null;
    KOS.post(url, q, function (err, d) {
      if (off) { if (d && d.id) drop(d.id); return; }
      if (err) return end(err.message);
      first = d;
      if (!d || !d.id) { off = true; return done(d && d.why || '', '', d || {}); } // (nobody to follow: the asker's own words)
      id = d.id;
      next();
    });
    function next() {
      KOS.get('/api/ai/jobs/' + id + '?wait=' + (part || stage ? 'part' : '1') + '&from=' + at + (stage ? '&stage=' + encodeURIComponent(seen) : ''), function (err, d) {
        if (off) return;
        if (err) {
          if (++missed > 4) return end(err.message);
          setTimeout(function () { if (!off) next(); }, 1000);
          return;
        }
        missed = 0;
        text += d.text;
        at = d.length;
        if (d.done) return end(d.error);
        if (stage && (d.stage || '') + '/' + (d.ahead || 0) !== seen) { seen = (d.stage || '') + '/' + (d.ahead || 0); stage(d.stage || '', d.ahead || 0); }
        if (part && d.text) part(text);
        next();
      }, { timeout: 40000 });
    }
    function drop(x) { KOS.api('DELETE', '/api/ai/jobs/' + x, null, null); }
    function end(e) {
      off = true;
      text = text.replace(/^\s+|\s+$/g, '');
      done(e ? ui.said(e) : text ? '' : 'No answer came. Try again.', text, first);
    }
    return function () { if (off) return; off = true; if (id) drop(id); };
  }

  // ------------------------------------------------------------ Translate, in the panel

  function button(icon, label, run) {
    return h('span', null, [h('button', { cls: 'wd-b', html: KOS.icon(icon) + '<b>' + U.esc(label) + '</b>', onclick: run })]);
  }
  /** The panel's buttons in rows of three or four, as many as keep the rows even. */
  A.rows = function (acts) {
    var n = acts.children.length;
    U.toggleClass(acts, 'four', n === 4 || n > 6);
    U.toggleClass(acts, 'two', n === 2);
    U.toggleClass(acts, 'one', n === 1);
    return acts;
  };

  // o: { text, lang (the text's own, if known), head() (the marked words as the
  // panel shows them), show(el), shut(), again() (the panel anew, translating: it went when
  // the computer was connected), copy(s), note(m), card(m) }. Returns stop().
  A.translate = function (o) {
    var stop = null, gone = false, words = one(o.text);
    function halt() { if (stop) stop(); stop = null; }
    function panel(who, text, acts, to) {
      if (gone) return;
      var el = h('div'), row = h('div', { cls: 'wd-acts' });
      el.appendChild(o.head());
      el.appendChild(h('div', { cls: 'wd-p wd-who', text: who }));
      if (text) el.appendChild(h('div', { cls: 'wd-tr' }, [h('div', { text: text, dir: rtl(to) ? 'rtl' : null })]));
      U.each(acts, function (a) { if (a) row.appendChild(button(a[0], a[1], a[2])); });
      if (row.firstChild) el.appendChild(A.rows(row));
      o.show(el);
    }
    function answer(who, text, to, more) {
      var m = { w: words, g: text };
      panel(who, text, [
        ['copy', 'Copy', function () { o.shut(); o.copy(text); }],
        KOS.kids.allows('notes') && ['notes', 'Add note', function () { o.shut(); o.note(m); }],
        KOS.apps.get('cards') && ['cards', 'Add card', function () { o.shut(); o.card(m); }],
        more,
        ['globe', 'Language', other]
      ], to);
    }
    function other() { A.pickLang(function () { if (!gone) begin(); }); }
    function begin() {
      halt();
      var to = A.lang();
      if (!to) return other();
      // a word: a dictionary on the Kindle that explains it in that language is a translation too
      if (words.split(' ').length > 3 || !KOS.dict) return online(null, to);
      KOS.dict.look(words, o.lang || '', function (err, d) {
        var found = null;
        if (gone || to !== A.lang()) return;
        U.each((d && d.results) || [], function (r) { if (!found && r.to === base(to) && r.from !== r.to && r.entries.length) found = r; });
        if (!found) return online(null, to);
        var e = found.entries[0], g = [];
        U.each(e.s, function (s) { if (g.length < 3) g.push(s.g); });
        var w = A.ways()[0];
        answer(found.name + ' · on this Kindle', (e.w.toLowerCase() !== words.toLowerCase() ? e.w + ': ' : '') + g.join('; '), to, w && [ICON[w.id] || 'star4', w.name, function () { online(w, to); }]);
      }, true);
    }
    function online(w, to) {
      var all = A.ways(), b = null;
      w = w || all[0];
      if (!w) {
        return panel('Your own computer translates, with its local AI or with Claude there; or Gemini, with a free key from Google.', '', [
          ['laptop', 'Your computer', connect],
          ['star4', 'Gemini', function () { o.shut(); KOS.shell.launch('gemini', null, { stack: true }); }]
        ]);
      }
      // the button beside the answer asks the next one in the row, and so round all of them
      U.each(all, function (x, i) { if (x.id === w.id && all.length > 1) b = all[(i + 1) % all.length]; });
      panel(w.name + ' is translating into ' + A.langName(to) + '. These words went to ' + w.to + '.', '', [['close', 'Stop', function () { halt(); o.back(); }]]);
      stop = A.run({ way: w.id, kind: 'translate', text: o.text, lang: to }, null, function (err, text) {
        stop = null;
        var swap = b && [ICON[b.id] || 'star4', b.name, function () { online(b, to); }];
        if (err) return panel(err, '', [['refresh', 'Try again', function () { online(w, to); }], swap, ['globe', 'Language', other]]);
        answer(A.langName(to) + ' · ' + w.name, text, to, swap);
      });
    }
    // connected, and then on with these words. A computer that can't do it yet: its page says what is missing.
    function connect() {
      KOS.computer.need({ what: 'Translate', icon: 'translate', line: 'kosbridge, a small program there, translates with a small AI on the computer itself, or with Claude Code there.' }, function () {
        A.look(function () {
          if (!A.ways().length) { if (!gone) o.shut(); return KOS.shell.launch('computer', null, { stack: true }); }
          if (gone) o.again(); else begin();
        }, true);
      });
    }
    begin();
    return function () { gone = true; halt(); };
  };

  // ------------------------------------------------------------ Ask, a page of its own

  A.open = function (text, from) { KOS.shell.launch('ask', { text: text, from: from || '' }, { stack: true }); };

  var READY = ['What does this mean?', 'Explain simply', 'Who is this?'];

  KOS.apps.register({
    id: 'ask', name: 'Ask', icon: 'ask', category: 'ai', hidden: true,
    description: 'Ask about words on a page',
    open: function (ctx) {
      var text = String(ctx.params.text || '').replace(/^\s+|\s+$/g, ''), from = String(ctx.params.from || '');
      var way = null, stop = null, closed = false, told = null; // told: {q, a, way}, the last answer
      var p = ui.page({ title: 'Ask' });
      p.onClose = function () { closed = true; if (stop) stop(); stop = null; };
      ctx.show(p);
      function begin() {
        var all = A.ways();
        way = way || all[0];
        ui.clear(p.body);
        if (!text || !way) {
          var no = p.body.appendChild(text ? ui.empty('ask', 'Nobody to ask yet', 'Your own computer answers through kosbridge, by itself or with Claude; Gemini with a free key from Google.',
            { icon: 'laptop', label: 'Use my computer', onclick: function () {
              KOS.computer.need({ what: 'Ask', icon: 'ask', line: 'kosbridge, a small program there, answers with a small AI on the computer itself, or with Claude Code there.' }, function () {
                A.look(function () { if (closed) return; if (A.ways().length) begin(); else KOS.shell.launch('computer', null, { stack: true }); }, true);
              });
            } })
            : ui.empty('ask', 'Nothing to ask about', 'Hold a word on any page, then tap Ask.'));
          if (text) no.appendChild(h('div', { style: 'margin-top:0.7rem' }, h('button', { cls: 'btn', html: KOS.icon('star4') + 'Use Gemini', onclick: function () { KOS.shell.launch('gemini', null, { stack: true }); } })));
          return p.refreshPager();
        }
        var q = ui.input('', 'Your question');
        q.setAttribute('aria-label', 'Your question');
        // a question that came along (Find's “Translate …”): written, not sent.
        // Who would be asked stands below; the tap on Ask is the yes.
        if (ctx.params.question) { q.value = one(ctx.params.question); ctx.params.question = ''; }
        q.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); go(q.value); } }, false);
        p.body.appendChild(h('div', { cls: 'adder' }, [h('div', null, q), h('div', { cls: 'a-plus' }, h('button', { cls: 'btn-ic on', html: KOS.icon('send'), 'aria-label': 'Ask', onclick: function () { go(q.value); } }))]));
        var ready = h('div', { cls: 'aq-r' });
        U.each(READY, function (t) { ready.appendChild(h('button', { cls: 'btn small', text: t, onclick: function () { go(t); } })); });
        p.body.appendChild(ready);
        var words = h('div', { cls: 'aq-w' }, [h('div', { cls: 'aq-t', text: KOS.util.quote(text) })]);
        if (from) words.appendChild(h('div', { cls: 'aq-f', text: from }));
        p.body.appendChild(words);
        if (words.firstChild.scrollHeight > words.firstChild.clientHeight + 4) { // a long one: its first lines, all of it with a tap
          U.addClass(words, 'cut');
          ui.tap(words, function () { U.toggleClass(words, 'all'); p.refreshPager(); });
        }
        if (all.length > 1) p.body.appendChild(ui.seg(all.map(function (w) { return { value: w.id, label: w.name }; }), way.id, function (v) {
          U.each(all, function (w) { if (w.id === v) way = w; });
          S.set('ask.way', v);
          to();
        }));
        var note = p.body.appendChild(h('p', { cls: 'small muted aq-to' })), out = p.body.appendChild(h('div', { cls: 'aq-a' }));
        function to() { note.textContent = 'Ask sends your question, these words' + (from ? ' and where they are from' : '') + ' to ' + (way.id === 'gemini' ? 'Google (Gemini)' : way.id === 'claude' ? 'Claude on ' + way.to : way.to) + '. Nothing else.'; }
        to();
        function go(v) {
          v = one(v);
          if (!v) return ui.toast('Write a question first');
          if (stop) stop();
          var w = way, box = h('div', { cls: 'md' }), last = 0;
          q.value = '';
          q.blur();
          told = null;
          ui.clear(out);
          out.appendChild(h('div', { cls: 'aq-q', text: v }));
          var wait = out.appendChild(h('p', { cls: 'muted', text: 'Asking ' + (w.id === 'computer' ? 'your computer' : w.name) + '…' }));
          out.appendChild(box);
          var row = out.appendChild(h('button', { cls: 'btn block', text: 'Stop', onclick: function () { if (stop) stop(); stop = null; ended('Stopped.', last); } }));
          p.refreshPager();
          if (out.scrollIntoView && out.getBoundingClientRect().top > p.scroller.getBoundingClientRect().bottom - 120) p.scroller.scrollTop += out.getBoundingClientRect().top - p.scroller.getBoundingClientRect().top - 20;
          stop = A.run({ way: w.id, kind: 'ask', text: text, question: v, from: from }, function (sofar) {
            last = sofar;
            wait.style.display = 'none';
            box.innerHTML = ui.markdown(sofar);
            p.refreshPager();
          }, function (err, all) { stop = null; ended(err, all); });
          function ended(err, all) {
            if (closed) return;
            out.removeChild(row);
            wait.style.display = err ? '' : 'none';
            if (err) { wait.textContent = err; wait.className = 'aq-err'; }
            box.innerHTML = all ? ui.markdown(all) : '';
            var l = h('div', { cls: 'aq-do' });
            function act(icon, label, fn) { l.appendChild(h('button', { cls: 'btn small', html: KOS.icon(icon) + U.esc(label), onclick: fn })); }
            if (all) {
              told = { q: v, a: all, way: w };
              act('copy', 'Copy', function () { KOS.clip.put(all); ui.toast('Copied: hold a text field to paste it'); });
              if (KOS.kids.allows('notes')) act('notes', 'Keep as a note', function () { ui.words.note(text, from, { w: one(text), g: v + '\n' + all }); });
              act('chat', w.id === 'computer' ? 'Go on in a chat' : 'Go on in ' + w.name, goOn);
            }
            if (err) act('refresh', 'Try again', function () { go(v); });
            out.appendChild(l);
            p.refreshPager();
          }
        }
        ui.words(out, { from: function () { return way.name + ', about “' + (one(text).length > 40 ? one(text).slice(0, 38) + '…' : one(text)) + '”'; }, page: p, when: function () { return !!told; } });
        p.refreshPager();
      }
      // the chat goes on in the assistant's own app, with this question and answer in it
      function goOn() {
        var t = told, quote = KOS.util.quote(text) + (from ? '\n(' + from + ')' : '');
        if (!t) return;
        if (t.way.id === 'claude') return KOS.shell.launch('claude', { tab: 'chat', draft: quote + '\n\nI asked: ' + t.q + '\nYou said: ' + t.a + '\n\n' }, { stack: true });
        var app = t.way.id === 'computer' ? 'computer' : 'gemini';
        var db = KOS.kv(app), id = U.uid(), now = Date.now();
        db.get('convos', function (err, l) {
          if (err) return ui.toast('Couldn’t open the chat');
          db.put('c-' + id, { messages: [{ role: 'user', text: quote + '\n\n' + t.q, at: now }, { role: 'assistant', text: t.a, at: now }] });
          db.put('convos', [{ id: id, title: t.q.length > 40 ? t.q.slice(0, 40) + '…' : t.q, updated: now, model: app === 'gemini' ? S.get('ai.geminiModel', '') : '' }].concat(l instanceof Array ? l : []), function (e2) {
            if (e2) return ui.toast('Couldn’t open the chat');
            KOS.shell.launch(app, { chat: id }, { stack: true });
          });
        }, []);
      }
      // (a key pasted on the way back from Settings)
      p.onShow = function () { A.look(function () { if (!closed && !stop && !told) { way = null; begin(); } }); };
      begin();
    }
  });
})(window.KOS);

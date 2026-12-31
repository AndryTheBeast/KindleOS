/*
 * KOS.localAI: what Local AI's chat (apps/aichat.js) shows beside its answers.
 *
 *   the web      (kernel/aiweb.go) it asks before it looks there, with the very words that would go
 *                out; the pages an answer was made from stand under it, numbered as in its text
 *   the memory   (kernel/aiknows.go) "Shall I remember that?", and the page of what it knows about you
 *   another way  "Shorter", "Simpler", "Look it up" under the last answer; "Always like this"
 *
 * and the sentences that say what leaves the home: they are true for the switch as it stands
 * (Local AI's settings, "Look on the web"), so no page says one of its own.
 *
 * Who answers: the computer's AI, or, without a computer or where its owner prefers it, this
 * Kindle by itself with the small model that lies on it (kernel/aismall.go).
 *
 *   .talker                      the name of the model that speaks on this Kindle, '' without one
 *   .here(pc)                    this Kindle answers (pc: what /api/ai says of the computer)
 *   .web()                       never | ask | auto, as the kernel reads it
 *   .says(what, here)            'none', 'chat' or 'far': see below
 *   .marked(html, n)             the [1] of an answer as small raised numbers
 *   .plain(text)                 an answer without them
 *   .pages(ctx, m)               the pages under an answer's text, or null
 *   .offer(m, act), .keep(m, act), .keys(m, act)    what stands under the last one
 *   .settings(ctx, box, again)   its part of the settings page
 *   .knows(ctx)                  "What it knows about you"
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;
  var L = KOS.localAI = {};

  L.web = function () {
    var m = S.get('ai.web', 'ask');
    if (m === 'never' || KOS.kids.on()) return 'never';
    return m === 'auto' && !S.get('ai.only', false) ? 'auto' : 'ask';
  };
  // who answers, as the kernel said it last: this Kindle's own model that talks, and the computer.
  // Forgotten when a computer is connected or let go, or a model came or went.
  L.talker = '';
  L.pc = null;
  KOS.events.on('ai', function () { L.pc = null; });
  KOS.events.on('tiny', function (e) { if (e && e.state !== 'getting') L.pc = null; });
  L.here = function (pc) {
    var w = S.get('ai.chat', '');
    return !!L.talker && !KOS.kids.on() && (w === 'kindle' || w !== 'computer' && !(pc && pc.paired));
  };
  var SAYS = {
    // under "No chats yet"
    none: {
      never: 'Ask your computer anything. It answers by itself, and nothing you write leaves your home.',
      ask: 'Ask your computer anything. It answers by itself. Where it needs the web it asks you first, and then only the search words leave your home.',
      auto: 'Ask your computer anything. Where it needs the web it looks there, and only the search words leave your home.'
    },
    // in an empty chat, behind the model's name
    chat: { never: 'Nothing leaves your home', ask: 'It asks before it looks on the web', auto: 'Only search words leave your home' },
    // where it is told what it is: a sentence of its own
    far: {
      never: 'What you ask goes no further than the computer.',
      ask: 'What you ask goes no further than the computer. If it needs the web it asks first, and only the search words go out.',
      auto: 'What you ask goes no further than the computer. Where it needs the web, only the search words go out.'
    }
  };
  // the same, where this Kindle answers
  var SAYS_HERE = {
    none: {
      never: 'Ask this Kindle. Its own small model answers in a sentence or two, in English. Nothing you write leaves it.',
      ask: 'Ask this Kindle. Its own small model answers in a sentence or two, in English. For facts it asks to look on the web, and then only the search words go out.',
      auto: 'Ask this Kindle. Its own small model answers in a sentence or two, in English. For facts it looks on the web, and only the search words go out.'
    },
    chat: { never: 'Nothing leaves this Kindle', ask: SAYS.chat.ask, auto: SAYS.chat.auto }
  };
  L.says = function (what, here) { return (here && SAYS_HERE[what] || SAYS[what])[L.web()]; };

  // ------------------------------------------------------------ under an answer

  L.marked = function (html, n) {
    return html.replace(/\s*\[(\d)\]/g, function (all, d) { return +d >= 1 && +d <= n ? '<sup class="aic-n">' + d + '</sup>' : all; });
  };
  L.plain = function (text) { return String(text || '').replace(/\s*\[\d\]/g, ''); };

  function small(t) { return h('p', { cls: 'aic-usage', text: ui.said(t) }); }
  function key(label, icon, fn, main) { return h('button', { cls: 'btn small' + (main ? ' primary' : ''), html: (icon ? KOS.icon(icon) : '') + U.esc(label), onclick: fn }); }
  function row(keys) { return h('div', { cls: 'aic-do' }, keys); }

  L.pages = function (ctx, m) {
    var w = m.web, box, l;
    if (!w) return null;
    box = h('div', { cls: 'aic-web' });
    if (w.failed) {
      box.appendChild(small('Couldn’t look on the web: ' + w.failed.charAt(0).toLowerCase() + w.failed.slice(1) + (m.text ? ' This is what it knows by itself.' : '')));
      return box;
    }
    if (!w.pages || !w.pages.length) return null;
    box.appendChild(small('Searched ' + (w.by || 'the web') + ' for ' + U.quote(w.q)));
    l = box.appendChild(h('div', { cls: 'aic-src' }));
    U.each(w.pages, function (p) {
      l.appendChild(h('button', { cls: 'aic-p', 'aria-label': 'Open ' + (p.title || p.site), onclick: function () { KOS.shell.launch('web', { url: p.url }, { stack: true }); } }, [
        h('span', { cls: 'aic-pn', text: String(p.n) }), h('span', { cls: 'aic-pt', text: p.title || p.site }), h('span', { cls: 'aic-ps', text: p.site })
      ]));
    });
    if (w.left) box.appendChild(small(w.left === 1 ? 'One sentence was left out: no page says it.' : w.left + ' sentences were left out: no page says them.'));
    return box;
  };

  // "Shall I look on the web?", with the words themselves. act.look(words), act.without()
  var WHY = {
    'new': 'This may have changed since the model was made. Shall I look on the web?',
    unsure: 'Shall I look on the web?',
    small: 'This Kindle’s own model knows little of the world. Shall I look on the web?',
    asked: 'Shall I look on the web with these words?',
    yours: 'These words name something of yours. Shall I look on the web with them?'
  };
  L.offer = function (m, act) {
    var o = m.offer, box = h('div', { cls: 'aic-offer' }), out = 'Only these words go out: to ' + o.by + ', and to Wikipedia if that finds nothing.';
    if (!act) { // (an earlier one: what was asked, and no keys any more)
      if (m.text) return null;
      box.appendChild(small('It wasn’t looked up.'));
      return box;
    }
    box.appendChild(h('p', { text: WHY[o.why] || WHY.unsure }));
    box.appendChild(h('div', { cls: 'aic-q', text: U.quote(o.q) }));
    box.appendChild(small(out));
    var keys = [key('Look it up', 'globe', function () { act.look(o.q); }, true), key('Change the words', 'edit', function () {
      ui.prompt('Words to search for', { value: o.q, ok: 'Look it up', max: 200, message: out }, function (v) {
        v = v.replace(/^\s+|\s+$/g, '');
        if (v) act.look(v);
      });
    })];
    if (!m.text) keys.push(key('Without the web', act.here ? 'kindleai' : 'pcai', act.without));
    box.appendChild(row(keys));
    return box;
  };

  // "Shall I remember that?". act.save(m) after the answer
  L.keep = function (m, act) {
    var k = m.keep;
    if (!k || k.done === 'no' || !k.done && !act) return null;
    if (k.done) return small('Remembered: ' + U.quote(k.text));
    function done(how) { k.done = how; act.save(); }
    return h('div', { cls: 'aic-keep' }, [
      h('p', { text: 'Shall I remember that?' }), h('div', { cls: 'aic-q', text: U.quote(k.text) }),
      k.instead ? small('In place of ' + U.quote(k.instead)) : null,
      row([key('Remember', 'check', function () {
        KOS.post('/api/ai/knows', { tell: k.text, from: 'You said it in a chat' }, function (err) {
          if (err && !/already/.test(err.message)) return ui.toast(err.message);
          done('yes');
        });
      }, true), key('No', 'close', function () {
        KOS.post('/api/ai/knows', { no: k.text }, function () { /* (asked again another time, at worst) */ });
        done('no');
      })])
    ]);
  };

  // The keys under the last answer. how: the way it was just said again, "shorter" or "simpler".
  // act.up(), act.how(way), act.always(way)
  var ALWAYS = { shorter: 'Keep your answers short.', simpler: 'Use simple words.' };
  L.keys = function (m, how, act) {
    var keys = [], n = L.plain(m.text).length;
    if (!m.text || m.error || m.stopped || m.local || m.usage && m.usage.kindle && !m.usage.wrote || m.offer && !m.offer.done) return null;
    if (m.usage && m.usage.wrote) return !m.web && L.web() !== 'never' ? row([key('Look it up', 'globe', act.up)]) : null; // (the small model says nothing again another way)
    if (how && !m.always && S.get('ai.remember', true) && !KOS.kids.on()) keys.push(key('Always like this', 'check', function () { act.always(ALWAYS[how]); }));
    if (!m.web && !how && L.web() !== 'never') keys.push(key('Look it up', 'globe', act.up));
    if (n > 160 && how !== 'shorter') keys.push(key('Shorter', 'minus', function () { act.how('shorter'); }));
    if (n > 60 && how !== 'simpler') keys.push(key('Simpler', 'text', function () { act.how('simpler'); }));
    return keys.length ? row(keys) : null;
  };

  // ------------------------------------------------------------ its settings

  function head(t) { return h('div', { cls: 'caps section-title', text: t }); }

  // Who answers: a choice where a model speaks on this Kindle, else the way to one.
  L.who = function (ctx, box, pc, act) {
    if (KOS.kids.on()) return;
    var here = L.here(pc);
    box.appendChild(head('Who answers'));
    if (!L.talker) {
      box.appendChild(h('div', { cls: 'list boxed' }, [ui.row({ icon: 'kindleai', title: 'This Kindle, by itself', sub: 'Short answers without a computer. It needs a small model first', wrap: true, chevron: true, onclick: act.model })]));
      return;
    }
    box.appendChild(ui.seg([{ value: 'computer', label: 'Your computer' }, { value: 'kindle', label: 'This Kindle' }], here ? 'kindle' : 'computer', act.pick));
    box.appendChild(h('p', { cls: 'aic-help', text: ui.said(here
      ? 'Its own small model writes a sentence or two, in English, and is often wrong about facts. For those it shows what pages of the web say, word for word' + (L.web() === 'never' ? ', once you let it look there.' : '.')
      : 'The AI on your computer is far larger, and speaks other languages too. This Kindle can answer by itself where the computer is away.') }));
  };

  L.settings = function (ctx, box, again) {
    if (KOS.kids.on()) return; // (in the Kids profile it never looks, and nothing is remembered)
    var only = S.get('ai.only', false), mode = L.web(), own = S.get('ai.search', '');
    box.appendChild(head('Look on the web'));
    box.appendChild(ui.seg([{ value: 'never', label: 'Never' }, { value: 'ask', label: 'Ask me first' }, { value: 'auto', label: 'By itself' }], mode, function (v) {
      if (v === 'auto' && only) { ui.toast('“Only my computer” is on: it asks first'); return again(); }
      S.set('ai.web', v, again);
    }));
    box.appendChild(h('p', { cls: 'aic-help', text: ui.said({
      never: 'It answers from what it knows and what lies on this Kindle. It says so where that isn’t enough.',
      ask: 'It shows you the search words, and looks only when you tap. Nothing else goes out: not the chat, not your notes.',
      auto: 'It looks by itself where it needs to, and shows the words it searched for. Only they go out: not the chat, not your notes. Words that name something of yours are shown first.'
    }[mode]) }));
    if (mode !== 'never') {
      box.appendChild(h('div', { cls: 'list boxed', style: 'margin-top:0.7rem' }, [ui.row({
        icon: 'search', title: 'Where it searches', sub: own ? own.replace(/^https?:\/\//, '') : 'DuckDuckGo', chevron: true, onclick: function () {
          ui.prompt('Your own search', {
            value: own, placeholder: 'https://search.example.org', ok: 'Use',
            message: 'The address of a SearXNG of yours. Leave it empty for DuckDuckGo.',
            check: function (v) { v = v.replace(/^\s+|\s+$/g, ''); return !v || /^https?:\/\/[^\s\/]+/.test(v) ? '' : 'An address begins with https://'; }
          }, function (v) { S.set('ai.search', v.replace(/^\s+|\s+$/g, ''), again); });
        }
      })]));
    }

    box.appendChild(head('What it knows about you'));
    var l = box.appendChild(h('div', { cls: 'list boxed' })), on = !!S.get('ai.remember', true);
    l.appendChild(ui.row({ icon: 'brain', title: 'Remember what I tell it', sub: 'It asks each time. Kept on this Kindle, and told to your computer with a question', wrap: true,
      end: ui.switchEl(on, function (v) { S.set('ai.remember', v, again); }) }));
    var r = l.appendChild(ui.row({ icon: 'user', title: 'What it knows', sub: 'Looking…', chevron: true, onclick: function () { L.knows(ctx); } }));
    KOS.get('/api/ai/knows', function (err, d) {
      var s = r.querySelector('.r-sub'), n = d && d.told ? d.told.length : 0;
      if (s) ui.line(s, err ? 'Couldn’t look' : (n ? n + (n === 1 ? ' thing' : ' things') : 'Nothing yet') + (on ? '' : ' · not used while this is off'));
    });
  };

  // One page of the person's own sentences; a tap strikes one out (as the Companion's page does,
  // which has a list of its own: neither reads the other's).
  L.knows = function (ctx) {
    var p = ui.page({ title: 'What it knows' }), gone = false;
    function send(body, ok) {
      KOS.post('/api/ai/knows', body, function (err, d) {
        if (gone) return;
        if (err) return ui.toast(err.message || 'That didn’t work.');
        if (ok) ui.toast(ok);
        paint(d);
      });
    }
    function paint(d) {
      var b = ui.clear(p.body), list;
      p.setTitle('What it knows', 'about you');
      b.appendChild(h('p', { cls: 'small muted', style: 'margin:0 0 0.8rem', text: ui.said('Your own sentences, and nothing else. They lie on this Kindle, and go to your computer with a question: never to a search, to Gemini or to Claude.' + (d.told.length ? ' Tap a line to strike it out.' : '')) }));
      if (d.room > 0) b.appendChild(ui.adder('Tell it something', function (t) { send({ tell: t.slice(0, d['long']), from: 'You wrote it here' }, 'It will remember.'); }));
      if (!d.told.length) b.appendChild(h('div', { cls: 'card soft', style: 'margin-top:0.8rem' }, [ui.mid('It knows nothing about you yet.')]));
      else {
        list = b.appendChild(h('div', { cls: 'list boxed', 'data-rows': d.told.length }));
        U.each(d.told, function (t) {
          list.appendChild(ui.row({ title: U.quote(t.text), sub: (t.from ? t.from + ' · ' : '') + KOS.time.dateShort(new Date(t.at + KOS.time.offsetMs)), wrap: true, titleWrap: true, onclick: function () {
            if (ui.hasOverlay()) return; // (a second finger on the line: one question)
            ui.confirm('Strike it out?', U.quote(t.text) + ' It won’t know that any more.', 'Strike out', function () { send({ strike: t.id }, 'Struck out.'); }, true);
          } }));
        });
        b.appendChild(h('button', { cls: 'btn danger block', style: 'margin-top:1rem', html: KOS.icon('trash') + 'Forget everything', onclick: function () {
          ui.confirm('Forget everything?', (d.told.length === 1 ? 'The one thing' : 'All ' + d.told.length + ' things') + ' it knows about you will be gone from this Kindle.', 'Forget', function () { send({ all: true }, 'Forgotten.'); }, true);
        } }));
      }
      p.refreshPager();
    }
    function draw() {
      KOS.get('/api/ai/knows', function (err, d) {
        if (gone) return;
        if (!err && d && d.told) return paint(d);
        ui.clear(p.body).appendChild(ui.empty('user', 'The page didn’t open', err && err.message || 'Something went wrong.', { icon: 'refresh', label: 'Try again', onclick: draw }));
        p.refreshPager();
      });
    }
    p.onClose = function () { gone = true; };
    ctx.show(p);
    draw();
  };
})(window.KOS);

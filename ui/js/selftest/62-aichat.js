/* AI chat (aichat.js): the chat screens KOS.aiChat draws for an AI app — the
 * list of chats (rename, delete), a chat's menu, a message's menu (Copy to
 * Notes, Retry, Delete), personas, web search and Delete all chats. Gemini is
 * the only app that uses it (see the last test), so it is driven through
 * Gemini against the fake Gemini.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var KEY = 'selftest-gemini-key';
  var ANSWER = 'Hello from the self-test. This answer streams in **three** parts.';
  var TUTOR = 'Act as a patient tutor. Explain ideas step by step with simple examples, check understanding, and end with one short question for the learner.';
  var T = function (name, fn, o) { ST.test('AI chat', name, fn, o); };
  var S = { t0: 0, notes: undefined, id: null };
  // a chat's row in the list is made from data: one control
  ST.alike('gemini', /^(Old chat|Stale title|Renamed chat|Menu renamed|Copy this|Teach me|Ahoy|Chat one|Chat two)$/, 'a chat');

  function el(target) { return ST['find'](target); } // ST.find, spelled for the ES5 check
  function db() { return KOS.kv('gemini'); }
  function sendBtn() { return document.querySelector('#view .composer .c-send button'); }
  function running() { var b = sendBtn(); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function bubbles(cls) { return document.querySelectorAll('#view .chat .msg' + (cls ? '.' + cls : '')); }
  function lastAi() { var l = bubbles('ai'); return l[l.length - 1] || null; }
  function title() { var b = document.querySelector('#view .page .bar-t'); return b && b.firstChild ? b.firstChild.nodeValue : ''; }
  function mark(t) { return t['do']('remember the time', function () { S.t0 = Date.now() - 20; }); }
  function iconHtml(name) { var d = document.createElement('div'); d.innerHTML = KOS.icon(name); return d.innerHTML; }

  // the key, no chats, default preferences (the notes are kept to be put back)
  function clean(t) {
    return t.step('a key, no chats, default preferences', function (done) {
      var left = 5;
      function one() { if (--left === 0) done(); }
      KOS.api('PUT', '/api/secrets/gemini', { value: KEY }, one);
      var d = db();
      d.del('modelNames', one);
      d.get('convos', function (e, list) {
        U.each(list instanceof Array ? list : [], function (c) { d.del('c-' + c.id); });
        d.del('convos', one);
      }, []);
      d.del('prefs', one);
      if (S.notes !== undefined) return one();
      KOS.get('/api/kv/notes/items', function (e, v) { S.notes = e ? null : v; one(); });
    });
  }
  function answered(t, re) {
    return t.step('the answer ' + re, function (done) {
      var end = Date.now() + 15000;
      (function poll() {
        var m = lastAi(), txt = m ? ST.textIn(m.querySelector('.m-body')) : '';
        if (!running() && m && !m.querySelector('.aic-think') && re.test(txt)) return done();
        if (Date.now() > end) return done('the answer ' + re + ' (last: ' + JSON.stringify(txt) + ')');
        setTimeout(poll, 120);
      })();
    });
  }
  function ask(t, text) {
    mark(t).type($msg, text).tap('Send');
    return answered(t, /three parts/);
  }
  var $msg = 'Message Gemini…';
  function lastRequest(t, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var c = null, n = 0;
      U.each(r.data || [], function (e) { if (e.kind === 'geminiChat' && e.at >= S.t0) { c = e; n++; } });
      return c ? check(c.body, n) : 'Gemini was never asked';
    });
  }
  function stored(t, check) {
    return t.step('what the chat stored', function (done) {
      var end = Date.now() + 5000; // a save may still be on its way
      (function look() {
        KOS.get('/api/kv/gemini/convos', function (e, v) {
          var meta = v && v[0];
          KOS.get('/api/kv/gemini/c-' + (meta && meta.id), function (e2, c) {
            var r;
            try { r = check(v, c && c.messages); } catch (x) { r = x.message; }
            if (r !== true && Date.now() < end) return setTimeout(look, 250);
            done(r === true ? null : r || 'stored: ' + JSON.stringify(c));
          });
        });
      })();
    });
  }

  // ------------------------------------------------------------ the list

  T('Chats list: an old chat shows its date and opens from storage; More › Rename, Delete (Cancel, then Delete)', function (t) {
    clean(t)
      .step('an old chat, from last year; this Kindle’s copy is behind the kernel', function (done) {
        var old = Date.now() - 400 * 86400000;
        var two = [{ role: 'user', text: 'An old question', at: old }, { role: 'assistant', text: 'An *old* answer', at: old }];
        var four = two.concat([{ role: 'user', text: 'A newer question', at: old }, { role: 'assistant', text: 'A newer answer', at: old }]);
        // what the page shows first (the local copy) ...
        db().put('c-st-old', { messages: two }, function () {
          db().put('convos', [{ id: 'st-old', title: 'Stale title', updated: old, model: 'gemini-3.8-flash' }], function () {
            // ... and what the kernel has (written elsewhere, a restore)
            KOS.api('PUT', '/api/kv/gemini/c-st-old', { messages: four }, function () {
              KOS.api('PUT', '/api/kv/gemini/convos', [{ id: 'st-old', title: 'Old chat', updated: old, model: 'gemini-3.8-flash' }], function (e) { done(e ? e.message : null); });
            });
          });
        });
      })
      .launch('gemini')
      .see('Old chat')
      .notSee('Stale title')
      .ok(function () {
        var d = new Date(Date.now() - 400 * 86400000 + KOS.time.offsetMs);
        var r = el('Old chat'), sub = r && ST.textIn(r.querySelector('.r-sub'));
        return sub === ST.norm(KOS.time.dateShort(d) + ' ' + d.getFullYear() + '  ·  gemini-3.8-flash') || 'the row says ' + sub;
      }, 'an old chat shows its date and year, and its model')
      .see('New chat')
      .tap('Old chat')
      .see('An old question')
      .see('A newer answer')
      .ok(function () { return bubbles().length === 4; }, 'the chat shows what the kernel has')
      .ok(function () { var i = bubbles('ai')[0].querySelector('.m-body i, .m-body em'); return i && i.textContent === 'old'; }, 'the stored answer is Markdown')
      .back()
      .tap('More')
      .see('Rename').see('Delete')
      .tap('Rename')
      .see('Rename chat')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'Old chat'; }, 'the name is filled in')
      .type('$input', '   ')
      .tap('Save')
      .see('Old chat')
      .tap('More').tap('Rename')
      .type('$input', 'Renamed chat')
      .tap('Save')
      .see('Renamed chat')
      .kv('gemini', 'convos', function (v) { return v && v[0] && v[0].title === 'Renamed chat' || JSON.stringify(v); })
      .tap('Renamed chat')
      .ok(function () { return title() === 'Renamed chat'; }, 'the chat has the new name')
      .back()
      .tap('More').tap('Delete')
      .see('Delete chat?').see('Renamed chat')
      .tap('Cancel').noOverlay()
      .see('Renamed chat')
      .tap('More').tap('Delete')
      .tap('Delete')
      .see('No chats yet')
      .kv('gemini', 'convos', function (v) { return v instanceof Array && v.length === 0 || JSON.stringify(v); })
      .kv('gemini', 'c-st-old', function (v) { return v === null || v === undefined || JSON.stringify(v); });
  });

  T('A message said just before stands above the writing box, with the keyboard up too, and again when it’s gone', function (t) {
    var bar = 0;
    function over() {
      var m = document.getElementById('toast').getBoundingClientRect(), c = document.querySelector('#view .composer').getBoundingClientRect(), top = c.top;
      if (!m.height) return 'the message is gone';
      // (page by page, the page buttons stand right above the box, and the message above them)
      U.each(document.querySelectorAll('#view .pager'), function (p) { var r = p.getBoundingClientRect(); if (r.height && r.bottom > c.top - 40) top = Math.min(top, r.top); });
      return m.bottom <= top + 1 && m.bottom > top - Math.max(40, 1.1 * parseFloat(window.getComputedStyle(document.documentElement).fontSize)) || 'the message ends at ' + Math.round(m.bottom) + ', what is under it begins at ' + Math.round(top);
    }
    clean(t)
      .launch('gemini')['do']('a message on the list', function () { KOS.ui.toast('ST a message', 9000); })
      .ok(function () { bar = document.getElementById('toast').getBoundingClientRect().bottom; return bar > window.innerHeight * 0.8; }, 'it stands on the bar')
      .tap('New chat')
      .until(over, 'above the writing box')
      ['do']('a finger in the box', function () { document.querySelector('#view .composer textarea').focus(); })
      .until(function () { return KOS.keyboard.shown() && over(); }, 'above it with the keyboard as well')
      .tap({ text: 'Hide the keyboard', 'in': '#kbd' })
      .until(function () { return !KOS.keyboard.shown() && over(); }, 'and down with it')
      .back()
      .until(function () { return Math.abs(document.getElementById('toast').getBoundingClientRect().bottom - bar) < 2; }, 'on the bar again')
      ['do']('it goes', function () { KOS.ui.untoast(); });
  });

  // ------------------------------------------------------------ a chat's menu

  T('A chat’s menu: Rename chat (kept once it has messages), New chat, Settings, Delete chat', function (t) {
    clean(t)
      .launch('gemini')
      .tap('New chat')
      // an empty chat: no Delete chat, a rename isn't saved (there is nothing to keep)
      .tap('Chat options')
      .see('Rename chat').see('New chat').see('Settings')
      .notSee('Delete chat')
      .tap('Rename chat')
      .type('$input', 'Empty renamed')
      .tap('Save')
      .ok(function () { return title() === 'Empty renamed'; }, 'the title changes')
      .kv('gemini', 'convos', function (v) { return !v || v.length === 0 || 'an empty chat was saved'; });
    ask(t, 'First words');
    t.ok(function () { return title() === 'Empty renamed'; }, 'a named chat keeps its name')
      .tap('Chat options').tap('Rename chat')
      .type('$input', '')
      .tap('Save')
      .ok(function () { return title() === 'Empty renamed'; }, 'an empty name changes nothing')
      .tap('Chat options').tap('Rename chat')
      .type('$input', 'Menu renamed')
      .tap('Save')
      .ok(function () { return title() === 'Menu renamed'; }, 'renamed')
      .kv('gemini', 'convos', function (v) { return v && v.length === 1 && v[0].title === 'Menu renamed' || JSON.stringify(v); })
      .tap('Chat options').tap('Settings')
      .see('Gemini settings')
      .back()
      .ok(function () { return title() === 'Menu renamed'; }, 'back in the chat')
      .tap('Chat options').tap('New chat')
      .ok(function () { return title() === 'New chat' && bubbles().length === 0; }, 'a new, empty chat')
      .see('Ask Gemini anything')
      .back()
      .see('Menu renamed')
      .tap('Menu renamed')
      .tap('Chat options').tap('Delete chat')
      .see('Delete chat?')
      .tap('Cancel').noOverlay()
      .tap('Chat options').tap('Delete chat')
      .tap('Delete')
      .see('No chats yet')
      .kv('gemini', 'convos', function (v) { return v instanceof Array && v.length === 0 || JSON.stringify(v); });
  });

  // ------------------------------------------------------------ a message's menu

  T('A message’s menu: Copy to Notes, Retry, Delete; while answering it waits', function (t) {
    clean(t)
      .launch('gemini')
      .tap('New chat');
    ask(t, 'Copy this');
    // (on the Kindle's real page the dots stood 3 px low in their button, 28 Dec 2026: a picture on
    // a line of text is placed by the letters' own height, and the Kindle's letters differ)
    t.ok(function () {
      var b = document.querySelector('#view .chat .aic-more'), i = b && b.querySelector('.ic'), B, I, v, hz;
      if (!i) return 'no options button over the answer';
      B = b.getBoundingClientRect(); I = i.getBoundingClientRect();
      v = Math.round(((I.top - B.top) - (B.bottom - I.bottom)) * 10) / 10; hz = Math.round(((I.left - B.left) - (B.right - I.right)) * 10) / 10;
      return Math.abs(v) <= 1 && Math.abs(hz) <= 1 ? true : 'the dots’ picture has ' + v + ' px more above than below, and ' + hz + ' px more on its left than on its right';
    }, 'the three dots stand in the middle of their button, whatever the letters measure');
    t.tap('Message options')
      .see('Copy to Notes').see('Try again').see('Delete')
      .tap('Copy to Notes')
      .toast('Copied to Notes')
      .kv('notes', 'items', function (v) {
        var n = null;
        U.each(v || [], function (x) { if (x.tags && x.tags[0] === 'ai') n = x; });
        return n && n.title === 'Hello from the self-test. This answer streams in three parts.'.slice(0, 60) && n.body === ANSWER && n.pinned === false || JSON.stringify(n);
      });
    // Retry asks again: the old answer goes, a new one comes
    mark(t)
      .tap('Message options').tap('Try again')
      .until(function () { return running(); }, 'it asks again', 3000);
    answered(t, /three parts/)
      .ok(function () { return bubbles('ai').length === 1 && bubbles('user').length === 1; }, 'still one question and one answer');
    lastRequest(t, function (b, n) { return n === 1 && b.contents.length === 1 && b.contents[0].parts[0].text === 'Copy this' || JSON.stringify(b); });
    // while an answer is coming: its menu waits, and Delete waits
    t.type($msg, 'A second one')
      .step('Send, then the menus while it answers', function (done) {
        sendBtn().click();
        var opts = document.querySelectorAll('#view .chat .aic-more');
        var since = Date.now();
        opts[opts.length - 1].click(); // the answer being written
        var ok1 = false;
        for (var i = ST.toasts.length - 1; i >= 0 && ST.toasts[i].at >= since; i--) if (ST.toasts[i].text === 'Wait for the reply, or tap Stop') ok1 = true;
        if (!ok1) return done('the menu of the answer being written opened');
        opts[0].click(); // the first answer
        var del = el('Delete');
        if (!del) return done('no Delete in the first answer’s menu');
        del.click();
        for (var j = ST.toasts.length - 1; j >= 0 && ST.toasts[j].at >= since; j--) if (ST.toasts[j].text === 'Wait for the reply first') return done();
        done('Delete didn’t wait for the reply');
      });
    answered(t, /three parts/)
      .ok(function () { return bubbles('ai').length === 2; }, 'nothing was deleted while it answered')
      // Delete the first answer
      .step('Delete the first answer', function (done) {
        document.querySelectorAll('#view .chat .aic-more')[0].click();
        var del = el('Delete');
        if (!del) return done('no Delete');
        del.click();
        done();
      })
      .until(function () { return bubbles('ai').length === 1 && bubbles('user').length === 2; }, 'the answer is gone');
    stored(t, function (v, m) { return m && m.length === 3 && m[0].role === 'user' && m[1].role === 'user' && m[2].role === 'assistant' || JSON.stringify(m); });
    // the next request merges the two questions in a row into one user turn
    ask(t, 'A third one');
    lastRequest(t, function (b) {
      var c = b.contents;
      return c.length === 3 && c[0].role === 'user' && c[0].parts[0].text === 'Copy this\n\nA second one' && c[1].role === 'model' && c[2].parts[0].text === 'A third one' || JSON.stringify(c);
    });
    t.step('put the notes back', function (done) {
      if (S.notes === undefined) return done();
      if (S.notes === null) return KOS.kv('notes').del('items', function () { done(); });
      KOS.kv('notes').put('items', S.notes, function (e) { done(e ? e.message : null); });
    });
  });

  // ------------------------------------------------------------ settings: replies

  T('Personas (each one, and Custom…) and web search go out with the request, and are kept', function (t) {
    clean(t)
      .launch('gemini')
      .tap('Settings')
      .see('Replies').see('Web search').see('Ground answers with Google Search')
      .see('Persona').see('Default')
      .notSee('Answer style')    // Claude's only (see the last test)
      .tap('Persona')
      .see('Default').see('Tutor').see('Summarizer').see('Writing coach').see('Translator').see('Custom…')
      .ok(function () { var b = el('Default'); return b && b.innerHTML.indexOf(iconHtml('check')) === 0; }, 'the persona in use is ticked')
      .tap('Summarizer')
      .kv('gemini', 'prefs', function (v) { return v && v.persona === 'summarizer'; })
      .see('Summarizer')
      .tap('Persona').tap('Writing coach').kv('gemini', 'prefs', function (v) { return v && v.persona === 'coach'; })
      .tap('Persona').tap('Translator').kv('gemini', 'prefs', function (v) { return v && v.persona === 'translator'; })
      .tap('Persona').tap('Default').kv('gemini', 'prefs', function (v) { return v && v.persona === 'default'; })
      .tap('Persona').tap('Tutor').kv('gemini', 'prefs', function (v) { return v && v.persona === 'tutor'; })
      .tap('switch Web search')
      .kv('gemini', 'prefs', function (v) { return v && v.webSearch === true && v.persona === 'tutor'; })
      .back()
      .tap('New chat')
      .see('Persona: Tutor').see('Web search on');
    ask(t, 'Teach me');
    lastRequest(t, function (b) {
      if (!b.systemInstruction || b.systemInstruction.parts[0].text !== TUTOR) return 'persona: ' + JSON.stringify(b.systemInstruction);
      return b.tools && b.tools[0] && b.tools[0].google_search !== undefined || 'web search: ' + JSON.stringify(b.tools);
    });
    // Custom: empty is refused, then instructions
    t.back()
      .tap('Settings')
      .ok(function () { var s = el('switch Web search'); return s && /(^| )on( |$)/.test(s.className); }, 'web search is still on')
      .see('Tutor')
      .tap('Persona').tap('Custom…')
      .see('Custom instructions')
      .type('e.g. Answer in French. Keep replies under 100 words.', '   ')
      .tap('Use')
      .toast('Instructions are empty')
      .kv('gemini', 'prefs', function (v) { return v && v.persona === 'tutor'; })
      .tap('Persona').tap('Custom…')
      .type('e.g. Answer in French. Keep replies under 100 words.', 'Answer like a pirate.')
      .tap('Use')
      .see('Custom').see('Answer like a pirate.')
      .kv('gemini', 'prefs', function (v) { return v && v.persona === 'custom' && v.customSystem === 'Answer like a pirate.'; })
      .tap('switch Web search')
      .kv('gemini', 'prefs', function (v) { return v && v.webSearch === false; })
      .tap('Persona')
      .ok(function () { var b = el('Custom…'); return b && b.innerHTML.indexOf(iconHtml('check')) === 0; }, 'Custom is ticked')
      .tap('Custom…')
      .ok(function () { var i = ST.layer().querySelector('textarea'); return i && i.value === 'Answer like a pirate.'; }, 'the instructions are filled in')
      .tap('Cancel')
      // kept: leave and come back
      .home()
      .launch('gemini')
      .tap('Settings')
      .see('Custom').see('Answer like a pirate.')
      .back()
      .tap('New chat')
      .see('Persona: Custom')
      .notSee('Web search on');
    ask(t, 'Ahoy');
    lastRequest(t, function (b) {
      return b.systemInstruction && b.systemInstruction.parts[0].text === 'Answer like a pirate.' && !b.tools || JSON.stringify(b);
    });
  });

  // ------------------------------------------------------------ delete all

  T('Delete all chats: with none it says so; Cancel keeps them; Delete all removes every chat', function (t) {
    clean(t)
      .launch('gemini')
      .tap('Settings')
      .tap('Delete all chats')
      .toast('No chats to delete')
      .ok(function () { return !document.querySelector('#overlay .dialog'); }, 'nothing to confirm')
      .back()
      .tap('New chat');
    ask(t, 'Chat one');
    t.back().tap('New chat');
    ask(t, 'Chat two');
    t.back()
      .see('Chat one').see('Chat two')
      .ok(function () {
        // the chats only: the app's extra rows (Gemini's "Make a background") are in .aic-extras
        var r = document.querySelectorAll('#view .list:not(.aic-extras) .row .r-title');
        return r.length === 2 && r[0].textContent === 'Chat two' && r[1].textContent === 'Chat one' || 'order: ' + (r[0] && r[0].textContent);
      }, 'the newest chat is first')
      .tap('Settings')
      .tap('Delete all chats')
      .see('Delete all chats?').see('2 chats will be removed from this Kindle.')
      .tap('Cancel').noOverlay()
      .kv('gemini', 'convos', function (v) { S.ids = (v || []).map(function (c) { return c.id; }); return v && v.length === 2; })
      .tap('Delete all chats')
      .tap('Delete all')
      .toast('All chats deleted')
      .kv('gemini', 'convos', function (v) { return v instanceof Array && v.length === 0; })
      .step('their messages are gone too', function (done) {
        var left = S.ids.length, bad = [];
        U.each(S.ids, function (id) {
          KOS.get('/api/kv/gemini/c-' + id, function (e, v) { if (v) bad.push(id); if (--left === 0) done(bad.length ? 'still stored: ' + bad.join(', ') : null); });
        });
      })
      .back()
      .see('No chats yet');
  });

  // ------------------------------------------------------------ who uses it

  T('Only Gemini uses the shared chat: Claude never does, and the kernel refuses provider claude', function (t) {
    t.step('watch KOS.aiChat while Claude and Gemini open', function (done) {
      var orig = KOS.aiChat, seen = [];
      KOS.aiChat = function (ctx, cfg) { seen.push(cfg.provider + ':' + ctx.app.id); return orig.apply(this, arguments); };
      KOS.shell.launch('claude');
      setTimeout(function () {
        KOS.shell.launch('gemini');
        setTimeout(function () {
          KOS.aiChat = orig;
          done(seen.join(',') === 'gemini:gemini' ? null : 'KOS.aiChat was used by: ' + seen.join(','));
        }, 600);
      }, 1500);
    })
      .api('POST', '/api/ai/chat', { provider: 'claude', messages: [{ role: 'user', text: 'x' }] }, function (d, status, err) {
        return status === 400 && /unknown provider "claude"/.test(err && err.message) || status + ' ' + (err && err.message);
      })
      .note('the Claude branches of aichat.js (Answer style, Claude’s web search wording, effort) can never run: Claude talks to kosbridge in claude.js')
      // leave Gemini as a new Kindle has it
      .api('DELETE', '/api/secrets/gemini', null)
      .step('no chats, default settings', function (done) {
        var d = db(), left = 3;
        function one() { if (--left === 0) done(); }
        d.del('convos', one); d.del('prefs', one); d.del('modelNames', one);
      });
  });

  T('Maths is worked out on the Kindle: an equation, a graph that opens the Calculator; Retry asks the AI', function (t) {
    ST.kit.save(t, ['calculator/history', 'calculator/face', 'calculator/graph'], []);
    clean(t).launch('gemini').tap('New chat')
      .type($msg, 'solve x^2 = 9')
      .tap('Send')
      .until(function () { return bubbles('ai').length === 1 && /x = −3 or x = 3/.test(lastAi().textContent); }, 'the answer is there at once')
      .ok(function () { return !running() && /Worked out on this Kindle/.test(lastAi().textContent) && !!lastAi().querySelector('.gr-card .gr-line'); }, 'with its graph, and it says who answered')
      ['do']('Try again', function () { S.t0 = Date.now() - 20; })
      .tap('Message options').tap('Try again')
      .until(function () { return running(); }, 'now the AI is asked', 3000);
    answered(t, /three parts/)
      .type($msg, 'plot sin(x)/x')
      .tap('Send')
      .until(function () { return bubbles('ai').length === 2 && !!lastAi().querySelector('.gr-card'); }, 'a graph in the chat')
      ['do']('Open in the Calculator', function () { lastAi().querySelector('.gr-open').click(); })
      .until(function () { return KOS.shell.current === 'calculator' && !!document.querySelector('#view .clg-fig .gr-line'); }, 'it opens there');
    ST.kit.restore(t);
  });
})();

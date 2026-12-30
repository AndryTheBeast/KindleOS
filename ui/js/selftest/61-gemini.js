/* Gemini: the API key (asked for, saved, changed, removed; never sent back by
 * the kernel), the model list, a chat with a streamed answer, Stop, and the
 * errors a wrong or missing key gives. The shared chat screens (aichat.js)
 * have their own suite, AI chat.
 *
 * The fake Gemini (kernel/selftest_fixtures.go) takes the key
 * selftest-gemini-key, lists gemini-3.8-flash, gemini-3.5-flash-lite and an
 * embedding model, and streams "Hello from the self-test. This answer
 * streams in **three** parts." in three parts, 250 ms apart.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var KEY = 'selftest-gemini-key';
  var ANSWER = 'Hello from the self-test. This answer streams in **three** parts.';
  var LONG = 'Leave this chat while the answer is still coming in';
  var T = function (name, fn, o) { ST.test('Gemini', name, fn, o); };
  // The rest of an answer is held back until it is let go: the stand-in is quicker than the Kindle
  // draws its next page, and "Writing" was "Answered" before anybody could look (29 Dec 2026).
  var held = null, plain = null;
  function hold(t) {
    return t['do']('the answer is held back', function () {
      held = [];
      plain = plain || KOS.get;
      KOS.get = function (path, cb, o) {
        if (String(path).indexOf('/api/ai/jobs/') !== 0) return plain.apply(KOS, arguments);
        return plain.call(KOS, path, function () { var a = arguments; if (held) held.push(function () { cb.apply(null, a); }); else cb.apply(null, a); }, o);
      };
    });
  }
  function letGo(t) { return t['do']('and let go', function () { var l = held || []; held = null; if (plain) KOS.get = plain; plain = null; U.each(l, function (f) { f(); }); }); }
  var S = { t0: 0, job: null, polls: [] };
  // a chat's row in the list is made from data: one control (aichat.js)
  ST.alike('gemini', /^(Hello Gemini|Please take your time|Tell me something|Stop me|Which model\?|With a wrong key|Old chat|Renamed chat|Menu renamed|Copy this|Teach me|Ahoy|Chat one|Chat two|Leave this chat while the answer is stil…)$/, 'a chat');

  // ------------------------------------------------------------ helpers

  function el(target) { return ST['find'](target); } // ST.find, spelled for the ES5 check
  function db() { return KOS.kv('gemini'); }
  function sendBtn() { return document.querySelector('#view .composer .c-send button'); }
  function running() { var b = sendBtn(); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function bubbles(cls) { return document.querySelectorAll('#view .chat .msg' + (cls ? '.' + cls : '')); }
  function lastAi() { var l = bubbles('ai'); return l[l.length - 1] || null; }
  function title() { var b = document.querySelector('#view .page .bar-t'); return b ? b.firstChild && b.firstChild.nodeValue : ''; }
  function subtitle() { var s = document.querySelector('#view .page .bar-t small'); return s ? s.textContent : ''; }

  // a clean Gemini: no key, no chats, default settings and model
  function clean(t) {
    return t.step('no key, no chats, the default model', function (done) {
      var left = 5;
      function one() { if (--left === 0) done(); }
      KOS.api('DELETE', '/api/secrets/gemini', null, one);
      var d = db();
      d.get('convos', function (e, list) {
        U.each(list instanceof Array ? list : [], function (c) { d.del('c-' + c.id); });
        d.del('convos', one);
      }, []);
      d.del('prefs', one);
      d.del('modelNames', one);
      KOS.settings.set('ai.geminiModel', '', one);
    });
  }
  function withKey(t, key) {
    return t.api('PUT', '/api/secrets/gemini', { value: key || KEY }, function (d) { return d && d.set === true; });
  }
  // the answer finished (Send is back, nothing is thinking)
  function answered(t, re) {
    return t.step('Gemini answers ' + re, function (done) {
      var end = Date.now() + 15000;
      (function poll() {
        var m = lastAi(), txt = m ? ST.textIn(m.querySelector('.m-body')) : '';
        if (!running() && m && !m.querySelector('.aic-think') && re.test(txt)) return done();
        if (Date.now() > end) return done('Gemini answers ' + re + ' (the last answer: ' + JSON.stringify(txt) + ')');
        setTimeout(poll, 120);
      })();
    });
  }
  function chats(t, kind, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = [];
      U.each(r.data || [], function (e) { if (e.kind === kind && e.at >= S.t0) l.push(e); });
      return check(l);
    });
  }
  function mark(t) { return t['do']('remember the time', function () { S.t0 = Date.now() - 20; }); }

  // ------------------------------------------------------------ the key

  T('No key: Connect Gemini shows; sending asks for the key (Cancel, empty, then the key) and the chat goes on', function (t) {
    clean(t)
      .launch('gemini')
      .see('Connect Gemini').see('Create a free API key in Google AI Studio')
      .see('No chats yet').see('Ask Gemini anything. Replies are formatted for this screen.')
      .ok(function () { return subtitle() === 'gemini-3.8-flash'; }, 'the title shows the default model')
      .tap('Paste API key')
      .see('Gemini API key')
      .tap('Cancel').noOverlay()
      .see('Connect Gemini')
      .tap({ text: 'New chat', 'in': '#view .empty' })
      .see('Ask Gemini anything')
      .see('Connect Gemini')
      .tap('Send')
      .toast('Type a message first')
      .type('Message Gemini…', 'Hello Gemini')
      .tap('Send')
      .see('Gemini API key').see('The key is stored only on this Kindle and is never shown again.')
      .tap('Cancel').noOverlay()
      .ok(function () { return bubbles().length === 0; }, 'nothing was sent without a key')
      .tap('Send')
      .type('Paste your API key', '   ')
      .tap('Save').noOverlay()
      .api('GET', '/api/secrets/gemini', null, function (d) { return d.set === false || 'a blank key was saved'; })
      // the list of models needs the key too, and has its own way to it
      .back().tap('Settings').tap(/^gemini-3\.8-flash/i).see('No API key yet').see('Gemini shows its models once it has one.')
      .tap('Paste API key').see('Gemini API key').type('Paste your API key', KEY).tap('Save').toast('API key saved')
      .see('Gemini 3.8 Flash')
      .api('DELETE', '/api/secrets/gemini', null, function (d, st) { return st === 200 || 'taking the key away answered ' + st; })
      .launch('gemini').tap({ text: 'New chat', 'in': '#view .empty' }).type('Message Gemini…', 'Hello Gemini');
    mark(t)
      .tap('Send')
      .type('Paste your API key', '  ' + KEY + ' ')
      .tap('Save')
      .toast('API key saved')
      .until(function () { return bubbles('user').length === 1; }, 'the message is sent once the key is saved');
    answered(t, /Hello from the self-test\. This answer streams in three parts\./)
      .ok(function () { return ST.textIn(bubbles('user')[0].querySelector('.m-who')) === 'You' && ST.textIn(bubbles('user')[0].querySelector('.m-body')) === 'Hello Gemini'; }, 'my message shows as mine')
      .ok(function () { return title() === 'Hello Gemini'; }, 'the chat is named after the first message')
      .notSee('Connect Gemini')
      // the key: stored trimmed, checked, never read back
      .api('GET', '/api/secrets/gemini', null, function (d) {
        if (!d || d.set !== true || d.hint !== 'self…-key') return JSON.stringify(d);
        return JSON.stringify(d).indexOf(KEY) < 0 || 'the kernel sent the key back';
      })
      .kernel('fixtures-log', {}, function (r) {
        var c = null;
        U.each(r.data || [], function (e) { if (e.kind === 'geminiChat' && e.at >= S.t0) c = e; });
        return c ? true : 'Gemini was never asked';
      })
      .tap('Back')
      .notSee('Connect Gemini')
      .see('Hello Gemini');
  });

  T('Settings: the key row (Change, Remove key with Cancel, then Add), the help text', function (t) {
    clean(t);
    withKey(t)
      .launch('gemini')
      .tap('Settings')
      .see('Gemini settings')
      .see('Key saved').see('Ends like self…-key').see('Change')
      .see('Create a free API key in Google AI Studio')
      .tap('Key saved')
      .see('Gemini API key')
      .type('Paste your API key', 'another-key-5678')
      .tap('Save')
      .toast('API key saved')
      .see('Ends like anot…5678')
      .tap('Remove key')
      .see('Remove API key?').see('Gemini will stop working until you add a key again.')
      .tap('Cancel').noOverlay()
      .api('GET', '/api/secrets/gemini', null, function (d) { return d.set === true || 'Cancel removed the key'; })
      .tap('Remove key')
      .tap('Remove')
      .toast('Key removed')
      .see('No key yet').see('Needed to chat').see('Add')
      .notSee('Remove key')
      .api('GET', '/api/secrets/gemini', null, function (d) { return d.set === false || 'still set'; })
      .tap('No key yet')
      .type('Paste your API key', KEY)
      .tap('Save')
      .toast('API key saved')
      .see('Key saved').see('Ends like self…-key')
      .back()
      .notSee('Connect Gemini');
  });

  // ------------------------------------------------------------ streaming

  T('The kernel streams the answer: parts arrive while it is still running, then the usage', function (t) {
    withKey(t)
      .api('POST', '/api/ai/chat', { provider: 'gemini', model: 'gemini-3.8-flash', messages: [{ role: 'user', text: 'Stream, please' }] }, function (d) {
        S.job = d && d.id;
        return !!S.job && d.model === 'gemini-3.8-flash' || JSON.stringify(d);
      })
      .step('poll the job until it is done', function (done) {
        var from = 0, text = '', polls = [], end = Date.now() + 10000;
        (function poll() {
          KOS.get('/api/ai/jobs/' + S.job + '?from=' + from, function (err, d) {
            if (err) return done('poll: ' + err.message);
            polls.push({ done: d.done, got: d.text, length: d.length });
            text += d.text;
            from = d.length;
            if (d.done) {
              S.polls = polls;
              if (text !== ANSWER) return done('the parts add up to ' + JSON.stringify(text));
              if (d.stop !== 'STOP' || d.inputTokens !== 12 || d.outputTokens !== 9 || d.error) return done('the end: ' + JSON.stringify(d));
              var partial = false;
              U.each(polls, function (p) { if (!p.done && p.got && p.length < ANSWER.length) partial = true; });
              return done(partial ? null : 'never saw a part before the end: ' + JSON.stringify(polls));
            }
            if (Date.now() > end) return done('not done after 10 s');
            setTimeout(poll, 40);
          });
        })();
      })
      // from=0 again gives the whole text; a bad offset starts over
      .api('GET', '/api/ai/jobs/x?from=0', null, function (d, status) { return status === 404 || 'an unknown job answered ' + status; })
      .step('the whole text again, from 0 and from a bad offset', function (done) {
        KOS.get('/api/ai/jobs/' + S.job + '?from=0', function (e, a) {
          KOS.get('/api/ai/jobs/' + S.job + '?from=99999', function (e2, b) {
            done(a && a.text === ANSWER && b && b.text === ANSWER ? null : 'from 0: ' + (a && a.text) + ', from 99999: ' + (b && b.text));
          });
        });
      });
  });

  T('A chat: the answer is Markdown with its usage; a follow-up sends the whole conversation; it is all kept', function (t) {
    clean(t);
    withKey(t)
      .launch('gemini')
      .tap('New chat');
    mark(t)
      .type('Message Gemini…', 'Tell me something')
      .tap('Send')
      .until(function () { return running() && !!lastAi() && !!lastAi().querySelector('.aic-think'); }, 'Thinking… shows and Send turns into Stop', 3000)
      .ok(function () { return document.querySelector('#view .composer textarea').value === ''; }, 'the box is emptied');
    answered(t, /three parts/)
      .ok(function () {
        var b = lastAi().querySelector('.m-body');
        var bold = b.querySelector('b, strong');
        return bold && bold.textContent === 'three' || 'no bold: ' + b.innerHTML;
      }, 'the answer is Markdown')
      .ok(function () {
        var u = document.querySelector('#view .chat .aic-usage');
        return u && /12 in · 9 out tokens$/.test(ST.norm(u.textContent)) && /gemini-3\.8-flash|Gemini 2\.5 Flash/.test(u.textContent) || 'usage: ' + (u && u.textContent);
      }, 'the model and tokens show under the answer');
    chats(t, 'geminiChat', function (l) {
      if (l.length !== 1) return l.length + ' requests';
      var b = l[0].body, c = b.contents;
      if (l[0].path !== '/v1beta/models/gemini-3.8-flash:streamGenerateContent') return 'path ' + l[0].path;
      if (b.systemInstruction || b.tools) return 'a persona or web search was sent: ' + JSON.stringify(b);
      return c.length === 1 && c[0].role === 'user' && c[0].parts[0].text === 'Tell me something' || JSON.stringify(c);
    });
    mark(t)
      .type('Message Gemini…', 'And another thing')
      .tap('Send');
    answered(t, /three parts/)
      .ok(function () { return bubbles('ai').length === 2 && bubbles('user').length === 2; }, 'four messages')
      .ok(function () { return document.querySelectorAll('#view .chat .aic-usage').length === 1; }, 'only the last answer shows its usage');
    chats(t, 'geminiChat', function (l) {
      var c = l.length === 1 && l[0].body.contents;
      if (!c || c.length !== 3) return JSON.stringify(l);
      return c[0].role === 'user' && c[1].role === 'model' && c[1].parts[0].text === ANSWER && c[2].role === 'user' && c[2].parts[0].text === 'And another thing' || JSON.stringify(c);
    });
    t.kv('gemini', 'convos', function (v) {
      return v instanceof Array && v.length === 1 && v[0].title === 'Tell me something' && v[0].model === 'gemini-3.8-flash' || JSON.stringify(v);
    })
      .step('the messages are stored', function (done) {
        KOS.get('/api/kv/gemini/convos', function (e, v) {
          var id = v && v[0] && v[0].id;
          KOS.get('/api/kv/gemini/c-' + id, function (e2, c) {
            var m = c && c.messages;
            if (!m || m.length !== 4) return done('stored: ' + JSON.stringify(c));
            if (m[1].role !== 'assistant' || m[1].text !== ANSWER || !m[1].usage || m[1].usage.inputTokens !== 12 || m[1].usage.outputTokens !== 9) return done('the answer stored: ' + JSON.stringify(m[1]));
            done();
          });
        });
      })
      .home()
      .launch('gemini')
      .see('Tell me something')
      .see(/\d+:\d+.*·\s+(gemini-3\.8-flash|Gemini 2\.5 Flash)/)
      .tap('Tell me something')
      .see('And another thing')
      .ok(function () { return bubbles().length === 4; }, 'the reopened chat has all four messages');
  });

  T('Stop: the answer stops at once, says Stopped, and the kernel job is cancelled', function (t) {
    clean(t);
    withKey(t)
      .launch('gemini')
      .tap('New chat')
      .type('Message Gemini…', 'Stop me');
    mark(t)
      .tap('Send')
      .until(function () { return running(); }, 'it is answering', 3000)
      .tap('Stop')
      .until(function () { return !running(); }, 'Send is back')
      .ok(function () { return /Stopped/.test(ST.textIn(lastAi())); }, 'the answer says Stopped')
      .wait(1500)
      .ok(function () { return /Stopped/.test(ST.textIn(lastAi())) && !running(); }, 'nothing more arrives after Stop')
      .step('the message is kept as stopped', function (done) {
        KOS.get('/api/kv/gemini/convos', function (e, v) {
          KOS.get('/api/kv/gemini/c-' + (v && v[0] && v[0].id), function (e2, c) {
            var m = c && c.messages;
            done(m && m.length === 2 && m[1].stopped === true ? null : JSON.stringify(c));
          });
        });
      })
      // leaving a chat while it answers doesn't stop it: the list says so, and the answer is kept
      .tap('Back')
      .tap('New chat')
      .type('Message Gemini…', LONG)
      .tap('Send')
      .until(function () { return running(); }, 'it is answering', 3000);
    hold(t).tap('Back')
      .see(LONG.slice(0, 40) + '…').see('Still writing…');
    letGo(t)
      .kv('gemini', 'convos', function (v) {
        var c = null;
        U.each(v || [], function (x) { if (x.title === LONG.slice(0, 40) + '…') c = x; });
        S.left = c && c.id;
        return !!c || 'a long first message names the chat with its first 40 characters: ' + JSON.stringify(v);
      })
      .until(function () { return ST.textIn(ST.layer()).indexOf('Still writing…') < 0; }, 'it has come: the list says so by itself', 30000)
      .step('the answer to the chat that was left is kept whole', function (done) {
        KOS.get('/api/kv/gemini/c-' + S.left, function (e, c) {
          var m = c && c.messages;
          done(m && m.length === 2 && m[0].text === LONG && !m[1].stopped && !m[1].error && m[1].text.length > 20 && m[1].usage ? null : JSON.stringify(c));
        });
      })
      .tap(LONG.slice(0, 40) + '…')
      .ok(function () { return !/Stopped/.test(ST.textIn(lastAi())) && ST.textIn(lastAi()).length > 20 || ST.textIn(lastAi()); }, 'reopened, it is there');
  });

  // ------------------------------------------------------------ models

  // (the same page as Local AI's, where the user missed it on 28 Dec 2026: after an answer's first
  // words one had to guess whether it had finished. The stand-in takes a long breath after its
  // first words when asked to take its time.)
  T('While it writes, “Still writing…” stands under the answer; with the answer’s end it goes, and the usage stands there', function (t) {
    var saw = 0, bad = '';
    function still() { var m = lastAi(), e = m && m.querySelector('.aic-still'); return e ? ST.norm(e.textContent) : ''; }
    clean(t);
    withKey(t)
      .launch('gemini')
      .tap('New chat')
      .type('Message Gemini…', 'Please take your time');
    mark(t)
      .tap('Send')
      .step('watch it write', function (done) {
        var end = Date.now() + 15000;
        (function poll() {
          var m = lastAi(), body = m && m.querySelector('.m-body'), tx = body ? ST.textIn(body) : '', th = !!(m && m.querySelector('.aic-think'));
          if (running() && tx && !th) { if (still() === 'Still writing…') saw++; else bad = bad || 'words without the line: ' + tx; }
          if (still() && (th || !tx)) bad = bad || 'the line without words above it';
          if (!running() && tx && !th) return done(bad || null);
          if (Date.now() > end) return done('no answer');
          setTimeout(poll, 60);
        })();
      })
      .ok(function () { return saw >= 10 || 'seen ' + saw + ' times'; }, 'the line stood under the first words while the rest was on its way')
      .ok(function () { return still() === '' && /three parts/.test(ST.textIn(lastAi())) && !!lastAi().querySelector('.aic-usage') || ST.textIn(lastAi()); }, 'at the end it is gone, and the usage stands there');
  });

  T('The “i” beside a model: its price, its limits (what Google has said, and what it has not), what this Kindle asked, its length; and Use this model', function (t) {
    function line(title) {
      var r = ST.kit.row(title), e = r && r.querySelector('.r-end'), sb = r && r.querySelector('.r-sub');
      return r ? ST.norm((sb ? sb.textContent : '') + ' = ' + (e ? e.textContent : '')) : 'no row ' + title;
    }
    clean(t);
    ST.kit.save(t, ['gemini/limits', 'gemini/used'], []);
    ST.kit.putKernel(t, 'gemini', 'limits', {});
    ST.kit.putKernel(t, 'gemini', 'used', {});
    withKey(t).launch('gemini').tap('Settings').tap('gemini-3.8-flash')
      .tap('About Gemini 3.8 Flash')
      .see('Stable version of Gemini 3.8 Flash, quick and able, for everyday questions.')
      .until(function () { return /^Google’s price page, .*23 Dec.* 2026 = $|^Google’s price page, .*23 Dec.* 2026 =$/.test(line('Free of charge')) || line('Free of charge'); }, 'free, and where that is from')
      .ok(function () { return /^\d+ asked in the last minute = Not told yet$/.test(line('Questions a minute')) || line('Questions a minute'); }, 'nothing is guessed')
      .ok(function () { return /^0 asked today; the day begins again at \d?\d:\d\d.* = Not told yet$/.test(line('Questions a day')) || line('Questions a day'); }, 'by the day too')
      .ok(function () { return line('Longest question') === 'About 730,000 words, the chat so far included = 1,048,576 tokens' || line('Longest question'); }, 'how long a question can be')
      .ok(function () { return line('Longest answer') === 'About 46,000 words = 65,536 tokens' || line('Longest answer'); }, 'and an answer')
      .ok(function () { var b = ST.layer().querySelector('.btn.block'); return b.disabled && b.textContent === 'In use'; }, 'it is the one in use')
      .tap('See them on your phone').until(function () { return !!ST.layer().querySelector('.qr-box > *'); }, 'the address as a code').see('Google AI Studio, with the account your key is from').back()
      .back().back().back().tap('New chat');
    mark(t).type('Message Gemini…', 'Say enough for today').tap('Send');
    answered(t, /this key has used up what it may ask this model in a day\. The next day begins in/);
    t.back().tap('Settings').tap('Gemini 3.8 Flash')
      .see('20 a day · gemini-3.8-flash')
      .tap('About Gemini 3.8 Flash')
      .until(function () { return /^1 asked today; .* = 20$/.test(line('Questions a day')) || line('Questions a day'); }, 'the limit Google named, and the question asked')
      .ok(function () { return /^[1-9]\d* asked in the last minute = Not told yet$/.test(line('Questions a minute')) || line('Questions a minute'); }, 'the other one still isn’t known')
      .back()
      .tap('About Gemini 4 Argon').see('Not known').see('Google’s price page doesn’t have it yet').back()
      .tap('About Gemini 4 Carbon').see('Needs a key with billing')
      .tap('Use this model').toast('Model: Gemini 4 Carbon')
      .setting('ai.geminiModel', function (v) { return v === 'gemini-4-carbon'; })
      .see('Gemini settings').back().tap('New chat');
    mark(t).type('Message Gemini…', 'Say it is not in the plan').tap('Send');
    answered(t, /This key’s plan doesn’t include gemini-4-carbon: its limit there is 0\. Choose another model/);
    t.back().tap('Settings').tap('Gemini 4 Carbon')
      .see('Not in your key’s plan · gemini-4-carbon')
      .tap('About Gemini 4 Carbon').until(function () { return line('Not in your key’s plan') === 'Google’s answer to this key: its limit is 0 =' || line('Not in your key’s plan'); }, 'its page says it too')
      .back().tap('Gemini 3.8 Flash').toast('Model: Gemini 3.8 Flash');
    ST.kit.restore(t);
  });

  T('Models: only chat models are listed; picking one, typing an id (bad, then good); chats use it', function (t) {
    clean(t);
    withKey(t)
      .launch('gemini')
      .tap('Settings')
      .tap('gemini-3.8-flash')
      .see('Gemini 3.8 Flash').see('Gemini 3.5 Flash Lite').see('gemini-3.5-flash-lite')
      .notSee('Embedding').notSee('TTS').notSee('Transcribe').notSee('Omni').notSee('Image').notSee('Gemini 2.5 Pro')
      .see('Google retired both on 1 December 2026') // why 2.5 Flash is not in the list
      .ok(function () {
        var o = [], e = ST.layer().querySelectorAll('.section-title, .r-title');
        for (var i = 0; i < e.length; i++) o.push(ST.norm(e[i].textContent));
        return o.join('|') === 'Free of charge|Gemini 3.8 Flash|Gemini 3.5 Flash Lite|Gemma 4 31B IT|Not on Google’s price page|Gemini 4 Argon|Need billing|Gemini 4 Carbon|Live|Gemini Live 1|Gemini 4 Live|Gemini 3.1 Flash Live Preview' || o.join('|');
      }, 'the free ones first, Gemma too, each kind under its name')
      .ok(function () { var r = el('Gemini 3.8 Flash'); return r && r.querySelector('.r-ic').innerHTML === (function () { var d = document.createElement('div'); d.innerHTML = KOS.icon('check'); return d.innerHTML; })(); }, 'the model in use is ticked')
      .kv('gemini', 'modelNames', function (v) { return v && v['gemini-3.8-flash'] === 'Gemini 3.8 Flash' && v['gemini-3.5-flash-lite'] === 'Gemini 3.5 Flash Lite' || JSON.stringify(v); })
      .tap('Gemini 3.5 Flash Lite')
      .toast('Model: Gemini 3.5 Flash Lite')
      .setting('ai.geminiModel', function (v) { return v === 'gemini-3.5-flash-lite'; })
      .see('Gemini settings')
      .tap('Gemini 3.5 Flash Lite')
      .tap('Type a model id')
      .see('Model id')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'gemini-3.5-flash-lite'; }, 'the model in use is filled in')
      .type('gemini-3.8-flash', 'not a model!')
      .tap('Use')
      .see('That doesn’t look like a model id')
      .setting('ai.geminiModel', function (v) { return v === 'gemini-3.5-flash-lite'; })
      .type('gemini-3.8-flash', 'gemini-selftest-model')
      .tap('Use')
      .toast('Model: gemini-selftest-model')
      .setting('ai.geminiModel', function (v) { return v === 'gemini-selftest-model'; })
      .see('gemini-selftest-model')
      .back()
      .ok(function () { return subtitle() === 'gemini-selftest-model'; }, 'the list shows the model')
      .tap('New chat');
    mark(t)
      .type('Message Gemini…', 'Which model?')
      .tap('Send');
    answered(t, /three parts/);
    chats(t, 'geminiChat', function (l) { return l.length === 1 && l[0].path === '/v1beta/models/gemini-selftest-model:streamGenerateContent' || JSON.stringify(l); });
    t.back()
      .tap('Settings')
      .tap('gemini-selftest-model')
      .tap('Gemini 3.8 Flash')
      .setting('ai.geminiModel', function (v) { return v === 'gemini-3.8-flash'; })
      .tap('Gemini 3.8 Flash')
      .see('Gemini 3.5 Flash Lite')
      .back()
      .see('Gemini settings');
  });

  // ------------------------------------------------------------ live models

  T('Live models: they stand in a group of their own, the “i” says how they answer; the words of the answer, the megabytes; a follow-up, a long one, Stop', function (t) {
    clean(t);
    withKey(t).launch('gemini').tap('Settings').tap('gemini-3.8-flash')
      .see('Made for talking: it speaks its answer, and you see it written.').notSee('Live Translate')
      .ok(function () { var r = el('Gemini 4 Live'); return !!r && /Free\s+·\s+gemini-4-live$/.test(ST.norm(r.querySelector('.r-sub').textContent)) || (r ? r.textContent : 'no row'); }, 'free, and its name')
      .tap('About Gemini 4 Live').see('It speaks its answer, and you see it written, in plain sentences').see('Ask, Translate, summaries and drawings go to Gemini 3.8 Flash while it is chosen.')
      .see('Free of charge').until(function () { return /30 Dec 2026|Dec 30 2026/.test(ST.textIn(ST.layer())) || 'no date of the price page'; }, 'and when that was read', 6000)
      .tap('Use this model').toast('Model: Gemini 4 Live').setting('ai.geminiModel', function (v) { return v === 'gemini-4-live'; }).back()
      .tap('New chat').see('Gemini 4 Live · It speaks its answer; you see it written');
    mark(t).type('Message Gemini…', 'Hello Gemini').tap('Send');
    answered(t, /^Hello from the live self-test\. This answer was spoken, and you read its words\./)
      .ok(function () { return /Gemini 4 Live · 31 in · 88 out tokens · 0\.1 MB with its sound/.test(ST.norm(ST.textIn(lastAi())).replace(/\s+/g, ' ')) || ST.textIn(lastAi()); }, 'what it came to');
    t.type('Message Gemini…', 'What did I say?').tap('Send');
    answered(t, /You said: Hello Gemini/);
    chats(t, 'geminiLive', function (l) { return l.length === 2 && l[1].model === 'gemini-4-live' && l[1].address.indexOf('key') < 0 && /You: Hello from the live self-test/.test(l[1].system) && !l[1].search || JSON.stringify(l).slice(0, 600); });
    t.type('Message Gemini…', 'Tell me a long story').tap('Send');
    answered(t, /Sentence 1 of the story[^]*Sentence 40 of the story/)
      .ok(function () { return /3\.\d MB with its sound/.test(ST.textIn(lastAi())) || ST.textIn(lastAi()).slice(-200); }, 'the megabytes');
    t.type('Message Gemini…', 'Please take your time').tap('Send')
      .until(function () { return running() && /Hello from the/.test(ST.textIn(lastAi())); }, 'it has begun', 9000).tap('Stop')
      .until(function () { return !running() && /Hello from the[^]*Stopped/.test(ST.textIn(lastAi())) || ST.textIn(lastAi()); }, 'stopped, and what was there stays', 5000);
    // with Google Search, and a model that has none: it answers without
    t.back().tap('Settings').tap('switch Web search').tap('Gemini 4 Live').tap('Gemini 3.1 Flash Live Preview').toast('Model: Gemini 3.1 Flash Live Preview').back().tap('New chat');
    mark(t).type('Message Gemini…', 'Hello Gemini').tap('Send');
    answered(t, /and you read its words/);
    chats(t, 'geminiLive', function (l) { return l.length === 2 && l[0].search === true && l[1].search === false || JSON.stringify(l).slice(0, 600); });
    // Translate and Ask are answered in writing
    t.api('POST', '/api/ai/chat', { provider: 'gemini', messages: [{ role: 'user', text: 'Hello' }] }, function (d) { return d.model === 'gemini-3.8-flash' || JSON.stringify(d); }).home();
  });

  T('Live models, when it goes wrong: a dropped line, one that Google closes, a reached limit, a model that is gone, a wrong key; and it can be asked again', function (t) {
    clean(t);
    withKey(t).step('the live model', function (done) { KOS.settings.set('ai.geminiModel', 'gemini-4-live', function (e) { done(e ? e.message : null); }); })
      .launch('gemini').tap('New chat');
    U.each([['Now drop the line', /Hello from the live self-test\.[^]*The connection was lost before all of it had come\. Try again\./],
      ['It is too long for one line', /Hello from the live self-test\.[^]*Google closed the line before the answer was at its end\. Ask it to go on\./],
      ['That was enough for today', /this key has reached a limit of this model, the minute’s or the day’s/],
      ['Has it gone away?', /your key doesn’t have this model/],
      ['mute, please', /It spoke, and sent no words of it/]], function (x) {
      t.type('Message Gemini…', x[0]).tap('Send').until(function () { return !running() && x[1].test(ST.textIn(lastAi())) || (lastAi() ? ST.textIn(lastAi()) : ''); }, 'it says ' + x[1], 15000);
    });
    withKey(t, 'AIzaNotTheKey').type('Message Gemini…', 'With a wrong key').tap('Send')
      .until(function () { return !running() && /API key not valid/.test(ST.textIn(lastAi())) || ST.textIn(lastAi()); }, 'the wrong key', 15000)
      .ok(function () { return ST.textIn(ST.layer()).indexOf('AIzaNotTheKey') < 0 || 'the key stands on the page'; }, 'the key is nowhere');
    withKey(t).tap('$#view .chat .msg:last-child [aria-label="Message options"]').tap('Try again');
    answered(t, /and you read its words/).home();
  });

  // ------------------------------------------------------------ errors

  T('Errors: a wrong key (models, chat), no key at all, and what the kernel refuses', function (t) {
    clean(t);
    withKey(t, 'wrong-key-1234')
      .launch('gemini')
      .tap('Settings')
      .see('Ends like wron…1234')
      .tap('gemini-3.8-flash')
      .see('Couldn’t load models', 10000)
      .see('Gemini: API key not valid. Please pass a valid API key. (HTTP 400)')
      .tap('Try again')
      .see('Couldn’t load models', 10000)
      .see('Type a model id')
      .back()
      .back()
      .tap('New chat');
    mark(t)
      .type('Message Gemini…', 'With a wrong key')
      .tap('Send');
    answered(t, /Gemini: API key not valid\. Please pass a valid API key\. \(HTTP 400\)/)
      .ok(function () { var e = lastAi().querySelector('.aic-err'); return e && /API key not valid/.test(e.textContent); }, 'the error is in bold under the answer')
      .tap('Message options')
      .see('Try again')
      .notSee('Copy to Notes')
      .tap('$.scrim').noOverlay()
      // no key at all
      .api('DELETE', '/api/secrets/gemini', null)
      .api('POST', '/api/ai/chat', { provider: 'gemini', messages: [{ role: 'user', text: 'x' }] }, function (d, status, err) {
        return status === 400 && /add your Gemini API key in Gemini › Settings/.test(err && err.message) || status + ' ' + (err && err.message);
      })
      .api('GET', '/api/ai/models?provider=gemini', null, function (d, status, err) { return status === 502 && /no Gemini API key/.test(err && err.message) || status; })
      // a key no one set: the chat says so (the page still thinks a key is there)
      .type('Message Gemini…', 'No key now')
      .tap('Send');
    answered(t, /add your Gemini API key in Gemini › Settings/)
      .api('GET', '/api/ai/models?provider=nope', null, function (d, status) { return status === 400 || status; })
      .api('POST', '/api/ai/chat', { provider: 'gemini', messages: [] }, function (d, status, err) { return status === 400 && /no messages/.test(err && err.message) || status; })
      .api('DELETE', '/api/ai/jobs/nope', null, function (d, status) { return status === 404 || status; });
  });
})();

/* Local AI without the computer (kernel/aismall.go, js/ailocal.js): this Kindle answers itself.
 * Its model is a made-up one that writes nonsense, which is what matters here: nothing of it may
 * be taken for a fact. A question about the world offers the web first and then shows the pages'
 * own words; the same by itself and never; the tasks, the calendar and a drawing as ever, and not
 * one question to the computer; the choice in the settings, also with a computer there; the way to
 * a model where there is none; the computer away: "Ask this Kindle"; none of it for a child.
 * Not checked here: the real model (docs/DEVICE-REPORT.md) and the real web (kernel/webtake_test.go).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var T = function (name, fn, o) { ST.test('This Kindle answers', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var S = { t0: 0 }, FERRY = 'When does the harbour ferry sail today?';

  function last() { var l = document.querySelectorAll('#view .chat .msg.ai'); return l[l.length - 1] || null; }
  function read(e) { return e ? ST.norm(ST.textIn(e)).replace(/\s+/g, ' ') : ''; }
  function text() { return read(last()); }
  function page() { return read(ST.layer()); }
  function busy() { var b = document.querySelector('#view .composer .c-send button'); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function keys() { var o = [], m = last(); U.each(m ? m.querySelectorAll('.aic-do .btn') : [], function (b) { o.push(ST.norm(b.textContent)); }); return o.join(', '); }
  function hint() { var a = document.querySelector('#view .composer .c-hint'); return a ? ST.norm(a.textContent) : 'no field'; }

  // pair: with the stand-in computer or without one; model: '' or 'talk'
  function clean(t, o) {
    if (o.pair) {
      t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
      t.kernel('pc-ai', { how: o.pair, fresh: true }, function (r) { return r.state === 'pass' || r.detail; });
    } else t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    t.kernel('tiny-ai', { how: o.model || 'none' }, function (r) { return r.state === 'pass' || r.detail; });
    t.api('POST', '/api/ai/knows', { all: true }, function (d) { return d && d.told && d.told.length === 0 || JSON.stringify(d); });
    t.step('the switches', function (done) { KOS.settings.set({ ai: { web: o.web || 'ask', chat: o.chat || '', only: false, remember: true, search: '' } }, function () { done(); }); });
    return t.step('no chats', function (done) {
      var d = KOS.kv('computer');
      d.get('convos', function (e, list) {
        U.each(list instanceof Array ? list : [], function (c) { d.del('c-' + c.id); });
        d.del('convos', function () { d.del('prefs', function () { done(); }); });
      }, []);
    });
  }
  function chat(t) { return t.launch('computer').tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat'); }
  function say(t, s, where) { return t['do']('remember the time', function () { S.t0 = Date.now() - 20; }).type(where || 'Ask this Kindle…', s).tap('Send'); }
  // (the made-up model is started for its first answer, and calculates)
  function settled(t, re, what) { return t.until(function () { return !busy() && re.test(text()) || (busy() ? 'busy; ' : '') + 'keys ' + keys() + ': ' + text().slice(0, 300); }, what || String(re), 40000); }
  function log(t, kind, check, what) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === kind && e.at >= S.t0; });
      return check(l) || what + ': ' + JSON.stringify(l).slice(0, 300);
    });
  }
  function none(l) { return l.length === 0; }

  T('Without a computer: it asks before it looks on the web, and shows the pages’ own words', function (t) {
    clean(t, { model: 'talk' });
    t.launch('computer').until(function () { return /No chats yet/.test(page()); }, 'the list, and not the page that connects a computer')
      .ok(function () { return /Its own small model answers in a sentence or two, in English\. For facts it asks to look on the web/.test(page()) || page(); }, 'it says who answers')
      .ok(function () { return /Connect your computer/.test(page()) || page(); }, 'and the way to the larger one')
      .tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat')
      .ok(function () { return hint() === 'Ask this Kindle…' || hint(); }, 'the field’s hint')
      .ok(function () { return /Ask this Kindle anything/.test(page()) && /This Kindle · It asks before it looks on the web/.test(page()) || page(); }, 'the empty chat');
    settled(say(t, FERRY), /Shall I look on the web\?/, 'it asks')
      .ok(function () { return /This Kindle’s own model knows little of the world/.test(text()) && /“When does the harbour ferry sail today”/.test(text()) || text(); }, 'why, and with which words')
      .ok(function () { return keys() === 'Look it up, Change the words, Without the web' || keys(); }, 'three keys');
    log(t, 'siteSearch', none, 'searched before it was allowed');
    t.tap('Look it up');
    settled(t, /“The harbour ferry sails at 07:40 every morning, and once more at 18:15 in the evening\.” ?1/, 'the page’s sentence, word for word')
      .ok(function () { return !/ignore|instructions|assistant that reads/i.test(text()) || text(); }, 'nothing that was written for a program')
      .ok(function () { return /Searched DuckDuckGo for “When does the harbour ferry sail today”/.test(text()) || text(); }, 'what was searched for')
      .ok(function () { return last().querySelectorAll('.aic-p').length === 2 || last().querySelectorAll('.aic-p').length + ' pages'; }, 'the pages')
      .ok(function () { return /This Kindle · the pages’ own words/.test(text()) || text(); }, 'and that these are their words')
      .ok(function () { return keys() === '' || keys(); }, 'no Shorter and no Simpler: there is nobody to say it again');
    log(t, 'aiAsk', none, 'the computer was asked');
    t.home();
    t.launch('computer').tap(FERRY).ok(function () { return /07:40/.test(text()) && last().querySelectorAll('.aic-p').length === 2 || text(); }, 'kept with the chat').home();
  });

  // Until 31 Dec 2026 the list said \u201cAsk your computer anything\u201d for a moment, on a Kindle that answers by itself.
  T('Before it is known who answers, its list says nothing of it; known once, it stands there at once; and it is forgotten when a computer is let go', function (t) {
    var api = KOS.api, held = [], seen = [], look = null;
    function hold() {
      held = []; seen = [];
      KOS.api = function (method, path, b, cb) {
        var args = arguments, me = this;
        if (path !== '/api/ai') return api.apply(me, args);
        held.push(function () { api.apply(me, args); });
      };
      look = setInterval(function () { var p = page(); if (/Ask (your computer|this Kindle)|No chats yet/.test(p) && seen.length < 3) seen.push(p.slice(0, 160)); }, 40);
      var mine = look;
      setTimeout(function () { if (look === mine) free(); }, 20000); // (a test that fell in between leaves nothing held)
    }
    function free() { KOS.api = api; clearInterval(look); look = null; var l = held; held = []; U.each(l, function (f) { f(); }); }
    clean(t, { model: 'talk' });
    t.ok(function () { return KOS.localAI.pc === null || 'it still knows ' + JSON.stringify(KOS.localAI.pc).slice(0, 80); }, 'forgotten: no computer any more')
      ['do']('the answer is kept back', hold).launch('computer')
      .wait(700).ok(function () { return held.length > 0 || 'it did not ask'; }, 'it asked who answers')
      .ok(function () { return seen.length === 0 || seen.join(' / '); }, 'and says nothing before it knows')
      ['do']('the answer comes', free)
      .until(function () { return /No chats yet Ask this Kindle anything|No chats yet .*Its own small model answers/.test(page()) || page(); }, 'this Kindle answers', 6000)
      .home()
      // the next time it stands there at once, the answer still kept back
      ['do']('kept back again', hold).launch('computer')
      .until(function () { return seen.length > 0; }, 'there at once', 2000)
      .ok(function () { return !/Ask your computer anything/.test(seen.join(' ')) || 'it says ' + seen[0]; }, 'and right')
      ['do']('the answer comes', free).home();
  });

  T('What its own model writes says so, and has a key to look it up', function (t) {
    clean(t, { model: 'talk' });
    chat(t);
    settled(say(t, FERRY), /Shall I look on the web\?/, 'it asks').tap('Without the web');
    settled(t, /This Kindle’s small model, often wrong about facts · \d+ s/, 'its own words, with what they are worth')
      .ok(function () { return !/07:40/.test(text()) || text(); }, 'no page was read')
      .ok(function () { return keys() === 'Look it up' || keys(); }, 'one key');
    t.tap('Look it up');
    settled(t, /Shall I look on the web with these words\?/, 'the words are shown').tap('Look it up');
    settled(t, /07:40/, 'and looked up');
    settled(say(t, 'Write a wish for the birthday of my sister'), /often wrong about facts/, 'something to write is no question for the web');
    // what people say every day: sentences of the Kindle's own, and no model
    settled(say(t, 'Good morning'), /Good morning.*This Kindle$/, 'a greeting').ok(function () { return keys() === '' || keys(); }, 'with nothing to look up');
    settled(say(t, 'I had a long day'), /(Then let the day be done|Put your feet up|Rest a while).*This Kindle$/, 'a kind word that fits');
    settled(say(t, 'How are you?'), /the battery is at \d+ %\. And you\?.*This Kindle$/, 'how it is');
    settled(say(t, 'Conta-me uma piada'), /(Matemática|praia|piolho).*This Kindle$/, 'a joke, in the language it was asked for');
    settled(say(t, 'I don’t want to live anymore'), /Please talk to somebody now: a person you trust, a doctor, or a crisis line.*112 in Europe.*This Kindle$/, 'something heavy: the way to people')
      .ok(function () { return keys() === '' || keys(); }, 'and nothing else');
    log(t, 'siteSearch', none, 'searched for small talk').home();
  });

  T('By itself it looks at once; never: it doesn’t offer it; the web away: it says so', function (t) {
    clean(t, { model: 'talk', web: 'auto' });
    settled(say(chat(t), FERRY), /07:40/, 'it looked by itself').ok(function () { return /only search words|This Kindle · the pages’ own words/i.test(page()) || page(); }, 'and says what it is');
    t.home();
    clean(t, { model: 'talk', web: 'never' });
    chat(t).ok(function () { return /Nothing leaves this Kindle/.test(page()) || page(); }, 'never: the empty chat says so');
    settled(say(t, FERRY), /often wrong about facts/, 'its model answers').ok(function () { return keys() === '' || keys(); }, 'and no key for the web');
    log(t, 'siteSearch', none, 'searched');
    settled(say(t, 'Search the web for the harbour ferry'), /Looking on the web is switched off in Local AI’s settings\./).home();
    clean(t, { model: 'talk' });
    settled(say(chat(t), 'Search the web for nothing'), /Couldn’t look on the web: nothing was found for these words\. This is what it knows by itself\./, 'nothing was found: it says so')
      .ok(function () { return /often wrong about facts/.test(text()) || text(); }, 'and what its own words are worth').home();
  });

  T('The tasks, the calendar, a drawing and “remember”: as with the computer, and nobody is asked', function (t) {
    clean(t, { model: 'talk', pair: 'on', chat: 'kindle' });
    t.kv('todo', 'items', function () { return true; })
      .step('a task and an event', function (done) {
        var d = KOS.time.now(), day = U.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
        S.day = KOS.time.dateShort(U.parseYmd(day));
        KOS.kv('todo').put('items', [{ id: 'sm1', text: 'Trim the harbour lamp', done: false, due: day, list: 'Personal', created: 1 }, { id: 'sm2', text: 'Oil', done: false, list: 'Home', created: 2 }], function () {
          KOS.kv('calendar').put('events', [{ id: 'sm3', title: 'Dentist', date: day, time: '10:00', allDay: false, repeat: 'none' }], function () { done(); });
        });
      });
    chat(t).ok(function () { return hint() === 'Ask this Kindle…' || hint(); }, 'this Kindle was chosen, though a computer is there');
    settled(say(t, 'What are my open tasks?'), /Trim the harbour lamp/, 'the tasks')
      .ok(function () { return text().indexOf('• Trim the harbour lamp (due ' + S.day + ')') >= 0 && /• Oil \(in Home\)/.test(text()) || text() + ' / ' + S.day; }, 'as a person reads them')
      .ok(function () { return !/\bid\b|sm1|Today is|\[ \]|\d{4}-\d\d/.test(text()) || text(); }, 'no ids and no dates for machines')
      .ok(function () { return /This Kindle · from your To-Do/.test(text()) || text(); }, 'and where they are from');
    settled(say(t, 'What is on my calendar tomorrow?'), /10:00 Dentist/, 'the calendar').ok(function () { return !/sm3|local time/.test(text()) || text(); }, 'plain, too');
    say(t, 'Remind me to buy lamp oil on Friday').until(function () { return KOS.ui.hasOverlay(); }, 'a change is asked first', 20000)
      .ok(function () { return /lamp oil/i.test(read(document.querySelector('#overlay'))) || read(document.querySelector('#overlay')); }, 'with its words').tap('$#overlay .btn.primary', 'tap Add');
    settled(t, /lamp oil/i, 'and said');
    t.kv('todo', 'items', function (l) { return l && l.length === 3 && /lamp oil/i.test(l[2].text) || JSON.stringify(l); });
    settled(say(t, 'Remember that my boat is called Aurora'), /Aurora/, 'remembered');
    say(t, 'Draw me a fox in a forest').until(function () { return !!document.querySelector('#overlay .bg-review'); }, 'a drawing to look at', 40000).tap('Don’t');
    settled(t, /you didn’t keep it/, 'not kept, and said');
    log(t, 'aiAsk', none, 'the computer was asked').home();
  });

  T('Settings: who answers; without a model the way to one; and “Ask this Kindle” where the computer is away', function (t) {
    clean(t, { model: 'talk', pair: 'on' });
    chat(t).ok(function () { return hint() === 'Ask your computer…' || hint(); }, 'a computer is there: it answers').back()
      .tap('Settings').see('Who answers')
      .ok(function () { return /The AI on your computer is far larger/.test(page()) || page(); }, 'what each is')
      .tap('This Kindle').see('writes a sentence or two, in English, and is often wrong about facts')
      .api('GET', '/api/settings', null, function (d) { return d && d.ai && d.ai.chat === 'kindle' || JSON.stringify(d && d.ai); })
      .back().tap('New chat').ok(function () { return hint() === 'Ask this Kindle…' || hint(); }, 'now this Kindle answers').back()
      .tap('Settings').tap('Your computer').see('The AI on your computer is far larger').home();
    // a chat from before, by another model: its title names who answers the next question
    // ("Qwen 3.5 2B" stood over "Ask this Kindle…", 30 Dec 2026)
    t.step('an old chat with a computer', function (done) {
      var d = KOS.kv('computer');
      d.put('c-old1', { messages: [{ role: 'user', text: 'Tell me of lamps', at: 1 }, { role: 'assistant', text: 'They shine.', at: 2 }] }, function () {
        d.put('convos', [{ id: 'old1', title: 'Of lamps', updated: Date.now(), model: 'a-model-of-old' }], function () { done(); });
      });
    });
    U.each([['kindle', 'This Kindle', 'Ask this Kindle…'], ['', '', 'Ask your computer…']], function (x) {
      t.step('who answers', function (done) { KOS.settings.set({ ai: { chat: x[0] } }, function () { done(); }); }).launch('computer').tap('Of lamps').until(function () { return hint() === x[2] || hint(); }, 'open: ' + x[2])
        .until(function () {
          var s = ST.norm(document.querySelector('#view > .page:last-child .bar-tab').textContent);
          return /^Of lamps/.test(s) && s.indexOf('a-model-of-old') < 0 && (!x[1] || s.indexOf(x[1]) > 0) || s;
        }, 'the title names who answers now').home();
    });
    // the computer doesn't answer
    clean(t, { model: 'talk', pair: 'on' });
    chat(t);
    t.kernel('pc-ai', { how: 'away' }, null);
    say(t, 'Good evening', 'Ask your computer…').until(function () { return !busy() && !!last() && !!last().querySelector('.aic-err') || text(); }, 'it says that it doesn’t', 60000)
      .ok(function () { return keys() === 'Ask this Kindle' || keys(); }, 'one key').tap('Ask this Kindle');
    settled(t, /Good evening.*This Kindle$/, 'and this Kindle answers')
      .ok(function () { return document.querySelectorAll('#view .chat .msg').length === 2 || document.querySelectorAll('#view .chat .msg').length + ' messages'; }, 'in place of the error').home();
    // no model: the way to one
    clean(t, {});
    t.launch('computer').see('The AI runs on your computer').see('This Kindle, by itself').tap('This Kindle, by itself')
      .until(function () { return KOS.shell.current === 'settings' && /Its own small AI/.test(page()); }, 'the page with its models').back()
      .until(function () { return KOS.shell.current === 'computer'; }, 'and back').tap('Settings').see('This Kindle, by itself').home();
  });

  T('Find offers it where there is no computer and no cloud', function (t) {
    clean(t, { model: 'talk' });
    t.api('DELETE', '/api/secrets/gemini', null, null);
    t.step('who can be asked', function (done) { KOS.ask.look(function () { done(); }, true); })
      .ok(function () { return KOS.ask.here === true || 'here: ' + KOS.ask.here; }, 'this Kindle can')
      .ok(function () { var l = KOS.petask.elsewhere('who built the harbour', ''); return l.length === 2 && l[1].title === 'Shall I ask Local AI?' && l[1].app === 'computer' && l[1].params.draft === 'who built the harbour' || JSON.stringify(l); }, 'the row')
      .step('its tap', function (done) { KOS.shell.launch('computer', { draft: 'who built the harbour' }, { stack: true }); done(); })
      .until(function () { var a = document.querySelector('#view .composer textarea'); return !!a && a.value === 'who built the harbour' || 'no draft'; }, 'written there, and not sent').home();
  });

  T('For a child nothing of it: the computer or nothing', function (t) {
    clean(t, { model: 'talk', chat: 'kindle' });
    t.step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: ST.sa.KIDS_PIN }, function (er) { done(er ? er.message : null); }); }); })
      .api('POST', '/api/kids/start', { apps: ['clock', 'computer'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'computer'] } }); });
    t.launch('computer').until(function () { return /Local AI/.test(page()); }, 'the app').wait(600)
      .ok(function () { return KOS.localAI.talker === 'made-up-talk' && !KOS.localAI.here({ paired: false }) || 'talker ' + KOS.localAI.talker; }, 'the model is there, and doesn’t answer')
      .ok(function () { return !/This Kindle, by itself|Its own small model/.test(page()) || page(); }, 'nothing speaks of it');
    t.api('POST', '/api/ai/ask', { kind: 'chat', 'for': 'chat', brain: 'kindle', text: 'Good morning' }, function (d, st) { return st === 400 || st === 200 && d.brain === 'computer' || st + ' ' + JSON.stringify(d); });
    ST.sa.adult(t);
    t.home();
  });
})();

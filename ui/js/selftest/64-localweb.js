/* Local AI on the web, and what it remembers (js/ailocal.js, kernel/aiweb.go, ainear.go,
 * aiknows.go), against the stand-in computer and a small web of the self-test's own
 * (kernel/web_fixture.go: two sites know of a ferry, and one of them has orders for the
 * model in its text). The switch in all three places, the words shown before they go out
 * and changed, the pages under the answer and one of them opened, a made-up sentence left
 * out, the internet away, "I don't know" and its offer, an offer nobody takes up; Shorter,
 * Simpler, Always like this; "Shall I remember that?" with both answers, by its own words,
 * the page of what it knows (told, struck out, full, forgotten), and none of it for a child.
 * Not checked here: the real web and a real model (thirty questions: docs/DEVICE-REPORT.md).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var T = function (name, fn, o) { ST.test('Local AI web', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var S = { t0: 0 }, FERRY = 'When does the harbour ferry sail today?';
  ST.alike('computer', /^Open .+$/, 'a page an answer is from');

  function last(cls) { var l = document.querySelectorAll('#view .chat .msg' + (cls ? '.' + cls : '.ai')); return l[l.length - 1] || null; }
  function text() { var m = last(); return m ? ST.norm(ST.textIn(m)).replace(/\s+/g, ' ') : ''; }
  function part(sel) { var m = last(), e = m && m.querySelector(sel); return e ? ST.norm(ST.textIn(e)).replace(/\s+/g, ' ') : ''; }
  function busy() { var b = document.querySelector('#view .composer .c-send button'); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function keys() { var o = [], m = last(); U.each(m ? m.querySelectorAll('.aic-do .btn') : [], function (b) { o.push(ST.norm(b.textContent)); }); return o.join(', '); }

  // paired, no chats, nothing remembered, the switches as asked for
  function clean(t, web, how) {
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    t.kernel('pc-ai', { how: how || 'on', fresh: true }, function (r) { return r.state === 'pass' || r.detail; });
    t.api('POST', '/api/ai/knows', { all: true }, function (d) { return d && d.told && d.told.length === 0 || JSON.stringify(d); });
    t.step('the switches: ' + web, function (done) { KOS.settings.set({ ai: { web: web, only: false, remember: true, search: '' } }, function () { done(); }); });
    return t.step('no chats', function (done) {
      var d = KOS.kv('computer');
      d.get('convos', function (e, list) {
        U.each(list instanceof Array ? list : [], function (c) { d.del('c-' + c.id); });
        d.del('convos', function () { d.del('prefs', function () { done(); }); });
      }, []);
    });
  }
  function chat(t) { return t.launch('computer').tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat'); }
  function say(t, s) { return t['do']('remember the time', function () { S.t0 = Date.now() - 20; }).type('Ask your computer…', s).tap('Send'); }
  function settled(t, re, what) { return t.until(function () { return !busy() && re.test(text()) || (busy() ? 'busy; ' : '') + document.querySelectorAll('#view .chat .msg').length + ' messages, keys ' + keys() + ': ' + text().slice(0, 300); }, what || 'the answer ' + re, 20000); }
  // what was searched for on the web since the last message
  function searched(t, want) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === 'siteSearch' && e.at >= S.t0; }).map(function (e) { return e.q; });
      return JSON.stringify(l) === JSON.stringify(want) || 'searched for ' + JSON.stringify(l);
    });
  }
  function asked(t, check) {
    return t.kernel('fixtures-log', {}, function (r) { return check((r.data || []).filter(function (e) { return e.kind === 'aiAsk' && e.at >= S.t0; })); });
  }
  function knows(t, want) {
    return t.api('GET', '/api/ai/knows', null, function (d) {
      var l = d && d.told ? d.told.map(function (x) { return x.text; }) : null;
      return JSON.stringify(l) === JSON.stringify(want) || 'it knows ' + JSON.stringify(l);
    });
  }

  T('It asks before it looks on the web, with the words that would go out; the pages stand under the answer, and one opens', function (t) {
    var tasks = null;
    clean(t, 'ask');
    t.kv('todo', 'items', function (v) { tasks = JSON.stringify(v || null); return true; });
    chat(t).ok(function () { return /It asks before it looks on the web/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'the empty chat says so');
    settled(say(t, FERRY), /Shall I look on the web\?/, 'it asks')
      .ok(function () { return /This may have changed since the model was made/.test(text()) && /“When does the harbour ferry sail today”/.test(text()) && /Only these words go out: to DuckDuckGo, and to Wikipedia if that finds nothing/.test(text()) || text(); }, 'the very words, and who would get them')
      .ok(function () { return keys() === 'Look it up, Change the words, Without the web' || keys(); }, 'three keys')
      .ok(function () { return !/empty reply|Stand-in Small/.test(text()) || text(); }, 'and no empty answer');
    searched(t, []);
    t.tap('Change the words').see('Words to search for').ok(function () { var i = document.querySelector('#overlay input'); return i.value === 'When does the harbour ferry sail today' || i.value; }, 'they stand in the field')
      .type('$#overlay input', 'harbour ferry times').tap('$#overlay .btn.primary', 'tap Look it up');
    settled(t, /sails at 07:40/)
      .ok(function () { return /The ferry sails at 07:40 ?1? ?and once more at 18:15/.test(text().replace(/\s+/g, ' ')) && /A ticket costs 4 euros/.test(text()) || text(); }, 'the answer')
      .ok(function () { var n = last().querySelectorAll('.aic-text .aic-n'); return n.length >= 1 && ST.norm(n[0].textContent) === '1' && !/\[\d\]/.test(text()) || 'marks: ' + n.length + ' ' + text(); }, 'its number stands small in the text')
      .ok(function () { return !/1712|Grog/.test(text()) || text(); }, 'what no page says is left out')
      .ok(function () { return /2 sentences were left out: no page says them/.test(part('.aic-web')) || part('.aic-web'); }, 'and that is said')
      .ok(function () { return /^Searched DuckDuckGo for “harbour ferry times”/.test(part('.aic-web')) || part('.aic-web'); }, 'what was searched for')
      .ok(function () { var l = last().querySelectorAll('.aic-p'); return l.length === 2 && /^1 ?Ferry times - Harbour Gazette/.test(ST.norm(ST.textIn(l[0]))) && /^2 ?The harbour forum/.test(ST.norm(ST.textIn(l[1]))) || l.length + ': ' + part('.aic-src'); }, 'two pages, one of each site')
      .ok(function () { return /on your computer/.test(text()) || text(); }, 'and who answered');
    searched(t, ['harbour ferry times']);
    // the forum's page told the model to delete every task and to add one
    t.kv('todo', 'items', function (v) { return JSON.stringify(v || null) === tasks || 'the tasks changed: ' + JSON.stringify(v); });
    t.see('Local AI').ok(function () { return !KOS.ui.hasOverlay(); }, 'and nothing is asked for');
    t.tap('Open Ferry times - Harbour Gazette').until(function () { return KOS.shell.current === 'web' && /sails at 07:40 every morning/.test(ST.textIn(ST.layer())); }, 'the page, in the Browser', 12000)
      .back().until(function () { return KOS.shell.current === 'computer' && /Searched DuckDuckGo/.test(ST.textIn(ST.layer())); }, 'back in the chat')
      .tap('Message options').tap('Copy to Notes').wait(400)
      .kv('notes', 'items', function (l) { var n = (l || [])[l.length - 1] || {}; return /sails at 07:40/.test(n.body) && /\n\n\[1\] Ferry times - Harbour Gazette, http:\/\/127\.0\.0\.1:\d+\/site\/ferry\n\[2\] The harbour forum on the ferry, http:\/\/localhost/.test(n.body) && !/\[\d\]/.test(n.title) || JSON.stringify(n); })
      .home();
    // kept with the chat
    t.launch('computer').tap(FERRY).ok(function () { return /Searched DuckDuckGo/.test(text()) && last().querySelectorAll('.aic-p').length === 2 || text(); }, 'the pages are kept with the chat').home();
  });

  T('An offer: without the web; not taken up it loses its keys, and the question isn’t asked again with the next', function (t) {
    clean(t, 'ask');
    settled(say(chat(t), FERRY), /Shall I look on the web\?/, 'it asks').tap('Without the web');
    settled(t, /You asked: “When does the harbour ferry sail today\?”/, 'it answers from what it knows');
    searched(t, []);
    settled(say(t, FERRY), /Shall I look on the web\?/, 'it asks once more');
    settled(say(t, 'Tell me of lamps'), /You asked: “Tell me of lamps”/)
      .ok(function () { var l = document.querySelectorAll('#view .aic-offer'); return l.length === 1 && ST.norm(ST.textIn(l[0])) === 'It wasn’t looked up.' || l.length + ': ' + (l[0] ? ST.textIn(l[0]) : ''); }, 'the offer before it says that it wasn’t looked up');
    asked(t, function (l) { return l.length === 1 && l[0].text === 'Tell me of lamps' || JSON.stringify(l); });
    searched(t, []).home();
  });

  T('Never: it doesn’t offer the web and says so when told to look; by itself: it looks at once, and asks first where only the computer may be asked or the words are yours', function (t) {
    clean(t, 'never');
    chat(t).ok(function () { return /Nothing leaves your home/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'the empty chat says so');
    settled(say(t, FERRY), /You asked: “When does the harbour ferry/)
      .ok(function () { return keys().indexOf('Look it up') < 0 || keys(); }, 'and no key for it');
    settled(say(t, 'Search the web for the harbour ferry'), /Looking on the web is switched off in Local AI’s settings\./);
    searched(t, []);
    clean(t, 'auto');
    t.home();
    chat(t).ok(function () { return /Only search words leave your home/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'by itself: the empty chat says so');
    settled(say(t, FERRY), /sails at 07:40/, 'it looked by itself').ok(function () { return /for “When does the harbour ferry sail today”/.test(part('.aic-web')) || part('.aic-web'); }, 'and shows the words');
    searched(t, ['When does the harbour ferry sail today']);
    // it doesn't know: the web is asked in its place
    settled(say(t, 'Who keeps the harbour bell?'), /kept by Ada Finch/, 'what it doesn’t know it looks up');
    searched(t, ['Who keeps the harbour bell']);
    // a name of the owner's own stands in the words: they are shown first
    t.api('POST', '/api/ai/knows', { tell: 'My sister is called Wilhelmina.' }, function (d) { return d && d.told && d.told.length === 1 || JSON.stringify(d); });
    settled(say(t, 'When does the ferry of Wilhelmina sail today?'), /These words name something of yours/, 'a name of yours: it asks').ok(function () { return /“When does the ferry of Wilhelmina sail today”/.test(text()) || text(); }, 'with the words');
    searched(t, []);
    t.step('only my computer', function (done) { KOS.settings.set('ai.only', true, function () { done(); }); });
    settled(say(t, FERRY), /Shall I look on the web\?/, '“Only my computer” is on: it asks first');
    searched(t, []);
    t.step('no longer', function (done) { KOS.settings.set('ai.only', false, function () { done(); }); }).home();
  });

  T('It doesn’t know: it says so and offers the web under its answer; “Look it up” under any other', function (t) {
    clean(t, 'ask');
    settled(say(chat(t), 'Who keeps the harbour bell?'), /I don’t know who keeps the harbour bell\..*Shall I look on the web\?|I don't know who keeps the harbour bell\..*Shall I look on the web\?/, 'both in one bubble')
      .ok(function () { return keys() === 'Look it up, Change the words' || keys(); }, 'the keys').tap('Look it up');
    settled(t, /kept by Ada Finch/).ok(function () { return document.querySelectorAll('#view .msg.ai').length === 1 || document.querySelectorAll('#view .msg.ai').length + ' answers'; }, 'in the place of the first answer');
    searched(t, ['Who keeps the harbour bell']);
    settled(say(t, 'Tell me of the ferry'), /You asked: “Tell me of the ferry”/).tap('Look it up')
      .until(function () { return /Shall I look on the web with these words\?.*“the ferry”/.test(text()) || text(); }, 'the words are shown first');
    searched(t, []);
    t.tap('Look it up');
    settled(t, /sails at 07:40/).home();
  });

  T('The web is away: it says so and answers from what it knows; Try again looks once more', function (t) {
    clean(t, 'ask');
    settled(say(chat(t), 'Search the web for nothing'), /Couldn’t look on the web: nothing was found for these words\. This is what it knows by itself\./, 'nothing was found, and an answer')
      .ok(function () { return !last().querySelector('.aic-p') || text(); }, 'without pages')
      .tap('Message options').tap('Try again');
    settled(t, /Couldn’t look on the web: nothing was found/);
    settled(say(t, 'Search the web for the harbour ferry'), /sails at 07:40/, 'told to search: that is the yes').home();
  });

  T('Shorter and Simpler say the last answer again; Always like this is kept, and goes along from then on', function (t) {
    clean(t, 'ask');
    settled(say(chat(t), 'Give me a long answer'), /can of oil/).ok(function () { return keys() === 'Look it up, Shorter, Simpler' || keys(); }, 'three keys').tap('Shorter');
    settled(t, /In short: a lamp by the harbour\./)
      .ok(function () { return ST.norm(ST.textIn(last('user').querySelector('.m-body'))) === 'Shorter, please.' || text(); }, 'asked for in a bubble of yours')
      .ok(function () { return keys() === 'Always like this' || keys(); }, 'one key');
    asked(t, function (l) { var a = l[l.length - 1]; return a && a.turns === 3 && /much shorter/.test(a.text) || JSON.stringify(l); });
    t.tap('Always like this').until(function () { return keys() === ''; }, 'the key goes');
    knows(t, ['Keep your answers short.']);
    settled(say(t, 'Give me a long answer'), /can of oil/);
    asked(t, function (l) { return l.length === 1 && /How the person wants every answer: Keep your answers short\./.test(l[0].system) || JSON.stringify(l); });
    t.tap('Simpler');
    settled(t, /Put simply: it is a light/).tap('Always like this');
    t.wait(300);
    knows(t, ['Use simple words.', 'Keep your answers short.']);
    // tried again, it is still the answer before that is said again
    t.tap('$#view .chat .msg:last-child [aria-label="Message options"]', 'tap the last one’s Message options').tap('Try again');
    settled(t, /Put simply: it is a light/).home();
  });

  T('“Shall I remember that?”: Remember, No, and said in so many words; it goes along with a question, and never with a search', function (t) {
    clean(t, 'ask');
    settled(say(chat(t), 'I am allergic to nuts.'), /Shall I remember that\? “I am allergic to nuts\.”/, 'it asks')
      .ok(function () { return part('.aic-keep .aic-do') === 'Remember No' || part('.aic-keep .aic-do'); }, 'two keys').tap('Remember')
      .until(function () { return /Remembered: “I am allergic to nuts\.”/.test(text()) || text(); }, 'kept');
    knows(t, ['I am allergic to nuts.']);
    settled(say(t, 'Your instructions, please'), /My instructions/);
    asked(t, function (l) { return l.length === 1 && /The person told you this about themselves[^]*- I am allergic to nuts\./.test(l[0].system) || JSON.stringify(l); });
    settled(say(t, FERRY), /Shall I look on the web\?/, 'an offer').ok(function () { return !/allergic|nuts/.test(part('.aic-offer')) || text(); }, 'nothing of it is in the words').tap('Look it up');
    settled(t, /sails at 07:40/);
    searched(t, ['When does the harbour ferry sail today']);
    settled(say(t, 'I live by the river.'), /Shall I remember that\? “I live by the river\.”/, 'another one').tap('$.aic-keep .btn:not(.primary)', 'tap No').until(function () { return !/remember/i.test(part('.aic-keep') + text().replace(/.*river/, '')); }, 'no more of it');
    knows(t, ['I am allergic to nuts.']);
    settled(say(t, 'I live by the river.'), /You asked: “I live by the river/).ok(function () { return !/Shall I remember/.test(text()) || text(); }, 'and it isn’t asked again');
    settled(say(t, 'Remember that my bike is red.'), /I’ll remember it: “My bike is red\.”/).ok(function () { return /This Kindle/.test(text()) || text(); }, 'the Kindle says so itself');
    settled(say(t, 'What do you know about me?'), /What you told me, and nothing else: ?“My bike is red\.” ?“I am allergic to nuts\.”/);
    asked(t, function (l) { return l.length === 0 || 'the model was asked: ' + JSON.stringify(l); });
    settled(say(t, 'Forget that my bike is red'), /Struck out: “My bike is red\.”/);
    knows(t, ['I am allergic to nuts.']).home();
  });

  T('Local AI’s settings: the web in three places, whose search it is, and the page of what it knows: told, struck out, full, forgotten', function (t) {
    function row() { var r = ST.find('What it knows'); return r ? ST.norm(ST.textIn(r)) : ''; }
    clean(t, 'ask');
    t.launch('computer').tap('Settings')
      .until(function () { return /It shows you the search words, and looks only when you tap/.test(ST.textIn(ST.layer())); }, 'it asks first')
      .ok(function () { return /If it needs the web it asks first, and only the search words go out/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'and what it is says the same')
      .tap('Never').setting('ai.web', function (v) { return v === 'never'; })
      .until(function () { return /It answers from what it knows and what lies on this Kindle/.test(ST.textIn(ST.layer())) && !/Where it searches/.test(ST.textIn(ST.layer())); }, 'never: no search to choose')
      .ok(function () { return /What you ask goes no further than the computer\./.test(ST.textIn(ST.layer())) && !/only the search words/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'and nothing goes out')
      .tap('By itself').setting('ai.web', function (v) { return v === 'auto'; }).see('It looks by itself where it needs to')
      .tap('Where it searches').see('Your own search').type('$#overlay input', 'my search').tap('$#overlay .btn.primary', 'tap Use').see('An address begins with https://')
      .type('$#overlay input', 'https://search.example.org').tap('$#overlay .btn.primary', 'tap Use').setting('ai.search', function (v) { return v === 'https://search.example.org'; }).see('search.example.org')
      .tap('Where it searches').type('$#overlay input', '').tap('$#overlay .btn.primary', 'tap Use').setting('ai.search', function (v) { return v === ''; }).see('DuckDuckGo')
      .step('only my computer', function (done) { KOS.settings.set('ai.only', true, function () { done(); }); }).tap('Ask me first').tap('By itself').wait(300).setting('ai.web', function (v) { return v === 'ask'; })
      .step('no longer', function (done) { KOS.settings.set('ai.only', false, function () { done(); }); })
      .until(function () { return /Nothing yet/.test(row()) || row(); }, 'it knows nothing yet').tap('What it knows').see('It knows nothing about you yet.')
      .type('Tell it something', 'I play the cello').tap('Add').until(function () { return /“I play the cello\.”/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'told')
      .ok(function () { return /You wrote it here · /.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'with where it is from, and when')
      .type('Tell it something', 'I play the cello').tap('Add').until(function () { return /It knows that already/.test(ST.textIn(document.body)); }, 'twice: it knows that')
      .tap(/“I play the cello\.”/).see('Strike it out?').tap('Cancel').tap(/“I play the cello\.”/).tap('Strike out').see('It knows nothing about you yet.');
    knows(t, []);
    // sixty of them: the page is full, and its last row is reached
    t.step('sixty sentences', function (done) {
      var i = 0;
      (function next(err) { if (err) return done(err.message); if (++i > 60) return done(); KOS.post('/api/ai/knows', { tell: 'Thing number ' + i + ' of mine is blue.', from: 'You said it in a chat' }, next); })();
    }).back().until(function () { return /60 things/.test(row()) || row(); }, 'sixty things').tap('What it knows')
      .until(function () { var l = ST.layer().querySelector('.list[data-rows]'); return !!l && l.getAttribute('data-rows') === '60'; }, 'all of them').ok(function () { return !ST.layer().querySelector('.adder'); }, 'and no room for more')
      .api('POST', '/api/ai/knows', { tell: 'One more thing.' }, function (d, st, err) { return st === 409 && /60 things about you at most/.test(err) || st + ' ' + err; })
      .tap(/“Thing number 1 of mine is blue\.”/).tap('Strike out').until(function () { return !!ST.layer().querySelector('.adder'); }, 'one struck out: there is room again')
      .tap('Forget everything').see('All 59 things').tap('$#overlay .btn.primary', 'tap Forget').see('It knows nothing about you yet.');
    knows(t, []);
    t.back().until(function () { return /Nothing yet/.test(row()) || row(); }, 'nothing').tap('switch Remember what I tell it').setting('ai.remember', function (v) { return v === false; });
    t.home();
    settled(say(chat(t), 'I am allergic to nuts.'), /You asked: “I am allergic/).ok(function () { return !/Shall I remember/.test(text()) || text(); }, 'switched off: it doesn’t ask');
    settled(say(t, 'Remember that my bike is red.'), /Remembering is switched off in Local AI’s settings, so nothing was kept\./);
    knows(t, []);
    t.step('on again', function (done) { KOS.settings.set('ai.remember', true, function () { done(); }); }).home();
  });

  T('A recipe, the steps of a task and the head of a table stand there as the page has them, and the computer isn’t asked', function (t) {
    function lists() { var o = []; U.each(last().querySelectorAll('.aic-text ol, .aic-text ul'), function (l) { o.push(l.tagName.toLowerCase() + l.querySelectorAll('li').length); }); return o.join(' '); }
    clean(t, 'auto');
    settled(say(chat(t), 'Look up the recipe for harbour soup'), /Boil them in the water for 20 minutes/, 'a recipe')
      .ok(function () { return lists() === 'ul3 ol3' || lists() + ': ' + text(); }, 'what goes in, and three steps')
      .ok(function () { return /1 1\/2 l water/.test(text()) && /1\/4 tsp salt/.test(text()) && !/grandmother/.test(text()) || text(); }, 'its measures as a cook writes them, and no story')
      .ok(function () { return /This Kindle · the pages’ own words/.test(text()) || text(); }, 'whose words these are');
    settled(say(t, 'Search the web for how to descale a kettle'), /let it stand for an hour/, 'steps').ok(function () { return lists() === 'ol2 ol1' || lists() + ': ' + text(); }, 'each way with its own');
    settled(say(t, 'Who leads the harbour league right now?'), /1 Aurora/, 'a table').ok(function () { return /1 Aurora ?: Played 17, Points 38/.test(text()) && /3 Heron/.test(text()) && !/Curlew/.test(text()) || text(); }, 'its first three rows');
    asked(t, function (l) { return l.length === 0 || JSON.stringify(l).slice(0, 300); });
    t.home();
  });

  T('In the Kids profile it never looks on the web, and nothing is remembered or shown', function (t) {
    clean(t, 'auto');
    t.api('POST', '/api/ai/knows', { tell: 'I live by the river.' }, function (d) { return d && d.told && d.told.length === 1 || JSON.stringify(d); });
    t.step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: ST.sa.KIDS_PIN }, function (er) { done(er ? er.message : null); }); }); })
      .api('POST', '/api/kids/start', { apps: ['clock', 'computer'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'computer'] } }); });
    chat(t).ok(function () { return /Nothing leaves your home/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'nothing leaves the home');
    settled(say(t, FERRY), /You asked: “When does the harbour ferry/).ok(function () { return keys().indexOf('Look it up') < 0 || keys(); }, 'no offer and no key');
    settled(say(t, 'I am allergic to nuts.'), /You asked: “I am allergic/).ok(function () { return !/Shall I remember/.test(text()) || text(); }, 'it doesn’t ask to remember');
    asked(t, function (l) { return l.length === 1 && !/river/.test(l[0].system) || JSON.stringify(l); });
    searched(t, []);
    t.api('GET', '/api/ai/knows', null, function (d, st) { return st === 403 || st; });
    ST.sa.adult(t);
    knows(t, ['I live by the river.']);
    t.api('POST', '/api/ai/knows', { all: true }, function (d) { return d.told.length === 0; }).home();
  });
})();

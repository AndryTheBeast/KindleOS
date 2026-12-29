/* Translate and Ask (ui/js/ask.js, kernel/ask.go) on marked words, and the
 * marks that grow: a word, its sentence, its paragraph, by the button and by a
 * tap on the mark; where sentences end; what is offered for a word and for
 * more; a translation from a dictionary on the Kindle, from Gemini and from
 * Claude (the stand-ins), and from the computer's own AI (its stand-in), round
 * all three, with “Only my computer”; long, stopped, refused; the page Ask with its ready
 * questions and one's own; the answer copied, kept, and gone on with in the
 * assistant's app; nothing sent before it is asked for; nobody set up; the
 * Kids profile. Not checked here: the real Gemini and the real Claude. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.words) return;
  var U = KOS.util, MF = ST.mf, W = ST.words;
  var T = function (name, fn, o) { ST.test('Ask', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var BODY = 'The old lantern stood by the harbour. A light burned in it, and Mr. Silva’s boats ran home before dark.\n\n' +
    '“Who lit it?” she said. “Nobody knows.” It was simply there.';

  function pageEl() { var p = document.querySelectorAll('#view .page'); return p[p.length - 1]; }
  function view() { var m = pageEl().querySelectorAll('.md'), i; for (i = 0; i < m.length; i++) if (m[i].offsetWidth) return m[i].parentNode; return null; }
  function txt(sel, el) { var e = (el || pageEl()).querySelector(sel); return e ? ST.norm(e.textContent) : ''; }
  function inPop(sel) { var p = W.pop(); return p ? txt(sel, p) : ''; }

  // who can be asked: 'gemini', 'claude', both or neither; no dictionary; a language, or none yet.
  // pc: how the computer's own AI is (kernel/selftest_ai.go); it is there with 'on', beside Claude
  function ways(t, g, c, lang, pc) {
    U.each(['en', 'it', 'el', 'big'], function (id) { t.kernel('dict-pack', { id: id, on: false }, function (r) { return r.state === 'pass' || r.detail; }); });
    t.kernel('pc-ai', { how: pc || 'none' }, function (r) { return r.state === 'pass' || r.detail; });
    if (g) t.api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (d) { return d && d.set === true; });
    else t.api('DELETE', '/api/secrets/gemini', null, function () { return true; });
    if (c) t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    else t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    return t.api('POST', '/api/settings', { ask: { lang: lang || '', way: '' }, ai: { only: false } }, function () { return true; })
      ['do']('the shell knows it', function () { KOS.settings.apply({ ask: { lang: lang || '', way: '' }, ai: { only: false } }); KOS.ask.look(); })
      .until(function () { return KOS.ask.ways().length === (g ? 1 : 0) + (c ? 1 : 0) + (c && pc === 'on' ? 1 : 0) || KOS.ask.ways().length + ' can be asked'; }, 'who can be asked');
  }
  function only(t, on) {
    return t.api('POST', '/api/settings', { ai: { only: on } }, function () { return true; })
      ['do']('the shell knows it', function () { KOS.settings.apply({ ai: { only: on } }); KOS.ask.look(); });
  }
  function note(t, body) {
    var now = Date.now();
    MF.kvPut(t, 'notes', 'items', [{ id: 'st-a', title: 'The harbour', body: body || BODY, pinned: false, tags: [], created: now, updated: now }]);
    return t.launch('notes', { id: 'st-a', only: true }).until(function () { return !!view() && view().offsetHeight > 0; }, 'the note, to read');
  }
  function asked(t, kind, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === kind; });
      return check(l[l.length - 1], l.length);
    });
  }
  function tapMark(t) {
    return t.step('tap the mark', function (done) {
      var m = document.querySelector('#overlay .wd-m'), b = m && m.getBoundingClientRect();
      if (!b) return done('nothing is marked');
      W.mouse(m, 'mousedown', b.left + 4, b.top + 6); W.mouse(m, 'mouseup', b.left + 4, b.top + 6); W.mouse(m, 'click', b.left + 4, b.top + 6);
      setTimeout(done, 350);
    });
  }
  function more() { return inPop('.wd-more'); }

  T('Where a sentence ends', function (t) {
    t.ok(function () {
      var bad = [];
      function all(s) { var out = [], i = 0, r; while (i < s.length) { if (/\s/.test(s.charAt(i))) { i++; continue; } r = window.KOSWords.sentenceAt(s, i); out.push(s.slice(r.a, r.b)); if (r.b <= i) break; i = r.b; } return out.join('|'); }
      U.each([
        '“Come in!” he said.|“Sit.|Eat.”|He sat down.', 'Mr. Smith met Dr. J. R. R. Tolkien at 5 p.m.|He was late (again!).|Why?!|Nobody knows…',
        'It cost 3.14 euros, i.e. nothing.|See fig. 3 and no. 5.|He said no.|Then he left.', 'Lisbon is old.[3]|It lies on the Tagus.12|The U.S. Navy came... and went.',
        '¿Quién es?|¡Nadie!|O Sr. Silva não veio.', '«Да».|Он ушёл.|Т. Манн писал.', 'Introduction', '...'
      ], function (s) { if (all(s.replace(/\|/g, ' ')) !== s) bad.push(all(s.replace(/\|/g, ' '))); });
      if (all('今日は天気がいい。明日も？「はい。」彼は言った。') !== '今日は天気がいい。|明日も？|「はい。」|彼は言った。') bad.push('Japanese');
      return !bad.length || bad.join('  //  ');
    }, 'titles, initials, numbers, quotes, notes, other scripts');
  });

  T('A word, its sentence, its paragraph, the word again', function (t) {
    ways(t, false, false);
    note(t);
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').ok(function () { return more() === 'Sentence' || more(); }, 'the button for the sentence')
      .ok(function () { return W.actions() === 'Dictionary|Wikipedia|Translate|Find here|Copy|Add note|Add card' || W.actions(); }, 'a word: no Ask while nobody can be asked')
      .tap('Sentence');
    W.shows(t, '“A light burned in it, and Mr. Silva’s boats ran home before dark.”')
      .ok(function () { return more() === 'Paragraph' || more(); }, 'the paragraph next')
      .ok(function () { return W.actions() === 'Translate|Wikipedia|Find here|Copy|Add note|Add card' || W.actions(); }, 'more than a word: Translate first, no Dictionary');
    tapMark(t).until(function () { return W.head().indexOf('“The old lantern stood') === 0 || W.head(); }, 'a tap on the mark: the paragraph')
      .ok(function () { return more() === 'Word' && W.markBox().length >= 2 || more(); }, 'every line marked, the word next')
      .tap('Copy').ok(function () { return KOS.clip.text === BODY.split('\n')[0] || KOS.clip.text; }, 'the whole paragraph copied');
    W.hold(t, view, 'burned');
    W.shows(t, 'burned');
    tapMark(tapMark(tapMark(t)));
    W.shows(t, 'burned').ok(function () { return more() === 'Sentence' && W.markBox().length === 1; }, 'round to the word');
    t.back();
    // a mark drawn over two paragraphs grows at both ends; quotes stay with their sentence
    W.hold(t, view, 'home', { to: 'Who' });
    t.until(function () { return /^home before dark\. “Who$/.test(W.head()) || W.head(); }, 'over two paragraphs').tap('Sentence')
      .until(function () { return KOS.ask && /^“A light burned/.test(W.head()) || W.head(); }, 'from the first one’s sentence').tap('Copy')
      .ok(function () { return /^A light .*dark\.\n“Who lit it\?” she said\.$/.test(KOS.clip.text) || JSON.stringify(KOS.clip.text); }, 'to the end of the other’s');
    W.hold(t, view, 'Nobody');
    W.shows(t, 'Nobody').tap('Sentence').tap('Copy').ok(function () { return KOS.clip.text === '“Nobody knows.”' || KOS.clip.text; }, 'a sentence in quotes');
    // in a text field: a line is a paragraph
    t.tap('Write').until(function () { return !!pageEl().querySelector('textarea'); }, 'the note, to write in');
    t['do']('two lines in it', function () { var a = pageEl().querySelector('textarea'); a.value = 'One is short. Two is not.\nThree.'; });
    t.step('hold its first word', function (done) {
      var el = pageEl().querySelector('textarea'), r = el.getBoundingClientRect(), pad = parseFloat(window.getComputedStyle(el).paddingLeft) || 0, x = r.left + pad + 8, y = r.top + (parseFloat(window.getComputedStyle(el).paddingTop) || 0) + 12;
      W.mouse(el, 'mousedown', x, y);
      setTimeout(function () { W.mouse(el, 'mouseup', x, y); W.mouse(el, 'click', x, y); setTimeout(done, 800); }, 650);
    });
    W.shows(t, 'One').tap('Sentence');
    W.shows(t, 'One is short.').tap('Paragraph').until(function () { return W.head() === '“One is short. Two is not.”' || W.head(); }, 'its line').back();
    ST.words.closed(t);
    t['do']('nothing copied', function () { KOS.clip.text = ''; });
  });

  T('Translate: the language asked once, Gemini, the other one, copied, noted, carded', function (t) {
    ways(t, true, true);
    note(t);
    var n = 0;
    MF.kvPut(t, 'cards', 'decks', []);
    asked(t, 'geminiChat', function (e, l) { n = l; return true; });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').ok(function () { return W.actions() === 'Dictionary|Wikipedia|Translate|Ask|Find here|Copy|Add note|Add card' || W.actions(); }, 'a word, with somebody to ask')
      .tap('Sentence').until(function () { return W.actions().indexOf('Translate|Ask|') === 0 || W.actions(); }, 'more than a word: Translate and Ask first')
      .tap('Translate').see('Translate into').see('Deutsch');
    asked(t, 'geminiChat', function (e, l) { return l === n || 'words were sent before a language was chosen'; });
    t.ok(function () {
      var s = document.querySelector('#overlay > div:last-child .sheet'), b = s.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.bottom - 60);
      return s.contains(e) || 'the panel lies over the list';
    }, 'the list lies over the panel')
      .tap('Português (Portugal)')
      .until(function () { return inPop('.wd-tr') === 'Uma luz sobre a água.' || inPop('.wd-who') + ' ' + inPop('.wd-tr'); }, 'the translation, in the panel', 20000)
      .ok(function () { return inPop('.wd-who') === 'Português (Portugal) · Gemini' || inPop('.wd-who'); }, 'into what, by whom')
      .ok(function () { return W.actions() === 'Copy|Add note|Add card|Claude|Language' || W.actions(); }, 'what can be done with it');
    asked(t, 'geminiChat', function (e, l) {
      var b = JSON.stringify(e.body);
      return l === n + 1 && b.indexOf('A light burned in it') > 0 && b.indexOf('The old lantern') < 0 && b.indexOf('The harbour') < 0 || l + ': ' + b;
    });
    t.setting('ask.lang', function (v) { return v === 'pt' || v; });
    t.tap('Copy').ok(function () { return KOS.clip.text === 'Uma luz sobre a água.' || KOS.clip.text; }, 'copied');
    W.closed(t);
    // the other one; a note and a card of it
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Sentence').tap('Translate').until(function () { return inPop('.wd-tr') !== ''; }, 'at once now: the language is known', 20000)
      .tap('Claude').until(function () { return inPop('.wd-who') === 'Português (Portugal) · Claude' && inPop('.wd-tr') === 'Uma luz sobre a água.' || inPop('.wd-who'); }, 'from Claude', 20000)
      .tap('Add note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v && v.length === 2 && /^“A light burned.*”\nUma luz sobre a água\.\n\n— The harbour$/.test(v[0].body) || JSON.stringify(v && v[0].body); });
    asked(t, 'bridgeAsk', function (e) { return !!e && e.text.indexOf('A light burned in it') > 0 && e.system.indexOf('Portugal') > 0 || JSON.stringify(e); });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return inPop('.wd-tr') !== ''; }, 'a word', 20000)
      .tap('Language').see('Translate into').tap('Deutsch').until(function () { return inPop('.wd-tr') === 'Ein Licht über dem Wasser.' || inPop('.wd-tr'); }, 'in another language', 20000)
      .tap('Add card').toast('Card added to Words')
      .kv('cards', 'decks', function (v) { var c = v && v[0] && v[0].cards[0]; return c && c.front === 'burned' && c.back === 'Ein Licht über dem Wasser.' || JSON.stringify(v); });
    MF.kvPut(t, 'cards', 'decks', []);
    MF.kvDel(t, 'cards', 'wordDeck');
    t['do']('nothing copied', function () { KOS.clip.text = ''; });
  });

  T('Translate: without anybody, a dictionary’s word, stopped, refused, long', function (t) {
    ways(t, false, false, 'en');
    note(t, BODY + '\n\nΤο σπίτι.');
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate')
      .until(function () { return /^Your own computer translates.*free key/.test(inPop('.wd-who')) && W.actions() === 'Your computer|Gemini' || inPop('.wd-who') + ' ' + W.actions(); }, 'what it needs, and the ways there').tap('Gemini')
      .until(function () { return /^Gemini/.test(MF.title()) || MF.title(); }, 'the Gemini app').back().until(function () { return !!view(); }, 'the note again');
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return W.actions() === 'Your computer|Gemini' || W.actions(); }, 'again').tap('Your computer')
      .see('Pairing code', 9000).ok(function () { return /kosbridge, a small program there, translates/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()).slice(0, 200); }, 'what it is for').tap('Back').until(function () { return !!view(); }, 'and the note again');
    // a dictionary that explains the word in the language asked for needs nobody
    t.kernel('dict-pack', { id: 'el', on: true }, function (r) { return r.state === 'pass' || r.detail; });
    W.hold(t, view, 'σπίτι');
    W.shows(t, 'σπίτι').tap('Translate').until(function () { return / · on this Kindle$/.test(inPop('.wd-who')) && /house/i.test(inPop('.wd-tr')) || inPop('.wd-who') + ' ' + inPop('.wd-tr'); }, 'from the dictionary').back();
    t.kernel('dict-pack', { id: 'el', on: false }, function (r) { return r.state === 'pass' || r.detail; });
    // stopped, then refused, then a long one
    ways(t, false, true, 'pt');
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return /^Claude is translating into Português \(Portugal\)\. These words went to your computer/.test(inPop('.wd-who')) || inPop('.wd-who'); }, 'who has the words')
      .tap('Stop').until(function () { return W.actions().indexOf('Dictionary') === 0; }, 'the panel as it was').back();
    ST.kit.fake(t, '/api/ai/jobs/', null, { text: '', length: 0, done: true, error: 'your computer doesn’t answer' });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return inPop('.wd-who') === 'Your computer doesn’t answer' && W.actions() === 'Try again|Language' || inPop('.wd-who') + W.actions(); }, 'said, with another try', 15000);
    ST.kit.unfake(t);
    ST.kit.fake(t, '/api/ai/jobs/', null, { text: new Array(80).join('Uma luz sobre a água. '), length: 2000, done: true });
    t.tap('Try again').until(function () { return inPop('.wd-tr').length > 1000; }, 'a long translation', 15000)
      .ok(function () {
        var e = W.pop().querySelector('.wd-tr'), p = W.pop().getBoundingClientRect(), o = document.getElementById('os').getBoundingClientRect();
        return e.scrollHeight > e.clientHeight + 100 && p.height < 0.8 * o.height && p.top >= o.top - 1 && p.bottom <= o.bottom + 1 || 'the panel is ' + Math.round(p.height) + ' high';
      }, 'it scrolls in the panel, which stays on the screen').back();
    ST.kit.unfake(t);
    W.closed(t);
  });

  T('Ask: a ready question, one’s own; kept; gone on with in Gemini and in Claude', function (t) {
    ways(t, true, true, 'pt');
    note(t);
    MF.kvPut(t, 'gemini', 'convos', []);
    var n = 0;
    asked(t, 'geminiChat', function (e, l) { n = l; return true; });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Sentence').tap('Ask').until(function () { return MF.title() === 'Ask' || MF.title(); }, 'the page')
      .ok(function () { return /^“A light burned.*dark\.”$/.test(txt('.aq-t')) && txt('.aq-f') === 'The harbour' || txt('.aq-w'); }, 'the words, and where they are from')
      .ok(function () { return /these words and where they are from to Google \(Gemini\)\. Nothing else\.$/.test(txt('.aq-to')) || txt('.aq-to'); }, 'who gets what')
      .tap('$.a-plus button').toast('Write a question first');
    asked(t, 'geminiChat', function (e, l) { return l === n || 'something was sent before it was asked'; });
    t.tap('Explain simply').until(function () { return /^It is a lamp that is carried by hand/.test(txt('.aq-a .md')) && !!pageEl().querySelector('.aq-a .md b, .aq-a .md strong') || txt('.aq-a'); }, 'the answer', 20000)
      .until(function () { return /Go on in Gemini/.test(txt('.aq-do')) || txt('.aq-do'); }, 'what can be done with it');
    asked(t, 'geminiChat', function (e, l) {
      var b = JSON.stringify(e.body);
      return l === n + 1 && b.indexOf('The question: Explain simply') > 0 && b.indexOf('The words are from: The harbour') > 0 && b.indexOf('The old lantern') < 0 || l + ': ' + b;
    });
    t.tap('Copy').ok(function () { return /^It is a \*\*lamp\*\*/.test(KOS.clip.text) || KOS.clip.text; }, 'copied')
      .tap('Keep as a note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v && v.length === 2 && /^“A light burned.*”\nExplain simply\nIt is a \*\*lamp\*\*[\s\S]*\n\n— The harbour$/.test(v[0].body) || JSON.stringify(v && v[0].body); })
      .tap('Go on in Gemini').until(function () { return MF.title().indexOf('Explain simply') === 0 || MF.title(); }, 'the chat', 15000)
      .ok(function () { var m = pageEl().querySelectorAll('.msg'); return m.length === 2 && /Explain simply/.test(m[0].textContent) && /lamp/.test(m[1].textContent) || m.length + ' messages'; }, 'with the question and the answer')
      .kv('gemini', 'convos', function (v) { return v && v.length === 1 && v[0].title === 'Explain simply' || JSON.stringify(v); })
      .back().back().until(function () { return MF.title() === 'Ask' && /lamp/.test(txt('.aq-a')) || MF.title(); }, 'and back, with the answer still there');
    // one's own, to Claude
    t.tap('Claude').ok(function () { return / to Claude on your computer/.test(txt('.aq-to')) || txt('.aq-to'); }, 'who gets it now')
      .type('Your question', 'Who lit it?').tap('$.a-plus button')
      .until(function () { return txt('.aq-q') === 'Who lit it?' && /Go on in Claude/.test(txt('.aq-do')) || txt('.aq-a'); }, 'Claude’s answer', 20000);
    asked(t, 'bridgeAsk', function (e) { return !!e && /The question: Who lit it\?$/.test(e.text) || JSON.stringify(e); });
    t.setting('ask.way', function (v) { return v === 'claude' || v; })
      .tap('Go on in Claude').until(function () { var a = pageEl().querySelector('.composer textarea'); return !!a && a.offsetWidth > 0 && /^“A light[\s\S]*I asked: Who lit it\?\nYou said: It is a/.test(a.value) || MF.title(); }, 'Claude, with the words written and not sent', 20000)
      .back().until(function () { return MF.title() === 'Ask'; }, 'back');
    MF.kvPut(t, 'gemini', 'convos', []);
    t['do']('nothing copied', function () { KOS.clip.text = ''; });
  });

  T('Ask: refused, stopped, a long text, nobody, nothing', function (t) {
    ways(t, false, true, 'pt');
    t.launch('ask', { text: 'light', from: '' }).ok(function () { return !pageEl().querySelector('.seg') && !pageEl().querySelector('.aq-f'); }, 'one to ask: no choice; no place: none said')
      .type('Your question', 'Why does it says no').tap('$.a-plus button')
      .until(function () { return /Please run \/login/.test(txt('.aq-err')) && /Try again/.test(txt('.aq-do')) || txt('.aq-a'); }, 'the refusal as it is', 20000)
      .tap('What does this mean?').until(function () { return /^What does this mean\?Asking Claude/.test(txt('.aq-a')) || txt('.aq-a'); }, 'asking').tap('Stop')
      .until(function () { return /Stopped\./.test(txt('.aq-a')) || txt('.aq-a'); }, 'stopped');
    asked(t, 'askStop', function (e, l) { return l > 0 || 'the computer goes on'; });
    var long = new Array(60).join('Nobody knew who lit the lantern. ');
    t.launch('ask', { text: long, from: 'A long book' }).ok(function () { var e = pageEl().querySelector('.aq-t'); return e.scrollHeight > e.clientHeight + 50 || 'all of it is there'; }, 'its first lines')
      .tap('$.aq-w').ok(function () { var e = pageEl().querySelector('.aq-t'); return e.scrollHeight <= e.clientHeight + 4 || 'still cut'; }, 'all of it with a tap')
      .api('POST', '/api/ask', { way: 'claude', kind: 'ask', text: new Array(9000).join('a'), question: 'x' }, function (d, st) { return st === 400 && /8000/.test(d.error) || JSON.stringify(d); });
    ways(t, false, false, 'pt');
    t.launch('ask', { text: 'light' }).see('Nobody to ask yet').tap('Use Gemini').until(function () { return /^Gemini/.test(MF.title()) || MF.title(); }, 'the Gemini app').launch('settings', { section: 'ai', only: true }).see('Translate and Ask').see('Português (Portugal)')
      .tap('Translate into').see('Italiano').tap('Italiano').see('Italiano').setting('ask.lang', function (v) { return v === 'it' || v; });
    t.launch('ask', {}).see('Nothing to ask about');
  });

  // (the owner's point 8: what was asked for goes on by itself once the computer is there)
  T('Nobody set up: connected right there, the marked words are translated and the question can be put; a computer without its AI and without Claude leads on', function (t) {
    function connect() {
      return t.until(function () { return /selftest-pc/.test(ST.textIn(ST.layer())) || 'no computer in the list'; }, 'the computer is found on the Wi‑Fi', 15000)
        .type('123456', '111111').tap('Connect').see('Wrong or expired pairing code', 12000).tap('OK').noOverlay()
        .type('123456', '246810').tap('Connect').toast('Connected to your computer');
    }
    ways(t, false, false, 'pt', 'on');
    t.kernel('computers', { n: 1 }, function (r) { return r.state === 'pass' || r.detail; });
    note(t);
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return W.actions() === 'Your computer|Gemini' || W.actions(); }, 'nobody yet', 9000).tap('Your computer');
    connect();
    t.until(function () { return inPop('.wd-who') === 'Português (Portugal) · Local AI' && inPop('.wd-tr') !== '' || inPop('.wd-who') + ' / ' + ST.textIn(ST.layer()).slice(0, 120); }, 'the same words, translated, over the note', 25000).back();
    ways(t, false, false, 'pt', 'on');
    t.launch('ask', { text: 'light', from: 'A book' }).see('Nobody to ask yet').tap('Use my computer');
    connect();
    t.see('Who is this?', 9000).ok(function () { return /light/.test(txt('.aq-t')) || txt('.aq-t'); }, 'the page Ask, with the words to ask about');
    ways(t, false, false, 'pt');
  }, { timeout: 180000 });

  T('Local AI translates and answers: who gets the words, round all three, Stop, kept, gone on with in its chat', function (t) {
    var n = { g: 0, c: 0, pc: 0 };
    ways(t, true, true, 'pt', 'on');
    note(t);
    MF.kvPut(t, 'computer', 'convos', []);
    asked(t, 'geminiChat', function (e, l) { n.g = l; return true; });
    asked(t, 'bridgeAsk', function (e, l) { n.c = l; return true; });
    asked(t, 'aiAsk', function (e, l) { n.pc = l; return true; });
    t.ok(function () { var w = KOS.ask.ways(); return w[0].id === 'computer' && w[0].to === 'your computer, and no further' || JSON.stringify(w); }, 'the computer is asked first, and says where the words stay');
    // Translate
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Sentence').tap('Translate')
      .until(function () { return inPop('.wd-tr') === 'Uma luz sobre a água.' || inPop('.wd-who') + ' ' + inPop('.wd-tr'); }, 'the translation, in the panel', 20000)
      .ok(function () { return inPop('.wd-who') === 'Português (Portugal) · Local AI' || inPop('.wd-who'); }, 'into what, by whom')
      .ok(function () { return W.actions() === 'Copy|Add note|Add card|Gemini|Language' || W.actions(); }, 'what can be done with it, and the next one to ask');
    asked(t, 'aiAsk', function (e, l) { return l === n.pc + 1 && e.text.indexOf('A light burned in it') > 0 && e.text.indexOf('The old lantern') < 0 && e.system.indexOf('Portugal') > 0 || l + ': ' + JSON.stringify(e); });
    asked(t, 'geminiChat', function (e, l) { return l === n.g || 'the words went to Gemini too'; });
    asked(t, 'bridgeAsk', function (e, l) { return l === n.c || 'the words went to Claude too'; });
    // round all three, and back to the computer
    t.tap('Gemini').until(function () { return inPop('.wd-who') === 'Português (Portugal) · Gemini' && W.actions() === 'Copy|Add note|Add card|Claude|Language' || inPop('.wd-who') + ' ' + W.actions(); }, 'then Gemini, with Claude next', 20000)
      .tap('Claude').until(function () { return inPop('.wd-who') === 'Português (Portugal) · Claude' && W.actions() === 'Copy|Add note|Add card|Local AI|Language' || inPop('.wd-who') + ' ' + W.actions(); }, 'then Claude, with the computer next', 20000)
      .tap('Local AI').until(function () { return inPop('.wd-who') === 'Português (Portugal) · Local AI' || inPop('.wd-who'); }, 'and the computer again', 20000).back();
    W.closed(t);
    // who has the words while it works; Stop reaches the computer
    t.kernel('pc-ai', { how: 'slow' }, function (r) { return r.state === 'pass' || r.detail; });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return inPop('.wd-who') === 'Local AI is translating into Português (Portugal). These words went to your computer, and no further.' || inPop('.wd-who'); }, 'who has the words')
      .wait(1200).tap('Stop').until(function () { return W.actions().indexOf('Dictionary') === 0; }, 'the panel as it was').back();
    W.closed(t);
    t.step('the computer was told to stop', function (done) {
      var end = Date.now() + 8000;
      (function look() {
        ST.ask('kernel', { id: 'fixtures-log', args: {} }, function (r) {
          if (((r && r.data) || []).filter(function (x) { return x.kind === 'aiStop'; }).length) return done();
          if (Date.now() > end) return done('no stop reached the computer');
          setTimeout(look, 300);
        });
      })();
    });
    // it is switched off on the computer in the middle of things: said in its words, with the next one beside it
    t.kernel('pc-ai', { how: 'off' }, function (r) { return r.state === 'pass' || r.detail; });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate').until(function () { return inPop('.wd-who') === 'The local AI is switched off in kosbridge on the computer.' && W.actions() === 'Try again|Gemini|Language' || inPop('.wd-who') + ' ' + W.actions(); }, 'said, with another try and the next one', 20000).back();
    W.closed(t);
    t.kernel('pc-ai', { how: 'on' }, function (r) { return r.state === 'pass' || r.detail; });
    t['do']('the shell looks again', function () { KOS.ask.look(); }).until(function () { return KOS.ask.ways().length === 3; }, 'three again', 12000);
    // Ask
    asked(t, 'aiAsk', function (e, l) { n.pc = l; return true; });
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Sentence').tap('Ask').until(function () { return MF.title() === 'Ask' || MF.title(); }, 'the page')
      .ok(function () { var b = pageEl().querySelectorAll('.seg > button'), out = []; U.each(b, function (x) { out.push(ST.norm(x.textContent)); }); return out.join('|') === 'Local AI|Gemini|Claude' || out.join('|'); }, 'three to choose from')
      .ok(function () { return /these words and where they are from to your computer, and no further\. Nothing else\.$/.test(txt('.aq-to')) || txt('.aq-to'); }, 'who gets what')
      .tap('Explain simply')
      .until(function () { return /^It is a lamp that is carried by hand/.test(txt('.aq-a .md')) || txt('.aq-a'); }, 'the answer', 20000)
      .until(function () { return /Go on in a chat/.test(txt('.aq-do')) || txt('.aq-do'); }, 'what can be done with it');
    asked(t, 'aiAsk', function (e, l) { return l === n.pc + 1 && /The question: Explain simply/.test(e.text) && e.text.indexOf('The words are from: The harbour') > 0 && e.text.indexOf('The old lantern') < 0 || l + ': ' + JSON.stringify(e); });
    asked(t, 'geminiChat', function (e, l) { return l === n.g + 1 || 'the question went to Gemini too'; });
    t.tap('Keep as a note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return v && v.length === 2 && /^“A light burned.*”\nExplain simply\nIt is a \*\*lamp\*\*/.test(v[0].body) || JSON.stringify(v && v[0].body); })
      .tap('Go on in a chat').until(function () { return MF.title().indexOf('Explain simply') === 0 || MF.title(); }, 'its chat', 15000)
      .ok(function () { var m = pageEl().querySelectorAll('.msg'); return m.length === 2 && /Explain simply/.test(m[0].textContent) && /lamp/.test(m[1].textContent) || m.length + ' messages'; }, 'with the question and the answer')
      .ok(function () { return KOS.shell.current === 'computer' || KOS.shell.current; }, 'in the computer’s own app')
      .kv('computer', 'convos', function (v) { return v && v.length === 1 && v[0].title === 'Explain simply' || JSON.stringify(v); })
      .back().back().until(function () { return MF.title() === 'Ask' && /lamp/.test(txt('.aq-a')) || MF.title(); }, 'and back, with the answer still there');
    // asking while it thinks: Stop
    t.kernel('pc-ai', { how: 'slow' }, function (r) { return r.state === 'pass' || r.detail; });
    t.tap('What does this mean?').until(function () { return /^What does this mean\?Asking your computer…/.test(txt('.aq-a')) || txt('.aq-a'); }, 'asking, said in plain words').wait(1000).tap('Stop')
      .until(function () { return /Stopped\./.test(txt('.aq-a')) || txt('.aq-a'); }, 'stopped');
    MF.kvPut(t, 'computer', 'convos', []);
    ways(t, false, false);
  }, { timeout: 240000 });

  T('Only my computer: Translate and Ask go to the computer alone; without its AI, to nobody', function (t) {
    var n = { g: 0, c: 0 };
    ways(t, true, true, 'pt', 'on');
    only(t, true);
    t.until(function () { var w = KOS.ask.ways(); return w.length === 1 && w[0].id === 'computer' || JSON.stringify(w); }, 'only the computer can be asked', 12000);
    asked(t, 'geminiChat', function (e, l) { n.g = l; return true; });
    asked(t, 'bridgeAsk', function (e, l) { n.c = l; return true; });
    note(t);
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').tap('Translate')
      .until(function () { return inPop('.wd-who') === 'Português (Portugal) · Local AI' && inPop('.wd-tr') !== '' || inPop('.wd-who'); }, 'translated there', 20000)
      .ok(function () { return W.actions() === 'Copy|Add note|Add card|Language' || W.actions(); }, 'no other one beside the answer').back();
    W.closed(t);
    t.launch('ask', { text: 'light', from: '' }).ok(function () { return !pageEl().querySelector('.seg'); }, 'the page Ask: no choice')
      .tap('Explain simply').until(function () { return /lamp/.test(txt('.aq-a .md')) || txt('.aq-a'); }, 'answered there', 20000)
      // the kernel refuses the two clouds, whoever asks
      .api('POST', '/api/ask', { way: 'gemini', kind: 'translate', text: 'light', lang: 'pt' }, function (d, st, err) { return !!err && /Only my computer|can’t be asked|not set up/i.test(err.message) || 'Gemini was asked: ' + JSON.stringify(d); })
      .api('POST', '/api/ask', { way: 'claude', kind: 'translate', text: 'light', lang: 'pt' }, function (d, st, err) { return !!err || 'Claude was asked: ' + JSON.stringify(d); });
    asked(t, 'geminiChat', function (e, l) { return l === n.g || 'something went to Gemini'; });
    asked(t, 'bridgeAsk', function (e, l) { return l === n.c || 'something went to Claude'; });
    // the computer's AI is not set up: nobody, though a key and Claude are there
    t.kernel('pc-ai', { how: 'none' }, function (r) { return r.state === 'pass' || r.detail; });
    t['do']('the shell looks again', function () { KOS.ask.look(); }).until(function () { return KOS.ask.ways().length === 0 || KOS.ask.ways().length + ' can be asked'; }, 'nobody can be asked', 12000);
    note(t);
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').ok(function () { return W.actions() === 'Dictionary|Wikipedia|Translate|Find here|Copy|Add note|Add card' || W.actions(); }, 'no Ask while nobody can be asked').back();
    W.closed(t);
    only(t, false);
    t.until(function () { return KOS.ask.ways().length === 2 || KOS.ask.ways().length + ' can be asked'; }, 'off again: Gemini and Claude are back', 12000);
    ways(t, false, false);
  }, { timeout: 180000 });

  T('Kids: neither Translate nor Ask, in the shell and in the kernel', function (t) {
    ways(t, true, false, 'pt');
    note(t);
    t['do']('Kids, with Notes', function () { KOS.settings.apply({ kids: { on: true, apps: ['notes'] } }); });
    note(t);
    W.hold(t, view, 'burned');
    W.shows(t, 'burned').ok(function () { return W.actions() === 'Find here|Copy|Add note' || W.actions(); }, 'neither').tap('Sentence')
      .until(function () { return W.actions() === 'Find here|Copy|Add note' || W.actions(); }, 'nor for a sentence').back();
    t['do']('Kids off', function () { KOS.settings.apply({ kids: { on: false, apps: [] } }); });
    ways(t, false, false);
  });
})();

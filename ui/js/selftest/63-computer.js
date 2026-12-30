/* Local AI (“Your computer” until 28 Dec 2026; computer.js, aichat.js, kernel/aidoor.go): the chat with the
 * small AI that runs on the owner's own computer, against the stand-in
 * kosbridge's local AI (kernel/selftest_ai.go; the tool "pc-ai" says how it
 * behaves). No computer yet, a computer without a model, a question and its
 * answer in whole sentences, what the computer was asked, its turn, the model
 * starting, Stop, every way it goes wrong, an answer of 200 KB, the Kindle's
 * own tools (a read at once, a change after its dialog, declined, a task found
 * by its words), the tools switched off, its settings, a sum worked out here,
 * a chat left while it answers. Not checked here: a real model (its figures
 * are in docs/DEVICE-REPORT.md).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var T = function (name, fn, o) { ST.test('Local AI', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var S = { t0: 0 };
  ST.alike('computer', /^(Tell me of lamps|What is in my calendar\?|Add milk to my to-do for tomorrow|An older chat)$/, 'a chat');

  function db() { return KOS.kv('computer'); }
  function sendBtn() { return document.querySelector('#view .composer .c-send button'); }
  function running() { var b = sendBtn(); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function bubbles(cls) { return document.querySelectorAll('#view .chat .msg' + (cls ? '.' + cls : '')); }
  function lastAi() { var l = bubbles('ai'); return l[l.length - 1] || null; }
  function lastText() { var m = lastAi(); return m ? ST.textIn(m.querySelector('.m-body')) : ''; }
  function think() { var m = lastAi(), e = m && m.querySelector('.aic-think'); return e ? ST.norm(e.textContent) : ''; }
  function under() { var m = lastAi(), e = m && m.lastChild; while (e && e.className !== 'aic-usage') e = e.previousSibling; return e ? ST.norm(e.textContent) : ''; } // (the keys to ask it another way stand below it)
  function tomorrow(n) { return U.ymd(new Date(KOS.time.now().getTime() + (n || 1) * 86400000)); }
  var $msg = 'Ask your computer…';

  function pc(t, how) { return t.kernel('pc-ai', { how: how }, function (r) { return r.state === 'pass' || r.detail; }); }
  // paired with the stand-in computer, its AI as asked for, no chats, default preferences
  function clean(t, how) {
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    // (fresh: a question that an earlier test left with the stand-in ends there, so none is before this test's)
    t.kernel('pc-ai', { how: how || 'on', fresh: true }, function (r) { return r.state === 'pass' || r.detail; });
    return t.step('no chats, default preferences', function (done) {
      var d = db(), left = 2;
      function one() { if (--left === 0) done(); }
      d.get('convos', function (e, list) {
        U.each(list instanceof Array ? list : [], function (c) { d.del('c-' + c.id); });
        d.del('convos', one);
      }, []);
      d.del('prefs', one);
    });
  }
  function say(t, text) {
    return t['do']('remember the time', function () { S.t0 = Date.now() - 20; }).type($msg, text).tap('Send');
  }
  function answered(t, re, ms) {
    return t.step('the answer ' + re, function (done) {
      var end = Date.now() + (ms || 20000);
      (function poll() {
        var m = lastAi(), txt = lastText();
        if (!running() && m && !m.querySelector('.aic-think') && re.test(txt)) return done();
        if (Date.now() > end) return done('the answer ' + re + ' (last: ' + JSON.stringify(txt.slice(0, 300)) + ')');
        setTimeout(poll, 100);
      })();
    });
  }
  // what the stand-in computer was asked since the last message: check(list of {system, text, turns, shape, max})
  function asked(t, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === 'aiAsk' && e.at >= S.t0; });
      return check(l);
    });
  }
  // the computer hears of a stop a moment after the tap: n of them since the last message
  function stops(t, n) {
    return t.step('the computer was told to stop', function (done) {
      var end = Date.now() + 8000;
      (function look() {
        ST.ask('kernel', { id: 'fixtures-log', args: {} }, function (r) {
          var got = ((r && r.data) || []).filter(function (x) { return x.kind === 'aiStop' && x.at >= S.t0; }).length;
          if (got === n) return done();
          if (Date.now() > end) return done(got + ' stops reached the computer, not ' + n);
          setTimeout(look, 300);
        });
      })();
    });
  }
  function open(t) {
    return t.launch('computer').tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat');
  }

  // ------------------------------------------------------------ getting there

  T('No computer yet: the page itself connects one, and then a computer without a model', function (t) {
    clean(t, 'none');
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    t.launch('computer')
      .until(function () { return /The AI runs on your computer/.test(ST.textIn(ST.layer())); }, 'the lines that connect one, in its own words, where the chats will be', 8000)
      .ok(function () { return /no account, no key\. What you ask goes no further than the computer\. If it needs the web it asks first, and only the search words go out\./.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'what it is')
      .ok(function () { return !/Claude Code|Connect Claude/.test(ST.textIn(ST.layer())) || 'it speaks of Claude'; }, 'nothing of Claude on it')
      .until(function () { return /selftest-pc/.test(ST.textIn(ST.layer())) || 'no computer in the list'; }, 'the computer is found on the Wi‑Fi', 15000)
      .type('123456', '246810')
      .tap('Connect')
      .toast('Connected to your computer')
      // a computer, and kosbridge was never asked to set up its AI
      .until(function () { return /Set up the local AI/.test(ST.textIn(ST.layer())); }, 'back in the list: its AI is not set up')
      .ok(function () { return /The local AI isn’t set up yet: open kosbridge on the computer\. There, “Local AI” fetches a model once/.test(ST.textIn(ST.layer()).replace(/'/g, '’')) || ST.textIn(ST.layer()); }, 'what is missing, in kosbridge’s own words')
      .tap('Look again').toast('Not yet');
    // asked anyway: the answer is that it isn't set up
    t.tap('New chat');
    say(t, 'Tell me of lamps');
    t.until(function () { var e = lastAi() && lastAi().querySelector('.aic-err'); return !!e && /isn’t set up yet|isn't set up yet/.test(e.textContent) || lastText(); }, 'asked anyway: it says why not')
      .back();
    pc(t, 'on');
    t.tap('Look again').toast('Local AI is ready')
      .until(function () { return !/Set up the local AI/.test(ST.textIn(ST.layer())); }, 'the card is gone')
      .ok(function () { var s = document.querySelector('#view .page .bar-t small, #view .page .bar-s'); return !s || /Stand-in Small/.test(ST.textIn(document.querySelector('#view .page .bar'))) || ST.textIn(document.querySelector('#view .page .bar')); }, 'its model’s name under the title');
  });

  // (the owner's point 8: what was asked for goes on by itself once the computer is there)
  T('Asked with no computer: it is connected there, and the question goes on its way; with chats kept, the card and the settings lead there too', function (t) {
    function computers(o) { return t.kernel('computers', o, function (r) { return r.state === 'pass' || r.detail; }); }
    function connect() {
      return t.until(function () { return /selftest-pc/.test(ST.textIn(ST.layer())) || 'no computer in the list'; }, 'the computer is found on the Wi‑Fi', 15000)
        .type('123456', '246810').tap('Connect').toast('Connected to your computer');
    }
    clean(t);
    pc(t, 'on');
    computers({ n: 1 });
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    t.launch('computer').see('The AI runs on your computer', 8000).tap('New chat').until(function () { return !!document.querySelector('#view .page:last-child .composer textarea'); }, 'a new chat');
    say(t, 'Tell me of lamps');
    t.see('Pairing code', 9000).ok(function () { return bubbles().length === 0 || bubbles().length + ' bubbles already'; }, 'nothing is sent yet')
      .tap('Back').ok(function () { return document.querySelector('#view .page:last-child .composer textarea').value === 'Tell me of lamps' || document.querySelector('#view .page:last-child .composer textarea').value; }, 'left again: the question still stands in its field');
    t['do']('remember the time', function () { S.t0 = Date.now() - 20; }).tap('Send');
    connect();
    answered(t, /You asked: “Tell me of lamps”/);
    asked(t, function (l) { return l.length === 1 && l[0].text === 'Tell me of lamps' || JSON.stringify(l); });
    t.ok(function () { return bubbles().length === 2 || bubbles().length + ' bubbles'; }, 'asked once, answered once').back();
    // disconnected in Settings, with a chat kept: the list stays, and a card says what is missing
    t.api('POST', '/api/claude/unpair', {}, function () { return true; }).home().launch('computer')
      .see('Tell me of lamps', 6000).see('Connect your computer', 6000).tap('Connect');
    connect();
    t.until(function () { return !/Connect your computer/.test(ST.textIn(ST.layer())) || 'the card is still there'; }, 'and the card is gone', 8000);
    // and from its settings
    t.api('POST', '/api/claude/unpair', {}, function () { return true; }).home().launch('computer').tap('Settings').tap('Connect it');
    connect();
    t.see('All about your computer', 8000).tap('All about your computer').see('The connection', 8000).back().back();
    // asleep: the chat says so under the question, as ever, and no code is asked for
    computers({ n: 1, asleep: true });
    open(t);
    say(t, 'And of boats?');
    t.until(function () { var e = lastAi() && lastAi().querySelector('.aic-err'); return !!e && /doesn’t answer/.test(e.textContent) || lastText(); }, 'it doesn’t answer: said', 30000)
      .ok(function () { return KOS.shell.current === 'computer' || KOS.shell.current; }, 'and still in the chat');
    computers({ n: 1 });
    clean(t);
  }, { timeout: 180000 });

  // ------------------------------------------------------------ a question

  T('A question: the model starts, the answer comes in whole sentences, what the computer was asked, the line under it, a second turn', function (t) {
    var seen = {}, pieces = [];
    clean(t);
    open(t)
      .until(function () { return /Ask your computer anything/.test(ST.textIn(ST.layer())) && /Stand-in Small · It asks before it looks on the web/.test(ST.norm(ST.textIn(ST.layer())).replace(/\s+/g, ' ')) || ST.textIn(ST.layer()); }, 'an empty chat says who answers, and what leaves the home');
    say(t, 'Tell me of lamps');
    t.step('watch it answer', function (done) {
      var end = Date.now() + 20000, last = '';
      (function poll() {
        var th = think(), tx = lastText();
        if (th) seen[th] = true;
        else if (tx && tx !== last) { pieces.push(tx.slice(last.length)); last = tx; }
        if (!running() && tx && !th) return done();
        if (Date.now() > end) return done('no answer: ' + JSON.stringify(tx));
        setTimeout(poll, 40);
      })();
    })
      .ok(function () { return seen['The model is starting on your computer…'] === true || JSON.stringify(seen); }, 'it said that the model was starting')
      .ok(function () { return lastText() === 'You asked: “Tell me of lamps”. I am the stand-in on your computer. Nothing left your home.' || lastText(); }, 'the whole answer')
      .ok(function () {
        for (var i = 0; i < pieces.length - 1; i++) if (!/[.!?:;]”?\s*$/.test(pieces[i])) return 'a piece ends in the middle of a sentence: ' + JSON.stringify(pieces);
        return true;
      }, 'never half a sentence on the screen')
      .ok(function () { return /^Stand-in Small · on your computer · \d+ s$/.test(under().replace(/\s+/g, ' ')) || under(); }, 'under it: the model, that it stayed on the computer, how long it took');
    asked(t, function (l) {
      var a = l[0];
      return l.length === 1 && a.turns === 1 && a.text === 'Tell me of lamps' && !a.shape && a.max === 700 && /^You are the private assistant/.test(a.system) && /Today is \w+, \d+ \w+ \d{4}/.test(a.system) || JSON.stringify(l);
    });
    t.kv('computer', 'convos', function (v) { return v && v.length === 1 && v[0].title === 'Tell me of lamps' && v[0].model === 'Stand-in Small' || JSON.stringify(v); });
    // the talk so far goes with the next question
    say(t, 'And of boats?');
    answered(t, /And of boats\?/);
    asked(t, function (l) { return l.length === 1 && l[0].turns === 3 && l[0].text === 'And of boats?' || JSON.stringify(l); });
    t.ok(function () { return bubbles().length === 4 && bubbles('ai')[0].querySelector('.aic-usage') === null || bubbles().length + ' bubbles'; }, 'four bubbles, the line only under the last answer')
      .api('GET', '/api/ai', null, function (d) { var n = d && d.week && d.week.asked && d.week.asked.computer; return n && n[0] >= 2 && n[1] > 10 || JSON.stringify(d && d.week); });
    // back in the list, and in again from storage
    t.back().see('Tell me of lamps').tap('Tell me of lamps')
      .until(function () { return bubbles().length === 4 && /And of boats/.test(lastText()); }, 'the chat, from storage');
  });

  // (seen 28 Dec 2026, on a busy computer: the empty chat said "Nothing leaves your home" without the model's name, and kept it so)
  T('New chat tapped before the computer has said who it is: the empty chat and its title name the model when the answer comes', function (t) {
    var late = null;
    clean(t);
    t['do']('the computer’s state is held back', function () {
      var get = KOS.get;
      function back() { if (KOS.get === held) KOS.get = get; }
      function held(p, cb, o) {
        if (p !== '/api/ai') return get.call(KOS, p, cb, o);
        back(); // (this one request alone: the app's, as it starts)
        return get.call(KOS, p, function (e, d, s) { late = function () { cb(e, d, s); }; }, o);
      }
      KOS.get = held;
      setTimeout(back, 10000);
    });
    t.launch('computer').tap('New chat')
      .until(function () { return !!document.querySelector('#view .composer textarea') && !!late; }, 'a new chat, and the state is still on its way')
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Ask your computer anything/.test(x) && !/Stand-in Small/.test(x) ? true : x; }, 'no name yet')
      ['do']('the state arrives', function () { late(); })
      .until(function () {
        var x = ST.norm(ST.textIn(ST.layer())).replace(/\s+/g, ' ');
        return /Stand-in Small · It asks before it looks on the web/.test(x) ? true : x;
      }, 'the empty chat names the model', 4000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /New chat\s*Stand-in Small/.test(x) ? true : x; }, 'and so does the title');
  });

  T('Its turn: two questions before this one, then the model starts, then the answer', function (t) {
    var seen = {};
    clean(t, 'queue');
    open(t);
    say(t, 'Tell me of lamps');
    t.step('watch it wait', function (done) {
      var end = Date.now() + 25000;
      (function poll() {
        var th = think();
        if (th) seen[th] = true;
        if (!running() && lastText() && !th) return done();
        if (Date.now() > end) return done('no answer');
        setTimeout(poll, 40);
      })();
    })
      .ok(function () { return seen['2 questions are before this one…'] === true && seen['The model is starting on your computer…'] === true || JSON.stringify(seen); }, 'it said how many were before it, and then that the model started')
      .ok(function () { return /^You asked/.test(lastText()) || lastText(); }, 'and answered');
  });

  T('Stop while it thinks: the computer is told; Try again asks anew; a chat left while it answers', function (t) {
    clean(t, 'slow');
    open(t);
    say(t, 'Tell me of lamps');
    t.until(function () { return think() === 'Thinking…' || think(); }, 'it thinks', 10000)
      .ok(function () { return running(); }, 'the button is Stop now')
      .tap('Stop')
      .until(function () { return !running() && /Stopped/.test(lastText()) || lastText(); }, 'stopped, and said so');
    stops(t, 1);
    pc(t, 'on');
    t['do']('remember the time', function () { S.t0 = Date.now() - 20; })
      .tap('Message options').tap('Try again');
    answered(t, /^You asked: “Tell me of lamps”/);
    asked(t, function (l) { return l.length === 1 && l[0].turns === 1 || JSON.stringify(l); });
    t.ok(function () { return bubbles().length === 2; }, 'one question, one answer');
    // left while it thinks: it goes on (the top bar's own test follows it there); opened again, Stop is there and stops it
    pc(t, 'slow');
    say(t, 'And of boats?');
    t.until(function () { return think() === 'Thinking…' || think(); }, 'it thinks again', 10000)
      .back()
      .see('Tell me of lamps').see('Still writing…')
      .tap('Tell me of lamps')
      .until(function () { return running() && bubbles().length === 4 && think() === 'Thinking…' || bubbles().length + ' ' + think(); }, 'opened again, it still thinks')
      .tap('Stop');
    stops(t, 1);
    t
      .until(function () { return bubbles().length === 4 && /Stopped/.test(lastText()) || bubbles().length + ' ' + lastText(); }, 'the answer that never came is kept as stopped');
  });

  // The user, 28 Dec 2026, after trying it on the Kindle with a real model: “until the first sentence
  // appears there a "thinking" that appears but after the first sentence I have to guess that it
  // finished”. From its first sentence to its last a line under the answer says that more is coming;
  // the answer's own line (the model, how long it took) takes its place. The stand-in halts here for a
  // second and a half after its first sentence, as a small model on a slow processor does.
  T('While it writes: “Still writing…” stands under the answer from its first words to its last, where the answer’s own line comes then; Stop in the middle takes it away and keeps the words', function (t) {
    var seen = { withLine: 0, without: '', alone: '', first: '', off: '' };
    function still() { var m = lastAi(); return m ? m.querySelector('.aic-still') : null; }
    function stillSays() { var e = still(); return e ? ST.norm(e.textContent) : ''; }
    function watch(done) {
      var end = Date.now() + 20000;
      (function poll() {
        var tx = lastText(), th = think(), st = stillSays(), b, l, m;
        if (running() && tx && !th) {
          if (st === 'Still writing…') {
            seen.withLine++;
            if (!seen.first) seen.first = tx;
            // under the words, in the bubble, at the words' left edge
            m = lastAi(); b = m.querySelector('.m-body').getBoundingClientRect(); l = still().getBoundingClientRect();
            if (!seen.off && (l.top < b.bottom - 0.5 || Math.abs(l.left - b.left) > 0.5 || l.bottom > m.getBoundingClientRect().bottom + 0.5)) seen.off = 'the line at ' + Math.round(l.left) + ', ' + Math.round(l.top) + ' to ' + Math.round(l.bottom) + '; the words from ' + Math.round(b.left) + ' to ' + Math.round(b.bottom) + ', the bubble to ' + Math.round(m.getBoundingClientRect().bottom);
          } else if (!seen.without) seen.without = tx;
        }
        if (st && (th || !tx) && !seen.alone) seen.alone = th || 'an empty bubble';
        if (!running() && tx && !th) return done();
        if (Date.now() > end) return done('no answer: ' + JSON.stringify(tx));
        setTimeout(poll, 40);
      })();
    }
    clean(t, 'halting');
    open(t);
    say(t, 'Tell me of lamps');
    t.step('watch it write', watch)
      .ok(function () { return seen.withLine >= 10 || 'seen ' + seen.withLine + ' times'; }, 'the line stood under the first words while the rest was on its way')
      .ok(function () { return seen.first.length > 0 && lastText().indexOf(seen.first) === 0 && seen.first.length < lastText().length || JSON.stringify(seen.first); }, 'and those were the answer’s first words, not all of it')
      .ok(function () { return !seen.without || 'words without the line: ' + JSON.stringify(seen.without); }, 'never words of an answer under way without it')
      .ok(function () { return !seen.alone || 'the line stood under: ' + seen.alone; }, 'never the line under “Thinking…” or under nothing')
      .ok(function () { return !seen.off || seen.off; }, 'it stands under the words, at their left edge, inside the bubble')
      .ok(function () { return !still() && lastText() === 'You asked: “Tell me of lamps”. I am the stand-in on your computer. Nothing left your home.' || stillSays() + ' / ' + lastText(); }, 'at the end the line is gone and the answer is whole')
      .ok(function () { return /^Stand-in Small · on your computer · \d+ s$/.test(under().replace(/\s+/g, ' ')) || under(); }, 'and the answer’s own line stands there');
    // stopped in the middle of its writing
    say(t, 'And of boats?');
    t.until(function () { return stillSays() === 'Still writing…' && !think() || think() + ' / ' + stillSays(); }, 'it writes again', 10000)
      .tap('Stop')
      .until(function () { return !running() && !still() && /^You asked:.*Stopped$/.test(lastText().replace(/\s+/g, ' ')) || stillSays() + ' / ' + lastText(); }, 'stopped: the line is gone, the words that had come are kept, and it says Stopped');
    stops(t, 1);
    // left while it writes, and back: no line under a chat from storage
    pc(t, 'halting');
    say(t, 'And of kettles?');
    t.until(function () { return stillSays() === 'Still writing…' || think() + ' / ' + stillSays(); }, 'it writes a third time', 10000)
      .back().see('Tell me of lamps').tap('Tell me of lamps')
      .until(function () { return bubbles().length === 6 && !running() && !still() && /^You asked: “And of kettles\?”.*left your home\.$/.test(lastText()) || bubbles().length + ' bubbles, ' + stillSays() + ' / ' + lastText(); }, 'left and opened again in the middle: the whole answer, each word once, and no such line at the end', 20000)
      .home().launch('computer').tap('Tell me of lamps')
      .until(function () { return bubbles().length === 6 && !still() || bubbles().length + ' bubbles'; }, 'the chat from storage has no such line');
  });

  // (Stop before the page knows the question's job, then the question again:
  // the first one's answer came during the second and was taken for it.
  // apps/aichat.js, `turn`)
  T('Stopped before the computer\u2019s first word about the question, and asked again at once: the first question\u2019s late answer is not taken for the second, the computer is told to stop it, and one whole answer stands', function (t) {
    var post = null, held = null, whole = '';
    clean(t, 'on');
    open(t);
    say(t, 'Tell me of lamps');
    answered(t, /^You asked: \u201cTell me of lamps\u201d/);
    t['do']('the answer as it comes when nothing is in its way', function () { whole = lastText(); });
    clean(t, 'slow');
    open(t)
      ['do']('the page\u2019s next question: what the kernel says to it is kept back', function () {
        post = KOS.post;
        KOS.post = function (path, body, cb, o) {
          if (path !== '/api/ai/ask' || held) return post.apply(this, arguments);
          return post.call(this, path, body, function (err, d) { held = function () { cb(err, d); }; }, o);
        };
      });
    say(t, 'Tell me of lamps');
    t.until(function () { return !!held || 'not asked yet'; }, 'the computer has the question, and the page has not heard so', 10000)
      .ok(function () { return running(); }, 'the button is Stop')
      .tap('Stop')
      .until(function () { return !running() && /Stopped/.test(lastText()) || lastText(); }, 'stopped, and said so');
    pc(t, 'on');
    t.tap('Message options').tap('Try again')
      .until(function () { return running() || 'not asked again'; }, 'asked again', 6000)
      ['do']('the first question\u2019s answer arrives now', function () { KOS.post = post; held(); });
    answered(t, /^You asked: \u201cTell me of lamps\u201d/);
    t.ok(function () { return lastText() === whole || JSON.stringify(lastText().slice(0, 300)) + ', not ' + JSON.stringify(whole.slice(0, 300)); }, 'the answer is whole, as it is when nothing is in its way')
      .ok(function () { return bubbles().length === 2 || bubbles().length + ' bubbles'; }, 'one question, one answer');
    stops(t, 1);
    t['do']('as it was', function () { if (post) KOS.post = post; });
  });

  T('When it goes wrong, the chat says what happened: switched off, an older kosbridge, asleep, too many waiting, broken off, no answer', function (t) {
    clean(t);
    open(t);
    U.each([
      ['off', /The local AI is switched off in kosbridge on the computer\./, ''],
      ['old', /The kosbridge on your computer is an older one/, ''],
      ['away', /Your computer doesn’t answer: is it awake, with kosbridge open, on this Wi[-\u2011]Fi\?/, ''],
      ['full', /Too many questions are waiting\./, ''],
      ['gone', /The answer broke off: unexpected EOF\./, 'You asked'],
      ['silent', /No answer\./, '']
    ], function (c, i) {
      pc(t, c[0]);
      say(t, 'Question ' + (i + 1));
      t.until(function () {
        var m = lastAi(), e = m && m.querySelector('.aic-err');
        if (running() || !e) return c[0] + ': ' + lastText();
        return c[1].test(e.textContent) && (!c[2] || lastText().indexOf(c[2]) === 0) || c[0] + ': ' + lastText();
      }, c[0] + ': ' + c[1], 25000)
        .ok(function () { return !under() || /^(?!.*on your computer)/.test(under()) || under(); }, c[0] + ': no line of a finished answer under it');
      // "on this Wi-" stood at a line's end and "Fi?" on the next, at the largest text (27 Dec 2026)
      if (c[0] === 'away') t.ok(function () { var x = lastAi().querySelector('.aic-err').textContent; return x.indexOf('Wi\u2011Fi') > 0 || 'its hyphen may break: ' + x; }, 'away: “Wi-Fi” is one word that no line breaks');
    });
    // and then it works again, with the failed turns left out of what is sent
    pc(t, 'on');
    say(t, 'Now then');
    // (questions that got no answer go along with the next one, as in every chat here)
    answered(t, /Now then”/);
    asked(t, function (l) { return l.length === 1 && l[0].text === 'Question 6\n\nNow then' && l[0].turns > 2 || JSON.stringify(l).slice(-400); });
  }, { timeout: 300000 });

  T('An answer of 200 KB arrives whole; the page still moves to its end and back', function (t) {
    clean(t, 'big');
    open(t);
    say(t, 'Tell me of lamps');
    answered(t, /goes on and on\.$/, 60000);
    t.ok(function () { var n = lastText().length; return n > 195000 && n < 205000 || n + ' letters'; }, 'all of it')
      .ok(function () { var sc = lastAi(); while (sc && !(sc.scrollHeight > sc.clientHeight + 50 && /auto|scroll|hidden/.test(window.getComputedStyle(sc).overflowY))) sc = sc.parentNode === document ? null : sc.parentNode; return !!sc && sc.scrollHeight > 20 * sc.clientHeight || 'the page is ' + (sc ? sc.scrollHeight : 0) + ' high'; }, 'far more than fits the screen')
      .ok(function () { return /on your computer/.test(under()) || under(); }, 'its line stands under it');
    say(t, 'And now a short one');
    pc(t, 'on');
  }, { timeout: 300000 });

  // ------------------------------------------------------------ the Kindle's own things

  T('It looks in the Calendar at once, answers from it, and says where it looked; plain talk asks the computer once', function (t) {
    clean(t);
    ST.mf.kvPut(t, 'calendar', 'events', [{ id: 'ev-secret-id', title: 'Dentist', date: tomorrow(), time: '09:30', end: '10:30', allDay: false, repeat: 'none', location: '', notes: '' }]);
    open(t);
    say(t, 'Why is the sea salty?');
    answered(t, /^You asked: “Why is the sea salty\?”/);
    asked(t, function (l) { return l.length === 1 && !l[0].shape || 'plain talk asked the computer ' + l.length + ' times'; });
    say(t, 'What is in my calendar?');
    answered(t, /^From your Calendar: - 09:30-10:30 Dentist$/);
    t.ok(function () { return /^Stand-in Small · on your computer · from your Calendar · \d+ s$/.test(under().replace(/\s+/g, ' ')) || under(); }, 'under it: where it looked');
    // (that it must look, the Kindle knows itself: the computer is asked once, for the answer)
    asked(t, function (l) {
      var b = l[0];
      return l.length === 1 && !b.shape && b.text.indexOf('What is in my calendar?') === 0 &&
        b.text.indexOf('[The reader looked in the person\'s Calendar and found:') > 0 && b.text.indexOf('Dentist') > 0 &&
        b.text.indexOf('ev-secret-id') < 0 && b.text.indexOf(' id ') < 0 ? true : JSON.stringify(l);
    });
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 || 'a read changed the calendar'; });
    // where the Kindle is not sure what is asked, the computer's model chooses the tool, as before
    say(t, 'Is the calendar app any good?');
    answered(t, /^From your Calendar: - 09:30-10:30 Dentist$/);
    asked(t, function (l) {
      var a = l[0];
      return l.length === 2 && !!a.shape && /^You decide whether/.test(a.system) && a.text === 'Is the calendar app any good?' && !l[1].shape ? true : JSON.stringify(l);
    });
  });

  // The user, on the Kindle, 28 Dec 2026: asked to create an event, it said that it couldn't, "the
  // event would have to exist already" (the computer's small model had chosen the tool that reads).
  T('“Create an event on my Kindle for tomorrow at 10: dentist” adds it after a yes, on the day and at the hour that were said; without a name it asks for one and takes the answer; asked to delete one it says at once that it can’t', function (t) {
    clean(t);
    ST.mf.kvPut(t, 'calendar', 'events', []);
    open(t);
    say(t, 'Create an event on my Kindle for tomorrow at 10: dentist');
    t.until(function () { return /Add an event\?/.test(ST.textIn(ST.layer())); }, 'the event’s dialog', 15000)
      .ok(function () {
        var x = ST.norm(ST.textIn(ST.layer()));
        return /Local AI wants to add this to your Calendar\./.test(x) && /Dentist/.test(x) && /Tomorrow/i.test(x) && /10:00 – 11:00/.test(x) ? true : x;
      }, 'it shows the event, tomorrow, from ten to eleven')
      .kv('calendar', 'events', function (v) { return v && v.length === 0 || 'written before the yes'; })
      .tap('Add event');
    // (that it is done the Kindle says itself: a small model, asked to say so, said that a Kindle can't add events)
    answered(t, /^I added “Dentist” to your Calendar: .+ \(tomorrow\), 10:00 – 11:00\.$/);
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 && v[0].title === 'Dentist' && v[0].date === tomorrow() && v[0].time === '10:00' && v[0].end === '11:00' ? true : JSON.stringify(v); })
      .ok(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it');
    // (the day and the hour are the Kindle's own reading: the computer is asked for the name, and for nothing else)
    asked(t, function (l) {
      var a = l[0];
      return l.length === 1 && !!a.shape && /^You read one message/.test(a.system) && /the title of the calendar event/.test(a.system) &&
        a.text === 'Create an event on my Kindle for tomorrow at 10: dentist' ? true : JSON.stringify(l);
    });
    // no name: "Event" is none. The Kindle asks, itself, and takes the answer with the request
    say(t, 'Create an event the day after tomorrow at 8pm');
    answered(t, /^I can put that into your Calendar\. What shall I call it\?$/);
    t.ok(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it')
      .noOverlay();
    say(t, 'Dinner with Ana');
    t.until(function () { return /Add an event\?/.test(ST.textIn(ST.layer())); }, 'the dialog, with the name', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Dinner with Ana/.test(x) && /20:00 – 21:00/.test(x) ? true : x; }, 'the name that was answered, at the hour of the request')
      .tap('Don’t');
    answered(t, /^All right, nothing was changed\.$/);
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 || 'a declined event was added'; });
    // "never mind" to its question is no answer to it
    say(t, 'Create an event the day after tomorrow at 8pm');
    answered(t, /^I can put that into your Calendar\. What shall I call it\?$/);
    say(t, 'Never mind');
    answered(t, /^You asked: “Never mind”/);
    t.noOverlay();
    // nothing here deletes: said at once, by the Kindle, and nothing is touched
    say(t, 'Delete my dentist event');
    answered(t, /^I can add an event, a task or a note for you, read them to you, and tick a task off\. Of what is there I can change only the event I added last; the rest is changed, and anything deleted, in the Calendar, To-Do or Notes app itself\.$/);
    t.noOverlay()
      .ok(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it')
      .kv('calendar', 'events', function (v) { return v && v.length === 1 && v[0].title === 'Dentist' ? true : JSON.stringify(v); });
    asked(t, function (l) { return l.length === 0 || 'the computer was asked ' + l.length + ' times for a sentence of the Kindle’s own'; });
    // left and opened again: the line under the Kindle's sentence still says whose it is
    t.back().tap(/^Create an event on my Kindle/)
      .until(function () { return bubbles('ai').length === 6 ? true : bubbles('ai').length + ' answers'; }, 'the chat again, with its six answers')
      .ok(function () { return under() === 'This Kindle' || under(); }, 'the line, from what was kept');
  }, { timeout: 240000 });

  // The user, that same evening, with a made-up place here: it was added at the hour said last, an hour
  // long and without its place; the model then said that a Kindle can't add events; and what they
  // said to put it right was answered as plain talk ("The Kindle reader does not have a calendar").
  T('An event with its end, its name and its place, said in one breath; “You set the time wrong” changes the event just added, after a yes; its day, its name and its place too; a no changes nothing; one that is gone is not brought back', function (t) {
    function dialog() { return ST.norm(ST.textIn(ST.layer())); }
    function one(want) { return function (v) { var e = v && v[0], k; if (!v || v.length !== 1) return JSON.stringify(v); for (k in want) if (e[k] !== want[k]) return k + ' is ' + e[k] + ', not ' + want[k]; return true; }; }
    clean(t);
    ST.mf.kvPut(t, 'calendar', 'events', []);
    open(t);
    say(t, 'Can you add a new event fo tomorrow between 8:30 and 19:30... Name it work and its located at Lamp Works, Harbour Row');
    t.until(function () { return /Add an event\?/.test(dialog()) || dialog(); }, 'the event’s dialog', 15000)
      .ok(function () { var x = dialog(); return /Event\s*Work/.test(x) && /\(tomorrow\)/.test(x) && /08:30 – 19:30/.test(x) && /Where\s*Lamp Works, Harbour Row/.test(x) ? true : x; }, 'its name, its day, both its hours and its place')
      .tap('Add event');
    answered(t, /^I added “Work” to your Calendar: .+ \(tomorrow\), 08:30 – 19:30, at Lamp Works, Harbour Row\.$/);
    t.kv('calendar', 'events', one({ title: 'Work', date: tomorrow(), time: '08:30', end: '19:30', allDay: false, location: 'Lamp Works, Harbour Row' }));
    asked(t, function (l) { return l.length === 0 || 'the computer was asked ' + l.length + ' times for what the message says itself'; });
    // put right: the event itself, not a second one, and only what was said
    say(t, 'You set the time wrong its from 09:00 to 18:15');
    t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the question', 15000)
      .ok(function () { var x = dialog(); return /Local AI wants to change this in your Calendar\./.test(x) && /09:00 – 18:15\s*was 08:30 – 19:30/.test(x) && /Work/.test(x) && x.split('was ').length === 2 ? true : x; }, 'the new hours over the old ones, the rest as it is')
      // (the old value on a line of its own, whole: "(it / was 08:30 – 19:30)" broke in two)
      .ok(function () {
        var w = document.querySelector('#overlay .cl-kv .was'), td = w && w.parentNode, r = document.createRange();
        if (!w) return 'no line for what it was';
        r.selectNodeContents(td.firstChild);
        var top = r.getBoundingClientRect(), box = w.getBoundingClientRect();
        if (box.top < top.bottom - 2) return 'it stands beside the new value';
        return w.offsetHeight <= 1.9 * parseFloat(window.getComputedStyle(w).fontSize) || 'it takes ' + w.offsetHeight + ' px: more than a line';
      }, 'what it was stands under what it will be, on one line')
      .kv('calendar', 'events', one({ time: '08:30', end: '19:30' }))
      .tap('Change event');
    answered(t, /^I changed it in your Calendar: “Work” is on .+ \(tomorrow\), 09:00 – 18:15, at Lamp Works, Harbour Row now\.$/);
    t.kv('calendar', 'events', one({ title: 'Work', date: tomorrow(), time: '09:00', end: '18:15', location: 'Lamp Works, Harbour Row' }))
      .ok(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it');
    asked(t, function (l) { return l.length === 0 || 'the computer was asked ' + l.length + ' times for a correction'; });
    // the user's next words: it is there already, and nothing is named
    say(t, 'Add it again then');
    answered(t, /^“Work” is in your Calendar\. What shall I change: its day, its time, its name or its place\?$/);
    t.noOverlay();
    say(t, 'the time');
    answered(t, /^Say it as it should be, such as /);
    say(t, 'the day after tomorrow at 10');
    t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the answer is taken with the question', 15000)
      .ok(function () { return /10:00 – 19:15\s*was 09:00 – 18:15/.test(dialog()) ? true : dialog(); }, 'another start: it lasts as long as it did')
      .tap('Don’t');
    answered(t, /^All right, nothing was changed\.$/);
    t.kv('calendar', 'events', one({ date: tomorrow(), time: '09:00', end: '18:15' }));
    // its name and its place, two messages later
    say(t, 'Rename it to Watch, the place is the library');
    t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the question', 15000)
      .ok(function () { return /Watch\s*was Work/.test(dialog()) && /the library\s*was Lamp Works, Harbour Row/.test(dialog()) ? true : dialog(); }, 'both are shown')
      .tap('Change event');
    answered(t, /^I changed it in your Calendar: “Watch” is on .+, 09:00 – 18:15, at the library now\.$/);
    t.kv('calendar', 'events', one({ title: 'Watch', location: 'the library', time: '09:00' }));
    // left and opened again: it still knows which event
    t.back().tap(/^Can you add a new event/).until(function () { return bubbles('ai').length >= 6 || bubbles('ai').length + ' answers'; }, 'the chat again');
    say(t, 'it should be all day');
    t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the question', 15000).tap('Change event');
    answered(t, /, all day, at the library now\.$/);
    t.kv('calendar', 'events', one({ allDay: true, time: '', end: '', date: tomorrow() }));
    // deleted in the Calendar while the question stood: it is not brought back
    say(t, 'move it to 10:30');
    t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the question', 15000);
    ST.mf.kvPut(t, 'calendar', 'events', []);
    t.tap('Change event');
    answered(t, /^That event was deleted in the meantime\.$/);
    t.kv('calendar', 'events', function (v) { return v && v.length === 0 || JSON.stringify(v); });
    // asked whether it can: the Kindle says what it does, and doesn't read the calendar aloud
    say(t, 'Can you add events to my calendar?');
    answered(t, /^Yes\. I can add an event, a task or a note for you, .+ such as “Add an event for tomorrow at 10: dentist”\. I can draw, too: “Draw a fox in a forest”\.$/);
    // and gone, its correction is plain talk
    say(t, 'move it to 11:30');
    t.until(function () { return !running() || 'it still writes'; }, 'an answer', 20000).noOverlay();
  }, { timeout: 300000 });

  // The Kindle's own picture, 28 Dec 2026: an answer longer than the screen has "Still writing…"
  // under its last line, below the screen's edge, and one had to guess again.
  T('An answer that goes on below the screen: the empty writing box says “Still writing…” there, and its own words again at the end', function (t) {
    var c = { hint: 0, dark: '', both: 0 }, LONG = 'Tell me of lamps. ' + new Array(60).join('And of the harbour, of its nets and its boats. ');
    function hint() { var e = document.querySelector('#view .composer .c-hint'); return e && e.offsetHeight ? ST.norm(e.textContent) : ''; }
    function seen() { var m = lastAi(), e = m && m.querySelector('.aic-still'), s = e && ST.up(e, 'body'); return !!s && e.getBoundingClientRect().bottom <= s.getBoundingClientRect().bottom + 1; }
    clean(t, 'halting');
    open(t);
    t.ok(function () { return hint() === $msg || hint(); }, 'the writing box’s own words');
    say(t, LONG);
    t.step('watch it write', function (done) {
      var end = Date.now() + 20000;
      (function poll() {
        var m = lastAi();
        if (m && m.querySelector('.aic-still')) {
          if (hint() === 'Still writing…') c.hint++; else if (!seen()) c.dark = c.dark || 'the line is below the screen and the box says ' + hint();
        }
        if (!running() && lastText() && !think()) return done();
        if (Date.now() > end) return done('no answer');
        setTimeout(poll, 40);
      })();
    })
      .ok(function () { return !c.dark || c.dark; }, 'there was always something in view that said it')
      .ok(function () { return c.hint >= 5 || 'the box said it ' + c.hint + ' times'; }, 'the writing box said it while the line was below the screen')
      .ok(function () { return hint() === $msg || hint(); }, 'and at the end its own words again');
  }, { timeout: 120000 });

  T('A change waits for a yes: a task declined, then added; a task ticked off by its words; an event; a note', function (t) {
    clean(t);
    ST.mf.kvPut(t, 'todo', 'items', [{ id: 't-plants', text: 'Water the plants', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }]);
    ST.mf.kvPut(t, 'calendar', 'events', []);
    ST.mf.kvPut(t, 'notes', 'items', []);
    open(t);
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Local AI wants to add this to your To-Do\./.test(x) && /Buy milk/.test(x) && /\(tomorrow\)/.test(x) && !/Claude/.test(x) || x; }, 'it names the asker, the task and the day')
      // drawn as Claude's is, though Claude's app was never opened here: a label, a gap, its value, a line under each
      // (the dialog's styles lay in Claude's own file: "TaskBuy milk", 27 Dec 2026)
      .ok(function () {
        var th = document.querySelector('#overlay .cl-kv th'), td = document.querySelector('#overlay .cl-kv td'), r = document.createRange();
        if (!th || !td) return 'the dialog has no rows';
        // (as on a Kindle where Claude's app and its connect page were never opened: their own styles are not there)
        var off = [];
        U.each(document.getElementsByTagName('style'), function (st) { if (/\.cl-st\.working/.test(st.textContent || '') && !st.disabled) { st.disabled = true; off.push(st); } });
        try { return look(); } finally { U.each(off, function (st) { st.disabled = false; }); }
        function look() {
        r.selectNodeContents(th);
        var k = r.getBoundingClientRect();
        r.selectNodeContents(td);
        var v = r.getBoundingClientRect(), row = td.getBoundingClientRect(), btn = document.querySelector('#overlay .dialog .btn-row').getBoundingClientRect(), last = document.querySelector('#overlay .cl-kv').getBoundingClientRect();
        if (v.left - k.right < 6) return 'a label and its value are ' + Math.round(v.left - k.right) + ' px apart';
        if (window.getComputedStyle(td).borderBottomStyle !== 'dotted') return 'no line under a row';
        if (btn.top - last.bottom < 8) return 'the buttons stand ' + Math.round(btn.top - last.bottom) + ' px under the last row';
        return row.height >= 1.5 * parseFloat(window.getComputedStyle(td).fontSize) || 'the rows are ' + Math.round(row.height) + ' px high';
        }
      }, 'the dialog is drawn whole: a label, a gap, its value, a line under each row, room over the buttons')
      .kv('todo', 'items', function (v) { return v && v.length === 1 || 'written before the yes'; })
      .tap('Don’t');
    answered(t, /^All right, nothing was changed\.$/);
    t.kv('todo', 'items', function (v) { return v && v.length === 1 || 'a declined task was added'; })
      .ok(function () { return under() === 'This Kindle' || under(); }, 'the line says who said so');
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog again', 15000).tap('Add task');
    answered(t, /^I added “Buy milk” to your To-Do, for .+ \(tomorrow\)\.$/);
    t.ok(function () { var e = document.getElementById('toast'); return !e || !e.offsetHeight || 'a toast says it too: ' + ST.norm(e.textContent); }, 'said once, in the chat, with no toast over it');
    t.kv('todo', 'items', function (v) { var x = v && v[1]; return v && v.length === 2 && x.text === 'Buy milk' && x.due === tomorrow() && x.done === false || JSON.stringify(v); });
    asked(t, function (l) { return l.length === 1 && /^You read one message/.test(l[0].system) && /the task they want/.test(l[0].system) || JSON.stringify(l); });
    // a task it knows only by its words
    say(t, 'I am done with the plants, tick that task');
    t.until(function () { return /Tick off a task\?/.test(ST.textIn(ST.layer())); }, 'which task: found by its words', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Local AI wants to mark this as done\./.test(x) && /Water the plants/.test(x) || x; }, 'the task is shown')
      .tap('Mark done');
    answered(t, /^I ticked off “Water the plants” in your To-Do\.$/);
    t.kv('todo', 'items', function (v) { return v && v[0].done === true || JSON.stringify(v); });
    // ticked already: said, without a dialog
    say(t, 'I am done with the plants, tick that task');
    answered(t, /^There is no open task like “water plants” in your To-Do\.$/);
    t.noOverlay();
    // an event without a day: the Kindle asks for the day itself, without the computer, and takes the answer with the request
    say(t, 'Put the dentist in my calendar');
    answered(t, /^I can put that into your Calendar\. Which day is it, and at what time\?$/);
    t.noOverlay().ok(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it');
    asked(t, function (l) { return l.length === 0 || 'the computer was asked ' + l.length + ' times for the Kindle’s own question'; });
    say(t, 'The day after tomorrow at 9:30');
    t.until(function () { return /Add an event\?/.test(ST.textIn(ST.layer())); }, 'the event’s dialog', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Local AI wants to add this to your Calendar\./.test(x) && /Dentist/.test(x) && /09:30 – 10:30/.test(x) || x; }, 'the event is shown, with the hour that was answered')
      .tap('Add event');
    answered(t, /^I added “Dentist” to your Calendar: .+, 09:30 – 10:30\.$/);
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 && v[0].title === 'Dentist' && v[0].date === tomorrow(2) && v[0].time === '09:30' && v[0].end === '10:30' || JSON.stringify(v); });
    say(t, 'Note down what the harbour does');
    t.until(function () { return /Add a note\?/.test(ST.textIn(ST.layer())); }, 'the note’s dialog', 15000).tap('Add note');
    answered(t, /^I wrote the note “Harbour”\. It is in your Notes\.$/);
    t.kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].title === 'Harbour' && v[0].body === 'The lamp is lit at dusk.' || JSON.stringify(v); });
    say(t, 'What do my notes say of the lamp?');
    answered(t, /^From your Notes: - Harbour \(edited \d{4}-\d\d-\d\d\): The lamp is lit at dusk\.$/);
    say(t, 'Which tasks are open?');
    answered(t, /^From your To-Do: - \[ \] Buy milk \(due \d{4}-\d\d-\d\d, list Personal\)$/);
  }, { timeout: 300000 });

  // (seen 26 Dec 2026: Back closed the question, nobody was told, and the chat waited for ever)
  T('Back on its question is a no: the dialog goes, nothing is written, the chat says so and goes on', function (t) {
    clean(t);
    ST.mf.kvPut(t, 'todo', 'items', []);
    open(t);
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog', 15000)
      .back()
      .noOverlay();
    answered(t, /^All right, nothing was changed\.$/);
    t.kv('todo', 'items', function (v) { return v && v.length === 0 || JSON.stringify(v); })
      .ok(function () { return !!document.querySelector('#view .composer textarea'); }, 'still in the chat');
    // Stop while the dialog is open can't be tapped (the dialog is over it): a chat closed from elsewhere takes it away
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog again', 15000)
      .home()
      .until(function () { return !KOS.ui.hasOverlay(); }, 'Home: its question went with the chat')
      .kv('todo', 'items', function (v) { return v && v.length === 0 || JSON.stringify(v); });
  });

  // The answer goes on when its chat is left: the top bar says "Writing", then "Answered"; a tap is the chat.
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
  T('Left while it writes: the top bar says so in other apps, then that it has answered; its button opens the chat, whole; a change it wants waits for the chat; a deleted chat ends it', function (t) {
    function pill() { var p = document.querySelectorAll('#view > .page'); p = p[p.length - 1]; p = p && p.querySelector('.bar .lv'); return p ? ST.norm(p.textContent) : 'nothing'; }
    function bar(want, what, ms) { return t.until(function () { return pill() === want || 'the bar says ' + pill(); }, what, ms || 8000); }
    var kinds = KOS.settings.get('live', {});
    clean(t, 'halting');
    ST.mf.kvPut(t, 'todo', 'items', []);
    t['do']('only the answers in the top bar', function () { KOS.settings.apply({ live: { timer: false, cook: false, stopwatch: false, focus: false, alarm: false, event: false, download: false, battery: false, ai: true, pet: false } }); });
    open(t);
    hold(t);
    say(t, 'Tell me of lamps');
    t.until(function () { return running(); }, 'it is asked', 10000).home();
    bar('Writing', 'Home says that it is written');
    t.launch('notes');
    bar('Writing', 'and Notes');
    letGo(t);
    bar('Answered', 'Notes says when it has come', 30000);
    t.hold('$#view > .page .bar .lv').see('Tell me of lamps').see('Local AI \u00b7 The answer is there')['do']('closed', function () { KOS.ui.closeSheets(); })
      .kv('computer', 'convos', function (v) { S.id = v && v[0] && v[0].id; return !!S.id && v[0].title === 'Tell me of lamps' || JSON.stringify(v); })
      .tap('$#view > .page .bar .lv', 'its button')
      .until(function () { return KOS.shell.current === 'computer' && bubbles().length === 2 && !running() && /^You asked: “Tell me of lamps”.*left your home\.$/.test(lastText()) || bubbles().length + ' ' + lastText(); }, 'the chat, with the whole answer')
      .home();
    bar('nothing', 'read, it is said no more');
    // opened again while it writes: taken over where it is, asked once, every word once
    pc(t, 'slow');
    t['do']('remember the time', function () { S.t0 = Date.now() - 20; }).launch('computer', { chat: null }).tap('Tell me of lamps');
    say(t, 'And of boats?');
    t.until(function () { return running(); }, 'it is asked', 10000).home();
    bar('Writing', 'left once more');
    t.tap('$#view > .page .bar .lv', 'its button').until(function () { return running() && bubbles().length === 4 || bubbles().length + ' bubbles'; }, 'the chat, still writing').home();
    bar('Writing', 'and left again');
    pc(t, 'on');
    asked(t, function (l) { return l.length === 1 || l.length + ' questions reached the computer'; });
    // deleted while it is written: it ends, and nothing of it comes back
    t.launch('computer').see('Still writing…').tap('More').tap('Delete').tap('Delete')
      .until(function () { return ST.textIn(ST.layer()).indexOf('Tell me of lamps') < 0; }, 'deleted');
    t.home();
    bar('nothing', 'a deleted chat says nothing');
    t.wait(1500).kv('computer', 'convos', function (v) { return v && v.length === 0 || JSON.stringify(v); });
    // it wants to change something: no dialog over another page; the chat has it
    pc(t, 'on');
    open(t);
    t.type('Ask your computer…', 'Add milk to my to-do for tomorrow').tap('Send').home();
    bar('Asks you', 'it waits for a yes', 20000);
    t.noOverlay().kv('todo', 'items', function (v) { return v && v.length === 0 || JSON.stringify(v); })
      .tap('$#view > .page .bar .lv', 'its button')
      .until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'its question, in its chat', 10000)
      .tap('Add task')
      .kv('todo', 'items', function (v) { return v && v.length === 1 && /milk/i.test(v[0].text) || JSON.stringify(v); })
      .until(function () { return !running(); }, 'and it is done', 15000).home();
    bar('nothing', 'nothing is left to say');
    ST.mf.kvPut(t, 'todo', 'items', []);
    t['do']('the top bar as it was', function () { KOS.settings.apply({ live: kinds }); });
  }, { timeout: 240000 });

  T('Its settings: the computer’s row in each state, Look again, the tools switched off, a persona, Delete all chats', function (t) {
    clean(t);
    open(t);
    say(t, 'Tell me of lamps');
    answered(t, /^You asked/);
    t.tap('Chat options').tap('Settings')
      .until(function () { return /Stand-in Small/.test(ST.textIn(ST.layer())) && /Its model sleeps until you ask/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'the computer’s model, asleep until asked')
      .ok(function () { var x = ST.textIn(ST.layer()); return !/API key|Web search|Model\b/.test(x) && /no account, no key/.test(x) || x; }, 'no key, no models, no web search here')
      .see('Your To-Do, Calendar and Notes');
    pc(t, 'none');
    t.tap('Look again').toast('Not yet')
      .until(function () { return /Not set up yet/.test(ST.textIn(ST.layer())) && /open kosbridge on the computer/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'not set up: said, with why');
    pc(t, 'away');
    t.tap('Look again').toast('Not yet');
    pc(t, 'on');
    t.tap('Look again').toast('Local AI is ready')
      .until(function () { return /Stand-in Small/.test(ST.textIn(ST.layer())); }, 'there again');
    // the tools off: its calendar question is plain talk now
    t.tap('switch Your To-Do, Calendar and Notes')
      .kv('computer', 'prefs', function (v) { return v && v.tools === false || JSON.stringify(v); })
      .tap('Persona').tap('Tutor')
      .until(function () { return /Tutor/.test(ST.textIn(ST.layer())); }, 'the persona is chosen')
      .back();
    say(t, 'What is in my calendar? And your persona?');
    answered(t, /^My instructions: Act as a patient tutor\./);
    asked(t, function (l) { return l.length === 1 && !l[0].shape || 'with the tools off, the computer was asked ' + l.length + ' times'; });
    t.ok(function () { return !/from your/.test(under()) || under(); }, 'it looked nowhere');
    t.tap('Chat options').tap('Settings')
      .tap('switch Your To-Do, Calendar and Notes')
      .kv('computer', 'prefs', function (v) { return v && v.tools === true || JSON.stringify(v); })
      .tap('Persona').tap('Default')
      .tap('Delete all chats').see('Delete all chats?').tap('Cancel').noOverlay()
      .tap('Delete all chats').tap('Delete all').toast('All chats deleted')
      .kv('computer', 'convos', function (v) { return v instanceof Array && v.length === 0 || JSON.stringify(v); })
      .tap('Delete all chats').toast('No chats to delete');
  });

  T('A sum is worked out on this Kindle, and says how to ask the computer instead; an empty message is not sent', function (t) {
    clean(t);
    open(t);
    t.tap('Send').toast('Type a message first');
    say(t, '2+2*3');
    t.until(function () { return /8/.test(lastText()) && /Worked out on this Kindle\. To ask your computer instead: ⋯, then Retry\./.test(lastText()) || lastText(); }, 'worked out here');
    asked(t, function (l) { return l.length === 0 || 'the computer was asked a sum'; });
  });

  // ------------------------------------------------------------ on show
  // Two of its screens, each held as it is for the Kindle's own picture (rule 14). 98-onshow.js
  // makes the tests of them, in three looks, and only in a run the lab is watching:
  // [how to get there, what follows the picture].
  ST.shows = ST.shows || {};
  ST.shows.aiStill = [function (t) {
    var go = null;
    function says() { var m = lastAi(), e = m && m.querySelector('.aic-still'); return e ? ST.norm(e.textContent) : ''; }
    clean(t, 'halting');
    open(t);
    // (what follows its first words waits in the page until the picture is taken: the request
    // after the one that brought them, caught by its address)
    t['do']('the rest of the answer is kept back', function () {
      var get = KOS.get, some = false;
      ST.shows.aiGo = function () { var g = go; go = null; if (g) g(); };
      KOS.get = function (p, cb, o) {
        if (String(p).indexOf('/api/ai/jobs/') !== 0) return get.call(KOS, p, cb, o);
        if (some) { go = function () { KOS.get = get; get.call(KOS, p, cb, o); }; return; }
        return get.call(KOS, p, function (e, d, st) { if (d && d.text) some = true; cb(e, d, st); }, o);
      };
    });
    say(t, 'Tell me of lamps');
    return t.until(function () { return !!lastText() && says() === 'Still writing…' || JSON.stringify(lastText()) + ' / ' + says(); }, 'its first words, and “Still writing…” under them', 20000);
  }, function (t) {
    return t['do']('the rest may come', function () { ST.shows.aiGo(); })
      .until(function () { return !running() || 'it still writes'; }, 'the answer is whole', 20000)
      .ok(function () { var m = lastAi(); return !(m && m.querySelector('.aic-still')) || 'the line stayed under a whole answer'; }, 'and the line is gone');
  }];
  ST.shows.aiKindle = [function (t) {
    clean(t);
    open(t);
    say(t, 'Create an event the day after tomorrow at 8pm');
    answered(t, /^I can put that into your Calendar\. What shall I call it\?$/);
    return t.until(function () { return under() === 'This Kindle' || under(); }, 'under it: who said it', 8000);
  }, function (t) { return t.noOverlay(); }];
  ST.shows.aiChange = [function (t) {
    function dialog() { return ST.norm(ST.textIn(ST.layer())); }
    clean(t);
    ST.mf.kvPut(t, 'calendar', 'events', []);
    open(t);
    say(t, 'Can you add a new event for tomorrow between 8:30 and 19:30? Name it work and its located at Lamp Works, Harbour Row');
    t.until(function () { return /Add an event\?/.test(dialog()) || dialog(); }, 'the event’s dialog', 15000).tap('Add event');
    answered(t, /^I added “Work” to your Calendar: /);
    say(t, 'You set the time wrong its from 09:00 to 18:15');
    return t.until(function () { return /Change this event\?/.test(dialog()) || dialog(); }, 'the question', 15000);
  }, function (t) {
    t.tap('Don’t');
    return answered(t, /^All right, nothing was changed\.$/);
  }];
})();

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
  function under() { var m = lastAi(), e = m && m.querySelector('.aic-usage:last-child'); return e ? ST.norm(e.textContent) : ''; }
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

  T('No computer yet: the card, the page that connects one, and then a computer without a model', function (t) {
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    pc(t, 'none');
    t.launch('computer')
      .see('Connect your computer').see('No chats yet')
      .ok(function () { return /no account, no key, and what you ask goes no further than the computer/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()); }, 'the card says what it is')
      .tap('Connect')
      .until(function () { return /The AI runs on your computer/.test(ST.textIn(ST.layer())); }, 'the page that connects, in its own words')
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

  // ------------------------------------------------------------ a question

  T('A question: the model starts, the answer comes in whole sentences, what the computer was asked, the line under it, a second turn', function (t) {
    var seen = {}, pieces = [];
    clean(t);
    open(t)
      .ok(function () { return /Ask your computer anything/.test(ST.textIn(ST.layer())) && /Stand-in Small · Nothing leaves your home/.test(ST.norm(ST.textIn(ST.layer())).replace(/\s+/g, ' ')) || ST.textIn(ST.layer()); }, 'an empty chat says who answers, and that it stays at home');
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
    t.ok(function () { return bubbles().length === 4 && bubbles('ai')[0].querySelector('.aic-usage') === null || bubbles().length; }, 'four bubbles, the line only under the last answer')
      .api('GET', '/api/ai', null, function (d) { var n = d && d.week && d.week.asked && d.week.asked.computer; return n && n[0] >= 2 && n[1] > 10 || JSON.stringify(d && d.week); });
    // back in the list, and in again from storage
    t.back().see('Tell me of lamps').tap('Tell me of lamps')
      .until(function () { return bubbles().length === 4 && /And of boats/.test(lastText()); }, 'the chat, from storage');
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
    // left while it answers: it is stopped there, and kept here as stopped
    pc(t, 'slow');
    say(t, 'And of boats?');
    t.until(function () { return think() === 'Thinking…' || think(); }, 'it thinks again', 10000)
      .back()
      .see('Tell me of lamps');
    stops(t, 1);
    t.tap('Tell me of lamps')
      .until(function () { return bubbles().length === 4 && /Stopped/.test(lastText()) || bubbles().length + ' ' + lastText(); }, 'the answer that never came is kept as stopped');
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
    asked(t, function (l) {
      var a = l[0], b = l[1];
      return l.length === 2 && a.shape && /^You decide whether/.test(a.system) && a.text === 'What is in my calendar?' &&
        !b.shape && b.text.indexOf('[The reader looked in the person\'s Calendar and found:') > 0 && b.text.indexOf('Dentist') > 0 &&
        b.text.indexOf('ev-secret-id') < 0 && b.text.indexOf(' id ') < 0 || JSON.stringify(l);
    });
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 || 'a read changed the calendar'; });
  });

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
    answered(t, /^That didn’t happen: The user declined on the Kindle/);
    t.kv('todo', 'items', function (v) { return v && v.length === 1 || 'a declined task was added'; })
      .ok(function () { return /from your To-Do/.test(under()) || under(); }, 'the line says whose it was');
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog again', 15000).tap('Add task').toast('Added the task “Buy milk”');
    answered(t, /^Done\. Added the task “Buy milk”\.$/);
    t.kv('todo', 'items', function (v) { var x = v && v[1]; return v && v.length === 2 && x.text === 'Buy milk' && x.due === tomorrow() && x.done === false || JSON.stringify(v); });
    asked(t, function (l) { return l.length === 2 && l[1].text.indexOf('(id ') < 0 && l[1].text.indexOf('after they agreed to it') > 0 || JSON.stringify(l); });
    // a task it knows only by its words
    say(t, 'I am done with the plants, tick that task');
    t.until(function () { return /Tick off a task\?/.test(ST.textIn(ST.layer())); }, 'which task: found by its words', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Local AI wants to mark this as done\./.test(x) && /Water the plants/.test(x) || x; }, 'the task is shown')
      .tap('Mark done');
    answered(t, /^Done\. Marked “Water the plants” as done\.$/);
    t.kv('todo', 'items', function (v) { return v && v[0].done === true || JSON.stringify(v); });
    // ticked already: said, without a dialog
    say(t, 'I am done with the plants, tick that task');
    answered(t, /^That didn’t happen: There is no open task like “water plants”\.$/);
    t.noOverlay();
    say(t, 'Put the dentist in my calendar');
    t.until(function () { return /Add an event\?/.test(ST.textIn(ST.layer())); }, 'the event’s dialog', 15000)
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return /Local AI wants to add this to your Calendar\./.test(x) && /Dentist/.test(x) || x; }, 'the event is shown')
      .tap('Add event');
    answered(t, /^Done\. Added “Dentist” on /);
    t.kv('calendar', 'events', function (v) { return v && v.length === 1 && v[0].title === 'Dentist' && v[0].date === tomorrow(2) && v[0].time === '09:30' && v[0].end === '10:30' || JSON.stringify(v); });
    say(t, 'Note down what the harbour does');
    t.until(function () { return /Add a note\?/.test(ST.textIn(ST.layer())); }, 'the note’s dialog', 15000).tap('Add note');
    answered(t, /^Done\. Added the note “Harbour”\.$/);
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
    answered(t, /^That didn’t happen: The user declined on the Kindle/);
    t.kv('todo', 'items', function (v) { return v && v.length === 0 || JSON.stringify(v); })
      .ok(function () { return !!document.querySelector('#view .composer textarea'); }, 'still in the chat');
    // Stop while the dialog is open can't be tapped (the dialog is over it): a chat closed from elsewhere takes it away
    say(t, 'Add milk to my to-do for tomorrow');
    t.until(function () { return /Add a task\?/.test(ST.textIn(ST.layer())); }, 'the dialog again', 15000)
      .home()
      .until(function () { return !KOS.ui.hasOverlay(); }, 'Home: its question went with the chat')
      .kv('todo', 'items', function (v) { return v && v.length === 0 || JSON.stringify(v); });
  });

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
})();

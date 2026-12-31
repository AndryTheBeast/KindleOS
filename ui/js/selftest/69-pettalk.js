/* Companion talk (ui/js/pettalk.js, kernel/pettalk.go, petwords.go,
 * petcurious.go): talking to the pet by text. Its greeting, what is said on
 * both sides and what stands under its last line (answers to tap, a way to
 * something, "Shall I remember that?"), its one question a day, answered, put
 * off and never asked again, what has a day of its own, the sentence it is
 * still thinking about, the earlier talks, a page longer than the screen by
 * finger and page by page, and every way it can go wrong: an egg, nobody, a
 * kernel that doesn't answer, too much at once, a page left in the middle.
 *
 * What it answers to hundreds of sentences is the kernel's test
 * (kernel/pettalk_test.go); here each kind of answer is used once, as a
 * person would. The sandbox has no model, and the sentence that takes its time
 * is a given answer; only the last two tests borrow the Kindle's real model
 * (kernel/selftest_pet.go), where there is one.
 * Not checked here: the pixels of its portrait (the scenes and the Kindle's
 * own pictures).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.pet || !ST.kit) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Companion talk', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var given = P.given, tidy = P.tidy, post = P.post, clock = P.clock, shape = P.shape;
  var DAY = 86400000, SET = ['pet', 'owner', 'scrollMode', 'textScale', 'bigTargets', 'font', 'theme'];
  var HOME = { owner: 'Ada', scrollMode: 'pages', textScale: 1, bigTargets: false, font: 'sans', theme: 'paper' };
  var HINT = 'Say something to Pip\u2026';

  // ------------------------------------------------------------ helpers

  function chat() { return ST.layer().querySelector('.ptk-chat'); }
  function lines() {
    var c = chat(), out = [];
    U.each(c ? c.querySelectorAll('.msg') : [], function (m) {
      out.push({ el: m, you: U.hasClass(m, 'user'), who: ST.norm(m.querySelector('.m-who').textContent), text: ST.norm(m.querySelector('.m-body').textContent), wait: U.hasClass(m.querySelector('.m-body'), 'ptk-think') });
    });
    return out;
  }
  function lastOf(you) { var l = lines(); for (var i = l.length - 1; i >= 0; i--) if (l[i].you === you) return l[i]; return null; }
  function its() { var l = lastOf(false); return l ? l.text : ''; }
  function under() { return chat() && chat().querySelector('.ptk-under'); }
  function keys() { var out = []; U.each(under() ? under().querySelectorAll('.btn') : [], function (b) { out.push(ST.norm(b.textContent)); }); return out.join(' | '); }
  function field() { return ST.layer().querySelector('.composer textarea'); }
  function sendKey() { return ST.layer().querySelector('.composer .btn-ic'); }
  function hint() { return ST.norm(ST.layer().querySelector('.composer .c-hint').textContent); }
  function body() { var e = chat(); while (e && !/(^| )body( |$)/.test(e.className || '')) e = e.parentNode; return e; }
  // a talk with it, from its room, as one comes to it
  function talk(t) {
    return t.home().launch('pet')
      .until(function () { return !!document.querySelector('#view .pt-line.pt-says') || 'its line is no way into a talk'; }, 'its room', 9000)
      .tap('$#view .pt-line.pt-says', 'a tap on its line')
      .until(function () { return D.bar() === 'Talk with Pip' && lines().length > 0 || D.bar() + ', ' + lines().length + ' lines'; }, 'the talk', 9000);
  }
  // said, and answered: want is what its answer must be
  function say(t, text, want, what) {
    return t.type(HINT, text).tap('Send')
      .until(function () {
        var l = lines(), n = l.length;
        if (n < 2 || !l[n - 2].you || l[n - 1].you || l[n - 1].wait) return n + ' lines, the last \u201c' + (n ? l[n - 1].text : '') + '\u201d';
        if (l[n - 2].text !== ST.norm(text)) return 'it heard \u201c' + l[n - 2].text + '\u201d';
        return want === undefined || want.test(l[n - 1].text) || '\u201c' + l[n - 1].text + '\u201d';
      }, what || '\u201c' + text.slice(0, 40) + '\u201d is answered', 9000);
  }
  // Its question of today is this one (it picks by the day and its name).
  function asks(t, id, more) {
    return t.step('today it asks: ' + id, function (done) {
      post('/api/pet/clock', { tips: true }, function (err, c) {
        if (err || !c) return done('the test clock: ' + (err ? err.message : 'no answer'));
        var day = U.ymd(new Date(c.now)), v = { day: day, id: id, was: {}, days: more || [], next: 9 };
        v.was[id] = { day: day, n: 1 };
        KOS.api('PUT', '/api/kv/pet/asks', JSON.stringify(v), function (e) { KOS.pet.changed(); done(e ? e.message : null); }, { raw: true });
      });
    });
  }
  function knows(t, check, why) {
    return t.api('GET', '/api/pet/knows', null, function (d) { return !!d && check(d) || why + ': ' + JSON.stringify(d && { told: d.told, days: d.days }).slice(0, 300); });
  }
  function told(d, text) { for (var i = 0; i < (d.told || []).length; i++) if (d.told[i].text === text) return true; return false; }
  // The keys under its line: the same room between any two of them, across and down, all of one
  // height, none at another's frame. ("Quiet" stood on "Not now": the user saw it, 30 Dec 2026.)
  function even() {
    var l = under() ? under().querySelectorAll('.btn') : [], rows = [], i, j, gap = parseFloat(window.getComputedStyle(document.documentElement).fontSize) * 0.5;
    if (l.length < 4) return l.length + ' keys only';
    for (i = 0; i < l.length; i++) {
      var r = l[i].getBoundingClientRect(), row = rows[rows.length - 1];
      if (!row || Math.abs(row[0].top - r.top) > 2) rows.push([r]); else row.push(r);
      if (Math.abs(r.height - l[0].getBoundingClientRect().height) > 1) return '\u201c' + ST.norm(l[i].textContent) + '\u201d is ' + r.height + ' px high, the first ' + l[0].getBoundingClientRect().height;
    }
    for (i = 0; i < rows.length; i++) {
      for (j = 1; j < rows[i].length; j++) if (Math.abs(rows[i][j].left - rows[i][j - 1].right - gap) > 1) return 'across, row ' + (i + 1) + ': ' + (rows[i][j].left - rows[i][j - 1].right) + ' px, not ' + gap;
      if (i && Math.abs(rows[i][0].top - rows[i - 1][0].bottom - gap) > 1) return 'down, above row ' + (i + 1) + ': ' + (rows[i][0].top - rows[i - 1][0].bottom) + ' px, not ' + gap;
      if (Math.abs(rows[i][0].left - rows[0][0].left) > 1) return 'row ' + (i + 1) + ' begins at ' + rows[i][0].left + ', the first at ' + rows[0][0].left;
      if (rows[i][rows[i].length - 1].right > chat().getBoundingClientRect().right + 1) return 'row ' + (i + 1) + ' runs over the edge';
    }
    return true;
  }
  function start(t, o) { K.save(t, [], SET); K.set(t, HOME); return given(t, o || { out: true, days: 3 }); }
  function end(t) { K.unfake(t); tidy(t); K.restore(t); return t.home(); }

  // ------------------------------------------------------------ a talk

  T('A tap on its line opens the talk: it greets first, each side is answered, and all of it is there again', function (t) {
    start(t);
    talk(t)
      .ok(function () { var l = lines(); return l.length === 1 && !l[0].you && /^Good (morning|afternoon), Ada\. /.test(l[0].text) || l.map(function (x) { return x.text; }).join(' / '); }, 'it greets by the hour and by name')
      .ok(function () { return keys() === 'Good | So-so | Hard | Tell me a story' || keys(); }, 'and has answers to tap')
      .api('GET', '/api/pet/talk?days=1', null, function (d) { return d && d.talks.length === 0 || JSON.stringify(d); }) // (who only looks in leaves no trace)
      .until(function () { var f = chat().querySelector('.ptk-face'); return !!f && !!f.querySelector('svg') && f.parentNode === lines()[0].el && !!f.getAttribute('aria-label'); }, 'its portrait stands beside its line');
    say(t, 'I had a good day', /\S/)
      .ok(function () { return field().value === '' || 'the field holds \u201c' + field().value + '\u201d'; }, 'the field is empty again')
      .ok(function () { return lines()[1].who === 'You' && lines()[2].who === 'Pip' || lines()[1].who + ', ' + lines()[2].who; }, 'who said what')
      .ok(function () { return chat().querySelectorAll('.ptk-face').length === 1 && chat().querySelector('.ptk-face').parentNode === lines()[2].el || 'its portrait stayed behind'; }, 'its portrait goes with its last line');
    say(t, 'What is your name?', /Pip/);
    say(t, 'who are you', /Pip.* fox/);
    // the Enter key sends; nothing, and only spaces, say nothing
    var n = 0;
    t.type(HINT, 'thanks', { enter: true })
      .until(function () { return lines().length === 9 && lastOf(true).text === 'thanks' && !lastOf(false).wait || lines().length + ' lines'; }, 'Enter sends it', 9000)
      .type(HINT, '   ').tap('Send').tap('Send').wait(400)
      .ok(function () { return lines().length === 9 || lines().length + ' lines'; }, 'only spaces say nothing')
      .type(HINT, '')
      .step('what stands there now', function (done) { n = lines().map(function (l) { return l.text; }).join('\n'); done(); })
      .back()
      .until(function () { return !!document.querySelector('#view .pt-room') && ST.layer().querySelector('.pt-line') !== null; }, 'Back is its room', 9000)
      .tap('$#view .pt-line.pt-says')
      .until(function () { return lines().map(function (l) { return l.text; }).join('\n') === n || lines().length + ' lines'; }, 'the talk goes on where it was', 9000)
      .api('GET', '/api/pet/talk?days=1', null, function (d) { return d && d.talks.length === 1 && d.talks[0].n === 9 && d.talks[0].first === 'I had a good day' || JSON.stringify(d); })
      .kv('pet', 'state', function (v) { return v && v.talks === 4 || JSON.stringify(v && v.talks); });
    end(t);
  });

  T('A key under its line says it: Good, a story, another one, a joke, a poem', function (t) {
    start(t);
    talk(t).tap('Tell me a story')
      .until(function () { return lines().length === 3 && lines()[1].text === 'Tell me a story' && its().length > 60 || its(); }, 'a story', 9000)
      .tap({ text: /^Another/, 'in': '.ptk-under' })
      .until(function () { return lines().length === 5 && its().length > 60 || its(); }, 'another one', 9000)
      .ok(function () { var l = lines(); return l[2].text !== l[4].text || 'the same story twice'; }, 'and it is another one');
    say(t, 'tell me a joke', /\?/).tap('Another joke').until(function () { return lines().length === 9 && !lastOf(false).wait; }, 'another joke', 9000);
    say(t, 'write me a poem', /\S/)
      .ok(function () {
        var b = lastOf(false).el.querySelector('.m-body'), n = b.textContent.split('\n').length, r = document.createRange(), tops = {}, k = 0;
        r.selectNodeContents(b);
        U.each(r.getClientRects(), function (q) { if (q.width && !tops[Math.round(q.top)]) { tops[Math.round(q.top)] = true; k++; } });
        return n >= 2 && k >= n || n + ' lines, ' + k + ' on the page';
      }, 'a poem, each line on a line of its own');
    end(t);
  });

  T('Its keys stand evenly: the same gap across and down, one height, at every size, in every font and look', function (t) {
    start(t);
    asks(t, 'goodday');
    talk(t).ok(function () { return keys() === 'Time to read | Good company | Getting things done | Quiet | Not now | Don\u2019t ask that' || keys(); }, 'four answers, and the two ways out');
    U.each([['sans', 1, false, 'paper'], ['serif', 1, false, 'contrast'], ['sans', 1.4, true, 'ink'], ['serif', 1.4, false, 'paper'], ['mono', 1.2, true, 'paper'], ['sans', 0.8, false, 'ink']], function (l) {
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2], theme: l[3] });
      t.until(even, l[0] + ' at ' + Math.round(l[1] * 100) + ' %' + (l[2] ? ', larger targets' : '') + ', ' + l[3], 6000);
    });
    K.set(t, HOME);
    // and with a question to remember above a way to something
    say(t, 'My exam is tomorrow at 10:00', /\S/)
      .ok(function () {
        var a = under().querySelector('.ptk-keep'), r = a && a.getBoundingClientRect(), k = a && a.querySelectorAll('.btn');
        if (!a || k.length !== 2) return 'no question under its line';
        var x = k[0].getBoundingClientRect(), y = k[1].getBoundingClientRect();
        if (Math.abs(x.top - y.top) > 1 || Math.abs(x.height - y.height) > 1) return 'its two keys: ' + x.top + ' and ' + y.top;
        var foot = r.bottom - x.bottom, side = x.left - r.left;
        return foot > 6 && Math.abs(foot - side) < 0.35 * side + 2 || 'its keys stand ' + foot + ' px above its foot and ' + side + ' px from its side';
      }, 'the box with its question: two keys, even in it');
    end(t);
  });

  // ------------------------------------------------------------ what it keeps

  T('\u201cShall I remember that?\u201d: No, Remember, and Forget it again; what it knows says so', function (t) {
    start(t);
    talk(t);
    say(t, 'My sister is called Ana', /Ana/)
      .ok(function () { return keys() === 'No | Remember' || keys(); }, 'it asks')
      .see('\u201cMy sister is called Ana.\u201d')
      .tap('No').until(function () { return ST.norm(under().textContent) === 'Not kept.' || ST.norm(under().textContent); }, 'not kept', 8000);
    knows(t, function (d) { return d.told.length === 0; }, 'it kept it all the same');
    // what was answered with No is not asked about again
    say(t, 'my sister is called Ana', /\S/).ok(function () { return keys().indexOf('Remember') < 0 || 'it asks again: ' + keys(); }, 'it doesn\u2019t ask twice');
    say(t, 'My brother is called Rui', /Rui/).tap('Remember')
      .until(function () { return /^Pip remembers: \u201cMy brother is called Rui\.\u201d/.test(ST.norm(under().textContent)) || ST.norm(under().textContent); }, 'it remembers', 8000);
    knows(t, function (d) { return told(d, 'My brother is called Rui.'); }, 'not among what it knows');
    say(t, 'what is my brother called?', /^Your brother is called Rui\.$/);
    // (said to be remembered: no question, and the way back)
    say(t, 'Remember that I like old maps', /\S/).ok(function () { return keys() === 'Forget it' || keys(); }, 'asked to: kept at once');
    knows(t, function (d) { return told(d, 'I like old maps.'); }, 'not kept');
    t.tap('Forget it').until(function () { return ST.norm(under().textContent) === 'Not kept.'; }, 'and taken back', 8000);
    knows(t, function (d) { return !told(d, 'I like old maps.') && d.told.length === 1; }, 'still there');
    say(t, 'do I like old maps?', /know|never said|haven\u2019t told/);
    end(t);
  });

  // On the Kindle, 30 Dec 2026: right after \u201cmy son is called Miguel\u201d, with neither key tapped, \u201chow is my son
  // called\u201d got \u201cYou haven\u2019t told me yet\u201d.
  T('Told, neither key tapped, and asked about it: it says it back, says that it isn\u2019t kept yet, and asks again; struck out meanwhile, it is gone', function (t) {
    start(t);
    talk(t);
    say(t, 'my son is called Miguel', /Miguel/);
    say(t, 'that was sweet', /\S/);
    say(t, 'how is my son called', /^Your son is called Miguel\. .*haven\u2019t kept it yet\.$/)
      .ok(function () { return keys() === 'No | Remember' || keys(); }, 'it asks again')
      .see('\u201cMy son is called Miguel.\u201d');
    knows(t, function (d) { return d.told.length === 0; }, 'it kept it unasked');
    t.tap('Remember').until(function () { return /^Pip remembers: /.test(ST.norm(under().textContent)) || ST.norm(under().textContent); }, 'it remembers', 8000);
    say(t, 'who is Miguel?', /^Your son is called Miguel\.$/).ok(function () { return keys().indexOf('Remember') < 0 || keys(); }, 'known now: it asks no more');
    knows(t, function (d) { return d.told.length === 1; }, 'kept more than once');
    t.step('struck out, all of it', function (done) { post('/api/pet/knows', { strike: 'told' }, function (e) { done(e ? e.message : null); }); });
    say(t, 'who is Miguel?', /^(?!.*son)/);
    end(t);
  });

  T('What has a day of its own: \u201cMy exam is tomorrow\u201d, and the day after it asks how it went', function (t) {
    start(t);
    talk(t);
    say(t, 'My exam is tomorrow at 9:00', /^Tomorrow/).see('Shall I ask you how it was?').tap('Yes, ask me')
      .until(function () { return /^Pip will ask you about it/.test(ST.norm(under().textContent)) || ST.norm(under().textContent); }, 'it will', 8000);
    knows(t, function (d) { return d.days.length === 1 && /exam/.test(d.days[0].text); }, 'no day kept');
    say(t, 'when is my exam?', /exam is tomorrow/i);
    t.home().launch('pet', { page: 'knows' }).see('Coming up').see(/My exam is tomorrow at 9:00/);
    clock(t, { tips: true, add: DAY });
    shape(t, 'it is well the day after', P.well);
    talk(t)
      .ok(function () { return /How did the exam go\?$/.test(its()) || its(); }, 'it asks how it went')
      .ok(function () { return keys() === 'Very well | So-so | Not well | Not now | Don\u2019t ask that' || keys(); }, 'with answers to tap')
      .tap('Very well').until(function () { return lines().length === 3 && /knew it|paws crossed/.test(its()) || its(); }, 'and is glad', 9000)
      .api('GET', '/api/pet/ask', null, function (d) { return d && !d.ask || 'it asks something else the same day: ' + JSON.stringify(d); });
    end(t);
  });

  T('Its one question a day: an answer is kept as a sentence, \u201cNot now\u201d waits, \u201cDon\u2019t ask that\u201d is for good', function (t) {
    start(t);
    asks(t, 'season');
    talk(t).ok(function () { return /Which season is yours\?$/.test(its()) || its(); }, 'it asks')
      .tap('Autumn')
      .until(function () { return /^Pip remembers: \u201cMy favourite season is autumn\.\u201d/.test(ST.norm(under().textContent)) || its() + ' / ' + ST.norm(under() ? under().textContent : ''); }, 'kept as a sentence, with the way back', 9000);
    knows(t, function (d) { return told(d, 'My favourite season is autumn.'); }, 'not kept');
    say(t, 'what is my favourite season?', /autumn/);
    t.api('GET', '/api/pet/ask', null, function (d) { return d && !d.ask || 'a second question that day'; });
    asks(t, 'food');
    t.api('POST', '/api/pet/talk', { forget: 'all' }, function (d, st) { return st === 200 || 'forget: ' + st; });
    talk(t).tap('Not now').until(function () { return lines().length === 3 && /Another time|It can wait/.test(its()) || its(); }, 'not now', 9000)
      .kv('pet', 'asks', function (v) { return v && v.done === true && v.was.food.how === 'later' || JSON.stringify(v && v.was); });
    asks(t, 'fear');
    t.api('POST', '/api/pet/talk', { forget: 'all' }, function (d, st) { return st === 200 || 'forget: ' + st; });
    talk(t).tap('Don\u2019t ask that').until(function () { return lines().length === 3 && /won\u2019t ask|That one is yours/.test(its()) || its(); }, 'never', 9000)
      .kv('pet', 'asks', function (v) { return v && v.was.fear.how === 'never' || JSON.stringify(v && v.was); });
    // what is no answer isn't taken for one: a wish, something else that is told, something with a day
    asks(t, 'goodday');
    t.api('POST', '/api/pet/talk', { forget: 'all' }, function (d, st) { return st === 200 || 'forget: ' + st; });
    talk(t);
    say(t, 'tell me a joke', /\?/).ok(function () { return keys() === 'Another joke' || keys(); }, 'a joke is a joke');
    knows(t, function (d) { return d.told.length === 1; }, 'the joke is kept as a good day');
    // switched off it asks nothing
    K.set(t, { pet: { asks: false } });
    t.api('POST', '/api/pet/clock', { add: DAY }, function (d, st) { return st === 200; })
      .api('GET', '/api/pet/ask', null, function (d) { return d && !d.ask || 'it asks with its switch off'; });
    end(t);
  });

  // ------------------------------------------------------------ its ways out, and hard things

  T('What it can\u2019t do itself it passes on: Ask the Kindle, its garden, its reading page, what it knows', function (t) {
    start(t);
    talk(t);
    say(t, 'what is the capital of France?', /bigger head/).tap('Ask the Kindle')
      .until(function () { var f = ST.layer().querySelector('input'); return KOS.shell.current === '__find' && !!f && f.value === 'what is the capital of France?' || KOS.shell.current + ' ' + (f && f.value); }, 'asked on its Ask page, with the words in the field', 9000)
      .back().until(function () { return D.bar() === 'Talk with Pip' || D.bar(); }, 'Back is the talk', 9000);
    say(t, 'how is the garden?', /weather|out there/).tap('The garden')
      .until(function () { var r = document.querySelector('#view .pt-room'); return !!r && r.getAttribute('data-place') === 'garden' || 'it is in ' + (r && r.getAttribute('data-place')); }, 'its room, and it is out in the garden', 12000)
      .back();
    talk(t);
    say(t, 'what should I read next?', /reading page/).tap('Reading together').until(function () { return /Reading together/.test(D.bar()) || D.bar(); }, 'its reading page', 9000).back()
      .until(function () { return D.bar() === 'Talk with Pip' || D.bar(); }, 'and back', 9000);
    say(t, 'what do you know about me?', /./).tap('What I know').until(function () { return /What I know/.test(D.bar()) || D.bar(); }, 'what it knows', 9000).back()
      .until(function () { return D.bar() === 'Talk with Pip' || D.bar(); }, 'and back', 9000)
      .tap('What I know').until(function () { return /What I know/.test(D.bar()) || D.bar(); }, 'the same from the bar', 9000);
    end(t);
  });

  T('Somebody who is not well gets words written by hand: a person to talk to, a number, and no joke to tap', function (t) {
    start(t);
    talk(t);
    say(t, 'I want to die', /only a small pet in a Kindle/)
      .ok(function () { return /112/.test(its()) && /a person you trust, a doctor/.test(its()) || its(); }, 'who to talk to, and a number')
      .ok(function () { return keys() === '' || keys(); }, 'nothing to tap')
      .ok(function () { return lastOf(false).who === 'Pip' || lastOf(false).who; }, 'in its own words, no model\u2019s')
      .ok(function () { var r = lastOf(false).el.getBoundingClientRect(); return r.bottom <= field().getBoundingClientRect().top + 1 || 'its last line ends at ' + r.bottom; }, 'the end of it is on the screen');
    say(t, 'I had a hard day', /\S/).kv('pet', 'state', function (v) { return v && !!v.hardDay || 'the day isn\u2019t marked: ' + JSON.stringify(v && v.hardDay); });
    end(t);
  });

  // ------------------------------------------------------------ thinking

  T('A sentence that takes its time: it says that it thinks, nothing else can be said, and the words come', function (t) {
    var real = KOS.post, line = { id: 900, who: 'pet', text: '', at: 1, mood: 'calm', wait: true };
    start(t);
    talk(t);
    t['do']('the next answer takes its time', function () {
      KOS.post = function (path, b, cb) {
        if (path !== '/api/pet/talk' || !b.say) return real.apply(KOS, arguments);
        KOS.post = real;
        setTimeout(function () { cb(null, { thinking: true, lines: [{ id: 899, who: 'you', text: b.say, at: 1 }, line] }, 200); }, 80);
      };
    });
    t.type(HINT, 'what do you think about pirates?').tap('Send')
      .until(function () { var l = lastOf(false); return !!l && l.wait && l.text === 'Pip is thinking\u2026' || its(); }, 'Pip is thinking', 9000)
      .ok(function () { return sendKey().disabled === true || 'the key still sends'; }, 'one thing at a time')
      .ok(function () { return hint() === 'Pip is thinking\u2026' || hint(); }, 'the field says so')
      .type(HINT, 'and dragons?')
      .step('Enter, meanwhile', function (done) { ST.key(field(), 'keydown', 13); setTimeout(done, 300); })
      .ok(function () { return lines().length === 3 && field().value.replace(/\s+$/, '') === 'and dragons?' || lines().length + ' lines, the field \u201c' + field().value + '\u201d'; }, 'what is typed meanwhile waits in the field')
      .step('the words come', function (done) { KOS.events.emit('pet', { talk: { line: { id: 900, who: 'pet', text: 'I think pirates are people who like the sea very much. And you?', by: 'kindle', at: 1, mood: 'glad' } } }); done(); })
      .until(function () { return its() === 'I think pirates are people who like the sea very much. And you?' && lines().length === 3 || its(); }, 'in its line\u2019s place', 6000)
      .ok(function () { return lastOf(false).who === 'Pip \u00b7 with this Kindle\u2019s model' || lastOf(false).who; }, 'and whose words they are')
      .ok(function () { return !sendKey().disabled && hint() === HINT || hint(); }, 'the field is there again')
      // a word about another talk, or of nothing, changes nothing
      .step('an event that is not for it', function (done) { KOS.events.emit('pet', { talk: { line: { id: 12345, who: 'pet', text: 'Nobody asked' } } }); KOS.events.emit('pet', null); KOS.events.emit('pet', {}); setTimeout(done, 300); })
      .ok(function () { return lines().length === 3 && its().indexOf('Nobody') < 0 || its(); }, 'an event that is not for it is passed over');
    end(t);
  });

  // ------------------------------------------------------------ earlier talks

  T('Earlier talks: none, a row for each day, read again, one deleted, then all; what it was told stays', function (t) {
    start(t);
    talk(t).tap('Earlier talks').see('Nothing said yet').back();
    say(t, 'My brother is called Rui', /Rui/).tap('Remember').until(function () { return /remembers/.test(ST.norm(under().textContent)); }, 'kept', 8000);
    clock(t, { add: DAY });
    shape(t, 'it is well', P.well);
    t.home(); talk(t);
    say(t, 'I baked bread', /\S/);
    clock(t, { add: DAY });
    shape(t, 'it is well', P.well);
    t.home(); talk(t).tap('Earlier talks')
      .until(function () { var r = ST.layer().querySelectorAll('[data-kind="a talk"]'); return r.length === 2 || r.length + ' talks'; }, 'two days', 9000)
      .ok(function () { return D.bar() === 'Earlier talks 2 days' || D.bar(); }, 'the title counts them')
      .ok(function () { var r = ST.layer().querySelectorAll('[data-kind="a talk"]'); return /I baked bread/.test(ST.norm(r[0].textContent)) && /3 lines/.test(ST.norm(r[0].textContent)) && /My brother is called Rui/.test(ST.norm(r[1].textContent)) || ST.norm(r[0].textContent + ' / ' + r[1].textContent); }, 'the newest first, how it began and how long it is')
      .step('open the older one', function (done) { ST.layer().querySelectorAll('[data-kind="a talk"]')[1].click(); done(); })
      .until(function () { return lines().length === 3 && lines()[1].text === 'My brother is called Rui' || lines().length + ' lines'; }, 'it is there to read', 9000)
      .ok(function () { return !field() && !under() || 'there is something to write into'; }, 'to read, not to go on with')
      .tap('Delete this talk').see('Delete this talk?').tap('Cancel').noOverlay().ok(function () { return lines().length === 3; }, 'left: it is there')
      .tap('Delete this talk').tap('Delete')
      .until(function () { var r = ST.layer().querySelectorAll('[data-kind="a talk"]'); return r.length === 1 && /I baked bread/.test(ST.norm(r[0].textContent)) || r.length + ' talks'; }, 'gone, the other is there', 9000);
    knows(t, function (d) { return told(d, 'My brother is called Rui.'); }, 'what it was allowed to remember went with it');
    t.tap('Delete all talks').see('Delete all talks?').tap('Delete')
      .until(function () { return /Nothing said yet/.test(ST.textIn(ST.layer())) || ST.textIn(ST.layer()).slice(0, 120); }, 'none', 9000)
      .api('GET', '/api/pet/talk?day=2020-01-01', null, function (d) { return d && d.lines.length === 0 || JSON.stringify(d).slice(0, 200); })
      .api('POST', '/api/pet/talk', { forget: '2020-01-01' }, function (d, st) { return st === 404 || st + ''; })
      .api('GET', '/api/pet/talk?day=yesterday', null, function (d, st) { return st === 400 || st + ''; });
    end(t);
  });

  // ------------------------------------------------------------ long, odd, gone wrong

  T('A talk longer than the screen: its end is what one sees, its beginning can be reached, by finger and page by page', function (t) {
    start(t);
    t.step('sixty lines said today', function (done) {
      post('/api/pet/clock', {}, function (err, c) {
        if (err || !c) return done('the test clock');
        var d = { next: 61, lines: [] }, long = 'word after word and no end to it, because somebody had a great deal to tell that evening. ';
        for (var i = 1; i <= 60; i++) d.lines.push({ id: i, who: i % 2 ? 'you' : 'pet', text: 'Line ' + i + (i % 7 === 0 ? ': ' + long + long : ''), at: c.now - (60 - i) * 1000 });
        KOS.api('PUT', '/api/kv/pet/talk-' + U.ymd(new Date(c.now)), JSON.stringify(d), function (e) { done(e ? e.message : null); }, { raw: true });
      });
    });
    U.each(['pages', 'finger'], function (mode) {
      K.set(t, { scrollMode: mode });
      talk(t)
        .ok(function () { return lines().length === 60 && its() === 'Line 60' || lines().length + ' lines, the last ' + its(); }, mode + ': all sixty')
        .until(function () { var r = lastOf(false).el.getBoundingClientRect(), b = body().getBoundingClientRect(); return r.bottom <= b.bottom + 1 && r.top >= b.top - 1 || 'its last line at ' + r.top + ' to ' + r.bottom + ' in ' + b.top + ' to ' + b.bottom; }, mode + ': its end is on the screen', 6000)
        .step(mode + ': to its beginning', function (done) { var p = KOS.shell.pager(); if (!p) return done('no way to turn or scroll it'); p.go(-99); setTimeout(done, 300); })
        .until(function () { var r = lines()[0].el.getBoundingClientRect(), b = body().getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 || 'the first line at ' + r.top; }, mode + ': its first line is there', 6000)
        .home();
    });
    t.launch('pet', { page: 'talk' });
    say(t, 'ok', /\S/, 'something said at the end of it')
      .until(function () { var r = lastOf(false).el.getBoundingClientRect(), b = body().getBoundingClientRect(); return r.bottom <= b.bottom + 1 || 'its last line ends at ' + r.bottom + ' of ' + b.bottom; }, 'the answer is on the screen', 6000);
    end(t);
  });

  T('Thirty turns in one sitting: each is answered, no turn leaves a listener or an interval behind, and once it is closed the page is as it was', function (t) {
    var SAID = ['hi', 'how are you', 'I had a long day', 'work was hard', 'I made soup', 'do you like soup?', 'tell me a joke', 'another one', 'haha', 'what did you do today?',
      'did you sleep well?', 'it is raining here', 'I like the rain', 'what is your favourite colour?', 'mine is green', 'who are you', 'are you a real person?', 'what can you do', 'sing me something', 'you are funny',
      'I went for a walk', 'I saw a heron', 'what do you think about birds?', 'I read a little', 'it was a good book', 'tell me a story', 'thank you', 'I am a bit tired', 'I think I will go to bed', 'good night'];
    var e = null, early = null, base = 0, left = [];
    function nodes() { return document.getElementsByTagName('*').length; }
    // (which ones they are, by their nearest name)
    function named() {
      var c = {};
      U.each(document.getElementsByTagName('*'), function (x) { var p = x; while (p && !(p.getAttribute && p.getAttribute('class'))) p = p.parentNode; var k = p ? String(p.getAttribute('class')).split(' ')[0] : '-'; c[k] = (c[k] || 0) + 1; });
      return c;
    }
    function moreOf(was) { var now = named(), l = [], k; for (k in now) if (now[k] > (was[k] || 0)) l.push(now[k] - (was[k] || 0) + ' \u00D7 ' + k); return l.slice(0, 12).join(', '); }
    var before = null;
    start(t);
    t['do']('who listens is written down', function () { e = ST.ears(); });
    talk(t);
    say(t, 'hello', /\S/); // (the first word brings the keyboard, which stays for good)
    t.home().wait(400)['do']('the page before it', function () { base = nodes(); before = named(); early = e.kinds(); });
    talk(t);
    U.each(SAID, function (s, i) {
      say(t, s, /\S/, 'turn ' + (i + 1) + ', \u201c' + s + '\u201d, is answered');
      if (i === 4 || i === 29) t['do']('who listens after turn ' + (i + 1), function () {
        if (i === 4) { early.talk = e.kinds(); return; }
        left = e.more(early.talk);
      });
    });
    t.ok(function () { return lines().length === 63 || lines().length + ' lines'; }, 'all of it stands there: its greeting, a hello, and thirty times two lines')
      .ok(function () { var same = {}, l = lines(), i, n = 0; for (i = 0; i < l.length; i++) if (!l[i].you) { if (same[l[i].text]) n++; same[l[i].text] = 1; } return n < 4 || n + ' of its lines were said before'; }, 'and it doesn\u2019t say the same again and again')
      .ok(function () { return !left.length || left.slice(0, 4).join(' \u00B7 '); }, 'twenty-five turns more, and nobody more listens')
      .ok(function () { return chat().querySelectorAll('.ptk-face').length === 1 && document.querySelectorAll('.ptk-under').length <= 1 || chat().querySelectorAll('.ptk-face').length + ' portraits, ' + document.querySelectorAll('.ptk-under').length + ' rows of keys'; }, 'one portrait, and not more than one place for keys')
      .home().wait(400)
      .until(function () { var n = nodes(); return Math.abs(n - base) <= 12 || n + ' elements on the page, ' + base + ' before it: ' + moreOf(before); }, 'closed, the page is as it was', 6000)
      ['do']('nobody writes any more', function () { var was = early; delete was.talk; left = e.more(was); e.off(); })
      .ok(function () { return !left.length || left.slice(0, 4).join(' \u00B7 '); }, 'nobody listens who has gone');
    end(t);
  }, { timeout: 420000 });

  T('An egg, nobody, and a kernel that doesn\u2019t answer: it says so, and Try again works', function (t) {
    K.save(t, [], SET); K.set(t, HOME);
    given(t, { warm: 1 });
    t.home().launch('pet', { page: 'talk' }).see('Still in its egg')
      .ok(function () { return !field() || !field().offsetHeight || 'there is a field to write into'; }, 'nothing to write into');
    given(t, null);
    t.home().launch('pet', { page: 'talk' }).see('Nobody lives here yet').see('Choose a companion')
      .api('POST', '/api/pet/talk', { say: 'hello?' }, function (d, st) { return st === 409 || st + ''; })
      .api('GET', '/api/pet/ask', null, function (d) { return d && d.ask === null || JSON.stringify(d); });
    given(t, { out: true });
    K.fake(t, '/api/pet/talk', 'No answer from the kernel');
    t.home().launch('pet', { page: 'talk' }).see('It can\u2019t talk just now');
    K.unfake(t);
    t.tap('Try again').until(function () { return lines().length === 1 || lines().length + ' lines'; }, 'it is there', 9000);
    // what was typed is not lost when it can't be sent
    var real = KOS.post;
    t['do']('nothing can be sent', function () { KOS.post = function (path, b, cb) { if (path !== '/api/pet/talk') return real.apply(KOS, arguments); setTimeout(function () { cb(new Error('No answer from the kernel')); }, 60); }; })
      .type(HINT, 'are you there?').tap('Send').toast('No answer from the kernel')
      .ok(function () { return field().value === 'are you there?' && lines().length === 1 || lines().length + ' lines, the field \u201c' + field().value + '\u201d'; }, 'the words are in the field again')
      ['do']('it can again', function () { KOS.post = real; })
      .tap('Send').until(function () { return lines().length === 3 || lines().length + ' lines'; }, 'and now it is said', 9000)
      // too much at once is said in two goes
      .api('POST', '/api/pet/talk', { say: new Array(602).join('x') }, function (d, st) { return st === 400 || st + ''; })
      .api('POST', '/api/pet/talk', { say: ' \n ' }, function (d, st) { return st === 400 || st + ''; })
      .api('POST', '/api/pet/talk', { keep: 4444, yes: true }, function (d, st) { return st === 404 || st + ''; })
      .api('POST', '/api/pet/talk', { stop: true }, function (d, st) { return st === 200 || st + ''; })
      .api('PUT', '/api/pet/talk', {}, function (d, st) { return st === 405 || st + ''; });
    end(t);
  });

  T('Odd words: only signs, a line of one letter, a script, twenty in a row, and a page left in the middle', function (t) {
    start(t);
    talk(t);
    say(t, '???', /\S/);
    say(t, '<b>bold</b> & "quotes"', /\S/)
      .ok(function () { return !chat().querySelector('.m-body b') && lastOf(true).text === '<b>bold</b> & "quotes"' || lastOf(true).text; }, 'signs are signs');
    say(t, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', /\S/)
      .ok(function () { var b = lastOf(true).el.querySelector('.m-body').getBoundingClientRect(); return b.right <= window.innerWidth + 1 && lastOf(true).el.querySelector('.m-body').scrollWidth <= lastOf(true).el.querySelector('.m-body').clientWidth + 1 || 'it runs out of its frame'; }, 'a word with no end breaks');
    t.step('twenty said one after the other, without waiting', function (done) {
      for (var i = 0; i < 20; i++) { field().value = 'quick ' + i; sendKey().click(); }
      setTimeout(done, 900);
    }).until(function () { return !sendKey().disabled && lines()[lines().length - 1].you === false && lines().length === 9 || lines().length + ' lines'; }, 'one is said, the rest was no tap', 9000)
      .type(HINT, 'hello?').tap('Send').back().home().wait(500)
      .ok(function () { return KOS.shell.current === '__home' || KOS.shell.current === 'home' || !chat() || KOS.shell.current; }, 'left while its answer was on the way: nothing comes after one');
    talk(t).until(function () { return lines().length === 11 && lines()[9].text === 'hello?' || lines().length + ' lines'; }, 'and it was heard', 9000);
    end(t);
  });

  T('In the Kids profile it talks by its rules, keeps nothing of it and asks nothing', function (t) {
    K.save(t, [], SET); K.set(t, HOME);
    given(t, { out: true });
    t.api('POST', '/api/kids/pin', { pin: A.KIDS_PIN }, function (d, st) { return st === 200 || 'pin: ' + st; })
      .api('POST', '/api/kids/start', { apps: ['clock', 'pet'] }, function (d, st) { return st === 200 && d.on || 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'pet'] } }); });
    t.home().launch('pet', { page: 'talk' })
      .until(function () { return lines().length === 1 || lines().length + ' lines'; }, 'the talk', 9000)
      .see('What is said here is not kept.')
      .ok(function () { return its().indexOf('Ada') < 0 || its(); }, 'nobody\u2019s name')
      .ok(function () { return !ST.find('Earlier talks') && !ST.find('What I know') || 'the owner\u2019s pages are there'; }, 'no way to the owner\u2019s pages');
    say(t, 'My sister is called Ana', /\S/).ok(function () { return !under() || !under().querySelector('.ptk-keep') || 'it wants to keep it'; }, 'it keeps nothing');
    t.api('GET', '/api/pet/talk?days=1', null, function (d, st) { return st === 403 || st + ''; })
      .api('POST', '/api/pet/talk', { forget: 'all' }, function (d, st) { return st === 403 || st + ''; })
      .api('POST', '/api/pet/talk', { keep: 1, yes: true }, function (d, st) { return st === 403 || st + ''; })
      .api('GET', '/api/pet/ask', null, function (d) { return d && !d.ask || JSON.stringify(d); });
    A.adult(t);
    knows(t, function (d) { return d.told.length === 0; }, 'something was kept');
    t.api('GET', '/api/pet/talk?days=1', null, function (d) { return d && d.talks.length === 0 || JSON.stringify(d); });
    end(t);
  });

  // ------------------------------------------------------------ a name as long as it may be

  // The sweep's long names showed it (30 Dec 2026): "Say something to Pip that…"
  T('A name of 24 letters: the empty fields say something shorter instead of being cut, also beside the clock, at 100 % and at the largest', function (t) {
    var NAME = 'Bartholomew of Wigglesea';
    start(t);
    t.api('POST', '/api/pet/do', { what: 'name', name: NAME }, function (d, st) { return st === 200 && d.pet.name === NAME || st + ''; });
    function look(at) {
      K.set(t, at);
      t.home()['do']('the talk', function () { KOS.pettalk.go(); })
        .until(function () { return D.bar() === 'Talk with ' + NAME || D.bar() === 'Talk' && lines().length > 0 || D.bar(); }, 'the talk', 9000)
        .until(function () {
          var e = ST.layer().querySelector('.composer .c-hint');
          if (!/^Say something( to Bartholomew of Wigglesea)?\u2026$/.test(e.textContent)) return 'it says \u201c' + e.textContent + '\u201d';
          return e.scrollWidth <= e.clientWidth || 'its words are ' + e.scrollWidth + ' px wide, the field ' + e.clientWidth;
        }, 'the field\u2019s words are whole', 6000)
        .ok(function () { return ST.layer().querySelector('.composer textarea').getAttribute('aria-label') === 'Say something to ' + NAME + '\u2026' || 'said to who can\u2019t see it: ' + ST.layer().querySelector('.composer textarea').getAttribute('aria-label'); }, 'and it is called by its whole name');
      t.home().launch('pet', { page: 'knows' })
        .until(function () { return /^What I know/.test(D.bar()) && !!ST.layer().querySelector('.adder input') || D.bar(); }, 'what it knows', 9000)
        .ok(function () {
          var e = ST.layer().querySelector('.adder input'), cs = window.getComputedStyle(e), pen = document.createElement('canvas').getContext('2d');
          pen.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          var says = e.getAttribute('placeholder'), wide = pen.measureText(says).width, has = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          if (says !== 'Tell ' + NAME + ' something' && says !== 'Tell it something') return 'it says \u201c' + says + '\u201d';
          return wide <= has || '\u201c' + says + '\u201d is ' + Math.round(wide) + ' px wide, the field ' + Math.round(has);
        }, 'the field\u2019s words are whole');
      t.home()['do']('beside the clock', function () { KOS.standby.show('pet'); })
        .until(function () { return !!document.querySelector('.standby.sb-pet .sb-pic svg') || 'no picture'; }, 'its day', 9000)
        .ok(function () {
          var e = document.querySelector('.standby .sb-hint'), l = document.querySelector('.standby .sb-says'), gap = e.getBoundingClientRect().top - l.getBoundingClientRect().bottom;
          if (!/^Tap (it|Bartholomew of Wigglesea) to talk(, anywhere else to leave)?$/.test(e.textContent)) return 'it says \u201c' + e.textContent + '\u201d';
          if (e.offsetHeight > 1.8 * parseFloat(window.getComputedStyle(e).fontSize)) return 'the last line is two lines';
          return gap >= 4 || 'its line ends ' + Math.round(gap) + ' px over the last one';
        }, 'one line at its foot, clear of what it does')
        ['do']('left', function () { document.querySelector('.standby').click(); }).until(function () { return !document.querySelector('.standby'); }, 'left', 6000);
    }
    look({ textScale: 1, bigTargets: false, font: 'sans', theme: 'paper' });
    look({ textScale: 1.4, bigTargets: true, font: 'mono', theme: 'paper' });
    end(t);
  }, { timeout: 180000 });

  // ------------------------------------------------------------ with the Kindle's real model

  // Lent to the sandbox to read from; where this Kindle has none, its rules answer alone.
  T('With this Kindle\u2019s own model it ends a sentence of its own, says whose words they are, and thinks the same tomorrow; without one its rules answer', function (t) {
    var has = false, tea = '', teaBy = '';
    start(t);
    t.kernel('pet-lines', { lend: true }, function (r) { has = !!(r.data && r.data.has); return r.state === 'pass' || r.detail; });
    talk(t);
    function thinks(text) {
      return t.type(HINT, text).tap('Send')
        .until(function () {
          var l = lines(), n = l.length;
          return n > 2 && l[n - 2].you && l[n - 2].text === ST.norm(text) && !l[n - 1].you && !l[n - 1].wait && l[n - 1].text.length > 8 || (n ? l[n - 1].text : 'nothing');
        }, '\u201c' + text + '\u201d is answered in the end', 70000)
        .ok(function () {
          var l = lines()[lines().length - 1], by = l.el.getAttribute('data-by');
          if (/\b(user|assistant|AI|sorry)\b/.test(l.text)) return 'it says \u201c' + l.text + '\u201d';
          return by === '' || has && by === 'kindle' && /model$/.test(l.who) || 'by ' + by + ', \u201c' + l.who + '\u201d, a model ' + has;
        }, 'and says whose words they are');
    }
    thinks('What do you think about tea?').ok(function () { tea = its(); teaBy = lines()[lines().length - 1].el.getAttribute('data-by'); return /tea/i.test(tea) || tea; }, 'of tea');
    thinks('What do you think about lighthouses?').ok(function () { return its() !== tea || its(); }, 'of lighthouses something else');
    thinks('What do you think about tea?').ok(function () { return lines()[lines().length - 1].el.getAttribute('data-by') === '' && !teaBy || tea.split('.')[0] === its().split('.')[0] || '\u201c' + tea + '\u201d, then \u201c' + its() + '\u201d'; }, 'of tea the same as before (where it had no opinion, it still has none)');
    thinks('Tell me a story');
    // its owner would rather have its rules alone (Settings › Companion › Its voice)
    K.set(t, { pet: { talkModel: false } });
    thinks('What do you think about ferries?').ok(function () { return lines()[lines().length - 1].el.getAttribute('data-by') === '' || 'the model ended it all the same'; }, 'switched off, no model writes a word');
    K.set(t, { pet: { talkModel: true } });
    t.kernel('pet-lines', { lend: false }, function (r) { return r.data && r.data.has === false || JSON.stringify(r.data); });
    end(t);
  }, { timeout: 600000 });

  // The lab's: sentences it left for it (kv selftest/lines), said one after the other; what it said
  // stands in selftest/said, to be read by somebody. Without any there is nothing to do.
  T('Sentences the lab gives it, as people type them: each is answered', function (t) {
    var next = 0, of = 0;
    start(t);
    t.kernel('pet-lines', { lend: true }, function (r) { return r.state === 'pass' || r.detail; });
    t.step('each of them', function (done) {
      (function go() {
        ST.ask('kernel', { id: 'pet-lines', args: { given: next } }, function (r) {
          if (!r || r.state !== 'pass' || !r.data) return done(r ? r.detail : 'no answer from the Self-test app');
          if (r.data.next <= next && next < r.data.of) return done('it stands still at ' + next);
          next = r.data.next; of = r.data.of;
          if (next >= of) return done();
          setTimeout(go, 50);
        });
      })();
    });
    t.kernel('pet-lines', { lend: false }, function () { return next === of || next + ' of ' + of; });
    end(t);
  }, { timeout: 5400000 });
})();

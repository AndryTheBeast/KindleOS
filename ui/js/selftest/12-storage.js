/* Storage (KOS.kv, KOS.settings): quick writes to one key end with the
 * newest value on the kernel. On the Kindle three quick PUTs arrived out of
 * order and an older value won (Focus's steppers, 2026-12-18; the Settings
 * checks' font and text size, 2026-12-21), so writes go one at a time and the
 * waiting ones fold into the newest.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var T = function (name, fn, o) { ST.test('Storage', name, fn, o); };
  var clock = null; // (what the clock's test changed, put back however it ends)
  var U = KOS.util;

  // The Kindle's browser rewrites a request's body: "o" and the accent U+0301 leave as the one
  // letter U+00F3 (asked of the Kindle, 28 Dec 2026: sent 6f 301, the kernel got f3). A file
  // named with such a sign could not be deleted or renamed there, and what was kept under its
  // path was kept under another. No other browser does it, so the test also looks at what
  // leaves the page: none of those signs as itself.
  T('What a page sends arrives letter for letter: an accent as a sign of its own, a kana with its mark, an Ångström sign, an emoji; and a file named so is deleted and renamed', function (t) {
    var WORDS = { nfd: 'Robo\u0301tica', kana: '\u304b\u3099', sign: '\u212b', smile: '\ud83d\ude00', plain: '\u00e9 \u00e3 \u00f1 \u2014 \u201cquoted\u201d', greek: '\u1f71' },
      sent = [], real = XMLHttpRequest.prototype.send, FILE = 'documents/Selftest Robo\u0301tica nfd.txt', NEW = 'documents/Selftest Coraça\u0303o nfd.txt';
    function codes(s) { var a = [], i; for (i = 0; i < s.length; i++) a.push(s.charCodeAt(i).toString(16)); return a.join(' '); }
    function same(v) { for (var k in WORDS) if (WORDS.hasOwnProperty(k) && (!v || v[k] !== WORDS[k])) return k + ': sent ' + codes(WORDS[k]) + ', came back ' + codes(String(v && v[k])); return true; }
    function names(dir, cb) { KOS.get('/api/fs/list?path=' + encodeURIComponent(dir), function (e, d) { var l = d || [], o = []; U.each(l, function (f) { o.push(f.name); }); if (!o.length) o.push('(no list: ' + (e ? e.message : JSON.stringify(d).slice(0, 120)) + ')'); cb(o); }); }
    t['do']('watch what leaves', function () {
      XMLHttpRequest.prototype.send = function (b) { if (typeof b === 'string') sent.push(b); return real.apply(this, arguments); };
    });
    t.step('keep it, and read it back from the kernel', function (done) {
      KOS.api('PUT', '/api/kv/selftest/exact', WORDS, function (err) {
        if (err) return done(err.message);
        KOS.get('/api/kv/selftest/exact', function (e2, v) { var r = same(v); done(e2 ? e2.message : r === true ? null : r); });
      });
    })
      .ok(function () {
        var b = sent.join('\n');
        if (b.indexOf('\\u0301') < 0 || b.indexOf('\\u3099') < 0 || b.indexOf('\\u212b') < 0 || b.indexOf('\\ud83d\\ude00') < 0) return 'not written as \\uXXXX: ' + b.slice(0, 200);
        if (/[\u0300-\u036f\u3099\u212b\ud800-\udfff]/.test(b)) return 'a sign the Kindle\u2019s browser rewrites left the page as itself';
        return b.indexOf('\u00e9 \u00e3 \u00f1 \u2014 \u201cquoted\u201d') > -1 || 'plain letters with accents were escaped too: ' + b.slice(0, 200);
      }, 'what the Kindle would rewrite leaves as \\uXXXX; é, ã and ñ as themselves')
      .kv('selftest', 'exact', function (v) { return same(v); });
    // a file whose name has the accent as a sign of its own: its path comes in a body
    t.api('POST', '/api/fs/write?path=' + encodeURIComponent(FILE), 'a text', null, { raw: true })
      .step('rename it, by a body', function (done) {
        KOS.post('/api/fs/rename', { from: FILE, to: NEW }, function (err) {
          if (err) return done('rename: ' + err.message);
          names('documents', function (l) { done(l.indexOf(NEW.slice(10)) > -1 && l.indexOf(FILE.slice(10)) < 0 ? null : 'after the rename: ' + l.join(' | ')); });
        });
      })
      .step('delete it, by a body', function (done) {
        KOS.post('/api/fs/delete', { path: NEW }, function (err) {
          if (err) return done('delete: ' + err.message);
          names('documents', function (l) { done(l.indexOf(NEW.slice(10)) < 0 ? null : 'still there: ' + l.join(' | ')); });
        });
      })
      ['do']('as it was', function () { XMLHttpRequest.prototype.send = real; KOS.kv('selftest').del('exact'); });
  });

  // The Kindle's browser ends a script that runs for about ten seconds, without a word. The next
  // question to the kernel used to be asked after an answer's events were handled: one handler
  // ended that way and the page never heard the kernel again (28 Dec 2026: no lock, no news, and
  // kosd started Amazon's programs for a KindleOS it took for gone).
  T('The page’s line to the kernel: the next question is on its way before an answer is handled; a handler that throws doesn’t stop it; a line that went dead is taken up again and nothing said meanwhile is lost', function (t) {
    var got = [], asking = [];
    function hear(d) { got.push(d && d.word); asking.push(KOS.events.asking()); if (d && d.word === 'throw') throw new Error('a handler that fails'); }
    function heard(w) { return function () { return got.indexOf(w) > -1 || 'heard so far: ' + (got.join(', ') || 'nothing'); }; }
    t['do']('listen', function () { KOS.events.on('selftest', hear); })
      .kernel('event', { word: 'one' })
      .until(heard('one'), 'the page heard the kernel', 8000)
      .ok(function () { return asking[got.indexOf('one')] === true || 'not yet asked while the handler ran'; }, 'the next question was on its way while it was handled')
      .kernel('event', { word: 'throw' })
      .until(heard('throw'), 'a handler that throws got its word', 8000)
      .kernel('event', { word: 'two' })
      .until(heard('two'), 'and the next word arrives all the same', 8000)
      ['do']('the line as a handler ended by the browser left it', function () { KOS.events.lose(); })
      .kernel('event', { word: 'meanwhile' })
      .wait(2500)
      .ok(function () { return got.indexOf('meanwhile') < 0 || 'heard on a dead line?'; }, 'a dead line hears nothing')
      .ok(function () { return KOS.events.watch() === false || 'taken up after a few seconds'; }, 'a line quiet for seconds is left alone')
      .ok(function () { return KOS.events.watch(Date.now() + 120000) === true || 'not taken up'; }, 'quiet for two minutes, it is taken up again')
      .until(heard('meanwhile'), 'and what was said meanwhile arrives', 8000)
      .ok(function () { var n = 0; U.each(got, function (w) { if (w === 'meanwhile') n++; }); return n === 1 || 'heard ' + n + ' times'; }, 'once')
      .kernel('event', { word: 'three' })
      .until(heard('three'), 'the line goes on', 8000)
      .wait(1200)
      .ok(function () { var n = 0; U.each(got, function (w) { if (w === 'three') n++; }); return n === 1 || 'heard ' + n + ' times: two lines ask at once'; }, 'one line, not two')
      ['do']('as it was', function () { KOS.events.off('selftest', hear); });
  }, { after: function () { KOS.events.watch(Date.now() + 120000); } });

  // The same kind as the page's line above: a clock told every minute set its next minute after
  // its listener had run. One listener that threw (or was ended by the browser) and that clock
  // stood still; and a clock put right told nobody after the one that threw (28 Dec 2026).
  T('A clock told every minute goes on after its listener threw: the next minute is set before it is told, and the clocks after it are told too', function (t) {
    var real = window.setTimeout, was = KOS.time.offsetMs, a = 0, b = 0, boom = false, stopA = null, stopB = null;
    clock = { real: real, was: was, stop: function () { if (stopA) stopA(); if (stopB) stopB(); } };
    function told(to) { // how many minutes were set while every clock was told, and what came out of it
      var n = 0, threw = '';
      // (a next minute, and no other long wait: the 30 s a request may take was counted with them, 29 Dec 2026)
      window.setTimeout = function (fn, ms) {
        var d = KOS.time.now();
        if (Math.abs(ms - ((60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 50)) < 100 && ms !== 30000) n++;
        return real.call(window, fn, ms);
      };
      try { KOS.time.set(to); } catch (e) { threw = String(e && e.message || e); }
      window.setTimeout = real;
      return { set: n, threw: threw };
    }
    t['do']('two listeners; the first one can throw', function () {
      stopA = KOS.time.everyMinute(function () { a++; if (boom) throw new Error('selftest: a listener that throws'); }, true);
      stopB = KOS.time.everyMinute(function () { b++; }, true);
    })
      .ok(function () { return a === 1 && b === 1 || a + ' and ' + b; }, 'each is told once, at the start')
      .ok(function () {
        var calm = told(was + 1), n1 = a + '/' + b;
        boom = true;
        var hit = told(was + 2), n2 = a + '/' + b;
        boom = false;
        if (n1 !== '2/2') return 'the clock put right told them ' + n1 + ' times';
        if (hit.threw) return 'the fault went on to whoever put the clock right: ' + hit.threw;
        if (n2 !== '3/3') return 'after the one that threw, the next was not told: ' + n2;
        return hit.set === calm.set || 'with nobody throwing ' + calm.set + ' next minutes were set, with one throwing ' + hit.set;
      }, 'one throws: nobody else notices, every clock is told, and every next minute is set, its own too')
      ['do']('the clock as it was', function () { told(was); stopA(); stopB(); stopA = stopB = null; })
      .ok(function () { var n = a + b; told(was + 1); told(was); return a + b === n || 'a stopped clock was told'; }, 'stopped: told no more');
  }, { after: function () {
    if (!clock) return;
    window.setTimeout = clock.real;
    clock.stop();
    if (KOS.time.offsetMs !== clock.was) KOS.time.set(clock.was);
    clock = null;
  } });

  T('Quick writes to one key: the kernel ends with the newest, every callback runs, a delete in between counts', function (t) {
    var db = KOS.kv('ststorage'), calls = 0;
    t['do']('five puts at once', function () {
      for (var i = 1; i <= 5; i++) db.put('n', { v: i }, function (err) { if (!err) calls++; });
    })
      .until(function () { return calls === 5 || calls + ' callbacks'; }, 'every callback ran', 15000)
      .kv('ststorage', 'n', function (v) { return v && v.v === 5 || JSON.stringify(v); })
      .ok(function () { return db.peek('n', {}).v === 5; }, 'the cached value is the newest')
      ['do']('a put, a delete and a put', function () {
        calls = 0;
        db.put('n', { v: 6 }, function () { calls++; });
        db.del('n', function () { calls++; });
        db.put('n', { v: 7 }, function () { calls++; });
      })
      .until(function () { return calls === 3; }, 'three callbacks', 15000)
      .kv('ststorage', 'n', function (v) { return v && v.v === 7 || JSON.stringify(v); })
      ['do']('a put, then a delete last', function () {
        calls = 0;
        db.put('n', { v: 8 }, function () { calls++; });
        db.del('n', function () { calls++; });
      })
      .until(function () { return calls === 2; }, 'two callbacks', 15000)
      .kv('ststorage', 'n', function (v) { return v === null || v === undefined || JSON.stringify(v); })
      ['do']('an object changed after its put', function () {
        var o = { v: 9 };
        calls = 0;
        db.put('n', { v: 'first' });
        db.put('n', o, function () { calls++; });
        o.v = 'changed later';
      })
      .until(function () { return calls === 1; }, 'its callback', 15000)
      .kv('ststorage', 'n', function (v) { return v && v.v === 9 || JSON.stringify(v); })
      .step('clean up', function (done) { db.del('n', function () { done(); }); });
  });

  T('Read while a write is on its way: the write stands, though the kernel answers from before it', function (t) {
    var A = 'com.andrythebeast.selftest', db = KOS.kv(A), api = KOS.api, get = KOS.get;
    t.step('put, and ask at once: the answer is the old one, and comes after the write', function (done) {
      db.put('race', { n: 1 }, function () {
        var put = null, answer = null;
        function back() { KOS.api = api; KOS.get = get; }
        KOS.api = function (m, p, b, cb, o) { if (m === 'PUT' && /\/race$/.test(p)) { put = function () { cb(null, { ok: true }, 200); }; return; } return api.call(KOS, m, p, b, cb, o); };
        KOS.get = function (p, cb, o) { if (/\/race$/.test(p)) { answer = function () { cb(null, { n: 1 }, 200); }; return; } return get.call(KOS, p, cb, o); };
        db.put('race', { n: 2 });
        db.get('race', function (err, v) {
          back();
          done(v && v.n === 2 && db.peek('race', null).n === 2 ? null : 'read ' + JSON.stringify(v) + ', kept ' + JSON.stringify(db.peek('race', null)));
        }, null);
        if (!put || !answer) { back(); return done('not asked: put ' + !!put + ', get ' + !!answer); }
        put();
        answer();
      });
    })
      .step('clean up', function (done) { db.del('race', function () { done(); }); });
  });

  T('Quick settings changes: the kernel ends with the newest, every callback runs, other keys kept', function (t) {
    var S = KOS.settings, font0 = 'sans', scale0 = 1, calls = 0, looks = 0, took = 0;
    t['do']('remember', function () { font0 = S.get('font', 'sans'); scale0 = S.get('textScale', 1); })
      ['do']('four fonts and a text size at once', function () {
        var fonts = ['serif', 'mono', 'sans', 'serif'], began = Date.now();
        looks = KOS.shell.looks || 0;
        for (var i = 0; i < fonts.length; i++) S.set('font', fonts[i], function (err) { if (!err) calls++; });
        S.set({ textScale: 1.2 }, function (err) { if (!err) calls++; });
        took = Date.now() - began;
      })
      // (each change drew Home and the bottom bar anew at once: over nine seconds on the Kindle,
      // whose browser ends a script at about ten: 28 Dec 2026)
      .ok(function () { return took < 3000 || 'setting them took ' + took + ' ms'; }, 'five changes are set in a moment')
      .until(function () { return calls === 5 || calls + ' callbacks'; }, 'every callback ran', 15000)
      .ok(function () { return (KOS.shell.looks || 0) - looks === 1 || 'drawn ' + ((KOS.shell.looks || 0) - looks) + ' times'; }, 'the new look was drawn once, not five times')
      .ok(function () { var b = document.body.className; return (/(^| )f-serif( |$)/.test(b) && /(^| )big-text( |$)/.test(b)) || 'the page’s classes: ' + b; }, 'and it is the last one asked for: the serif, at the larger size')
      .ok(function () { return !S.pending() || 'still sending'; }, 'nothing left to send')
      .setting('font', function (v) { return v === 'serif'; })
      .setting('textScale', function (v) { return v === 1.2; })
      ['do']('put them back', function () { S.set({ font: font0, textScale: scale0 }); })
      .setting('font', function (v) { return v === font0; })
      .setting('textScale', function (v) { return v === scale0; });
  });
  // (the Kindle's browser answers null there, and the look at a screen threw
  // at every "a · b" that broke at its dot: kos.js, KOS.boxed)
  ST.test('Shell', 'A stretch of text that has no box measures as nothing, never as null: a space between two paragraphs, a space where a line ends, a range of nothing; and a word still has its own box', function (t) {
    t.ok(function () {
      var d = document.createElement('div'), r = document.createRange(), said = [], a, w, at;
      d.style.cssText = 'position:absolute;left:0;top:0;width:60px;visibility:hidden';
      d.innerHTML = '<p>x</p> <p>y</p><span>aaaaaaaa \u00B7 bbbbbbbbbbbb</span>';
      document.body.appendChild(d);
      function box(what) {
        var b = r.getBoundingClientRect();
        if (!b || typeof b.width !== 'number') { said.push(what + ' measures as ' + b); return { width: -1 }; }
        return b;
      }
      try {
        r.selectNodeContents(d.childNodes[1]);
        if (box('the space between two paragraphs').width > 0) said.push('the space between two paragraphs has a width');
        w = d.lastChild.firstChild; at = w.nodeValue.indexOf('\u00B7');
        r.setStart(w, at - 1); r.setEnd(w, at);
        box('the space before a dot that begins a line');
        r.setStart(w, 0); r.setEnd(w, 0);
        box('a range of nothing');
        r.setStart(w, 0); r.setEnd(w, 8);
        a = box('a word');
        if (!(a.width > 10)) said.push('a word of eight letters is ' + a.width + ' px wide');
        // and what the Kindle's browser does, played here: null in, a box of nothing out
        a = KOS.boxed(function () { return null; }).call(r);
        if (!a || a.width !== 0 || a.height !== 0 || a.top !== 0) said.push('a null is passed on as ' + JSON.stringify(a));
        a = KOS.boxed(function () { return { width: 7 }; }).call(r);
        if (!a || a.width !== 7) said.push('a real box is not passed on');
        if (!Range.prototype.kosBoxed) said.push('the shell has not mended it');
      } finally { document.body.removeChild(d); }
      return said.length ? said.join('; ') : true;
    }, 'every one of them is a box, of nothing or of its own');
  });
})();

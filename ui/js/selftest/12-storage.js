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
    var S = KOS.settings, font0 = 'sans', scale0 = 1, calls = 0;
    t['do']('remember', function () { font0 = S.get('font', 'sans'); scale0 = S.get('textScale', 1); })
      ['do']('four fonts and a text size at once', function () {
        var fonts = ['serif', 'mono', 'sans', 'serif'];
        for (var i = 0; i < fonts.length; i++) S.set('font', fonts[i], function (err) { if (!err) calls++; });
        S.set({ textScale: 1.2 }, function (err) { if (!err) calls++; });
      })
      .until(function () { return calls === 5 || calls + ' callbacks'; }, 'every callback ran', 15000)
      .ok(function () { return !S.pending() || 'still sending'; }, 'nothing left to send')
      .setting('font', function (v) { return v === 'serif'; })
      .setting('textScale', function (v) { return v === 1.2; })
      ['do']('put them back', function () { S.set({ font: font0, textScale: scale0 }); })
      .setting('font', function (v) { return v === font0; })
      .setting('textScale', function (v) { return v === scale0; });
  });
})();

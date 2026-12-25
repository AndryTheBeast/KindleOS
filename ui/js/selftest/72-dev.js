/* Live from your computer (Store › ⋯): an app folder served by
 * `kosbridge dev <folder>` on the computer. The page, Live reload (a
 * setting), Get it now, opening the app, its console going to the bridge.
 *
 * The self-test's sandbox kernel is never paired with kosbridge, so here the
 * page says so, and the second test ends with a note. The whole way (a folder
 * served, a save reloading the open app, the console on the computer) is
 * checked by hand with the stand-in kosbridge in the round's check; the
 * kernel's side is TestDevAppFromTheBridge, the bridge's TestDevServesAFolder.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily;
  var T = function (name, fn, o) { ST.test('Live apps', name, fn, o); };
  ST.alike('store', /^switch .+$/, 'a switch');

  function openPage(t) {
    return t.launch('store')
      .tap('More')
      .tap('Live from your computer')
      .until(function () { return D.bar() === 'Live from your computer'; }, 'the page');
  }

  T('Store › Live from your computer: the page, Live reload, what kosbridge serves', function (t) {
    var st = null;
    t.api('GET', '/api/dev', null, function (d) { st = d; return typeof d.paired === 'boolean' || JSON.stringify(d); });
    openPage(t)
      .see('Make a Store app on your computer and see it here as you work')
      .see('kosbridge dev path/to/your-app')
      .see('The folder needs a manifest.json with an id such as com.you.app')
      .tap('switch Live reload')
      .setting('dev.live', function (v) { return v === true; })
      .tap('switch Live reload')
      .setting('dev.live', function (v) { return v === false; })
      .until(function () {
        var txt = ST.norm(ST.textIn());
        if (!st.paired) return txt.indexOf('Not paired with kosbridge') >= 0 || 'no “Not paired”';
        return txt.indexOf('Nothing served yet') >= 0 || txt.indexOf('updated ') >= 0 || 'neither served nor “Nothing served yet”: ' + txt.slice(0, 160);
      }, 'it says what kosbridge serves')
      .api('GET', '/api/dev', null, function (d) { return d.live === false || JSON.stringify(d); })
      // Get it now: an app when kosbridge serves one, else what's wrong
      .tap('Get it now')
      .toast(/./)
      // a console line goes to kosbridge (502 when there is none to take it)
      .api('POST', '/api/dev/log', { app: 'com.example.st', level: 'log', text: 'self-test' }, function (d, s) { return s === 200 || s === 502 || 'log: ' + s; });
  });

  T('With an app served: Get it now, open it, its console reaches kosbridge', function (t) {
    var served = null;
    t.step('what kosbridge serves', function (done) {
      KOS.post('/api/dev/pull', {}, function (err, r) {
        served = err ? null : r;
        if (!served) {
          // nothing served (no `kosbridge dev` running): the rest can't run
          t.notes.push('no app served by kosbridge dev: ' + (err ? err.message : '?'));
          for (var i = 0; i < t.q.length; i++) if (t.q[i].label === 'what kosbridge serves') { t.q.splice(i + 1); break; }
        }
        done();
      });
    });
    openPage(t)
      .tap('Get it now')
      .toast(/ is up to date$/)
      .until(function () { return served && ST.pick(served.name); }, 'the app is listed');
    ST.sa.tapEl(t, 'the served app', function () { return ST.pick(served.name); })
      .until(function () { return KOS.shell.current === served.id && !!ST.layer().querySelector('iframe.app-frame'); }, 'the app opens')
      .step('its console reaches kosbridge', function (done) {
        KOS.post('/api/dev/log', { app: served.id, level: 'log', text: 'self-test says hello' }, function (err) { done(err ? 'log: ' + err.message : null); });
      });
  });
})();

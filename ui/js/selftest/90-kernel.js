/* The kernel's own work, with nothing on screen: the lock screen cycle and
 * drawing, automatic backups, the battery saver and log, Stay on top,
 * device events, calendar refreshes, KOReader progress and Receive's phone
 * side. Each runs in the kernel against this sandbox (kernel/selftest_checks.go);
 * a Go test makes sure every check there is listed here.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var checks = [
    ['lock-cycle', 'Lock screen: lock, sleep, wake and unlock'],
    ['lock-styles', 'Lock screen: every style, card and screen size draws'],
    ['auto-backup', 'Daily backup and its push'],
    ['battery-saver', 'Battery saver turns Wi‑Fi off when idle and back on'],
    ['battery-log', 'Battery history is recorded'],
    ['sticky', 'Stay on top comes back only over the Kindle Home'],
    ['status-events', 'Device changes reach the shell as events'],
    ['feeds-refresh', 'Calendar subscriptions refresh in the background'],
    ['koreader', 'KOReader reading progress is read'],
    ['drop-phone', 'Receive, seen from a phone']
  ];
  KOS.util.each(checks, function (c) {
    ST.test('Kernel', c[1], function (t) {
      t.kernel(c[0], {}, function (r) {
        if (r.state === 'pass') { t.notes.push(r.detail || ''); return true; }
        return r.state + ': ' + r.detail;
      });
    }, { timeout: 180000 });
  });
  // Inside the sandbox its own Self-test routes answer too, without starting
  // anything: there is no sandbox in a sandbox.
  ST.test('Kernel', 'The self-test routes inside the sandbox refuse to nest', function (t) {
    t.api('POST', '/api/selftest/start', {}, function (d, st) { return st === 400 ? true : 'start answered ' + st; })
      .api('GET', '/api/selftest/coverage', null, function (d, st) { return st === 409 ? true : 'coverage answered ' + st; })
      .api('GET', '/api/selftest/kernel', null, function (d) { return d && d.length >= 10 && d[0].id === 'lock-cycle' ? true : 'list: ' + JSON.stringify(d); })
      .api('POST', '/api/selftest/kernel/lock-cycle', {}, function (d, st) { return st === 409 ? true : 'a kernel check answered ' + st; })
      .api('GET', '/api/selftest/device', null, function (d) { return d && d.sim === true && d.checks.length > 20 ? true : 'device list: ' + JSON.stringify(d).slice(0, 120); })
      .api('POST', '/api/selftest/device/status', {}, function (d) { return d && d.state === 'skip' ? true : 'a device check in the simulator: ' + JSON.stringify(d); })
      .api('POST', '/api/selftest/device/nothing', {}, function (d) { return d && d.state === 'fail' && /no such check/.test(d.detail) ? true : JSON.stringify(d); })
      .api('GET', '/api/selftest/device/status', null, function (d, st) { return st === 405 ? true : 'GET answered ' + st; })
      .api('POST', '/api/selftest/stop', {}, function (d) { return d && d.ok === true; });
  });
  // "draw the lock screen now" (for scripts; the shell itself never asks)
  ST.test('Kernel', 'The lock screen can be drawn on request', function (t) {
    t.kernel('device-log', { clear: true })
      .api('POST', '/api/lockscreen/show', {}, function (d) { return d && d.ok === true; })
      .step('the Kindle was asked to show it', function (done) {
        var end = Date.now() + 8000;
        (function poll() {
          ST.ask('kernel', { id: 'device-log', args: {} }, function (r) {
            var calls = (r && r.data) || [];
            for (var i = 0; i < calls.length; i++) if (/^show /.test(calls[i])) return done();
            if (Date.now() > end) return done('the device log has no picture shown: ' + JSON.stringify(calls).slice(0, 200));
            setTimeout(poll, 400);
          });
        })();
      });
  });
  // Leaving for the Kindle's own Home (the shell's "Kindle UI" path ends
  // here): the Kindle is asked to switch, and Stay on top waits until
  // KindleOS says hello again.
  ST.test('Kernel', 'Leaving for the Kindle Home asks the Kindle to switch', function (t) {
    function logHas(re, what) {
      return t.step(what, function (done) {
        var end = Date.now() + 6000;
        (function poll() {
          ST.ask('kernel', { id: 'device-log', args: {} }, function (r) {
            var calls = (r && r.data) || [];
            for (var i = 0; i < calls.length; i++) if (re.test(calls[i])) return done();
            if (Date.now() > end) return done(what + ': ' + JSON.stringify(calls).slice(0, 200));
            setTimeout(poll, 300);
          });
        })();
      });
    }
    t.kernel('device-log', { clear: true });
    t.api('POST', '/api/system/exit', {}, function (d) { return d && d.ok === true; });
    logHas(/^exit$/, 'the Kindle was asked to show its Home');
    t.api('POST', '/api/system/hello', {}, function (d, st) { return st === 200 ? true : 'hello answered ' + st; });
  });
  // an update asks for the new shell by its stamp; anything else is refused
  // (and the page the test runs in isn't loaded again)
  ST.test('Kernel', 'Loading the shell again wants a proper stamp', function (t) {
    t.api('POST', '/api/system/reload', { stamp: '../x' }, function (d, st) { return st === 400 ? true : 'answered ' + st; })
      .api('GET', '/api/system/reload', null, function (d, st) { return st === 400 ? true : 'a GET answered ' + st; });
  });
  // the tools the suites use answer too
  ST.test('Kernel', 'The stand-in services and the fake Kindle keep their logs', function (t) {
    t.kernel('fixtures-log', {}, function (r) { return r.state === 'pass' && r.data && r.data.length > 0 ? true : 'no log'; })
      .kernel('device-log', {}, function (r) { return r.state === 'pass' && r.data && r.data.length > 0 ? true : 'no log'; });
  });
})();

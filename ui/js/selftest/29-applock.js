/* App lock (kernel/applock.go, KOS.appLock in shell.js, Settings › App lock):
 * setting the PIN, picking the apps, a locked app asking for the PIN (a wrong
 * one, Cancel, the right one), what stays hidden (Home's widget, Today, Find,
 * Notifications), changing the PIN (the old one first), turning it off.
 * Every test starts and ends with App lock off. */
(function () {
  'use strict';
  if (!window.ST || !ST.kit) return;
  var U = KOS.util, K = ST.kit;
  var T = function (name, fn, o) { ST.test('App lock', name, function (t) { off(t); fn(t); return off(t); }, o); };
  var PIN = '1357', PIN2 = '24680';

  function msg() { return K.text('.pin-msg'); }
  function padTitle() { return K.text('.pin-pad h2'); }
  function digits(t, s) {
    return t.step('enter ' + s.replace(/\d/g, '•') + ' on the keypad', function (done) {
      for (var i = 0; i < s.length; i++) {
        var tds = K.all('.pin-keys td'), hit = null;
        for (var j = 0; j < tds.length; j++) if (ST.norm(tds[j].textContent) === s.charAt(i)) hit = tds[j];
        if (!hit) return done('no key ' + s.charAt(i) + ' on the keypad');
        hit.click();
      }
      setTimeout(function () { done(); }, 100);
    });
  }
  function padBtn(t, label) { return t.tap({ text: label, 'in': '#overlay .pin-pad' }); }
  // App lock off, whatever a test left (the PIN may be either one, or unknown)
  function off(t) {
    return t.step('App lock is off', function (done) {
      var pins = [PIN, PIN2], i = 0;
      (function next() {
        KOS.post('/api/applock/off', { pin: pins[i] }, function (err) {
          if (!err) return KOS.appLock.refresh(function () { KOS.settings.apply({ appLock: { apps: [] } }); done(); });
          if (++i < pins.length) return next();
          KOS.api('DELETE', '/api/secrets/appLockPin', null, function () {
            KOS.post('/api/applock/off', {}, function (e2) { KOS.appLock.refresh(function () { KOS.settings.apply({ appLock: { apps: [] } }); done(e2 ? e2.message : null); }); });
          });
        });
      })();
    });
  }
  // a PIN and locked apps, straight through the kernel
  function lock(t, apps) {
    return t.step('lock ' + apps.join(', ') + ' (PIN ' + PIN.replace(/\d/g, '•') + ')', function (done) {
      KOS.post('/api/applock/pin', { pin: PIN }, function (err) {
        if (err) return done('pin: ' + err.message);
        KOS.post('/api/applock/apps', { pin: PIN, apps: apps }, function (e2, out) {
          if (e2) return done('apps: ' + e2.message);
          KOS.settings.apply({ appLock: { apps: out.apps } });
          KOS.appLock.refresh(function () { done(); });
        });
      });
    });
  }
  function api(check, what) {
    return function (t) { return t.api('GET', '/api/applock', null, function (d) { return check(d) ? true : (what || 'applock') + ': ' + JSON.stringify(d); }); };
  }

  T('Settings: set a PIN (twice, a mismatch refused), then lock apps; the summary counts them', function (t) {
    t.launch('settings', { section: 'applock' })
      .until(function () { return !!K.row('PIN'); }, 'the App lock page')
      .ok(function () { return K.sub(K.row('PIN')) === 'Not set yet: 4 to 8 digits'; }, 'no PIN yet')
      .see('Set a PIN, then pick the apps to lock.')
      .ok(function () { return !K.row('Journal'); }, 'no apps before a PIN')
      .tap('PIN')
      .ok(function () { return padTitle() === 'Choose a PIN'; }, 'Choose a PIN');
    digits(t, PIN);
    padBtn(t, 'Next');
    t.until(function () { return padTitle() === 'Enter it again'; }, 'Enter it again');
    digits(t, '1111');
    padBtn(t, 'Save');
    t.until(function () { return msg() === 'That doesn’t match the first one.'; }, 'a mismatch is refused');
    digits(t, PIN);
    padBtn(t, 'Save');
    t.toast('PIN saved')
      .noOverlay()
      .ok(function () { return K.sub(K.row('PIN')) === 'Set. Tap to change it.'; }, 'the PIN is set')
      .see('Locked apps')
      .ok(function () { return !K.row('Self-test') && !!K.row('Journal') && !!K.row('Notes'); }, 'every app but the Self-test');
    api(function (d) { return d.hasPin && d.apps.length === 0; })(t);
    t.tap('switch Journal')
      .toast('Journal is locked')
      .tap('switch Notes')
      .toast('Notes is locked');
    api(function (d) { return d.apps.join(',') === 'journal,notes'; })(t);
    t.tap('switch Notes')
      .toast('Notes is unlocked');
    api(function (d) { return d.apps.join(',') === 'journal'; })(t);
    t.back()
      .until(function () { var r = K.row('App lock'); return r && /1 app/.test(r.textContent); }, 'Settings says 1 app');
  });

  T('A locked app asks for the PIN: a wrong one, Cancel, then the right one; a page on top doesn’t ask again', function (t) {
    lock(t, ['journal']);
    t.home()
      .do(function () { KOS.shell.launch('journal'); })
      .until(function () { return padTitle() === 'Journal is locked'; }, 'the PIN pad')
      .ok(function () { return msg() === 'Enter the App lock PIN to open it.' && KOS.shell.current !== 'journal'; }, 'Journal isn’t open yet');
    // (written again at the first digit, it broke into “open / it.”)
    digits(t, '9');
    t.ok(function () { var m = K.one('.pin-msg').textContent; return m.indexOf('open\u00A0it.') > 0 || m; }, 'the hint keeps its last two words together');
    digits(t, '999');
    padBtn(t, 'Unlock');
    t.until(function () { return msg() === 'That’s not the PIN.'; }, 'a wrong PIN is refused');
    padBtn(t, 'Cancel');
    t.noOverlay()
      .ok(function () { return KOS.shell.current !== 'journal'; }, 'Cancel: Journal stays closed')
      .do(function () { KOS.shell.launch('journal'); });
    digits(t, PIN);
    padBtn(t, 'Unlock');
    t.until(function () { return KOS.shell.current === 'journal'; }, 'the right PIN opens Journal')
      .do(function () { KOS.shell.launch('settings', { section: 'about', only: true }, { stack: true }); })
      .until(function () { return KOS.shell.current === 'settings'; }, 'a page on top')
      .back()
      .until(function () { return KOS.shell.current === 'journal' && !K.one('.pin-pad'); }, 'Back: Journal, no PIN asked')
      .do(function () { KOS.shell.launch('journal', null, { stack: true }); })
      .ok(function () { return !K.one('.pin-pad'); }, 'opened again while it’s open: no PIN');
    // an unlocked app still opens straight away
    t.launch('calculator')
      .until(function () { return KOS.shell.current === 'calculator' && !K.one('.pin-pad'); }, 'Calculator opens at once');
  });

  T('What a locked app holds stays out of sight: Home’s widget, Today, Find, Notifications', function (t) {
    var secret = 'ST zqxlocked';
    K.save(t, ['todo/items', 'notify/dismissed'], ['homeWidgetIds', 'homeWidgets']);
    K.put(t, 'todo', 'items', [{ id: 'al1', text: secret, done: false, due: K.ymd(0), priority: 0, list: 'Personal', created: 1 }]);
    K.put(t, 'notify', 'dismissed', {});
    K.set(t, { homeWidgets: true, homeWidgetIds: ['tasks', 'weather'] });
    // unlocked: it shows everywhere
    t.home()
      .until(function () { var w = K.one('.widget[data-widget="tasks"]'); return w && w.textContent.indexOf('zqxlocked') > -1; }, 'the Tasks widget shows it');
    lock(t, ['todo']);
    t.home()
      .until(function () {
        var w = K.one('.widget[data-widget="tasks"]');
        return w && ST.norm(w.querySelector('.w-label').textContent) === 'Tasks' && K.text('.w-value', w) === 'Locked' && /^(To-Do asks for the PIN|Asks for the PIN|Needs the PIN|To-Do)$/.test(K.text('.w-sub', w)) && w.textContent.indexOf('zqxlocked') < 0 || !!w && w.textContent;
      }, 'the widget says it’s locked')
      .ok(function () { // ("To-Do asks for the…", 25 Dec 2026)
        var w = K.one('.widget[data-widget="tasks"]'), s = w.querySelector('.w-sub'), f = w.getBoundingClientRect(), r = s.getBoundingClientRect();
        return s.scrollWidth <= s.clientWidth + 1 && r.right <= f.right - 4 || ST.norm(s.textContent) + ' is cut: ' + s.scrollWidth + ' in ' + s.clientWidth;
      }, 'in whole words')
      .ok(function () { var w = K.one('.widget[data-widget="weather"]'); return w && !/Locked/.test(w.textContent); }, 'the Weather widget is as before');
    t.launch('today')
      .until(function () { return !!K.row('Locked: open To-Do to see'); }, 'Today: Tasks says it’s locked')
      .ok(function () { return document.getElementById('view').textContent.indexOf('zqxlocked') < 0; }, 'and doesn’t show the task')
      .tap('Locked: open To-Do to see')
      .until(function () { return !!K.one('#overlay .pin-pad'); }, 'the row opens To-Do, which asks for the PIN');
    padBtn(t, 'Cancel');
    t.noOverlay()
      .ok(function () { return KOS.shell.current === 'today'; }, 'Cancel: still on Today')
      .tap('Locked: open To-Do to see')
      .until(function () { return !!K.one('#overlay .pin-pad'); }, 'the PIN pad again');
    // the pad's keys: a digit, Delete, a digit, Clear, then the PIN
    digits(t, '1');
    padBtn(t, 'Delete');
    digits(t, '2');
    padBtn(t, 'Clear');
    digits(t, PIN);
    padBtn(t, 'Unlock');
    t.until(function () { return KOS.shell.current === 'todo'; }, 'the PIN opens To-Do')
      .noOverlay();
    t.home()
      .tap({ text: 'Find', 'in': '#silk' })
      .type('Search apps, notes, tasks, events…', 'zqxlocked')
      .see('No matches')
      .type('Search apps, notes, tasks, events…', 'to-do')
      .until(function () { return !!K.row('To-Do'); }, 'the app itself is still found');
    // Recently deleted (in Settings) keeps it to itself too, until the PIN
    t.step('a task was deleted', function (done) { KOS.bin.put('todo', { id: 'al2', text: secret }, secret, null, function (e) { done(e ? e.message : null); }); });
    t.launch('settings', { section: 'bin' })
      .until(function () { return !!K.row('To-Do is locked'); }, 'Recently deleted says To-Do is locked')
      .ok(function () { return document.getElementById('view').textContent.indexOf('zqxlocked') < 0; }, 'and doesn’t show what was deleted')
      .tap('To-Do is locked')
      .until(function () { return !!K.one('#overlay .pin-pad'); }, 'it asks for the PIN');
    digits(t, PIN);
    padBtn(t, 'Unlock');
    t.until(function () { return !!K.row(secret); }, 'the PIN shows it')
      .step('emptied', function (done) { KOS.bin.empty('todo', function () { done(null); }); });
    t.api('GET', '/api/notify', null, function (d) {
      var it = null;
      U.each(d.items, function (x) { if (x.app === 'todo') it = x; });
      return it && it.title === 'A task is due' && it.body === 'To-Do is locked: open it to see' && JSON.stringify(d).indexOf('zqxlocked') < 0 || JSON.stringify(d.items).slice(0, 200);
    });
    off(t);
    t.home()
      .until(function () { var w = K.one('.widget[data-widget="tasks"]'); return w && w.textContent.indexOf('zqxlocked') > -1; }, 'off: the widget shows it again');
    K.restore(t);
  });

  T('Settings asks for the PIN first; a new PIN (twice); Turn off (Cancel, Turn off)', function (t) {
    lock(t, ['journal']);
    t.launch('settings')
      .until(function () { var r = K.row('App lock'); return r && /1 app/.test(r.textContent); }, 'Settings says 1 app')
      .tap('App lock')
      .until(function () { return padTitle() === 'App lock'; }, 'the PIN first');
    padBtn(t, 'Cancel');
    t.noOverlay()
      .ok(function () { return !K.row('Locked apps') && !!K.row('App lock'); }, 'Cancel: still on Settings')
      .tap('App lock');
    digits(t, PIN);
    padBtn(t, 'Unlock');
    t.until(function () { return K.sub(K.row('PIN')) === 'Set. Tap to change it.'; }, 'the page')
      .ok(function () { return !!K.one('.switch.on', K.row('Journal')); }, 'Journal’s switch is on')
      .tap('PIN')
      .ok(function () { return padTitle() === 'Choose a new PIN'; }, 'Choose a new PIN');
    digits(t, PIN2);
    padBtn(t, 'Next');
    digits(t, PIN2);
    padBtn(t, 'Save');
    t.toast('PIN saved');
    t.api('POST', '/api/applock/check', { pin: PIN2 }, function (d, status, err) { return !err || err.message; });
    t.step('the old PIN no longer works', function (done) {
      KOS.post('/api/applock/check', { pin: PIN }, function (err, out, status) { done(status === 403 ? null : 'old PIN: ' + status); });
    });
    t.tap('Turn off App lock')
      .see('Turn off App lock?')
      .see('The PIN is forgotten and every app opens without it.')
      .tap('Cancel')
      .noOverlay();
    api(function (d) { return d.hasPin; }, 'Cancel keeps it')(t);
    t.tap('Turn off App lock')
      .tap({ text: 'Turn off', 'in': '#overlay' })
      .toast('App lock is off')
      .ok(function () { return K.sub(K.row('PIN')) === 'Not set yet: 4 to 8 digits' && !K.row('Journal'); }, 'back to no PIN');
    api(function (d) { return !d.hasPin && d.apps.length === 0; })(t);
    t.home().launch('journal')
      .until(function () { return KOS.shell.current === 'journal' && !K.one('.pin-pad'); }, 'Journal opens without a PIN');
  });

  T('The kernel: a settings change can’t touch it, wrong PINs wait', function (t) {
    lock(t, ['journal']);
    t.step('a settings patch with appLock leaves it alone', function (done) {
      KOS.post('/api/settings', { appLock: { apps: [] } }, function (err) { done(err ? err.message : null); });
    });
    api(function (d) { return d.apps.join(',') === 'journal'; }, 'still locked')(t);
    t.step('five wrong PINs, then a wait', function (done) {
      var n = 0;
      (function next() {
        KOS.post('/api/applock/check', { pin: '0000' }, function (err, out, status) {
          if (++n < 6) return next();
          done(status === 429 && out && out.wait > 0 ? null : 'after six: ' + status + ' ' + JSON.stringify(out));
        });
      })();
    });
    t.home().do(function () { KOS.shell.launch('journal'); });
    digits(t, PIN);
    padBtn(t, 'Unlock');
    t.until(function () { return /^Too many tries\. Wait \d+ s\. Forgot it\? See Settings › Manual › App lock\.$/.test(msg() || ''); }, 'the pad says to wait')
      .ok(function () { return U.hasClass(K.one('.pin-keys'), 'resting'); }, 'the keys rest');
    padBtn(t, 'Cancel');
    // off() ends the wait: turning App lock off starts the count again
  });
})();

/* The Kids profile: set up in Settings (ui/js/apps/settings.js), lived in
 * on Home, the bottom bar, Find and quick settings (ui/js/shell.js), and
 * guarded by the kernel (kernel/kids.go): the apps, the PIN, the start, what
 * is hidden and refused, wrong PINs and the wait, leaving with the PIN.
 * Every test that starts the profile leaves it; the last test makes sure. */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit;
  var T = function (name, fn, o) { ST.test('Kids profile', name, fn, o); };
  var PIN = '2468', PIN2 = '135790';
  var KIDS = ['clock', 'weather', 'calculator'];   // in Home's order
  var SECRET = 'zqxkids';

  function msg() { return K.text('.pin-msg'); }
  function dotsOn() { return K.all('.pin-dots i.on').length; }
  function pinBtn(label) {
    var b = K.all('.pin-pad .btn');
    for (var i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === label) return b[i];
    return null;
  }
  // taps the keypad's digits, one after the other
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
  function kidsApi(check, what) {
    return function (t) { return t.api('GET', '/api/kids', null, function (d) { return check(d) ? true : (what || 'kids') + ': ' + JSON.stringify(d); }); };
  }
  function homeApps() {
    var out = [];
    U.each(K.all('.app .a-name', document.getElementById('view')), function (el) { out.push(ST.norm(el.textContent)); });
    return out.join('|');
  }
  function favs() {
    var out = [];
    U.each(document.querySelectorAll('#silk .sk-favs button'), function (b) { if (K.vis(b)) out.push(b.getAttribute('aria-label')); });
    return out.join('|');
  }
  function names(ids) { return ids.map(function (id) { return KOS.apps.get(id).name; }); }
  function openQuick(t) { return t.tap({ text: '$#silk .sk-stat', anywhere: true }).until(function () { return !!K.one('.qs-grid'); }, 'quick settings are open'); }
  // leaves the profile through the kernel, if a test left it on
  function leaveIfOn(t) {
    return t.step('the profile is off (left with the PIN if a test left it on)', function (done) {
      KOS.get('/api/kids', function (e, st) {
        if (e) return done(e.message);
        if (!st.on) return done();
        var pins = [PIN, PIN2], tries = 0;
        (function next() {
          KOS.post('/api/kids/leave', { pin: pins[tries % 2] }, function (err, out, status) {
            if (!err) { KOS.settings.apply({ kids: { on: false } }); return done(); }
            tries++;
            if (status === 429 && tries < 6) return setTimeout(next, ((out && out.wait) || 1) * 1000 + 300);
            if (tries < 4) return next();
            done('couldn’t leave the Kids profile: ' + err.message);
          });
        })();
      });
    });
  }
  function settingsPage(t) {
    return t.launch('settings', { section: 'kids' }).until(function () { return !!K.row('PIN'); }, 'the Kids profile settings');
  }
  function startKids(t) {
    return t.tap('Start the Kids profile').see('Start the Kids profile?').tap('Start')
      .until(function () { return KOS.kids.on() && KOS.shell.current === null; }, 'the profile is on, on Home');
  }

  T('Setup: every app can be picked, the start waits for apps and a PIN', function (t) {
    var all = [];
    leaveIfOn(t);
    // as on a Kindle where it was never set up (another suite may have set a PIN)
    t.api('DELETE', '/api/secrets/kidsPin', null)
      .api('POST', '/api/settings', { kids: { apps: [] } });
    t['do']('take it in', function () { KOS.settings.apply({ kids: { apps: [] } }); });
    kidsApi(function (d) { return !d.on && !d.hasPin && d.wait === 0; }, 'no PIN yet')(t);
    settingsPage(t)
      .ok(function () { return K.sub(K.row('PIN')) === 'Not set yet: 4 to 8 digits'; }, 'no PIN yet')
      .ok(function () { return K.one('.btn.primary.block').disabled && ST.textIn().indexOf('Pick at least one app and set a PIN.') >= 0; }, 'Start waits for apps and a PIN')
      ['do']('the apps offered', function () {
        // written out, not KOS.kids.never: the test says what must stay out
        all = KOS.apps.list(function (a) { return a.id !== 'store' && a.id !== 'settings' && a.id !== 'selftest' && a.id !== 'today' && a.id !== 'wallet' && a.id !== 'cook' && a.id !== 'wall' && a.id !== 'web' && a.id !== 'news'; });
        var rows = K.all('.list.boxed')[0].querySelectorAll('.row'), got = [];
        for (var i = 0; i < rows.length; i++) got.push(ST.norm(rows[i].querySelector('.r-title').textContent));
        if (got.join('|') !== all.map(function (a) { return a.name; }).join('|')) return false;
        return got.indexOf('Store') < 0 && got.indexOf('Settings') < 0 && got.indexOf('Self-test') < 0 && got.indexOf('Today') < 0 && got.indexOf('Wallet') < 0 && got.indexOf('Cooking') < 0 && got.indexOf('Wall') < 0 && got.indexOf('Clock') >= 0;
      }, 'every app but the Store, Settings, Self-test, Today, Wallet, Cooking and the Wall')
      .see('Hand the Kindle to a child: only the apps you pick, without the Store, Settings, Today (it would tick off your tasks and habits), Wallet and Cooking (your cards and recipes), the Wall (it works things at home), the Browser and News (the open web) or the Kindle’s own home screen. Leaving takes your PIN: tap the clock in the bottom bar, then Leave Kids.');
    // every app on, then every app off
    t.step('every app on', function (done) {
      U.each(all, function (a) { var s = ST['find']('switch ' + a.name); if (s) s.click(); });
      setTimeout(function () { done(); }, 200);
    })
      .setting('kids.apps', function (v) { return v.length === all.length; })
      .ok(function () { return K.one('.btn.primary.block').disabled && ST.textIn().indexOf('Set a PIN first.') >= 0; }, 'still no PIN');
    t.step('every app off', function (done) {
      U.each(all, function (a) { var s = ST['find']('switch ' + a.name); if (s) s.click(); });
      setTimeout(function () { done(); }, 200);
    })
      .setting('kids.apps', function (v) { return v.length === 0; })
      .ok(function () { return ST.textIn().indexOf('Pick at least one app and set a PIN.') >= 0; }, 'no apps again');
    U.each(names(KIDS), function (n) { t.tap('switch ' + n); });
    t.setting('kids.apps', function (v) { return v.join(',') === KIDS.join(','); })
      .ok(function () { return ST.textIn().indexOf('Set a PIN first.') >= 0; }, 'apps picked, the PIN missing')
      // kept, and summed up in Settings
      .launch('settings')
      .ok(function () { return ST.norm(K.row('Kids profile').querySelector('.r-end').textContent) === '3 apps'; }, 'Settings says 3 apps')
      .tap('Kids profile')
      .until(function () { return !!K.row('PIN'); }, 'the Kids profile page')
      .ok(function () {
        var on = [];
        U.each(K.all('.switch.on'), function (s) { on.push(ST.norm(ST.up(s, 'row').querySelector('.r-title').textContent)); });
        return on.join('|') === names(KIDS).join('|');
      }, 'the three apps are still on')
      .tap('Back')
      .until(function () { return !!K.row('Kids profile'); }, 'Back to Settings');
  });

  T('The PIN: the keypad, too short, too long, a mismatch, saved; Cancel and a tap outside change nothing', function (t) {
    leaveIfOn(t);
    settingsPage(t)
      .tap('PIN')
      .see('Choose a PIN').see('4 to 8 digits. You’ll need it to leave the Kids profile.')
      .ok(function () { return K.all('.pin-dots i').length === 4 && !dotsOn() && pinBtn('Next').disabled; }, 'four empty dots, Next off')
      .tap('1').tap('2').tap('3')
      .ok(function () { return dotsOn() === 3 && pinBtn('Next').disabled; }, 'three digits are too few')
      .tap('Delete').ok(function () { return dotsOn() === 2; }, 'Delete takes one back')
      .tap('Clear').ok(function () { return dotsOn() === 0; }, 'Clear empties it');
    digits(t, '123456789');
    t.ok(function () { return dotsOn() === 8 && K.all('.pin-dots i').length === 8; }, 'at most 8 digits')
      .tap('Clear')
      // the keyboard: digits, number pad, Backspace
      ['do']('type ' + PIN + ' on the keyboard', function () {
        ST.key(document, 'keydown', 50); ST.key(document, 'keydown', 100); ST.key(document, 'keydown', 54); ST.key(document, 'keydown', 104);
        ST.key(document, 'keydown', 8); ST.key(document, 'keydown', 56);
      })
      .ok(function () { return dotsOn() === 4 && !pinBtn('Next').disabled; }, 'four digits from the keyboard')
      .tap('Next')
      .see('Enter it again').see('The same PIN once more, to be sure.');
    digits(t, '1111');
    t.tap('Save')
      .until(function () { return msg() === 'That doesn’t match the first one.' && U.hasClass(K.one('.pin-msg'), 'strong'); }, 'a mismatch is said, in bold')
      .ok(function () { return dotsOn() === 0; }, 'the dots are cleared');
    kidsApi(function (d) { return !d.hasPin; }, 'nothing saved')(t);
    digits(t, PIN);
    t['do']('Enter', function () { ST.key(document, 'keydown', 13); })
      .toast('PIN saved')
      .noOverlay()
      .ok(function () { return K.sub(K.row('PIN')) === 'Set. Tap to change it.'; }, 'the PIN row says it’s set')
      .ok(function () { return !K.one('.btn.primary.block').disabled && ST.textIn().indexOf('3 apps will be on the Kindle.') >= 0; }, 'Start is ready');
    kidsApi(function (d) { return d.hasPin && !d.on; }, 'the PIN is set')(t);
    t.api('GET', '/api/settings', null, function (d) { return JSON.stringify(d).indexOf(PIN) < 0 ? true : 'the PIN is in the settings'; })
      // the kernel takes only 4 to 8 digits
      .api('POST', '/api/kids/pin', { pin: '12a4' }, function (d, st) { return st === 400 || 'a PIN with a letter: ' + st; })
      .api('POST', '/api/kids/pin', { pin: '123' }, function (d, st) { return st === 400 || 'a 3-digit PIN: ' + st; })
      .api('POST', '/api/kids/pin', { pin: '123456789' }, function (d, st) { return st === 400 || 'a 9-digit PIN: ' + st; })
      .api('GET', '/api/kids/pin', null, function (d, st) { return st === 405 || 'GET: ' + st; })
      // Cancel and a tap outside
      .tap('PIN').see('Choose a PIN').tap('Cancel').noOverlay()
      .tap('PIN').see('Choose a PIN').tap('$.scrim').noOverlay()
      .tap('PIN').tap('9').tap('9').tap('9').tap('9').tap('Next').see('Enter it again').tap('Cancel').noOverlay()
      .ok(function () { return K.sub(K.row('PIN')) === 'Set. Tap to change it.'; }, 'still set');
  });

  T('Start: confirmed, then only the chosen apps on Home, the bottom bar and Find', function (t) {
    leaveIfOn(t);
    K.save(t, ['todo/items'], []);
    K.put(t, 'todo', 'items', [{ id: 'st-kids', text: 'ST task ' + SECRET, done: false, due: '', priority: 0, list: '', created: 1 }]);
    // the kernel's own checks first
    t.api('POST', '/api/kids/start', { apps: [] }, function (d, st) { return st === 400 || 'no apps: ' + st; })
      .api('POST', '/api/kids/start', { apps: ['store', 'settings', 'selftest', 'today'] }, function (d, st) { return st === 400 || 'only refused apps: ' + st; })
      .api('GET', '/api/kids/start', null, function (d, st) { return st === 405 || 'GET: ' + st; })
      ['do']('mark this page', function () { window.ST_KIDS_PAGE = 1; });
    settingsPage(t)
      .tap('Start the Kids profile')
      .see('Start the Kids profile?').see('Only 3 apps will be on the Kindle until someone enters the PIN.')
      .tap('Cancel').noOverlay()
      .ok(function () { return !KOS.kids.on(); }, 'cancelled: still off');
    startKids(t)
      .ok(function () { return window.ST_KIDS_PAGE === 1; }, 'the shell redrew Home without reloading the page');
    kidsApi(function (d) { return d.on && d.apps.join(',') === 'clock,weather,calculator'; }, 'on, with the three apps')(t);
    t.ok(function () { return homeApps() === names(KIDS).join('|'); }, 'Home shows only the three apps')
      .ok(function () { var g = K.text('.hh-greet'); return g === 'Kids profile' || KOS.settings.get('textScale') > 1 && g === 'Kids' || 'it says “' + g + '”'; }, 'Home says Kids profile')
      .ok(function () { return !document.querySelector('#view .widgets'); }, 'no widgets')
      .ok(function () {
        if (favs() === names(KIDS).join('|')) return true;
        // (at the largest text the bar holds fewer: the first of them, or none)
        if (KOS.settings.get('textScale') >= 1.4 && KOS.settings.get('bigTargets') && !favs() && U.hasClass(document.getElementById('silk'), 'nofavs')) return true;
        if (KOS.settings.get('textScale') > 1 && favs() && names(KIDS).join('|').indexOf(favs() + '|') === 0) return true;
        var bar = document.getElementById('silk'), f = bar.querySelector('.sk-favs'), b = bar.querySelector('.sk-sys .sk-btn');
        return 'the bar shows “' + favs() + '” (middle ' + (f ? f.clientWidth : '?') + ' px, a button ' + (b ? b.offsetWidth : '?') + ' px, bar “' + bar.className + '”, text ' +
          KOS.settings.get('textSize') + ', root ' + getComputedStyle(document.documentElement).fontSize + ', body “' + document.body.className + '”)';
      }, 'the bottom bar holds the three apps');
    // each app opens from Home and from the bottom bar
    U.each(KIDS, function (id) {
      var n = KOS.apps.get(id).name;
      t.home().tap(n);
      K.isApp(t, id);
      // (at the largest text the bar has no room for each of them)
      t.home()['do'](n + ' from the bottom bar', function () {
        var l = document.querySelectorAll('#silk .sk-favs .sk-btn');
        for (var i = 0; i < l.length; i++) if (l[i].getAttribute('aria-label') === n) return l[i].click();
        if (KOS.settings.get('textScale') > 1) KOS.shell.launch(id); else return false;
      });
      K.isApp(t, id);
    });
    // everything else is refused
    t.home();
    U.each(['settings', 'store', 'notes', 'today', 'selftest'], function (id) {
      t['do']('open ' + id, function () { KOS.shell.launch(id); })
        .toast(KOS.apps.get(id).name + ' isn’t in the Kids profile')
        .ok(function () { return KOS.shell.current === null; }, id + ' didn’t open');
    });
    // a profile saved with Today in it (before Today was left out) still leaves it out
    t['do']('a saved profile that lists Today', function () { KOS.settings.apply({ kids: { apps: KIDS.concat(['today']) } }); KOS.shell.home(); })
      .wait(400)
      .ok(function () { return !KOS.kids.allows('today') && homeApps() === names(KIDS).join('|'); }, 'Today stays out of Home')
      ['do']('open today', function () { KOS.shell.launch('today'); })
      .toast('Today isn’t in the Kids profile')
      ['do']('back to the three apps', function () { KOS.settings.apply({ kids: { apps: KIDS.slice() } }); KOS.shell.home(); })
      .wait(400);
    // Find: only the profile's apps and what they hold
    t['do']('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'calc')
      .until(function () { return !!K.row('Calculator'); }, 'Calculator is found')
      .type('Search apps, notes, tasks, events…', 'notes')
      .wait(600).ok(function () { return !K.row('Notes'); }, 'Notes isn’t')
      .type('Search apps, notes, tasks, events…', SECRET)
      .see('No matches')
      .tap('Back')
      .until(function () { return KOS.shell.current === null; }, 'Find’s Back: Home')
      ['do']('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'calc')
      .until(function () { return !!K.row('Calculator'); }, 'Calculator again')
      .tap('Calculator');
    K.isApp(t, 'calculator');
    // quick settings: the way out instead of Settings and the Kindle's UI
    t.home();
    openQuick(t)
      .ok(function () {
        var got = [];
        U.each(K.all('.qs-tile'), function (el) { got.push(ST.norm(el.textContent)); });
        return got.join('|') === 'Wi-Fi|Wi-Fi saver|Dark|Night light|Refresh|Lock|Screenshot|Leave Kids';
      }, 'seven tiles and Leave Kids; no Settings, Battery, Today, Stay on top or Kindle UI')
      .tap('$.scrim').noOverlay();
    // the end of this test leaves the profile
    leaveIfOn(t);
    t.until(function () { return !KOS.kids.on() && KOS.shell.current === null; }, 'off again');
    K.restore(t);
  });

  T('While it’s on, the kernel refuses what would undo it or leave KindleOS', function (t) {
    var exits = 0;
    leaveIfOn(t);
    // (run on its own no test before it has set a PIN)
    t.step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: PIN }, function (er) { done(er ? er.message : null); }); }); });
    t.api('POST', '/api/kids/start', { apps: KIDS }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: KIDS } }); })
      .kernel('device-log', {}, function (r) { exits = (r.data || []).filter(function (c) { return c === 'exit'; }).length; return true; });
    kidsApi(function (d) { return d.on; }, 'on')(t);
    U.each([['POST', '/api/settings/reset', {}], ['POST', '/api/store/install', { id: 'x' }], ['POST', '/api/store/uninstall', { id: 'x' }], ['POST', '/api/fs/erase', { path: '.trash' }],
      ['POST', '/api/backups/restore', { name: 'x' }], ['POST', '/api/kids/pin', { pin: '0000' }], ['POST', '/api/kids/start', { apps: ['notes'] }],
      ['POST', '/api/system/home', {}], ['POST', '/api/system/exit', {}], ['PUT', '/api/secrets/kidsPin', { value: 'x' }],
      ['DELETE', '/api/secrets/kidsPin', null], ['POST', '/api/selftest/start', {}],
      ['POST', '/api/settings', { kids: { on: false } }], ['POST', '/api/settings', { kids: { apps: ['notes'] } }]], function (c) {
      t.api(c[0], c[1], c[2], function (d, st) { return st === 403 || c[0] + ' ' + c[1] + ' ' + JSON.stringify(c[2]) + ' answered ' + st; });
    });
    t.api('POST', '/api/settings', { owner: 'Ada' }, function (d, st) { return st === 200 || 'other settings: ' + st; })
      .api('GET', '/api/settings', null, function (d) { return d.kids.on === true && d.kids.apps.join(',') === KIDS.join(',') ? true : 'kids changed: ' + JSON.stringify(d.kids); });
    kidsApi(function (d) { return d.on && d.hasPin; }, 'still on, the PIN kept')(t);
    t.wait(500)
      .kernel('device-log', {}, function (r) { return (r.data || []).filter(function (c) { return c === 'exit'; }).length === exits || 'the Kindle was asked to leave KindleOS'; });
    leaveIfOn(t);
    t.until(function () { return !KOS.kids.on(); }, 'off again');
  });

  T('Leaving: Cancel, a tap outside, wrong PINs, the wait after five, then the right PIN', function (t) {
    leaveIfOn(t);
    K.save(t, ['todo/items'], []);
    K.put(t, 'todo', 'items', [{ id: 'st-kids', text: 'ST task ' + SECRET, done: false, due: '', priority: 0, list: '', created: 1 }]);
    settingsPage(t);
    startKids(t);
    openQuick(t).tap('Leave Kids')
      .see('Leave the Kids profile').see('Enter the PIN to see every app again.')
      .tap('Cancel').noOverlay()
      .ok(function () { return KOS.kids.on(); }, 'Cancel: still on');
    openQuick(t).tap('Leave Kids').see('Leave the Kids profile').tap('$.scrim').noOverlay()
      .ok(function () { return KOS.kids.on(); }, 'a tap outside: still on');
    openQuick(t).tap('Leave Kids').see('Leave the Kids profile')
      .tap('1').tap('Delete').tap('2').tap('Clear')
      .ok(function () { return dotsOn() === 0 && pinBtn('Unlock').disabled; }, 'Delete and Clear');
    // four wrong PINs: said, no wait
    U.each([1, 2, 3, 4], function (i) {
      digits(t, '1111');
      t.tap('Unlock')
        .until(function () { return msg() === 'That’s not the PIN.'; }, 'wrong PIN ' + i + ' is said')
        .ok(function () { return dotsOn() === 0 && !U.hasClass(K.one('.pin-keys'), 'resting'); }, 'the keys still work');
      kidsApi(function (d) { return d.on && d.wait === 0; }, 'no wait after ' + i)(t);
    });
    // the fifth: a 30 s wait
    digits(t, '1111');
    t.tap('Unlock')
      .until(function () { return msg() === 'Too many tries. Wait 30 s.'; }, 'the fifth wrong PIN: a 30 s wait')
      .ok(function () { return U.hasClass(K.one('.pin-keys'), 'resting') && pinBtn('Unlock').disabled; }, 'the keys rest');
    digits(t, PIN);
    t.ok(function () { return dotsOn() === 0; }, 'resting keys take nothing');
    kidsApi(function (d) { return d.on && d.wait >= 25 && d.wait <= 30; }, 'the kernel counts the wait')(t);
    // even the right PIN waits
    t.api('POST', '/api/kids/leave', { pin: PIN }, function (d, st) { return st === 429 && d.wait > 0 ? true : 'the right PIN during the wait: ' + st; });
    kidsApi(function (d) { return d.on; }, 'still on')(t);
    t.until(function () { return msg() === 'You can try again.'; }, 'the wait is over', 36000);
    // one more wrong PIN: the wait doubles
    digits(t, '1111');
    t.tap('Unlock')
      .until(function () { return msg() === 'Too many tries. Wait 1 min.'; }, 'the sixth wrong PIN: a 1 min wait');
    kidsApi(function (d) { return d.on && d.wait >= 55 && d.wait <= 60; }, 'the kernel doubled the wait')(t);
    t.until(function () { return msg() === 'You can try again.'; }, 'that wait is over too', 66000);
    digits(t, PIN);
    t.tap('Unlock')
      .toast('The Kids profile is off')
      .until(function () { return !KOS.kids.on() && KOS.shell.current === null; }, 'off, on Home')
      .noOverlay()
      .ok(function () { return homeApps().split('|').length > 3 && K.text('.hh-greet') !== 'Kids profile'; }, 'every app on Home again')
      .ok(function () { return favs() !== names(KIDS).join('|'); }, 'the usual bottom bar');
    kidsApi(function (d) { return !d.on && d.wait === 0 && d.apps.join(',') === KIDS.join(','); }, 'off, the wait reset, the apps kept for next time')(t);
    t.setting('kids', function (v) { return v.on === false && v.apps.join(',') === KIDS.join(','); })
      ['do']('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', SECRET)
      .until(function () { return !!K.row('ST task ' + SECRET); }, 'Find shows the task again').wait(1500);
    // (To-Do opens empty: the test's task isn't To-Do's to test. After the wait:
    // Find draws once more when the books' answer comes, and without the task)
    K.put(t, 'todo', 'items', []);
    t.tap('ST task ' + SECRET)
      .until(function () { return KOS.shell.current === 'todo'; }, 'and To-Do opens from it')
      ['do']('open Settings', function () { KOS.shell.launch('settings'); })
      .ok(function () { return KOS.shell.current === 'settings'; }, 'Settings opens again');
    K.restore(t);
  }, { timeout: 240000 });

  T('A new PIN: the old one no longer leaves, the new one does', function (t) {
    leaveIfOn(t);
    t.api('POST', '/api/settings', { kids: { apps: KIDS } }) // (run without the tests before it, too)
      ['do']('take it in', function () { KOS.settings.apply({ kids: { apps: KIDS.slice() } }); });
    settingsPage(t)
      .tap('PIN');
    digits(t, PIN2);
    t.tap('Next');
    digits(t, PIN2);
    t.tap('Save').toast('PIN saved');
    startKids(t);
    openQuick(t).tap('Leave Kids');
    digits(t, PIN);
    t.tap('Unlock')
      .until(function () { return msg() === 'That’s not the PIN.'; }, 'the old PIN is wrong now')
      .ok(function () { return KOS.kids.on(); }, 'still on');
    digits(t, PIN2);
    t.tap('Unlock')
      .toast('The Kids profile is off')
      .until(function () { return !KOS.kids.on(); }, 'the new PIN leaves it');
    // leaving when it isn't on changes nothing
    t.api('POST', '/api/kids/leave', { pin: '0000' }, function (d, st) { return st === 200 && d.on === false ? true : 'leave while off: ' + st; })
      .api('GET', '/api/kids/leave', null, function (d, st) { return st === 405 || 'GET: ' + st; });
  });

  // Local AI (63-computer.js), when a parent picked it: a chat and nothing else
  T('Local AI, picked for the Kids profile: it answers, is never offered the owner’s To-Do, Calendar or Notes and has no switch for them; not picked, its door is shut', function (t) {
    var t0 = 0;
    function lastAi() { var l = document.querySelectorAll('#view .chat .msg.ai'); return l[l.length - 1] || null; }
    function answer() { var m = lastAi(); return m ? ST.textIn(m.querySelector('.m-body')) : ''; }
    function busy() { var b = document.querySelector('#view .composer .c-send button'); return !!b && b.getAttribute('aria-label') === 'Stop'; }
    leaveIfOn(t);
    t.step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: PIN }, function (er) { done(er ? er.message : null); }); }); });
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); })
      .kernel('pc-ai', { how: 'on' }, function (r) { return r.state === 'pass' || r.detail; })
      .step('no chats of before, the tools as they come', function (done) { KOS.kv('computer').del('convos', function () { KOS.kv('computer').del('prefs', function () { done(); }); }); })
      .api('POST', '/api/kids/start', { apps: ['clock', 'computer'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'computer'] } }); })
      .launch('computer').tap('New chat')
      .until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat')
      ['do']('remember the time', function () { t0 = Date.now() - 20; })
      .type('Ask your computer…', 'What is in my calendar?').tap('Send')
      .until(function () { return !busy() && lastAi() && !lastAi().querySelector('.aic-think') && /^You asked: “What is in my calendar\?”/.test(answer()) || answer(); }, 'it answers in plain talk', 20000)
      // (the page doesn't even ask for a tool: the kernel would refuse it, and the child would wait for nothing)
      .kernel('fixtures-log', {}, function (r) {
        var l = (r.data || []).filter(function (e) { return e.kind === 'aiAsk' && e.at >= t0; });
        return l.length === 1 && !l[0].shape && !/add_task|list_events/.test(l[0].system || '') || 'the computer was asked ' + JSON.stringify(l).slice(0, 400);
      })
      .ok(function () { var e = lastAi().querySelectorAll('.aic-usage'); e = e[e.length - 1]; return !!e && !/from your/i.test(e.textContent) || (e ? e.textContent : 'no line under the answer'); }, 'it looked nowhere')
      .ok(function () { var x = ST.norm(lastAi().textContent); return !/Look it up|Always like this|Shall I/.test(x) || x; }, 'nothing about the web or about remembering is offered')
      .tap('Chat options').tap('Settings')
      .until(function () { return /Stand-in Small/.test(ST.textIn(ST.layer())); }, 'its settings')
      .ok(function () { var x = ST.norm(ST.textIn(ST.layer())); return !/Your To-Do, Calendar and Notes/.test(x) && /Persona/.test(x) || x; }, 'no switch for the owner’s things, the persona is there')
      // the kernel itself: no tools, no other kind of question, no morning line, nothing kept for later
      .api('POST', '/api/ai/ask', { kind: 'chat', text: 'What is in my calendar?', tools: true }, function (d, st) { return st === 200 && !!d.id || 'a chat: ' + st; })
      .api('POST', '/api/ai/ask', { kind: 'summary', text: 'A long text.' }, function (d, st) { return st === 403 || 'a summary: ' + st; })
      .api('POST', '/api/ai/brief', {}, function (d, st) { return st === 403 || 'the morning line: ' + st; })
      .api('POST', '/api/ai/later', { key: 'st.kid', kind: 'sentence', text: 'Say hello' }, function (d, st) { return st === 403 || 'kept for later: ' + st; });
    // not picked: the app isn't there, and its door is shut
    // (left as the other tests leave: the PIN may be the one an earlier test changed it to)
    t.home();
    leaveIfOn(t);
    t.until(function () { return !KOS.kids.on(); }, 'left, to pick other apps')
      .api('POST', '/api/kids/start', { apps: ['clock'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock'] } }); })
      .ok(function () { return !KOS.kids.allows('computer') || 'the shell opens it'; }, 'not in the profile')
      .api('POST', '/api/ai/ask', { kind: 'chat', text: 'Hello' }, function (d, st) { return st === 403 || 'not picked: ' + st; });
    leaveIfOn(t);
    t.until(function () { return !KOS.kids.on(); }, 'off again')
      .step('its chat is put away', function (done) { KOS.kv('computer').del('convos', function () { done(); }); })
      .kernel('pc-ai', { how: 'none' }, function () { return true; })
      .api('POST', '/api/claude/unpair', {}, function () { return true; });
  });

  T('The Kids profile is off at the end, with no apps picked', function (t) {
    leaveIfOn(t);
    t.api('POST', '/api/settings', { kids: { apps: [] } })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { apps: [] } }); })
      .setting('kids', function (v) { return v.on === false && v.apps.length === 0; })
      .ok(function () { return !KOS.kids.on(); }, 'off in the shell');
    K.restore(t);
  });
})();

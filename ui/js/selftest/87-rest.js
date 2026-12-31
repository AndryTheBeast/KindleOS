/* The rest: functions no other suite came by, because they need two of
 * something, a wait of minutes, a Kindle's own menu, or an answer nobody
 * gives. Each test belongs to its app's suite. What only the real Kindle can
 * run is listed with its reason in tools/function-why.txt. */
(function () {
  'use strict';
  if (!window.ST || !ST.kit || !ST.mf) return;
  var U = KOS.util, ui = KOS.ui, K = ST.kit, MF = ST.mf;
  var FIND = 'Search apps, notes, tasks, events…';
  function T(suite, name, fn, o) { ST.test(suite, name, function (t) { ST.sa.adult(t); return fn(t); }, o); }
  function L() { return ST.layer(); }

  // A wait of minutes, in a moment: while it is on, whatever asks to be called
  // after exactly `ms` is kept instead, and wait.now() calls it.
  function longWait(ms) {
    var sT = window.setTimeout, sI = window.setInterval, cT = window.clearTimeout, cI = window.clearInterval, kept = [];
    function keep(real) { return function (fn, d) { if (d !== ms) return real.apply(window, arguments); kept.push(fn); return -kept.length; }; }
    function clear(real) { return function (id) { if (id < 0) kept[-id - 1] = null; else real.call(window, id); }; }
    window.setTimeout = keep(sT); window.setInterval = keep(sI);
    window.clearTimeout = clear(cT); window.clearInterval = clear(cI);
    return {
      now: function () { var n = 0; U.each(kept.slice(0), function (fn) { if (fn) { n++; fn(); } }); return n; },
      left: function () { return kept.filter(function (fn) { return fn; }).length; },
      off: function () { window.setTimeout = sT; window.setInterval = sI; }
    };
  }
  ST.longWait = longWait;
  // the kernel's calls while fn runs and a little after: their paths
  function calls(t, what, fn, check, ms) {
    var seen = [], get = null, post = null;
    return t.step(what, function (done) {
      get = KOS.get; post = KOS.post;
      KOS.get = function (p) { seen.push(p); return get.apply(KOS, arguments); };
      KOS.post = function (p, b) { seen.push(p + (b ? ' ' + JSON.stringify(b) : '')); return post.apply(KOS, arguments); };
      try { fn(); } catch (e) { KOS.get = get; KOS.post = post; return done(e.message); }
      setTimeout(function () { KOS.get = get; KOS.post = post; var r = check(seen); done(r === true ? null : r || 'asked: ' + seen.join(', ')); }, ms || 300);
    });
  }
  function has(l, s) { return l.some(function (x) { return x.indexOf(s) === 0; }); }

  // Who listens to the OS while a page is open, and who still does when it has been left. Whatever
  // stays holds its whole page with it: the pet's room, never shown behind its talk, was kept with
  // each talk that was opened (30 Dec 2026). ways: [name, app, params]. Each is opened once first
  // (what an app begins once for good is right), then twice more: nothing new may stay.
  function ears() {
    var on = [], put = [], n = 0;
    function wrap(o, key, make) { var real = o[key]; o[key] = make(real); put.push(function () { o[key] = real; }); }
    function began(what, fn) { var e = { what: what, fn: fn }; on.push(e); n++; return e; }
    function over(e) { for (var i = on.length - 1; i >= 0; i--) if (on[i] === e) on.splice(i, 1); }
    function named(what, fn) { for (var i = on.length - 1; i >= 0; i--) if (on[i].what === what && on[i].fn === fn) return on[i]; return null; }
    function giver(what) { // one that gives back how to end it
      return function (real) { return function (fn) { var e = began(what, fn), off = real.apply(this, arguments); return function () { over(e); return off && off.apply(this, arguments); }; }; };
    }
    wrap(KOS.events, 'on', function (real) { return function (type, fn) { began('the event ' + type, fn); return real.apply(this, arguments); }; });
    wrap(KOS.events, 'off', function (real) { return function (type, fn) { over(named('the event ' + type, fn)); return real.apply(this, arguments); }; });
    wrap(KOS.settings, 'onChange', giver('a change of the settings'));
    wrap(KOS.time, 'everyMinute', giver('every minute'));
    if (KOS.keyboard && KOS.keyboard.onChange) wrap(KOS.keyboard, 'onChange', giver('the keyboard'));
    if (KOS.notify && KOS.notify.onChange) wrap(KOS.notify, 'onChange', giver('the notifications'));
    U.each([[document, 'the document'], [window, 'the window']], function (x) {
      wrap(x[0], 'addEventListener', function (real) { return function (type, fn) { began(x[1] + '\u2019s ' + type, fn); return real.apply(this, arguments); }; });
      wrap(x[0], 'removeEventListener', function (real) { return function (type, fn) { over(named(x[1] + '\u2019s ' + type, fn)); return real.apply(this, arguments); }; });
    });
    wrap(window, 'setInterval', function (real) { return function (fn) { var id = real.apply(window, arguments); began('an interval', id); return id; }; });
    wrap(window, 'clearInterval', function (real) { return function (id) { over(named('an interval', id)); return real.call(window, id); }; });
    // (by what it is, not by its place: Home's own clock ends and begins with each visit)
    function kinds() {
      var c = {};
      U.each(on, function (e) { var k = e.what + (typeof e.fn === 'function' ? ' (' + String(e.fn).replace(/\s+/g, ' ').slice(0, 90) + ')' : ''); c[k] = (c[k] || 0) + 1; });
      return c;
    }
    return {
      kinds: kinds,
      heard: function () { return n; },
      more: function (was) { var now = kinds(), l = [], k; for (k in now) if (now[k] > (was[k] || 0)) l.push(now[k] - (was[k] || 0) + ' \u00D7 ' + k); return l; },
      off: function () { while (put.length) put.pop()(); }
    };
  }
  ST.ears = ears;
  ST.nobodyStays = function (t, ways) {
    var e = null, at = null, stayed = [], opened = 0;
    function open(w, name) {
      return t['do'](name, function () { ui.closeSheets(); KOS.shell.launch(w[1], w[2] ? U.clone(w[2]) : undefined, { sure: true }); if (KOS.shell.current === w[1]) opened++; }).wait(260)
        ['do']('and left', function () { ui.closeSheets(); KOS.shell.home(true); }).wait(120);
    }
    t['do']('who listens is written down', function () { e = ears(); });
    U.each(ways, function (w) {
      open(w, w[0]);
      t['do']('so many listen', function () { at = e.kinds(); });
      open(w, w[0] + ', again');
      open(w, w[0] + ', a third time');
      t['do']('and now', function () { var l = e.more(at); if (l.length) stayed.push(w[0] + ': ' + l.slice(0, 3).join('; ')); });
    });
    return t['do']('nobody writes any more', function () { var h = e.heard(); e.off(); if (h < 5) stayed.push('only ' + h + ' were heard of at all'); })
      .ok(function () { return opened >= ways.length * 3 || opened + ' openings of ' + ways.length * 3; }, 'each was open')
      .ok(function () { return !stayed.length || stayed.join(' \u00B7 '); }, 'nobody listens who has gone');
  };

  // ------------------------------------------------------------ the shell

  T('Shell', 'Opened and left, three times each: no page is held by what it began, in every app and every section of Settings', function (t) {
    var ways = KOS.apps.list().filter(function (a) { return ['selftest', 'koreader', 'setup'].indexOf(a.id) < 0 && !a.store; }).map(function (a) { return [a.name, a.id]; });
    U.each(KOS.apps.get('settings').sections(), function (id) { ways.push(['Settings, ' + id, 'settings', { section: id, only: true }]); });
    ST.nobodyStays(t, ways);
  }, { timeout: 600000 });
  T('Shell', 'Opened straight at one thing, as from Find: the list behind it, never shown, isn\u2019t held either', function (t) {
    var day = U.ymd(KOS.time.now()), was = U.ymd(new Date(KOS.time.now().getTime() - 3 * 86400000));
    K.save(t, ['todo/items', 'cards/decks', 'calendar/events', 'journal/entries'], []);
    K.put(t, 'todo', 'items', [{ id: 'st-l1', text: 'ST One task', done: false, created: 1 }]);
    K.put(t, 'cards', 'decks', [{ id: 'st-l2', name: 'ST Words', cards: [] }]);
    K.put(t, 'calendar', 'events', [{ id: 'st-l3', title: 'ST One event', date: day, time: '10:00', end: '', allDay: false }]);
    var e = {};
    e[was] = { text: 'ST a day', mood: '', updated: 1 };
    K.put(t, 'journal', 'entries', e);
    ST.nobodyStays(t, [
      ['a task', 'todo', { id: 'st-l1', only: true }], ['a deck', 'cards', { id: 'st-l2', only: true }],
      ['an event', 'calendar', { event: 'st-l3', date: day, only: true }], ['a day of the journal', 'journal', { date: was, only: true }],
      ['the week ahead', 'today', { week: true, only: true }], ['an article', 'wiki', { title: 'Rain', only: true }], ['a word', 'dict', { word: 'rain', only: true }],
      ['a tab of the Clock', 'clock', { tab: 'alarm' }]
    ]);
    K.restore(t);
  }, { timeout: 180000 });

  // (Settings, asked for a section that doesn't exist, showed nothing: the page before stayed on the
  // screen, though it was open; found on the Kindle by a wrong name, 31 Dec 2026)
  T('Shell', 'Opened straight at something that is gone: every app shows a page of its own all the same', function (t) {
    var none = [], n = 0;
    U.each(KOS.apps.list(), function (a) {
      if (['selftest', 'koreader', 'setup'].indexOf(a.id) >= 0 || a.store) return;
      t['do'](a.name, function () {
        ui.closeSheets(); KOS.shell.home(true);
        U.each(document.querySelectorAll('#view .page'), function (p) { p.setAttribute('data-was', '1'); });
        KOS.shell.launch(a.id, { id: 'st-gone', event: 'st-gone', section: 'st-gone', path: 'st/gone', deck: 'st-gone', list: 'st-gone', tab: 'st-gone', page: 'st-gone', date: 'st-gone', only: true }, { sure: true });
      }).wait(350)['do']('its page', function () {
        var own = false;
        n++;
        U.each(document.querySelectorAll('#view .page'), function (p) { if (!p.getAttribute('data-was') && p.offsetHeight > 100) own = true; });
        if (!own || KOS.shell.current !== a.id) none.push(a.name + (KOS.shell.current === a.id ? '' : ' (open: ' + KOS.shell.current + ')'));
        ui.closeSheets(); KOS.shell.home(true);
      });
    });
    return t.ok(function () { return n > 20 || n + ' apps only'; }, 'every app was tried')
      .ok(function () { return !none.length || 'nothing to see: ' + none.join(', '); }, 'each showed a page');
  }, { timeout: 180000 });

  T('Shell', 'The kernel back after a while: the bar and the messages ask again', function (t) {
    calls(t, 'it is back', function () { KOS.events.emit('kernel', { online: true }); }, function (l) { return has(l, '/api/system') && has(l, '/api/notify') || l.join(); });
    calls(t, 'it is gone', function () { KOS.events.emit('kernel', { online: false }); }, function (l) { return !has(l, '/api/notify') || l.join(); });
    t['do']('online', function () { KOS.events.emit('kernel', { online: true }); });
  });

  T('Shell', 'A call nobody answers ends by itself, and is answered once', function (t) {
    t.step('its answer comes too late', function (done) {
      var n = 0, said = '', X = window.XMLHttpRequest, late = null, stopped = 0;
      window.XMLHttpRequest = function () { late = this; this.open = this.setRequestHeader = this.send = function () {}; this.abort = function () { stopped++; }; };
      KOS.get('/api/system', function (err, d, st) { n++; said = (err && err.message) + ' ' + st; }, { timeout: 60 });
      window.XMLHttpRequest = X;
      setTimeout(function () { late.readyState = 4; late.status = 200; late.responseText = '{}'; late.onreadystatechange(); }, 200); // too late
      setTimeout(function () { done(n === 1 && stopped === 1 && said === 'The KindleOS service did not answer 0' ? null : n + ' times: ' + said); }, 600);
    });
  });

  // "Move to tra…" stood on its button at the largest text (24 Dec 2026)
  T('Shell', 'A dialog’s buttons: every word they carry is whole, 100% and the largest, each font', function (t) {
    var WORDS = ['Stop following', 'Start this one', 'Move to trash', 'Yes, I saw it', 'Stop sharing', 'Unsubscribe', 'Start break', 'Disconnect', 'Delete all', 'Make deck', 'Clear all', 'Turn off', 'Download', 'Restore', 'Restart', 'Delete', 'OK'];
    K.save(t, [], ['font', 'bigTargets', 'textScale']);
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([false, true], function (big) {
        K.set(t, { font: font, bigTargets: big, textScale: big ? 1.4 : 1 });
        if (big) t['do']('as large as on the whole screen', ST.fullText);
        t.wait(200).step('the words, ' + font + (big ? ', the largest' : ''), function (done) {
          var bad = [], look = font + (big ? ', the largest' : '') + ': ';
          // What two buttons need side by side, measured here apart from the page's own sum: each
          // word's width in the button's letters, the room beside it, the frame, and the gap.
          function needs(row, b) {
            var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), sum = 0, said = [];
            U.each([0, 1], function (i) {
              var cs = window.getComputedStyle(b[i]), sp = ui.h('span', { text: b[i].textContent, style: 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;font:' + cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily });
              document.body.appendChild(sp);
              var n = sp.getBoundingClientRect().width + Math.max(0.9 * rem, parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) + (b[i].offsetWidth - b[i].clientWidth);
              document.body.removeChild(sp);
              sum += n; said.push(Math.round(n));
            });
            return { sum: sum + 0.04 * row.clientWidth, said: said.join(' and ') + ' and a gap of ' + Math.round(0.04 * row.clientWidth) + ' in ' + row.clientWidth };
          }
          // Longer than any the OS has, and longer than fits beside "Cancel", after its own words:
          // whole all the same, side by side while both words have room, else one under the other at
          // the dialog's width. (On the Kindle "Stop following" was 2 px wider than the larger share:
          // 27 Dec 2026; and then stood under "Cancel" where both had room: 28 Dec.)
          U.each(WORDS.concat(['Stop following it', 'Stop following all of them', 'Stop following every one of them now']), function (w) {
            ui.confirm('Sure?', 'A question of a few words.', w, function () {});
            var d = document.querySelectorAll('#overlay .dialog'), row = d[d.length - 1].querySelector('.btn-row'), b = row.getElementsByTagName('button'), r = [0, 1].map(function (i) { return b[i].getBoundingClientRect(); });
            var box = row.getBoundingClientRect(), under = /stacked/.test(row.className), n = needs(row, b);
            U.each([0, 1], function (i) { if (b[i].scrollWidth > b[i].clientWidth) bad.push(look + '“' + (i ? w : 'Cancel') + '” ' + b[i].scrollWidth + ' in ' + b[i].clientWidth); });
            if (under) {
              if (!(r[1].top >= r[0].bottom + 4) || Math.abs(r[0].width - box.width) > 1 || Math.abs(r[1].width - box.width) > 1) bad.push(look + w + ': one under the other, but not at the dialog’s width (' + Math.round(r[0].width) + ', ' + Math.round(r[1].width) + ' of ' + Math.round(box.width) + ')');
              // (4 px either way are nobody's: the page counts a pixel more for each, and rounds up)
              if (n.sum < row.clientWidth - 4) bad.push(look + w + ': one under the other although both had room (' + n.said + ')');
            } else {
              if (Math.abs(r[0].top - r[1].top) > 1 || Math.abs(r[0].height - r[1].height) > 1 || Math.abs(r[0].left - box.left) > 1 || Math.abs(r[1].right - box.right) > 1 || r[1].left - r[0].right < 8) {
                bad.push(look + w + ': side by side, but ' + Math.round(r[0].left) + '–' + Math.round(r[0].right) + ' and ' + Math.round(r[1].left) + '–' + Math.round(r[1].right) + ' in ' + Math.round(box.left) + '–' + Math.round(box.right) + ', tops ' + Math.round(r[0].top) + ' and ' + Math.round(r[1].top));
              }
              // room to spare in both halves: then they are halves
              if (!/uneven/.test(row.className) && Math.abs(r[0].width - r[1].width) > 1) bad.push(look + w + ': not halves');
              if (n.sum > row.clientWidth + 4) bad.push(look + w + ': side by side without the room (' + n.said + ')');
            }
            if (box.bottom > window.innerHeight) bad.push(look + w + ': the buttons end under the screen');
            b[0].click();
          });
          setTimeout(function () { done(bad.join(', ') || null); }, 300);
        }).noOverlay();
      });
    });
    K.restore(t);
  });

  T('Shell', 'Waiting for Amazon’s programs: three minutes without a word, and it says so', function (t) {
    var w = null;
    t['do']('the waiting page', function () { w = longWait(180000); KOS.shell.waitStock('Starting the Kindle’s Home'); w.off(); })
      .see('Starting the Kindle’s Home')
      ['do']('three minutes later', function () { if (w.now() !== 1) throw new Error('no end to the wait'); })
      .see('Something didn’t start').see('The Kindle didn’t answer in three minutes. Restarting the Kindle brings everything back')
      .tap('OK').noOverlay();
  });

  T('Shell', 'On the Kindle: a clean-up and a flash are asked of the screen; the Kindle’s own menu', function (t) {
    var was = null, told = [], menu = null, k = window.kindle;
    calls(t, 'clean, then flash', function () {
      was = KOS.screen.onKindle; KOS.screen.onKindle = true;
      KOS.screen.clean(); KOS.screen.flash();
      KOS.screen.onKindle = was;
    }, function (l) { return has(l, '/api/system/refresh {"mode":"clean"}') && has(l, '/api/system/refresh {"mode":"full"}') || l.join(); });
    t['do']('the Kindle’s menu', function () {
      window.kindle = { chrome: { isDecanterChromeEnabled: true }, messaging: {
        sendMessage: function (to, what, o) { told.push([to, what, o]); },
        receiveMessage: function (name, fn) { if (name === 'systemMenuItemSelected') menu = fn; }
      } };
      KOS.kindle.setupChrome();
      window.kindle.chrome = null;
      KOS.kindle.setupChrome();
      if (k) window.kindle = k; else try { delete window.kindle; } catch (e) { window.kindle = undefined; }
    }).ok(function () {
      var a = told[0], b = told[1], items = a[2].systemMenu.clientParams.profile.items;
      return a[0] === 'com.lab126.chromebar' && items.length === 2 && items[1].label === 'KindleOS Home' && b[0] === 'com.lab126.pillow' && b[2].searchBar.profile === 'none' || JSON.stringify(told);
    }, 'its bar has our two entries, on both kinds of firmware')
      .launch('clock')['do']('KindleOS Home', function () { menu('systemMenuItemSelected', 'kos_home'); })
      .until(function () { return !KOS.shell.current; }, 'goes Home');
    calls(t, 'Refresh the screen', function () { was = KOS.screen.onKindle; KOS.screen.onKindle = true; menu('x', 'kos_refresh'); KOS.screen.onKindle = was; }, function (l) { return has(l, '/api/system/refresh {"mode":"full"}') || l.join(); });
  });

  // ------------------------------------------------------------ Find's commands, done

  T('Find', 'Commands done: an event, a web page, the light, Wi-Fi, the lock, a refresh, a sum; minutes one by one', function (t) {
    var light = 0, cleans = 0;
    K.save(t, ['calendar/events'], []);
    function run(text, title) {
      return t['do']('Find', function () { KOS.shell.openFind(); }).type(FIND, text)
        .until(function () { var r = L().querySelector('.r-title'); return r && ST.norm(r.textContent) === title || ST.textIn().slice(0, 120); }, '“' + text + '”: ' + title)
        ['do'](title, function () { var e = L().querySelector('.r-title'); while (!U.hasClass(e, 'row')) e = e.parentNode; e.click(); });
    }
    run('event dentist tomorrow 10:00', 'Add the event “Dentist”').toast(/^Added to Calendar: (Tomorrow|\w{3} \d+ \w{3}), 10:00/)
      .kv('calendar', 'events', function (v) { return v.some(function (e) { return e.title === 'Dentist' && e.time === '10:00' && e.end === '11:00' && e.date === K.ymd(1); }) || JSON.stringify(v).slice(-200); });
    run('event late party tomorrow 23:30', 'Add the event “Late party”').toast(/23:30/)
      .kv('calendar', 'events', function (v) { return v.some(function (e) { return e.title === 'Late party' && e.end === '23:59'; }) || JSON.stringify(v).slice(-200); });
    t.api('GET', '/api/system', null, function (d) { light = d.frontlight || 0; return true; });
    run('light max', 'Front light to 100%').toast('Front light: 100%').api('GET', '/api/system', null, function (d) { return d.frontlight === d.frontlightMax || d.frontlight; });
    run('light off', 'Front light off').toast('Front light off').api('GET', '/api/system', null, function (d) { return d.frontlight === 0; });
    t.api('POST', '/api/system/frontlight', {}, function () { return true; })
      ['do']('the light as it was', function () { KOS.post('/api/system/frontlight', { level: light }); });
    run('wifi off', 'Turn Wi-Fi off').toast('Wi-Fi off');
    run('wifi on', 'Turn Wi-Fi on').toast('Wi-Fi on');
    calls(t, 'refresh', function () { cleans = KOS.screen.cleans; }, function () { return true; }, 50);
    t['do']('watch the screen', function () { var f = KOS.screen.flash; KOS.screen.flash = function () { cleans = 'flashed'; KOS.screen.flash = f; return f.apply(KOS.screen, arguments); }; });
    run('refresh', 'Refresh the screen').until(function () { return cleans === 'flashed'; }, 'the screen is redrawn');
    run('(3+4)*2', '= 14').until(function () { return KOS.shell.current === 'calculator' && /14/.test(ST.textIn()); }, 'the Calculator, with the sum');
    run('web harbour', 'Search the web for “harbour”').until(function () { return KOS.shell.current === 'web' && !!ST['find']('Harbour Gazette'); }, 'the Browser, with its results', 15000);
    t.ok(function () {
      var C = KOS.commands.match, a = C('timer 1')[0], b = C('timer 90 s')[0];
      return a.title === 'Start a 1-minute timer' && b.title === 'Start a 90-second timer' && C('timer 8')[0].title === 'Start an 8-minute timer' && C('timer 3h30')[0].title === 'Start a 3-hour 30-minute timer' && C('timer 1h30')[0].title === 'Start a 90-minute timer' && C('timer 5 min 30 s')[0].title === 'Start a 5-minute 30-second timer' || a.title + ' / ' + b.title;
    }, 'each length in its own words');
    t.step('lock', function (done) {
      var c = KOS.commands.match('lock')[0], lock = KOS.shell.lock, n = 0;
      KOS.shell.lock = function () { n++; };
      c.run(function () {});
      KOS.shell.lock = lock;
      done(n === 1 ? null : 'locked ' + n + ' times');
    }).home();
    K.restore(t);
  });

  // ------------------------------------------------------------ dates and times

  T('Calendar', 'Go to a date: the month’s name, a year, Earlier, Later and Today; a time a minute at a time; big text', function (t) {
    var got = null, tall = 0;
    K.save(t, [], ['textScale', 'bigTargets', 'clock24h']);
    function said() { return ST.norm((document.querySelector('.pk-sheet .pk-said') || {}).textContent || ''); }
    function sub() { return ST.norm(L().textContent); }
    t.launch('calendar').wait(200)
      .step('tap the month’s name', function (done) { var b = L().querySelector('.cal-month'); if (!b) return done('no name: ' + ST.textIn().slice(0, 100)); b.click(); setTimeout(done, 200); })
      .see('Go to a date')
      .tap('Earlier').tap('Later').tap('Later');
    t.step('its name: the year’s months', function (done) { document.querySelector('.pk-sheet .pk-said').click(); done(); })
      .ok(function () { return /^\d{4}$/.test(said()) || said(); }, 'a year')
      .tap('Earlier').ok(function () { return +said() <= KOS.time.now().getFullYear(); }, 'the year before')
      .step('March, then the 14th', function (done) { var c = document.querySelectorAll('.pk-sheet td'); c[2].click(); done(); })
      .ok(function () { return /^March \d{4}$/.test(said()) || said(); }, 'March')
      .step('the 14th', function (done) { var c = document.querySelectorAll('.pk-sheet td:not(.other)'); for (var i = 0; i < c.length; i++) if (c[i].textContent === '14') { c[i].click(); return done(); } done('no 14'); })
      .noOverlay().ok(function () { return /March \d{4}/.test(sub()) || sub().slice(0, 120); }, 'the Calendar is there')
      ['do']('a date', function () { ui.pickDate('A date', { value: '2027-02-03', none: 'No date' }, function (v) { got = v; }); })
      .ok(function () { return said() === 'February 2027' || said(); }, 'at its month')
      .tap('Today').ok(function () { return got === K.ymd(0) || got; }, 'Today is today')
      ['do']('a time', function () { ui.pickTime('A time', { value: '00:00' }, function (v) { got = v; }); })
      .tap('A minute earlier').tap('Set').ok(function () { return got === '23:59' || got; }, 'midnight less a minute')
      ['do']('and on', function () { ui.pickTime('A time', { value: '23:59' }, function (v) { got = v; }); })
      .tap('A minute later').tap('Set').ok(function () { return got === '00:00' || got; }, 'round again');
    K.set(t, { textScale: 1.4, bigTargets: true, clock24h: false });
    // a day of the year (a birthday): a month by its name, no year, no weekdays, February with its 29th
    t['do']('a day of the year', function () { got = null; ui.pickDay('A day', { value: '02-29', none: 'No day' }, function (v) { got = v; }); })
      .ok(function () { var on = document.querySelector('.pk-sheet td.on'); return said() === 'February' && !document.querySelector('.pk-sheet th') && !!on && on.textContent === '29' && on.getAttribute('aria-label') === '29 February' || said(); }, 'at its month, its day marked; no year and no weekdays')
      .tap('Earlier').ok(function () { return said() === 'January' && !document.querySelector('.pk-sheet td.on') || said(); }, 'the month before')
      .tap('Earlier').ok(function () { return said() === 'December' || said(); }, 'and round the year')
      .step('the 31st', function (done) { var c = document.querySelectorAll('.pk-sheet td:not(.gap)'); if (c.length !== 31) return done(c.length + ' days in December'); c[30].click(); done(); })
      .noOverlay().ok(function () { return got === '12-31' || got; }, 'the 31st of December is \u201c12-31\u201d')
      ['do']('a day that is none', function () { got = null; ui.pickDay('A day', { value: '02-30', none: 'No day' }, function (v) { got = v; }); })
      .ok(function () { return said() === KOS.time.MONTHS[KOS.time.now().getMonth()] && !document.querySelector('.pk-sheet td.on') || said(); }, 'opens at this month, none marked')
      .tap('No day').noOverlay().ok(function () { return got === '' || got; }, 'taken away: nothing')
      ['do']('and without that button', function () { got = null; ui.pickDay('A day', { value: '' }, function (v) { got = v; }); })
      .ok(function () { return !ST.find('No day') && !!ST.find('Today') || 'the buttons'; }, 'only Today under the days')
      .tap('Today').noOverlay().ok(function () { var d = KOS.time.now(); return got === U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()) || got; }, 'Today is today\u2019s day and month');
    U.each([['pickTime', '09:05', 5], ['pickDate', '2027-02-03', 6], ['pickDay', '02-03', 5]], function (x) {
      t.wait(300)['do'](x[0] + ', large', function () { ui[x[0]]('Large', { value: x[1], none: 'None' }, function () {}); })
        .ok(function () {
          var s = document.querySelector('.pk-sheet'), r = s.getBoundingClientRect(), f = s.querySelector('.pk-foot').getBoundingClientRect(), td = s.querySelectorAll('.pk td');
          for (var i = 1; i < td.length; i++) if (Math.abs(td[i].offsetHeight - td[0].offsetHeight) > 1) return 'cells of ' + td[0].offsetHeight + ' and ' + td[i].offsetHeight;
          // (with the sheet's own figures: “64 to 1341 of 1338, cells 69” on the Kindle told nothing of why, 28 Dec 2026)
          var o = s.parentNode.getBoundingClientRect(), g = s.querySelector('.pk').getBoundingClientRect();
          return r.top >= 0 && f.bottom <= window.innerHeight + 1 && td[0].offsetHeight >= 24 || Math.round(r.top) + ' to ' + Math.round(f.bottom) + ' of ' + window.innerHeight + ', cells ' + td[0].offsetHeight +
            ' (the sheet ends at ' + Math.round(r.bottom) + ', is ' + s.clientHeight + ' high inside and holds ' + s.scrollHeight + '; its frame is ' + Math.round(o.top) + ' to ' + Math.round(o.bottom) + '; its first table ' + Math.round(g.top) + ' to ' + Math.round(g.bottom) + ', the buttons ' + Math.round(f.top) + ' to ' + Math.round(f.bottom) + ')';
        }, 'all of it is on the screen, its cells alike').back().noOverlay();
    });
    K.restore(t);
  });

  // ------------------------------------------------------------ two of something

  T('Clock', 'Two alarms: the earlier one first, whichever was made first', function (t) {
    K.save(t, ['clock/alarms'], ['clock24h']);
    K.set(t, { clock24h: true });
    K.put(t, 'clock', 'alarms', [{ id: 'st-b', time: '09:30', days: [], on: false, sunrise: 0, level: 5, label: 'Late' }]);
    t.launch('clock').tap('Alarm').see('Late').tap('New alarm')
      .ok(function () { return /07:00/.test(ST.textIn()); }, 'seven o’clock, to begin with')
      .tap('Save').toast(/^Alarm set for 07:00/)
      .kv('clock', 'alarms', function (v) { return v.length === 2 && v[0].time === '07:00' && v[1].time === '09:30' || JSON.stringify(v); });
    K.restore(t);
  });

  T('Notes', 'The link picker offers the note changed last first; a sketch page’s picture that isn’t here yet', function (t) {
    K.save(t, ['notes/items', 'sketch/items', 'sketch/thumb-stsk'], []);
    K.put(t, 'notes', 'items', [{ id: 'st1', title: 'ST Writing', body: 'x', tags: [], created: 1, updated: 9 }, { id: 'st2', title: 'ST Older', body: '', tags: [], created: 1, updated: 2 }, { id: 'st3', title: 'ST Newer', body: '', tags: [], created: 1, updated: 5 }]);
    K.put(t, 'sketch', 'items', [{ id: 'stsk', title: 'ST Page', note: 'st1', strokes: [], updated: 3 }]);
    K.putKernel(t, 'sketch', 'thumb-stsk', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
    t['do']('its picture is only in the kernel', function () { for (var i = localStorage.length - 1; i >= 0; i--) if (/thumb-stsk/.test(localStorage.key(i))) localStorage.removeItem(localStorage.key(i)); })
      .launch('notes', { id: 'st1' })
      .until(function () { var m = L().querySelector('.sk-thumb'); return m && /^data:image/.test(m.src); }, 'the sketch’s picture comes')
      .tap('Write');
    ST.daily.foot(t, 'Link')
      .ok(function () { var r = K.titles(document.querySelector('.sheet')); return r.join() === 'ST Newer,ST Older' || r.join(); }, 'the newer one first')
      .back();
    K.restore(t);
  });

  T('Wallet', 'Passes that have ended: the one that ended last first; live ones by date, then by name', function (t) {
    K.save(t, ['wallet/items'], []);
    function pass(id, name, until) { return { id: id, name: name, kind: 'number', code: '1' + id.length, until: until }; }
    K.put(t, 'wallet', 'items', [pass('a', 'ST Old', '2020-01-02'), pass('b', 'ST Newer', '2024-05-06'), pass('c', 'ST Zoo', ''), pass('d', 'ST Bus', ''), pass('e', 'ST Train', '2099-01-01')]);
    t.launch('wallet').ok(function () { var r = K.titles(); return r.join() === 'ST Train,ST Bus,ST Zoo,ST Newer,ST Old' || r.join(); }, 'in their order');
    K.restore(t);
  });

  T('Today', 'The week ahead with more than ten events; a habit ticked elsewhere shows at once', function (t) {
    var l = [], d = 0;
    K.save(t, ['calendar/events', 'habits/items', 'calendar/feedEvents'], []);
    t.step('twelve events next week', function (done) {
      // The week after the one today is in, by the page's own reckoning (the week may begin on a Sunday).
      // Until 28 Dec 2026 this took "next Monday", and the page was opened without saying which week:
      // on a week's first day it opens on the week just over, whose next week is this one, so the test
      // fell every Monday ("Nothing in the calendar yet"), and was first run on one that night.
      var n = KOS.time.now(), w0 = KOS.weekReview.weekOf(n), mon = new Date(w0.getFullYear(), w0.getMonth(), w0.getDate() + 7);
      for (d = 0; d < 12; d++) l.push({ id: 'stw' + d, title: 'ST Week ' + (d + 1), date: U.ymd(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + (d % 5))), time: U.pad(8 + d) + ':00', end: '', allDay: false, repeat: '' });
      KOS.kv('calendar').put('events', l, function (e) { done(e && e.message); });
    });
    K.put(t, 'habits', 'items', [{ id: 'sth', name: 'ST Stretch', log: {}, created: 1, days: [0, 1, 2, 3, 4, 5, 6] }]);
    t.launch('today', { week: 'this' })
      .until(function () { return K.row('2 more') && K.vis(K.row('2 more')) || K.titles().slice(-6).join(); }, 'ten, and “2 more”')
      .tap(/^2 more/);
    K.isApp(t, 'calendar');
    t.launch('today').see('ST Stretch');
    t.step('ticked by the kernel', function (done) {
      var log = {}; log[K.ymd(0)] = 1;
      KOS.api('PUT', '/api/kv/habits/items', [{ id: 'sth', name: 'ST Stretch', log: log, created: 1, days: [0, 1, 2, 3, 4, 5, 6] }], function (e) {
        if (e) return done(e.message);
        KOS.kv('habits').get('items', function () { KOS.events.emit('kvChanged', { app: 'habits', key: 'items' }); done(); }); // as the shell does with the kernel's word
      });
    }).until(function () { var c = K.row('ST Stretch'); return c && !!c.querySelector('.check.on') && /1-day streak/.test(c.textContent) || c && c.textContent; }, 'Today shows it done');
    K.restore(t);
  });

  T('Sketch', 'Two sketches: the one drawn last first; papers with dots and words go into the SVG; back to the drawing after another page', function (t) {
    K.save(t, ['sketch/items'], []);
    K.put(t, 'sketch', 'items', [{ id: 's1', title: 'ST First', strokes: [], updated: 5 }, { id: 's2', title: 'ST Second', strokes: [{ t: 'p', s: 1, c: 0, p: [10, 10, 200, 200] }], updated: 9 }]);
    t.launch('sketch').ok(function () { var r = K.titles(); return r[0] === 'ST Second' && r[1] === 'ST First' || r.join(); }, 'the newest first')
      .ok(function () {
        var dots = KOS.sketchPaper.svg({ paper: 'dots' }, 400, 300), week = KOS.sketchPaper.svg({ paper: 'week', created: 1 }, 400, 300);
        return /<circle /.test(dots) && /<text [^>]*>Mon/i.test(week) || dots.slice(0, 80) + week.slice(0, 80);
      }, 'dots and the days’ names')
      .tap(/^ST Second/).until(function () { return !!L().querySelector('canvas'); }, 'the drawing')
      .wait(300).step('its first corner', function (done) { done(ink() > 0 ? null : 'nothing is drawn'); })
      ['do']('another page over it, and back', function () { KOS.shell.launch('clock', null, { stack: true }); })
      .wait(200).back()
      .until(function () { return !!L().querySelector('canvas') && ink() > 0; }, 'the drawing is there again');
    // black dots on the layer the pen draws on (the paper is a canvas of its own)
    function ink() {
      var n = 0;
      U.each(L().querySelectorAll('canvas'), function (c) {
        var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        for (var i = 0; i < d.length; i += 4) if (d[i] < 60 && d[i + 3] > 128) n++;
      });
      return n;
    }
    K.restore(t);
  });

  T('Cooking', 'From a link: the recipe is fetched, kept and opened; a second timer asks first', function (t) {
    var fixture = '';
    K.save(t, ['cook/recipes', 'clock/timer'], []);
    K.put(t, 'cook', 'recipes', []);
    K.put(t, 'clock', 'timer', { state: 'run', total: 600000, end: Date.now() + 600000, remain: 0 });
    t.step('a recipe page answers', function (done) {
      var post = KOS.post;
      fixture = { id: 'strec', title: 'ST Soup', servings: 2, ingredients: ['1 onion'], steps: ['Boil for 8 minutes.'], created: 1 };
      KOS.post = function (p, b, cb, o) {
        if (p !== '/api/cook/fetch') return post.call(KOS, p, b, cb, o);
        KOS.post = post;
        KOS.kv('cook').put('recipes', [fixture], function () { cb(null, fixture); });
      };
      done();
    }).launch('cook').tap('Add a recipe').tap('From a link').see('The address of a recipe page')
      .type('$input', 'https://example.org/soup').tap('Fetch').toast('Fetching the recipe…')
      .until(function () { return /ST Soup/.test(MF.title()); }, 'it opens')
      .tap(/^(Start cooking|Cook)/).tap(/^Start an 8.minute timer/)
      .see('Another timer is running').see(/It has (10|9) min/)
      .tap('Cancel').noOverlay().kv('clock', 'timer', function (v) { return v.total === 600000; })
      .tap(/^Start an 8.minute timer/).tap('Start this one')
      .until(function () { var v = KOS.kv('clock').peek('timer', {}); return v.total === 480000 && v.state === 'run' || JSON.stringify(v); }, 'the new one runs')
      .home();
    K.restore(t);
  });

  T('Library', 'The Reading page: one day, a book in progress from every reader; Beam a book, from here and from Files', function (t) {
    K.fake(t, '/api/reading', null, { sim: false, sources: ['kindle', 'koreader', 'kindleos'], streak: 1, best: 2, today: true, days: K.ymd ? [-2, -1, 0].map(function (n) { return { date: K.ymd(n), gain: n ? 0 : 3 }; }) : [], books: [{ title: 'ST Read', author: 'A', percent: 40, percentWeekAgo: 30, path: 'documents/none.epub' }], finished: [] });
    t.launch('library').tap(/^Reading/)
      .until(function () { var a = L().querySelectorAll('.stat b'), o = []; U.each(a, function (e) { o.push(e.textContent); }); return o.join() === '1,2,0' && L().querySelectorAll('.lib-weeks .on').length === 1 || o.join(); }, 'one day, two at best, today marked')
      .ok(function () { return /Progress from the Kindle’s reader, KOReader and KindleOS’s own reader\./.test(ST.textIn()) || ST.textIn().slice(-200); }, 'and where it is from');
    K.unfake(t);
    t.home().step('Beam, from the Library and from Files', function (done) {
      var beam = KOS.beam, seen = [];
      function stub(ctx, kind, id) { seen.push(kind + ' ' + id); }
      stub.can = beam.can;
      KOS.beam = stub; stub.seen = seen; stub.real = beam;
      done();
    }).launch('library');
    K.pick(t, '⋯ of the book', function () { return K.row('Self-test Book').querySelector('.btn-ic'); }).tap('Beam to another Kindle')
      .launch('files', { path: 'documents' });
    K.pick(t, '⋯ of its file', function () { return K.row('Self-test Book.epub').querySelector('.btn-ic'); }).tap('Beam to another Kindle')
      .ok(function () { var s = KOS.beam.seen; return s.length === 2 && s[0] === s[1] && s[0] === 'book documents/Self-test Book.epub' || s.join('; '); }, 'the same book, both times');
    // (a locked book is a file like any other: it is beamed from Files, where it is listed)
    K.pick(t, '⋯ of the locked file', function () { return K.row('Self-test Guide.pdf').querySelector('.btn-ic'); }).tap('Beam to another Kindle')
      .ok(function () { var s = KOS.beam.seen; return s.length === 3 && s[2] === 'book documents/Self-test Guide.pdf' || s.join('; '); }, 'the locked one from Files')
      ['do']('as it was', function () { KOS.beam = KOS.beam.real; }).home();
  });

  // ------------------------------------------------------------ waits of minutes

  T('Wall', 'Left on the wall: every five minutes it asks for its lists and keeps the screen on; leaving ends both', function (t) {
    var w = null;
    K.save(t, ['wall/config'], []);
    K.put(t, 'wall', 'config', { tiles: ['light.kitchen'], weather: false, events: false, tasks: false });
    t['do']('the clock of minutes', function () { w = longWait(300000); }).launch('wall').wait(400)
      .ok(function () { return w.left() === 2 || w.left() + ' left'; }, 'two things to do again');
    calls(t, 'five minutes on', function () { w.now(); }, function (l) { return has(l, '/api/wall/awake {"on":true}') && l.length > 1 || l.join(); });
    t.home().ok(function () { var n = w.left(); w.off(); return n === 0 || n + ' go on'; }, 'nothing goes on after it');
    K.restore(t);
  });

  T('KOReader', 'It closed and nobody said so: KindleOS asks every half minute, and comes back', function (t) {
    var w = null, open = true;
    t.step('it opens', function (done) {
      var post = KOS.post;
      KOS.post = function (p, b, cb) { if (p === '/api/koreader/open') { KOS.post = post; return cb(null, {}); } return post.apply(KOS, arguments); };
      w = longWait(30000);
      KOS.readers.openKO(function (e) { w.off(); done(e ? e.message : KOS.readers.covered ? null : 'not covered'); });
    });
    K.fake(t, '/api/koreader', null, { there: true, open: true });
    t['do']('half a minute', function () { w.now(); }).wait(200).ok(function () { return KOS.readers.covered; }, 'still open: still covered');
    K.unfake(t); K.fake(t, '/api/koreader', null, { there: true, open: false });
    t['do']('half a minute more', function () { w.now(); }).until(function () { return !KOS.readers.covered; }, 'closed: KindleOS is back')
      .ok(function () { return w.left() === 0 || w.left() + ' left'; }, 'and asks no more');
    K.unfake(t);
  });

  // ------------------------------------------------------------ the kit's odd corners

  // 24 Dec 2026: a knob of 45.7 px with 5.7 px round it had 5 above and 6
  // below, or the other way round, as its place on the page fell
  T('Shell', 'Switches, tick boxes and dots are whole pixels at every text size: the same white on both sides', function (t) {
    function shapes() {
      var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), bad = [], box = KOS.ui.h('div', { style: 'position:absolute;left:0.37rem;top:3.31rem' });
      box.innerHTML = '<span class="switch"></span><span class="check on">' + KOS.icon('check') + '</span><span class="pin-dots"><i></i></span><span class="home-dots"><i></i></span><span class="fo-dots"><i></i></span>';
      document.getElementById('view').appendChild(box);
      function whole(what, cs, names) { U.each(names, function (n) { var v = parseFloat(cs[n]); if (!(v > 0) || v !== Math.round(v)) bad.push(what + ' ' + n + ' ' + cs[n]); }); }
      var sw = box.childNodes[0], tick = box.childNodes[1], knob = window.getComputedStyle(sw, ':after'), cs = window.getComputedStyle(sw);
      whole('switch', cs, ['width', 'paddingTop', 'paddingLeft']);
      whole('knob', knob, ['width', 'height']);
      if (cs.paddingTop !== cs.paddingBottom || cs.paddingLeft !== cs.paddingTop) bad.push('switch: ' + cs.paddingTop + ' above, ' + cs.paddingBottom + ' below, ' + cs.paddingLeft + ' left');
      if (Math.abs(parseFloat(knob.height) - 1.35 * rem) > 0.2 * rem) bad.push('knob ' + knob.height + ' at ' + rem);
      var a = tick.getBoundingClientRect(), b = tick.firstChild.getBoundingClientRect(), up = b.top - a.top, down = a.bottom - b.bottom, l = b.left - a.left, r = a.right - b.right;
      if (Math.abs(up - down) > 0.05 || Math.abs(l - r) > 0.05 || Math.abs(a.width - a.height) > 0.05) bad.push('tick ' + [up, down, l, r].join(' '));
      whole('tick box', window.getComputedStyle(tick), ['width', 'height']);
      U.each([2, 3, 4], function (i) { whole(box.childNodes[i].className, window.getComputedStyle(box.childNodes[i].firstChild), ['width', 'height']); });
      box.parentNode.removeChild(box);
      return bad.length ? rem + ' px: ' + bad.join('; ') : true;
    }
    // the words stand as far from a tick box as at normal targets (15 px
    // instead of 30 with the larger ones, 24 Dec 2026), pictures and ticks of a
    // page on one middle, their words in one line; Habits' big tick stays big
    function rows() {
      var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize), bad = [], ck = '<span class="check on">' + KOS.icon('check') + '</span>';
      var box = KOS.ui.h('div', { cls: 'ticks', style: 'position:absolute;left:0;top:0;width:20rem' }), i;
      box.appendChild(KOS.ui.row({ icon: 'clock', title: 'Words' }));
      box.appendChild(KOS.ui.row({ left: KOS.ui.h('span', { cls: 'check round', html: KOS.icon('check') }), title: 'Words' }));
      box.appendChild(KOS.ui.h('div', { cls: 'nts-ck', html: '<span class="nts-cb">' + ck + '</span><span class="nts-ct">Words</span>' }));
      box.appendChild(KOS.ui.h('div', { html: '<span class="check round hb-big on">' + KOS.icon('check') + '</span>' }));
      box.appendChild(KOS.ui.h('div', { html: '<span class="wb-check on">' + KOS.icon('check') + '</span>' }));
      document.getElementById('view').appendChild(box);
      function at(e) { return e.getBoundingClientRect(); }
      function words(e) { var r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left; }
      var ic = at(box.querySelector('.r-ic svg')), ticks = box.querySelectorAll('.check, .wb-check'), titles = box.querySelectorAll('.r-title');
      if (Math.abs(words(titles[0]) - words(titles[1])) > 0.6) bad.push('words of the picture’s row at ' + words(titles[0]) + ', of the tick’s at ' + words(titles[1]));
      var a = at(ticks[0]), n = at(ticks[1]);
      // (a pixel at most, the Kindle's whole ones: until 28 Dec 2026 this let 0.06rem pass, and the picture stood 0.05rem left by its styles)
      if (Math.abs(a.left + a.width / 2 - ic.left - ic.width / 2) > Math.max(1.05, 0.03 * rem)) bad.push('the picture’s middle ' + (ic.left + ic.width / 2) + ', the tick’s ' + (a.left + a.width / 2));
      U.each([[words(titles[1]) - a.right, 'a task'], [words(box.querySelector('.nts-ct')) - n.right, 'a note’s list']], function (x) {
        if (Math.abs(x[0] / rem - 0.8) > 0.04) bad.push(x[1] + ': ' + Math.round(x[0]) + ' px to the words');
      });
      for (i = 0; i < ticks.length; i++) {
        var o = at(ticks[i]), s = at(ticks[i].firstChild);
        if (Math.abs(s.top - o.top - o.bottom + s.bottom) > 0.05 || Math.abs(s.left - o.left - o.right + s.right) > 0.05 || o.width !== o.height || o.width !== Math.round(o.width)) bad.push('tick ' + i + ' ' + [o.width, o.height, s.width, s.left - o.left, s.top - o.top].join(' '));
      }
      if (at(ticks[2]).width < 3.15 * rem) bad.push('Habits’ big tick ' + at(ticks[2]).width);
      box.parentNode.removeChild(box);
      // the same rows in a box (the computers near you, Welcome's looks): with larger targets the round
      // mark stood 10 px from the box's line, and 60 from its words (29 Dec 2026)
      box = KOS.ui.h('div', { cls: 'list boxed ticks', style: 'position:absolute;left:0;top:0;width:20rem' });
      box.appendChild(KOS.ui.row({ icon: 'clock', title: 'Words' }));
      box.appendChild(KOS.ui.row({ left: KOS.ui.h('span', { cls: 'check round', html: KOS.icon('check') }), title: 'Words' }));
      document.getElementById('view').appendChild(box);
      ic = at(box.querySelector('.r-ic svg'));
      a = at(box.querySelector('.check'));
      titles = box.querySelectorAll('.r-title');
      var inner = at(box).left + 2, gl = (a.left - inner) / rem, gr = (words(titles[1]) - a.right) / rem;
      if (Math.abs(gl - 0.87) > 0.07) bad.push('in a box: ' + Math.round(a.left - inner) + ' px from its line to the mark');
      if (Math.abs(gr - 0.8) > 0.08) bad.push('in a box: ' + Math.round(words(titles[1]) - a.right) + ' px from the mark to the words');
      if (Math.abs(a.left + a.width / 2 - ic.left - ic.width / 2) > Math.max(1.05, 0.03 * rem)) bad.push('in a box: the picture’s middle ' + (ic.left + ic.width / 2) + ', the mark’s ' + (a.left + a.width / 2));
      if (Math.abs(words(titles[0]) - words(titles[1])) > 0.6) bad.push('in a box: words at ' + words(titles[0]) + ' and ' + words(titles[1]));
      box.parentNode.removeChild(box);
      return bad.length ? rem + ' px: ' + bad.join('; ') : true;
    }
    // (each app brings its own shapes' style when it is first opened: without Focus its dots are
    // plain letters without a width, "fo-dots width 0px" on the Kindle, where this test ran alone)
    t.launch('notes').launch('habits').launch('focus').home();
    U.each([false, true], function (big) {
      U.each([0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4], function (s) {
        ST.kit.set(t, { textScale: s, bigTargets: big });
        t.until(shapes, s * 100 + '%' + (big ? ', larger targets' : ''));
        t.until(rows, 'words and ticks at ' + s * 100 + '%' + (big ? ', larger targets' : ''));
      });
    });
    ST.kit.set(t, { textScale: 1, bigTargets: false });
  });

  // Found by the whole run of 28 Dec 2026, whose new Settings test opened Battery at 115 %: "Used in 24 h"
  // was 234 px wide in a place of 216. The styles that give a figure's name more room began at 120 %
  // ("big-text"), and from 105 to 119 % nothing did. Every name the OS writes under a figure, three
  // in a row, at every size the slider has, in each font.
  T('Shell', 'Three figures in a row: the name under each is whole and off its frame, at every text size from the smallest to the biggest, in sans, a serif and Mono', function (t) {
    var NAMES = [['Charging', 'Used in 24 h', 'Hours left'], ['Streak', 'Best streak', 'Finished'], ['Completion', 'Best streak', 'Time left'], ['MB free', 'MB in all', 'MB freed']], box = null;
    K.save(t, [], ['font', 'bigTargets', 'textScale']);
    // (on the page that has three of them, so that the room is a page's own: Settings › Battery)
    t.launch('settings', { section: 'battery', only: true }).until(function () { return !!ST.layer().querySelector('.cols .card.stat') || 'no figures yet'; }, 'Battery, with its three figures', 9000);
    function look() {
      var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16, bad = [], h = KOS.ui.h, page = ST.layer().querySelector('.body');
      if (box && box.parentNode) box.parentNode.removeChild(box);
      if (!page || !page.querySelector('.cols .card.stat')) return 'the Battery page has gone';
      box = h('div');
      U.each(NAMES, function (three) {
        box.appendChild(h('div', { cls: 'cols', style: 'margin-bottom:0.8rem' }, three.map(function (n) { return h('div', null, [h('div', { cls: 'card stat' }, [h('b', { text: '100%' }), h('div', { cls: 'caps', text: n })])]); })));
      });
      page.insertBefore(box, page.firstChild);
      var cards = box.querySelectorAll('.card.stat'), i, tall = cards[0].offsetHeight;
      for (i = 0; i < cards.length; i++) {
        var c = cards[i], l = c.querySelector('.caps'), v = c.querySelector('b'), r = document.createRange(), cr = c.getBoundingClientRect(), name = ST.norm(l.textContent);
        U.each([l, v], function (e) {
          r.selectNodeContents(e);
          var w = r.getBoundingClientRect();
          if (e.scrollWidth > e.clientWidth + 1) bad.push('\u201c' + ST.norm(e.textContent) + '\u201d (' + name + ') is ' + e.scrollWidth + ' px wide in a place of ' + e.clientWidth);
          else if (w.left - cr.left < 0.25 * rem || cr.right - w.right < 0.25 * rem) bad.push('\u201c' + ST.norm(e.textContent) + '\u201d (' + name + ') stands ' + Math.round(w.left - cr.left) + ' and ' + Math.round(cr.right - w.right) + ' px from its frame');
        });
        if (Math.abs(c.offsetHeight - tall) > 1) bad.push(name + ': its card is ' + c.offsetHeight + ' high, the first ' + tall);
      }
      box.parentNode.removeChild(box);
      box = null;
      return bad.length ? bad.slice(0, 4).join('; ') + (bad.length > 4 ? ' and ' + (bad.length - 4) + ' more' : '') : true;
    }
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([0.8, 0.9, 1, 1.05, 1.1, 1.15, 1.19, 1.2, 1.3, 1.4], function (s) {
        K.set(t, { font: font, textScale: s, bigTargets: s === 1.15 || s === 1.4 });
        t.wait(150).ok(look, font + ' at ' + Math.round(s * 100) + ' %' + (s === 1.15 || s === 1.4 ? ', larger targets' : ''));
      });
    });
    t.home();
    K.restore(t);
  }, { timeout: 240000 });

  T('Shell', 'Markdown: a list in a list, words under a point, boxes; the composer’s edge writes too', function (t) {
    var box = null, inp = null;
    t.ok(function () {
      var m = ui.markdown('- one\n  - deeper\n    under it\n- [ ] to do\n- [x] done\n  and more\n'), d = document.createElement('div');
      d.innerHTML = m;
      var li = d.querySelectorAll('li');
      return li.length === 4 && li[1].textContent === 'deeper under it' && li[3].textContent === '\u2611 done and more' && d.querySelectorAll('ul ul').length === 1 && !d.querySelector('p') || m;
    }, 'each line where it belongs')
      .ok(function () {
        var m = ui.markdown('1. one\n   goes on\n   1. a\n   2. b\n2. two\n\nplain\n  still plain'), d = document.createElement('div');
        d.innerHTML = m;
        return d.querySelectorAll('ol > li > ol > li').length === 2 && d.firstChild.children.length === 2 && d.querySelectorAll('p').length === 1 && /^one goes on/.test(d.querySelector('li').textContent) || m;
      }, 'numbers in numbers; words outside a list stay a paragraph')
      ['do']('a page to write on', function () {
        var p = ui.page({ title: 'ST Write' });
        inp = document.createElement('textarea'); inp.setAttribute('placeholder', 'ST words');
        box = ui.composer(p, inp, document.createElement('button'));
        box.show(true);
        KOS.shell.launch('clock');
        document.getElementById('os').appendChild(p.el); p.el.style.zIndex = 60;
      }).wait(120)
      ['do']('a tap on its edge', function () { box.querySelector('.c-field').click(); })
      .ok(function () { return document.activeElement === inp; }, 'the field has the cursor')
      ['do']('away', function () { inp.blur(); var p = box; while (p.parentNode && p.parentNode.id !== 'os') p = p.parentNode; p.parentNode.removeChild(p); KOS.keyboard.hide(); }).home();
  });

  T('Calculator', 'Equations of every kind, with their steps; numbers of the axes; a long function in the display', function (t) {
    var M = KOS.maths;
    t.ok(function () {
      var bad = [];
      U.each([['x^4-x^2=0', 'x = −1 or x = 0 or x = 1', /x is in every term/], ['x^3-1=0', 'x = 1', /Divided out: x² \+ x \+ 1/], ['x^5-3x+1=0', 'x ≈ −1.388792 or x ≈ 0.33473414 or x ≈ 1.214648', /found by numbers/],
        ['x^3/2-x/2=0', 'x = −1 or x = 0 or x = 1', /The same with whole numbers: x³ − x/], ['2^-1x=4', 'x = 8', /Divide by 1\/2/], ['sin(x)=1', 'x = −11π/2 or x = −7π/2 or x = −3π/2 or x = π/2 or x = 5π/2 or x = 9π/2', /no formula/],
        ['(x-1)^2 e^x=0', 'x = 1', /no formula/], ['ln(x)=1', 'x = e', /no formula/], ['3x/2=1/3', 'x = 2/9', /Divide by 3\/2/]], function (x) {
        var r; try { r = M.solve(x[0]); } catch (e) { bad.push(x[0] + ': ' + e.message); return; }
        if (r.answer !== x[1]) bad.push(x[0] + ' gave ' + r.answer);
        if (!x[2].test(r.steps.join(' '))) bad.push(x[0] + ' without its step: ' + r.steps.join(' / ').slice(0, 120));
      });
      return !bad.length || bad.join('; ');
    }, 'every answer and its way')
      .ok(function () {
        var a = M.turn('temp', 20, M.units.temp[0], M.units.temp[0]);
        return a === 20 || a;
      }, 'a unit into itself is itself')
      .ok(function () {
        var win = { x0: -3e6, x1: 3e6, y0: -2e-5, y1: 2e-5 }, d = KOS.graph.draw({ fns: ['0.00001sin(x)'], win: win, marks: [] }, 446, 250, 19), b = document.createElement('div'), n = [];
        b.innerHTML = d.html;
        U.each(b.querySelectorAll('.gr-num'), function (e) { n.push(ST.norm(e.textContent)); if (e.textContent.length > 8) n.bad = e.textContent; });
        return n.length > 3 && !n.bad || n.join(' ');
      }, 'millions and hundred-thousandths fit beside the axes')
      .launch('calculator', { expr: 'sin(30)+cos(60)+tan(45)+√(16)+ln(1)' })
      .ok(function () { var s = ST.norm((L().querySelector('.clc-val, .clc-display') || {}).textContent || ''); return !/(^|[^a-z])(in|n|os|an)\(/.test(s) || s; }, 'the display never begins inside a function’s name');
  });

  // ------------------------------------------------------------ and what was left

  T('Calculator', 'Equations together: a minus before a bracket, factors on either side, a division; no answer, endless ones; a full stop', function (t) {
    function says(q) { try { return ST.norm(JSON.stringify(KOS.maths.ask(q))); } catch (e) { return 'refused: ' + e.message; } }
    function gives(q, re, what) { t.ok(function () { var a = says(q); return re.test(a) || a.slice(0, 300); }, what); }
    gives('-(x+y) = -5; (x-y)/2 = 0.5', /x = 3\b.*y = 2\b/, 'a minus, and a half');
    gives('2*(x+y) = 10; (x-y)*3 = 3', /x = 3\b.*y = 2\b/, 'a factor before it, a factor after it');
    gives('x+y = 1; x+y = 2', /contradict/, 'no answer');
    gives('x+y = 1; 2x+2y = 2', /endless/, 'endless answers');
    t.ok(function () { var a = KOS.maths.drawable('y = x^2.'), b = KOS.maths.drawable('the graph of x!'); return a === 'x^2' && b === 'x!' || a + ' ' + b; }, 'the full stop goes, a factorial stays');
  });

  T('Calculator', 'The currencies wait for Wi-Fi: back online, they come by themselves', function (t) {
    K.save(t, ['calculator/rates', 'calculator/money'], []);
    t.kernel('rates-net', { net: 'down', forget: true }, function () { return true; });
    t['do']('none kept', function () { KOS.kv('calculator').put('rates', null); if (KOS.money.forget) KOS.money.forget(); })
      .launch('calculator', { money: true }).wait(700)
      .ok(function () { return !L().querySelector('.cvt-u') || 'there are rates: ' + ST.textIn().slice(0, 120); }, 'nothing to convert with');
    t.kernel('rates-net', { net: '' }, function () { return true; });
    t['do']('online again', function () { KOS.events.emit('system', { online: true, wifiOn: true, battery: 80 }); })
      .until(function () { return L().querySelectorAll('.cvt-u').length === 2; }, 'the converter is there', 8000)
      .home();
    K.restore(t);
  });

  T('Calculator', 'A graph moved by the Kindle’s mouse: pressed on it, lifted off it', function (t) {
    var win = null;
    K.save(t, ['calculator/graph'], []);
    t.launch('calculator', { plot: { fns: ['x^2'] } }).until(function () { return !!L().querySelector('.clg-fig svg'); }, 'the graph')
      .wait(700)['do']('press, draw and lift above it', function () {
        win = KOS.kv('calculator').peek('graph', {}).win;
        var f = L().querySelector('.clg-fig svg'), r = f.getBoundingClientRect(), x = r.left + r.width / 2;
        ST.mouse(f, 'mousedown', x, r.top + 60); ST.mouse(document.body, 'mousemove', x + 40, r.top + 20); ST.mouse(document.body, 'mouseup', x + 90, r.top - 30);
      })
      .until(function () { var w = KOS.kv('calculator').peek('graph', {}).win; return w && win && w.x0 < win.x0 && w.y0 < win.y0; }, 'it moved right and up')
      ['do']('another lift', function () { win = KOS.kv('calculator').peek('graph', {}).win; ST.mouse(document.body, 'mouseup', 10, 10); }).wait(900)
      .ok(function () { return KOS.kv('calculator').peek('graph', {}).win.x0 === win.x0; }, 'moves nothing more').home();
    K.restore(t);
  });

  // The page would start anew, and the test with it: what is asked is enough.
  function noReload(t) {
    var asked = [], real = {};
    t['do']('nothing really starts anew', function () {
      real.post = KOS.post; real.st = window.setTimeout;
      KOS.post = function (p, b, cb) {
        if (!/settings\/reset|backups\/restore/.test(p)) return real.post.apply(KOS, arguments);
        asked.push(p);
        if (/restore/.test(p)) cb(null, {}); // (after a reset the page is gone)
      };
      window.setTimeout = function (fn, ms) { if (!/location\.reload/.test(String(fn))) return real.st.apply(window, arguments); asked.push('reload'); return 0; };
    });
    return { asked: asked, off: function () { t['do']('as it was', function () { KOS.post = real.post; window.setTimeout = real.st; }); } };
  }
  T('Settings', 'The buttons that start KindleOS anew: Reset all settings, a backup put back; Refresh the screen now; Edit categories', function (t) {
    var w = null, flashed = 0;
    t.launch('settings', { section: 'advanced' });
    w = noReload(t);
    t.tap('Reset all settings').see('Your notes, tasks, backups and apps are kept').tap('Cancel')
      .ok(function () { return !w.asked.length; }, 'Cancel asks nothing')
      .tap('Reset all settings').tap('Reset').wait(100)
      .ok(function () { return w.asked.join() === '/api/settings/reset' || w.asked.join(); }, 'the reset is asked of the kernel');
    w.off();
    t.api('POST', '/api/backups', {}, function (d, s) { return s === 200 || s; });
    var v = null;
    t.launch('settings', { section: 'backup' }).until(function () { return !!L().querySelector('.list .row .ic') && /items/.test(ST.textIn()); }, 'the backups');
    v = noReload(t);
    K.pick(t, 'the newest backup', function () { var l = L().querySelectorAll('.row'); for (var i = 0; i < l.length; i++) if (/ items · /.test(ST.norm(l[i].textContent))) return l[i]; return null; });
    t.tap('Restore this backup').see('What you have now is backed up first').tap('Restore').toast('Restored').wait(100)
      .ok(function () { return v.asked.join() === '/api/backups/restore,reload' || v.asked.join(); }, 'put back, then KindleOS starts anew');
    v.off();
    t.launch('settings', { section: 'home' }).tap('Edit categories').until(function () { return MF.title() === 'Categories' || MF.title(); }, 'the page of the categories').back()
      .launch('settings', { section: 'display' })
      ['do']('watch the screen', function () { var f = KOS.screen.flash; KOS.screen.flash = function () { flashed++; KOS.screen.flash = f; }; })
      .tap('Refresh the screen now').ok(function () { return flashed === 1 || flashed; }, 'it flashes');
  });

  T('Settings', 'A folder kept in step says when; the warmth of a Kindle that has it', function (t) {
    var at = Date.now() - 3600000;
    K.save(t, [], ['nightLight']);
    K.fake(t, '/api/mdsync', null, { paired: true, folder: 'ST Vault', notes: 1, tasks: 2, at: at });
    t.launch('settings', { section: 'mdsync' }).see('ST Vault').see('1 note · 2 tasks')
      .ok(function () { var d = new Date(at + KOS.time.offsetMs), s = KOS.time.dateShort(d) + ', ' + KOS.time.clock(d); return ST.textIn().indexOf(s) > 0 || s + ' in ' + ST.textIn().slice(0, 300); }, 'and when');
    K.unfake(t); K.fake(t, '/api/nightlight', null, { phase: 'wind', from: '20:00', to: '07:00', hasWarmth: true });
    t.kernel('play-kindle', { id: 'pw11-warm' })['do']('ask it again', function () { KOS.shell.refreshStatus(); }).until(function () { return KOS.can('warm') === 24; }, 'a Kindle with warm light')
      .launch('settings', { section: 'night' }).see('Now: winding down.').slide('Warmth', 9)
      .setting('nightLight.warmth', function (v) { return v === 9 || v; })
      .kernel('play-kindle', { id: 'basic-11' })['do']('ask it again', function () { KOS.shell.refreshStatus(); }).until(function () { return !KOS.can('warm'); }, 'its own Kindle again');
    K.unfake(t); K.restore(t);
  });

  T('Store', 'An app installed elsewhere opens from its page; a picture that doesn’t come; kosbridge dev sends a new one', function (t) {
    var asked = 0;
    K.fake(t, '/api/dev', null, { paired: true, live: true, id: 'com.kindleos.nothing', name: 'ST Served', at: Date.now(), error: 'ST a file was too big' });
    t.launch('store').tap('More').tap('Live from your computer').see('ST Served').see('ST a file was too big')
      ['do']('count', function () { var g = KOS.get; KOS.get = function (p) { if (p === '/api/dev') asked++; return g.apply(KOS, arguments); }; })
      ['do']('a new one comes', function () { KOS.events.emit('dev', { id: 'com.kindleos.nothing', hash: 'x' }); })
      .until(function () { return asked === 1; }, 'the page asks again');
    K.unfake(t);
    K.pick(t, 'the app it serves', function () { return K.row('ST Served'); });
    t.home();
  });

  T('Shell', 'An alarm that ended elsewhere: its screen closes and stops nothing twice', function (t) {
    t['do']('it rings', function () { KOS.shell.showAlarm({ active: { state: 'ring', label: 'ST Up', at: Date.now(), level: 5 } }); })
      .see('ST Up');
    calls(t, 'it is over', function () { KOS.shell.showAlarm({ active: null }); }, function (l) { return !document.querySelector('.alarm-screen') && !has(l, '/api/alarm') || 'still there, or: ' + l.join(); });
  });

  T('Weather', 'Large text: the next twelve hours, every other one', function (t) {
    K.save(t, [], ['textScale']);
    t['do']('140%', function () { KOS.settings.apply({ textScale: 1.4 }); }).launch('weather')
      .until(function () { return L().querySelectorAll('.wx-time td').length === 6 || L().querySelectorAll('.wx-time td').length + ' hours'; }, 'six of them').home();
    K.restore(t);
  });

  T('Highlights', 'Hold a word in a book’s highlights: a note of it says which book', function (t) {
    var made = null;
    t.launch('highlights');
    K.pick(t, 'the first book', function () { var l = L().querySelectorAll('.list .row'); for (var i = 0; i < l.length; i++) if (/highlight/.test(l[i].textContent)) return l[i]; return null; });
    t.until(function () { return !!L().querySelector('.hl-text'); }, 'its highlights');
    t.step('hold a word', function (done) { made = /[A-Za-z]{5,}/.exec(L().querySelector('.hl-text').textContent)[0]; done(); });
    t.step('its panel', function (done) {
      var e = L().querySelector('.hl-text'), p = ST.words.where(e, made);
      ST.touch(e, 'touchstart', [p.x, p.y]);
      setTimeout(function () { ST.touch(e, 'touchend', [p.x, p.y], 0); setTimeout(done, 300); }, 700);
    });
    t.until(function () { return ST.words.head() === made || 'the panel says “' + ST.words.head() + '”, not ' + made; }, 'the panel')
      .tap('Add note').toast('Kept in Notes')
      .ok(function () { var n = (KOS.kv('notes').peek('items', []) || [])[0], b = n ? (n.body.split('\u2014 ')[1] || '') : ''; return b.length > 3 && MF.title().indexOf(b.slice(0, 6)) === 0 || JSON.stringify(n && n.body) + ' / ' + MF.title(); }, 'and the book it is from');
    MF.dropNotes(t, function (n) { return n.title === made; });
  });

  T('Gemini', 'Hold a word of an answer: its panel, as in a book; a card of it into a new deck, Words', function (t) {
    K.save(t, ['gemini/convos', 'gemini/c-sth', 'cards/decks', 'cards/items', 'cards/wordDeck'], []);
    K.put(t, 'cards', 'decks', [{ id: 'std', name: 'ST Deck' }]); K.put(t, 'cards', 'items', []);
    K.put(t, 'gemini', 'convos', [{ id: 'sth', title: 'ST Held', updated: Date.now(), model: 'gemini-3.8-flash' }]);
    K.put(t, 'gemini', 'c-sth', { messages: [{ role: 'user', text: 'Tell me', at: 1 }, { role: 'assistant', text: 'The harbour sleeps under a blanket of fog.', at: 2 }] });
    t.launch('gemini').tap('ST Held');
    ST.words.hold(t, L, 'harbour'); ST.words.shows(t, 'harbour');
    t.back(); ST.words.closed(t);
    ST.words.hold(t, L, 'blanket'); ST.words.shows(t, 'blanket');
    t.tap('Add card')
      .step('its answer, where no dictionary has the word', function (done) { var f = document.querySelector('.dialog textarea'); if (!f) return done(); f.value = 'ST warm'; U.each(document.querySelectorAll('.dialog .btn'), function (b) { if (b.textContent === 'Next') b.click(); }); setTimeout(done, 300); })
      .tap('A new deck, \u201CWords\u201D').toast('Card added to Words')
      .kv('cards', 'decks', function (l) { return l.length === 2 && l.some(function (d) { return d.name === 'Words'; }) || JSON.stringify(l); })
      .home();
    K.restore(t);
  });

  T('Keyboard', 'Switched off while fields have it: they are the Kindle’s own again; a field focused by its app gets it', function (t) {
    var a = null, b = null;
    K.save(t, [], ['keyboard']);
    t['do']('on', function () { KOS.settings.set('keyboard.on', true); }).step('a page with two fields', function (done) {
      ui.sheet('ST fields', function (el) { a = el.appendChild(ui.input('', 'One')); b = el.appendChild(ui.input('', 'Two')); }, { field: true });
      setTimeout(function () { a.focus(); setTimeout(done, 300); }, 200);
    })
      .ok(function () { return KOS.keyboard.shown() && a.readOnly && a.getAttribute('data-kos-kbd') === '1'; }, 'the first has the keyboard')
      ['do']('the app goes on to the second', function () { b.focus(); }).wait(200)
      .ok(function () { return KOS.keyboard.shown() && b.getAttribute('data-kos-kbd') === '1'; }, 'and so has the keyboard')
      ['do']('off', function () { KOS.settings.set('keyboard.on', false); }).wait(200)
      .ok(function () { return !KOS.keyboard.shown() && !a.readOnly && !b.readOnly && !b.getAttribute('data-kos-kbd') || a.readOnly + ' ' + b.readOnly; }, 'both are the Kindle’s own again')
      ['do']('close', function () { ui.closeSheets(); });
    K.restore(t);
  });

  T('News', 'A site’s own page: its articles, one opened and back; a form in an article is left out', function (t) {
    var now = Date.now(), one = { id: 'sta', feed: 'stf', name: 'ST Site', title: 'ST Fog', at: now, words: 40 }, asked = 0;
    K.fake(t, '/api/news', null, { feeds: [{ id: 'stf', name: 'ST Site', site: 'st.example', url: 'https://st.example/feed', count: 1 }], items: [one], at: now });
    K.fake(t, '/api/news/article', null, { id: 'sta', title: 'ST Fog', name: 'ST Site', at: now, words: 40, pics: [], links: [], lang: 'en', html: '<p>The harbour sleeps. <span class="wf" data-c="0"></span>Nobody writes.</p>' });
    t.launch('news').tap('More').tap('Sites');
    K.pick(t, 'the site', function () { return K.row('ST Site'); });
    t.until(function () { return MF.title().indexOf('ST Site') === 0 && !!L().querySelector('.nw-row'); }, 'its page')
      ['do']('its article', function () { asked = L().querySelector('.nw-row'); asked.click(); })
      .see('Nobody writes.').ok(function () { return !L().querySelector('.wf'); }, 'without the field')
      .back().until(function () { var r = L().querySelector('.nw-row'); return !!r && r !== asked && document.body.contains(r); }, 'the list, drawn again with what is read').home();
    K.unfake(t);
  });

  T('Find', 'A second timer says which one it replaces', function (t) {
    K.save(t, ['clock/timer'], []);
    t['do']('one runs', function () { KOS.kv('clock').put('timer', { state: 'run', total: 600000, end: Date.now() + 59000, remain: 0 }); })
      ['do']('Find', function () { KOS.shell.openFind(); }).type(FIND, 'timer 10').see('replaces the one running (1 minute left)')
      ['do']('a longer one', function () { KOS.kv('clock').put('timer', { state: 'run', total: 600000, end: Date.now() + 299000, remain: 0 }); })
      .type(FIND, 'timer 11').see('replaces the one running (5 minutes left)').home();
    K.restore(t);
  });

  T('Calculator', 'Everyday sums by the keyboard: Enter goes to the next line, the first tap to the number’s end; powers in the history; a long function', function (t) {
    var f = null;
    function on(el, type, code) { var e = document.createEvent('HTMLEvents'); e.initEvent(type, true, true); if (code) e.keyCode = code; el.dispatchEvent(e); }
    K.save(t, ['calculator/history', 'calculator/sums'], []);
    K.put(t, 'calculator', 'history', [{ expr: 'x^2 = 16', result: 'x = 4', kind: 'solve', at: 1 }, { expr: '2^10', result: '1024', at: 2 }]);
    t.launch('calculator').tap('History').until(function () { return /x² = 16/.test(ST.textIn()) && /2¹⁰ =/.test(ST.textIn()) || ST.textIn().slice(0, 200); }, 'powers as powers').back()
      .tap('Everyday sums');
    K.pick(t, 'the first of them', function () { return L().querySelector('.row'); });
    t.until(function () { f = L().querySelectorAll('.clv-line input'); return f.length > 1; }, 'its lines')
      .step('a number, tapped at its start', function (done) {
        f[0].value = '1234'; on(f[0], 'input'); f[0].focus(); on(f[0], 'focus'); f[0].setSelectionRange(0, 0); f[0].click();
        setTimeout(function () { done(f[0].selectionStart === 4 ? null : 'the cursor is at ' + f[0].selectionStart); }, 120);
      })
      ['do']('Enter', function () { on(f[0], 'keydown', 13); }).wait(120)
      .ok(function () { return document.activeElement === f[1]; }, 'the next line')
      ['do']('to the last, and Enter', function () { var z = f[f.length - 1]; z.focus(); on(z, 'keydown', 13); }).wait(120)
      .ok(function () { return document.activeElement !== f[f.length - 1]; }, 'the keyboard is put away').home();
    t.launch('calculator').step('a sum longer than its line', function (done) {
      KOS.kv('calculator').put('face', { sci: true }, function () { KOS.shell.launch('calculator', { expr: 'sin(30)+cos(60)+tan(45)+√(16)+ln(1)+sin(', edit: true }); setTimeout(done, 400); });
    }).ok(function () { var s = ST.norm((L().querySelector('.clc-val') || {}).textContent || ''); return !/(^|[^a-z])(in|n|os|an)\(/.test(s) || s; }, 'its display begins with a whole name').home();
    K.restore(t);
  });

  T('Calculator', 'Money asked in words, both ways round; a currency from far down the list joins the ones used lately', function (t) {
    function says(q) { var a = KOS.maths.convert(q); return a ? a.of + ' ' + a.a + ' ' + a.b + ' ' + a.n : 'nothing'; }
    K.save(t, ['calculator/money'], []);
    t.kernel('rates-net', { net: '' }, function () { return true; });
    t.launch('calculator', { money: true }).until(function () { return L().querySelectorAll('.cvt-u').length === 2; }, 'the converter', 8000)
      .ok(function () { return says('how many dollars is 20 euros') === 'money EUR USD 20' || says('how many dollars is 20 euros'); }, '“how many … is …”')
      .ok(function () { return says('20 pounds in euros') === 'money GBP EUR 20' || says('20 pounds in euros'); }, 'pounds are money here')
      .ok(function () { return says('20 pounds in kilograms') === 'weight lb kg 20' || !/^money/.test(says('20 pounds in kilograms')) || says('20 pounds in kilograms'); }, 'and a weight there')
      ['do']('open the second', function () { L().querySelectorAll('.cvt-u')[1].click(); }).type('Find a currency', 'zloty').wait(300);
    K.pick(t, 'the Polish zloty', function () { return K.row('Polish złoty'); });
    t.until(function () { return /PLN/.test(ST.textIn()); }, 'it converts into it').wait(800)
      .kv('calculator', 'money', function (v) { return v.to === 'PLN' && v.used.indexOf('PLN') >= 0 && v.used.indexOf('PLN') < 7 || JSON.stringify(v); }).home();
    K.restore(t);
  });

  T('Shell', 'The last page of a long list at once; a finger that is called away from a slider moves nothing', function (t) {
    var got = [];
    MF.scrolling(t, 'pages');
    t.launch('settings').ok(function () { var p = KOS.shell.pager(); if (!p) return 'no pager'; p.last(); return true; }, 'to the last').wait(200)
      .ok(function () { var s = L().querySelector('.pager') && L().querySelector('.pager').parentNode, l = L().querySelectorAll('.row'), r = l[l.length - 1].getBoundingClientRect(); return !!s && r.top < window.innerHeight && r.bottom > 0 || 'the last row is at ' + Math.round(r.top); }, 'its last row is on the screen');
    MF.scrolling(t, 'finger');
    t.step('a slider', function (done) {
      ui.sheet('ST light', function (el) { el.appendChild(ui.slider(5, { max: 10 }, function (v) { got.push(v); })); });
      setTimeout(function () {
        var s = document.querySelector('#overlay .slider'), r = s.getBoundingClientRect();
        ST.touch(s, 'touchstart', [r.left + 5, r.top + r.height / 2]);
        ST.touch(s, 'touchcancel', [r.left + 5, r.top + r.height / 2], 0);
        ST.touch(s, 'touchend', [r.left + 5, r.top + r.height / 2], 0);
        setTimeout(done, 100);
      }, 200);
    }).ok(function () { return !got.length || got.join(); }, 'nothing was set')['do']('close', function () { ui.closeSheets(); });
  });

  // The lock screen is drawn on the panel by kosd; the page takes the same
  // picture, so nothing it repaints comes out on top (shell.js, lockCover).
  T('Shell', 'Locked, the page wears the lock picture; gone at the unlock, at a touch, and when kosd says it is open', function (t) {
    var real = KOS.url, tapped = 0, loads = 0, none = false, size = [0, 0], cover = function () { return document.querySelector('.lock-cover'); };
    // (a drawn one, of the page's size exactly. A canvas of 1072 x 1338 comes out of the Kindle's
    // browser as a picture of 1926 x 2404, after three seconds: the cover takes only a picture whose
    // points are the page's, and rightly refused it. Asked of the Kindle itself, 28 Dec 2026.)
    function picture() {
      return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + size[0] + '" height="' + size[1] + '"><rect width="' + size[0] + '" height="' + size[1] + '" fill="#fff"/></svg>');
    }
    function lock(at) { KOS.events.emit('power', 'lock'); KOS.events.emit('lockscreen', { at: at }); }
    t.launch('clock')['do']('the picture', function () {
      size = [window.innerWidth, window.innerHeight];
      KOS.url = function (p) { if (p.indexOf('/api/lockscreen/shown.png') !== 0) return real(p); loads++; return none ? 'data:image/png;base64,AAAA' : picture(); };
      KOS.events.emit('lockscreen', { at: 1 });
    }).wait(200).ok(function () { return !cover(); }, 'not on an open Kindle')
      ['do']('lock', function () { lock(2); }).until(function () { return !!cover() || 'no cover; a picture of ' + size.join(' x ') + ' was asked for ' + loads + ' times'; }, 'the picture is there', 20000)
      .ok(function () { var r = cover().getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === size[0] && r.height === size[1] || [r.left, r.top, r.width, r.height].join(); }, 'point for point')
      .ok(function () { return document.elementFromPoint(size[0] / 2, size[1] - 5) === cover() && document.elementFromPoint(5, 5) === cover(); }, 'over the bars too')
      // five hours under the cover: each minute's picture was loaded here, the
      // Kindle's browser kept them all, and the whole Kindle hung (24 Dec 2026)
      ['do']('three hundred minutes', function () { for (var m = 0; m < 300; m++) lock(3 + m); }).wait(400)
      .ok(function () { return document.querySelectorAll('.lock-cover').length === 1 && loads === 1 || loads + ' pictures'; }, 'one picture a lock, not one a minute')
      .ok(function () { var r = document.getElementById('os').getBoundingClientRect(); return r.right < 0 && r.width === size[0] || r.left + ', ' + r.width; }, 'the page under it stands off the screen: nothing in it is painted')
      ['do']('unlock', function () { KOS.events.emit('power', 'unlock'); }).ok(function () { return !cover() && document.getElementById('os').getBoundingClientRect().left === 0 && !U.hasClass(document.body, 'under-lock'); }, 'gone at the unlock, and the page in its place');
    // the unlock wasn't heard: the first touch opens it and does nothing else
    t['do']('lock again', function () {
      L().onclick = function () { tapped++; };
      lock(4);
    }).until(function () { return !!cover(); }, 'there again')
      ['do']('a touch', function () { var c = cover(); ST.mouse(c, 'mousedown', 50, 300); }).ok(function () { return !cover() && !tapped; }, 'gone, and nothing under it was touched')
      ['do']('a picture that comes too late', function () { KOS.events.emit('lockscreen', { at: 5 }); }).wait(200).ok(function () { return !cover(); }, 'isn’t shown');
    // kosd was started again meanwhile and says how it is
    K.fake(t, '/api/lockscreen/state', null, { locked: true });
    t['do']('lock once more', function () { lock(6); }).until(function () { return !!cover(); }, 'there')
      ['do']('kosd is back', function () { KOS.events.emit('kernel', { online: true }); }).wait(250).ok(function () { return !!cover(); }, 'still locked: it stays');
    K.fake(t, '/api/lockscreen/state', null, { locked: false });
    t['do']('kosd is back', function () { KOS.events.emit('kernel', { online: true }); }).until(function () { return !cover(); }, 'open: gone')
      ['do']('another size', function () { size = [300, 400]; loads = 0; lock(7); }).wait(200)['do']('a minute later', function () { lock(8); }).wait(200)
      .ok(function () { return !cover() && loads === 1 || loads + ' loaded'; }, 'a picture that doesn’t fit isn’t shown, nor asked for again')
      ['do']('open it', function () { KOS.events.emit('power', 'unlock'); })
      // a picture that can't be had (kosd still draws its first): the next minute's
      ['do']('no picture yet', function () { size = [window.innerWidth, window.innerHeight]; loads = 0; none = true; lock(9); }).wait(300)
      .ok(function () { return !cover() && loads === 1 || loads + ' loaded'; }, 'nothing there')
      ['do']('a minute later', function () { none = false; lock(10); }).until(function () { return !!cover(); }, 'there now')
      ['do']('open it again', function () { KOS.url = real; KOS.events.emit('power', 'unlock'); });
    K.unfake(t);
    t.home();
  });

  T('Shell', 'An update asks for the new shell: the page loads itself again, with its stamp, and not for the one that is here', function (t) {
    t['do']('the stamp it has', function () { window.ST_BEFORE = 1; KOS.events.emit('reload', KOS.stamp); }).wait(1500)
      .ok(function () { return window.ST_BEFORE === 1; }, 'still the same page')
      ['do']('another', function () { KOS.events.emit('reload', KOS.stamp + '1'); }).wait(8000)
      ['do']('it didn’t reload', function () { return false; });
  }, { reloads: true, after: function (t) {
    t.ok(function () { return !window.ST_BEFORE && /1$/.test(KOS.stamp) || 'its stamp is “' + KOS.stamp + '”'; }, 'a new page with the new stamp')
      .until(function () { return !KOS.shell.current && !!document.querySelector('#view .home-apps'); }, 'KindleOS starts on Home');
  } });

  // Save at the foot of a long page, and its first field empty far above
  U.each([['todo', 'New task', 'Add task', 'What needs doing?', 'Give the task a name'], ['calendar', 'New event', 'Add event', 'What’s happening?', 'Give the event a title'],
    ['habits', 'New habit', 'Add habit', 'e.g. Read 20 pages', 'Give the habit a name'], ['wallet', 'New pass', 'Add pass', 'e.g. Concert ticket', 'Give the pass a name']], function (x) {
    T('Shell', 'What is missing: “' + x[4] + '” brings its field, ready to type in', function (t) {
      K.set(t, { keyboard: { on: true } });
      t.launch(x[0]).tap(x[1]).tapIf('Hide the keyboard').wait(300)
        .tap(x[2]).toast(x[4])
        .until(function () {
          var f = null, r, to = document.getElementById('toast'), k = document.getElementById('kbd');
          U.each(L().querySelectorAll('input, textarea'), function (i) { if (i.placeholder === x[3]) f = i; });
          if (!f) return 'no such field';
          r = f.getBoundingClientRect();
          return document.activeElement === f && KOS.keyboard.shown() && r.top >= 0 && r.bottom <= k.getBoundingClientRect().top + 1
            && (to.style.display === 'none' || to.getBoundingClientRect().bottom <= k.getBoundingClientRect().top + 1) || [document.activeElement === f, KOS.keyboard.shown(), r.top, r.bottom].join(' ');
        }, 'the field is in sight, the keyboard is open, the message stands on it');
    });
  });

  // The Journal's first line was sliced in two by the title bar while the room
  // below it stood empty (seen in the sweep, 2026-12-24).
  T('Keyboard', 'Writing in a tall box: no line is cut by the title bar, a short text shows from its beginning', function (t) {
    function f() { return ST.layer().querySelector('textarea'); }
    function sc() { for (var n = f().parentNode; n; n = n.parentNode) if (n.scrollHeight > n.clientHeight + 1 && /hidden|auto|scroll/.test(window.getComputedStyle(n, null).overflowY)) return n; return null; }
    function text(n) { var l = []; for (var i = 1; i <= n; i++) l.push('Line ' + i); return l.join('\n'); }
    function write(n, at, down) {
      t['do'](n + ' lines, the caret in line ' + at + (down ? ', the page further down' : ''), function () {
        KOS.keyboard.hide(); f().blur();
        f().value = text(n);
        var e = document.createEvent('Event'); e.initEvent('input', true, true); f().dispatchEvent(e);
        var s = sc(); if (s) s.scrollTop = down ? 99999 : 0;
        f().focus();
        var p = f().value.split('\n').slice(0, at).join('\n').length;
        f().selectionStart = f().selectionEnd = p;
      })
        .until(function () { return KOS.keyboard.shown(); }, 'the keyboard is up')
        .tap({ text: 'Key x', 'in': '#kbd' }, 'key x')
        .wait(150);
    }
    // what the top edge leaves of the line it cuts, 0 where it cuts none
    function cut() {
      var s = sc(); if (!s) return 0;
      var v = s.getBoundingClientRect(), r = f().getBoundingClientRect(), cs = window.getComputedStyle(f(), null), p = parseFloat(cs.lineHeight);
      var off = v.top - (r.top + f().clientTop + parseFloat(cs.paddingTop) - f().scrollTop), over = off - Math.floor(off / p) * p;
      return off <= 0 || r.top >= v.top || over < 3 || over > p - 3 ? 0 : Math.round(over) + ' of ' + Math.round(p) + ' (at ' + s.scrollTop + ' of ' + (s.scrollHeight - s.clientHeight) + ')';
    }
    function seen() {
      var c = document.querySelector('.kb-caret'), r = c.getBoundingClientRect(), v = (sc() || document.getElementById('view')).getBoundingClientRect();
      return c.style.display !== 'none' && r.top >= v.top && r.bottom <= document.getElementById('kbd').getBoundingClientRect().top || 'the caret is at ' + r.top + ' … ' + r.bottom;
    }
    K.save(t, ['journal/entries']);
    K.put(t, 'journal', 'entries', {});
    t.launch('journal').until(function () { return !!f(); }, 'the box');
    write(2, 2, true);
    t.ok(seen, 'the caret is in view').ok(function () { return f().getBoundingClientRect().top >= sc().getBoundingClientRect().top || 'the box begins ' + f().getBoundingClientRect().top; }, 'the whole text, from the box’s top');
    write(40, 40, false);
    t.ok(seen, 'the last line is in view').ok(function () { return !cut() || cut() + ' px of a line'; }, 'no line cut in two');
    write(40, 5, true);
    t.ok(seen, 'the fifth line is in view').ok(function () { return !cut() || cut() + ' px of a line'; }, 'no line cut in two');
    write(40, 22, true);
    t.ok(seen, 'the 22nd line is in view').ok(function () { return !cut() || cut() + ' px of a line'; }, 'no line cut in two');
    t.home();
    K.restore(t);
  });

  T('Keyboard', 'The caret follows when the app writes in the field itself, or empties it', function (t) {
    function f() { return K.one('.dialog input'); }
    function off() { var c = document.querySelector('.kb-caret').getBoundingClientRect(), i = f().getBoundingClientRect(); return c.height > 0 ? Math.round(c.left - i.left) : 'no caret'; }
    var far = 0;
    t.home()['do']('a question', function () { ui.prompt('ST caret', { value: 'thirty letters of a long answer', placeholder: 'ST' }, function () {}); })
      .until(function () { return KOS.keyboard.shown() && off() > 100 || 'the caret: ' + off(); }, 'the caret is at the end of the text')
      ['do']('the app empties it', function () { far = off(); f().value = ''; })
      .until(function () { return off() < 8 || 'the caret: ' + off(); }, 'at the start of the empty field')
      ['do']('and writes in it', function () { f().value = 'thirty letters of a long answer'; f().selectionStart = f().selectionEnd = 31; })
      .until(function () { return Math.abs(off() - far) < 3 || 'the caret: ' + off() + ', it was at ' + far; }, 'and at the end again')
      .tap('Cancel').noOverlay();
  });

  T('Keyboard', 'A page without a field, opened while the keys are up, has the whole screen from its first moment', function (t) {
    var full = 0;
    t.home().launch('clock').wait(300)['do']('the room a page has', function () { full = document.getElementById('view').clientHeight; }).home();
    U.each(['clock', 'sketch', 'wallet', 'weather', 'pet', 'calculator'], function (id) {
      var tall = -1, up = false;
      t.launch('today').until(function () { return !!K.one('#view input'); }, 'Today’s field')
        ['do']('the keys are up', function () { K.one('#view input').focus(); })
        .until(function () { return KOS.keyboard.shown() && document.getElementById('view').clientHeight < full - 200 || 'no keyboard'; }, 'the keys take their part')
        ['do']('and ' + id + ' opens', function () { KOS.shell.launch(id, null, { stack: true }); tall = document.getElementById('view').clientHeight; up = KOS.keyboard.shown(); })
        .ok(function () { return KOS.shell.current === id && !up && tall === full || KOS.shell.current + ': ' + tall + ' of ' + full + (up ? ', the keys are there' : ''); }, id + ' has all of it at once')
        .wait(300).home();
    });
    // a page with a field of its own may take the keys over: they don't go and come back
    var gone = 0, hide = null;
    t.launch('notes').until(function () { return !!K.one('#view input'); }, 'the field to search notes')
      ['do']('the keys are up', function () { K.one('#view input').focus(); })
      .until(function () { return KOS.keyboard.shown(); }, 'the keys')
      ['do']('counted from here', function () { hide = KOS.keyboard.hide; KOS.keyboard.hide = function () { gone++; return hide.apply(this, arguments); }; })
      .tap('New note').wait(500)['do']('as it was', function () { KOS.keyboard.hide = hide; })
      .ok(function () { var a = document.activeElement; return gone === 0 && KOS.keyboard.shown() && !!a && a.getAttribute('placeholder') === 'Title' || 'they went ' + gone + ' times; the field is ' + (a && (a.getAttribute('placeholder') || a.tagName)); }, 'the keys stayed for its title');
    t.home();
  });

  T('Shell', 'A dialog that says what is wrong stays whole: on the keyboard, without one, and at 140%', function (t) {
    var tries = 0;
    U.each([[true, 1], [false, 1], [true, 1.4], [false, 1.4]], function (x) {
      K.set(t, { keyboard: { on: x[0] } });
      K.set(t, { textScale: x[1] });
      t.wait(300)
        ['do']('a question', function () {
          tries = 0;
          ui.prompt('How many', { placeholder: 'ST number', ok: 'Take', message: 'A message of its own.', check: function (v) { return v === '7' ? '' : 'Not that one: a long sentence about what is wrong, and what would be right, which takes a few lines of the dialog'; } }, function (v) { tries = v; });
        })
        .type('ST number', '3').tap('Take').see('Not that one').notSee('A message of its own')
        .ok(function () {
          var d = document.querySelector('.dialog').getBoundingClientRect(), k = KOS.keyboard.shown() ? document.getElementById('kbd').getBoundingClientRect().top : innerHeight, b = document.querySelector('.dialog .btn.primary').getBoundingClientRect();
          return tries === 0 && K.one('.dialog input').value === '3' && d.top >= 0 && d.bottom <= k && b.bottom <= d.bottom || [tries, d.top, d.bottom, k, b.bottom].join(' ');
        }, 'whole, with the 3 still in it')
        .ok(function () {
          var c = document.querySelector('.kb-caret'), i = K.one('.dialog input').getBoundingClientRect();
          if (!KOS.keyboard.shown()) return !c || c.style.display === 'none' || 'a caret without a keyboard';
          c = c.getBoundingClientRect();
          // (all four edges are said: "the caret is at 415, the field at 395" from the Kindle, 27 Dec 2026, did not say which of them was out)
          function edges(r) { return [r.left, r.top, r.right, r.bottom].map(function (v) { return Math.round(v * 10) / 10; }).join(' '); }
          // (its own width to the left: before the first letter it stands half over the field's edge, where the
          // Kindle's browser leaves it when a test writes into a field, 115 to 117 beside a field from 116)
          return c.height > 0 && c.top >= i.top - 2 && c.bottom <= i.bottom + 2 && c.left >= i.left - c.width && c.right <= i.right + c.width || 'the caret is at ' + edges(c) + ', the field at ' + edges(i) + ' (left, top, right, bottom)';
        }, 'the caret went down with the field')
        .type('ST number', '7').tap('Take').noOverlay().ok(function () { return tries === '7'; }, 'taken');
    });
    K.set(t, { textScale: 1 });
    K.set(t, { keyboard: { on: true } });
  });

  T('Shell', 'The dot between two things stays with the first', function (t) {
    t.ok(function () {
      var a = ui.dots('One  ·  two · three'), b = [ui.dots('4·1 = 4'), ui.dots('· first'), ui.dots(7), ui.dots('plain')];
      return a === 'One\u00A0·  two\u00A0· three' && b.join('|') === '4·1 = 4|· first|7|plain' && ui.h('i', { text: 'a · b' }).textContent === 'a\u00A0· b' || JSON.stringify([a, b]);
    });
  });

  T('Shell', 'Wi-Fi, 15 min and the last two short words are never cut in two', function (t) {
    var w = [
      ['Wi-Fi and E-Ink, X-ray', 'Wi\u2011Fi and E\u2011Ink, X-ray'],
      ['15 min, 2 h, 3 hours, 38.8 MB', '15\u00A0min, 2\u00A0h, 3 hours, 38.8\u00A0MB'],
      ['7 minutes', '7 minutes']
    ], l = [
      ['on your phone and on your lock screen.', 'on your phone and on your lock\u00A0screen.'],
      ['Picture logic puzzles with one answer you reach without guessing.', 'Picture logic puzzles with one answer you reach without guessing.'],
      ['A passage you highlighted, a new one each day', 'A passage you highlighted, a new one each\u00A0day'],
      ['The KOReader community', 'The KOReader community'],
      ['His best over two hundred metres – 24.36', 'His best over two hundred metres – 24.36'],
      ['a line that ends in a-very-long-name by', 'a line that ends in a-very-long-name by'],
      ['A short one', 'A short one']
    ];
    t.ok(function () {
      for (var i = 0; i < w.length; i++) if (ui.dots(w[i][0]) !== w[i][1]) return ui.dots(w[i][0]);
      for (i = 0; i < l.length; i++) if (ui.lastTwo(l[i][0]) !== l[i][1]) return ui.lastTwo(l[i][0]);
      // words that stay together, but never with a space at the beginning of a line
      var g = [['60 m \u2013 7.36', '60\u00A0m\u00A0\u2013 7.36'], ['a b c', 'a\u00A0b\u00A0c'], ['pre- and post-war', 'pre- and\u00A0post-war'], ['one', 'one'], ['', '']];
      // an address goes over to the next line after a slash; a date or a unit never
      var br = [['github.com/koreader/koreader', 'github.com/<wbr>koreader/<wbr>koreader'], ['https://en.wikipedia.org/wiki/A&B', 'https://en.wikipedia.org/<wbr>wiki/<wbr>A&amp;B'],
        ['on 24/12/2026 at 5 km/h', 'on 24/12/2026 at 5 km/h'], ['/mnt/us/documents/', '/mnt/<wbr>us/<wbr>documents/'], ['<b>', '&lt;b&gt;'], [null, ''], [7, '7']];
      for (i = 0; i < br.length; i++) if (ui.breaks(br[i][0]) !== br[i][1]) return br[i][0] + ' became ' + ui.breaks(br[i][0]);
      for (i = 0; i < g.length; i++) if (ui.glue(g[i][0]) !== g[i][1]) return JSON.stringify(ui.glue(g[i][0]));
      var m = ui.h('p', { text: 'Look for it on the same Wi-Fi at home' }).textContent;
      return m === 'Look for it on the same Wi\u2011Fi at\u00A0home' || m;
    });
    // a menu's second line has it too
    t['do']('a menu', function () { ui.menu('ST', [{ label: 'One', sub: 'A passage you highlighted, a new one each day' }]); })
      .until(function () { var s = document.querySelector('#overlay .menu-item small'); return s && s.textContent === 'A passage you highlighted, a new one each\u00A0day'; }, 'its last two words stay together')
      ['do']('put it away', function () { ui.closeSheets(); });
  });

  T('Shell', 'A picture that isn’t there never shows the web engine’s broken mark', function (t) {
    var bad = '/no-such-picture.png?' + Date.now(), box, icon;
    t.home()['do']('two pictures that don’t come', function () {
      box = ui.h('div', { style: 'position:absolute;left:0;top:0;z-index:5' }, [ui.h('img', { src: bad, alt: 'ST picture', style: 'width:200px;height:100px' }), icon = ui.h('span', { cls: 'a-ic' })]);
      icon.innerHTML = '<img src="' + bad + 'i" alt="">';
      document.querySelector('#view').appendChild(box);
    }).until(function () { var m = box.querySelector('img'); return U.hasClass(m, 'nopic') && m.naturalWidth === 1 && Math.abs(m.offsetHeight - 101) < 3; }, 'its room stays, empty')
      .until(function () { return !icon.querySelector('img') && !!icon.querySelector('svg'); }, 'an app gets the puzzle piece')
      ['do']('away', function () { box.parentNode.removeChild(box); });
  });

  T('Shell', 'A plain message leaves with the next tap; one with a button, or one that waits, stays', function (t) {
    function up() { var b = document.getElementById('toast'); return b.style.display === 'block' ? b.textContent : ''; }
    function lift() { ST.mouse(document.querySelector('#view'), 'mousedown', [500, 300]); ST.mouse(document.querySelector('#view'), 'mouseup', [500, 300]); }
    t.home()['do']('a message', function () { ui.toast('ST plain', 7000); lift(); }).wait(100).ok(function () { return up() === 'ST plain'; }, 'the tap that brought it leaves it')
      .wait(1000)['do']('the next tap', lift).wait(100).ok(function () { return !up() || up(); }, 'gone')
      .wait(500).home()
      ['do']('with a button', function () { ui.toast('ST undo', { action: 'Undo', ms: 7000 }); }).wait(1100)['do']('a tap', lift).wait(100).ok(function () { return /^ST undo/.test(up()); }, 'stays')
      ['do']('waiting', function () { t.off = ui.toast('ST asking…', 30000); }).wait(1100)['do']('a tap', lift).wait(100).ok(function () { return up() === 'ST asking…'; }, 'stays')
      ['do']('its answer', function () { t.off(); }).ok(function () { return !up(); }, 'gone with it');
  });

  T('Shell', 'A search field’s magnifier stands on the middle of its letters, at every size and in every font', function (t) {
    var box = null;
    t.step('a search field', function (done) {
      var q = ui.input('', 'Search');
      box = ui.searchField(q);
      // (over the page, not in it: Home writes itself again for a new font)
      box.style.cssText = 'position:absolute;left:0;top:0;width:20rem';
      document.body.appendChild(box);
      done();
    });
    U.each([[1, false, 'sans'], [1, false, 'serif'], [1.4, true, 'sans'], [1.4, true, 'serif'], [1.2, false, 'mono'], [1.4, true, 'mono']], function (x) {
      ST.kit.set(t, { textScale: x[0], bigTargets: x[1], font: x[2] });
      t.wait(150).step(x.join(', '), function (done) {
        box.kosCentre();
        var q = box.querySelector('input'), cs = window.getComputedStyle(q), i = ST.icBox(box.querySelector('.ic')), b = q.getBoundingClientRect();
        // the field's letters, written beside it in a line of the same height
        var d = document.createElement('div');
        d.style.cssText = 'position:absolute;visibility:hidden;font:' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily + ';line-height:' + (b.height - parseFloat(cs.borderBottomWidth)) + 'px';
        d.innerHTML = 'H<i style="display:inline-block;width:0;height:0"></i>';
        document.body.appendChild(d);
        var ink = ui.inkOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, 'H');
        var mid = b.top + d.lastChild.getBoundingClientRect().top - d.getBoundingClientRect().top - ink.above / 2;
        document.body.removeChild(d);
        var off = (i.top + i.bottom) / 2 - mid;
        done(Math.abs(off) > 1.6 ? 'off by ' + off.toFixed(1) + ' px' : null);
      });
    });
    t.step('away again', function (done) { box.parentNode.removeChild(box); done(); });
  });

  T('Shell', 'No button wears a frame after a tap', function (t) {
    t.home().ok(function () {
      var bad = [];
      U.each(document.querySelectorAll('#silk button, #view button, #view .row'), function (b) {
        b.focus();
        if (document.activeElement === b && getComputedStyle(b).outlineStyle !== 'none') bad.push(b.className);
      });
      if (document.activeElement) document.activeElement.blur();
      return !bad.length || bad.join(', ');
    }, 'the browser’s own frame is off');
  });

  T('Shell', 'More buttons than the bar has room for: the rest are behind the ⋯, with their names', function (t) {
    var did = [], page;
    function act(icon, label) { return { icon: icon, label: label, onclick: function () { did.push(label); } }; }
    function open(list) { return function () { page = ui.page({ title: 'ST a long enough name', actions: list }); document.getElementById('view').appendChild(page.el); page.setTitle('ST a long enough name'); }; }
    var many = [act('edit', 'ST Edit'), act('copy', 'ST Copy'), act('trash', 'ST Bin'), act('send', 'ST Send'), act('star', 'ST Star'), act('refresh', 'ST Again'), act('download', 'ST Load')];
    function gone() { if (page.el.parentNode) page.el.parentNode.removeChild(page.el); }
    t.home()['do']('seven buttons', open(many))
      .ok(function () { var b = page.el.querySelectorAll('.bar-r .btn-ic'); return b.length < 7 && b[b.length - 1].getAttribute('aria-label') === 'More' || b.length + ' buttons, the last ' + b[b.length - 1].getAttribute('aria-label'); }, 'fewer than seven, the last is ⋯')
      ['do']('tap it', function () { page.el.querySelector('.bar-r').lastChild.click(); })
      .see('ST Edit').tap('ST Edit').noOverlay()
      .ok(function () { return did.join() === 'ST Edit' || did.join(); }, 'the hidden button did its work')
      ['do']('away', gone)
      // the page's own ⋯ keeps its place, and its menu comes last in the list
      ['do']('with a ⋯ of its own', open(many.concat([{ icon: 'more', label: 'ST own menu', onclick: function () { did.push('own'); } }])))
      ['do']('tap it', function () { page.el.querySelector('.bar-r').lastChild.click(); })
      .see('ST Edit').tap('More…').noOverlay()
      .ok(function () { return did.join() === 'ST Edit,own' || did.join(); }, 'More… opens the page’s own')
      ['do']('away', gone);
  });

  T('Shell', 'A dialog’s title with a long name in it: the name is shortened between two words, the question stays', function (t) {
    var name = new Array(30).join('harbour ') + 'end';
    function head() { var h = document.querySelector('.dialog h2'); return h ? ST.norm(h.textContent) : 'no dialog'; }
    t.home()['do']('ask', function () { ui.confirm('Delete “' + name + '”?', 'ST gone for good', 'Delete', function () {}); })
      .ok(function () { var s = head(); return s.length <= 81 && /^Delete “harbour .*harbour…”\?$/.test(s) || s; }, 'Delete “harbour … harbour…”?')
      .tap('Cancel').noOverlay()
      ['do']('one endless word', function () { ui.alert(new Array(40).join('abcd'), 'ST text'); })
      .ok(function () { var s = head(); return s.length <= 81 && /d?…$/.test(s) || s; }, 'cut too')
      .tap('OK').noOverlay();
  });

  T('Notifications', 'The list open for ten minutes: “in 40 min” becomes “in 30 min” by itself', function (t) {
    var at = new Date(KOS.time.now().getTime() + 41 * 60000), was = K.offset0 = KOS.time.offsetMs;
    function sub() { var r = ST.find && ST.textIn ? ST.norm(ST.textIn()) : ''; var m = /· in (\d+) min/.exec(r); return m ? +m[1] : 0; }
    var first = 0, then = 0;
    if (at.getDate() !== KOS.time.now().getDate()) return t.ok(function () { return true; }, 'too near midnight for this one');
    t.home();
    K.set(t, { notify: { events: true, lead: 60 } });
    t.step('an event', function (done) {
      var d = U.pad(at.getHours()) + ':' + U.pad(at.getMinutes());
      KOS.kv('calendar').put('events', [{ id: 'nt-min', title: 'ST event in a while', date: U.ymd(at), time: d, end: '', allDay: false, repeat: 'none' }], function () { done(); });
    }).wait(400)['do']('the list', function () { KOS.shell.openNotify(); })
      .until(function () { first = sub(); return first === 40 || first === 41 || first === 39; }, 'about 40 minutes')
      // (only for the moment the minute ticks: whoever waits goes by the clock too)
      ['do']('ten minutes later', function () {
        var real = Date.now;
        Date.now = function () { return real.call(Date) + 600000; };
        try { KOS.time.set(was + 1); } finally { Date.now = real; }
        then = sub();
      })
      .ok(function () { return then === first - 10 || first + ' became ' + then; }, 'ten less')
      ['do']('the clock back', function () { KOS.time.set(was); })
      .ok(function () { return sub() === first || sub() === first - 1; }, 'and back').home()
      .step('take the event away', function (done) { KOS.kv('calendar').put('events', [], function () { done(); }); });
  }, { after: function () { if (KOS.time.offsetMs !== K.offset0) KOS.time.set(K.offset0); } });

  T('Backgrounds', 'A picture asked for and then withdrawn: its preview goes, and nobody has answered', function (t) {
    var close = null, said = 0;
    t['do']('the preview', function () { close = KOS.backgrounds.review({ id: 'st-none', name: 'ST Fog', width: 1072, height: 1448 }, { maker: 'ST' }, function () { said++; }); })
      .until(function () { return !!document.querySelector('.bg-review'); }, 'it is there')
      ['do']('withdrawn, twice', function () { close(); close(); })
      .ok(function () { return !document.querySelector('.bg-review') && !ui.hasOverlay() && said === 0; }, 'gone, with no answer');
  });

  T('Notes', 'A list of nine, ninety-nine and more points: in every font its numbers stay on the page', function (t) {
    var F = ['sans', 'serif', 'mono'];
    function list(n, from) { var s = [], i; for (i = 0; i < n; i++) s.push((from + i) + '. point'); return s.join('\n'); }
    // the widest number of a list, with its gap, against the room on its left
    function sticksOut(cls, html, last) {
      var box = document.createElement('div'), ol, m = document.createElement('span'), room, wide;
      box.className = cls; box.style.cssText = 'position:absolute;left:0;top:0;width:20rem' + (cls === 'rd-flow' ? ';font-family:Bookerly,Georgia,serif' : ''); // (a book has its own font)
      box.innerHTML = html;
      document.body.appendChild(box); ui.lists(box); ol = box.querySelector('ol');
      m.style.cssText = 'position:absolute;white-space:pre'; m.appendChild(document.createTextNode(last + '. ')); ol.firstChild.appendChild(m);
      room = parseFloat(window.getComputedStyle(ol).marginLeft); wide = m.getBoundingClientRect().width;
      document.body.removeChild(box);
      return room >= wide - 0.5 ? '' : cls + ' ' + last + ': ' + wide.toFixed(1) + ' in ' + room.toFixed(1);
    }
    function li(n) { var s = '<ol>', i; for (i = 0; i < n; i++) s += '<li>point</li>'; return s + '</ol>'; }
    U.each(F, function (f) {
      ST.kit.set(t, { font: f });
      t.ok(function () {
        var bad = [];
        U.each([[9, 9, 1], [10, 10, 1], [2, 99, 98], [100, 100, 1]], function (x) { bad.push(sticksOut('md', ui.markdown(list(x[0], x[2])), x[1])); });
        U.each([9, 10, 99, 100], function (n) { bad.push(sticksOut('wb-page', li(n), n), sticksOut('rd-flow', li(n), n)); });
        var said = bad.join(' ').replace(/ +/g, ' ').replace(/^ | $/g, '');
        return !said || said;
      }, 'the numbers have their room in ' + f);
    });
    ST.kit.set(t, { font: 'sans' });
  });
})();

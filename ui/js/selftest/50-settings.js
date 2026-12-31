/* Settings: every section, every setting in it, and that each change shows
 * where it takes effect (the page's look, Home, the bottom bar, the lock
 * screen picture, the kernel). Every test puts the settings back as it found
 * them.
 *
 * ST.ex holds helpers the 50s suites (Settings, Backups, Store, Self-test)
 * share; this file loads first.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, S = KOS.settings;
  var X = ST.ex = ST.ex || {};
  // ST.find (named so the ES5 check doesn't take it for Array.find)
  function seek(x) { return ST['find'](x); }
  X.seek = seek;

  // ------------------------------------------------------------ helpers

  function lower(s) { return ST.norm(s).toLowerCase(); }
  function hasCls(el, c) { return !!el && (' ' + el.className + ' ').indexOf(' ' + c + ' ') > -1; }
  X.hasCls = hasCls;
  X.body = function (c) { return hasCls(document.body, c); };

  // taps the element get() returns, once it is on screen
  X.tapEl = function (t, label, get, ms) {
    return t.step(label, function (done) {
      var end = Date.now() + (ms || 6000);
      (function poll() {
        var el = null;
        try { el = get(); } catch (e) {}
        if (el && seek(el)) {
          if (el.disabled) return done(label + ': it is disabled');
          el.click();
          return setTimeout(function () { done(); }, 200);
        }
        if (Date.now() > end) return done(label + ': not on screen (screen: ' + ST.textIn().slice(0, 140) + ')');
        setTimeout(poll, 120);
      })();
    });
  };
  // the section title on the top layer with this text
  X.heading = function (text) {
    var hs = ST.layer().querySelectorAll('.section-title');
    for (var i = 0; i < hs.length; i++) if (lower(hs[i].textContent) === lower(text)) return hs[i];
    return null;
  };
  // the first element after a section title (before the next one) with this class
  X.under = function (heading, cls) {
    var hd = X.heading(heading);
    for (var n = hd && hd.nextSibling; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      if (hasCls(n, 'section-title')) break;
      if (hasCls(n, cls)) return n;
      var inner = n.querySelector && n.querySelector('.' + cls);
      if (inner) return inner;
    }
    return null;
  };
  function button(box, label) {
    var bs = box ? box.getElementsByTagName('button') : [];
    for (var i = 0; i < bs.length; i++) if (ST.norm(ST.labelOf(bs[i])) === label) return bs[i];
    return null;
  }
  X.segBtn = function (heading, label) { return button(X.under(heading, 'seg'), label); };
  X.stepBtn = function (heading, label) { return button(X.under(heading, 'stepper'), label); };
  X.stepVal = function (heading) { var s = X.under(heading, 'stepper'); return s ? ST.norm(s.querySelector('.st-val').textContent) : null; };
  X.tapSeg = function (t, heading, label) { return X.tapEl(t, heading + ' › ' + label, function () { return X.segBtn(heading, label); }); };
  X.tapStep = function (t, heading, label, times) {
    for (var i = 0; i < (times || 1); i++) X.tapEl(t, heading + ' › ' + label, function () { return X.stepBtn(heading, label); });
    return t;
  };
  X.segOn = function (heading, label) { return hasCls(X.segBtn(heading, label), 'on'); };
  // a switch by its row's title, and whether it is on
  X.sw = function (title) { return seek('switch ' + title); };
  X.swOn = function (title) { return hasCls(X.sw(title), 'on'); };
  // a field on the top layer by its placeholder
  X.field = function (ph) {
    var ins = ST.layer().querySelectorAll('input, textarea');
    for (var i = 0; i < ins.length; i++) if (ins[i].getAttribute('placeholder') === ph) return ins[i];
    return null;
  };
  X.shown = function (el) { return !!(el && seek(el)); };
  // a row's subtitle by its title
  X.rowSub = function (title, root) {
    var rs = (root || ST.layer()).querySelectorAll('.row');
    for (var i = 0; i < rs.length; i++) {
      var tt = rs[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === ST.norm(title)) { var s = rs[i].querySelector('.r-sub'); return s ? ST.norm(s.textContent) : ''; }
    }
    return null;
  };
  X.rowEnd = function (title, root) {
    var rs = (root || ST.layer()).querySelectorAll('.row');
    for (var i = 0; i < rs.length; i++) {
      var tt = rs[i].querySelector('.r-title');
      if (tt && ST.norm(tt.textContent) === ST.norm(title)) { var s = rs[i].querySelector('.r-end'); return s ? ST.norm(s.textContent) : ''; }
    }
    return null;
  };
  // settings through the shell (posts to the kernel and tells the listeners)
  X.set = function (t, patch, label) {
    return t.step(label || 'set ' + JSON.stringify(patch).slice(0, 80), function (done) {
      S.set(patch, function (err) { done(err ? err.message : null); });
    });
  };
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  X.copy = copy;
  // Every test starts from a snapshot of the settings and puts it back at its
  // end. A test that failed halfway left its snapshot: the next one restores
  // it first.
  X.begin = function (t) {
    return t.step('remember the settings', function (done) {
      function take() {
        var all = copy(S.all());
        delete all.kids; // the Kids profile is changed with its PIN only
        ST.state.eSnap = all;
        ST.save();
        done();
      }
      if (ST.state.eSnap) S.set(ST.state.eSnap, function () { take(); });
      else take();
    });
  };
  X.end = function (t) {
    return t.step('put the settings back', function (done) {
      var snap = ST.state.eSnap;
      delete ST.state.eSnap;
      ST.save();
      if (!snap) return done();
      S.set(snap, function (err) {
        if (err) return done('couldn’t put the settings back: ' + err.message);
        X.syncClock(function () { done(); });
      });
    });
  };
  // the shell's clock follows the kernel's time zone (as at start-up)
  X.syncClock = function (cb) {
    KOS.get('/api/system/time', function (e, tm) {
      if (!e && tm) KOS.time.offsetMs = (tm.offsetMin + new Date().getTimezoneOffset()) * 60000;
      cb();
    });
  };
  // the minutes of the day now in a zone this many minutes from UTC
  X.minutesAt = function (off) { var u = new Date(); return ((u.getUTCHours() * 60 + u.getUTCMinutes() + off) % 1440 + 1440) % 1440; };
  X.minutesShown = function () { var d = KOS.time.now(); return d.getHours() * 60 + d.getMinutes(); };
  X.card = function () { return ST.layer().querySelector('.card.fill'); };
  X.orig = function (path) {
    var v = ST.state.eSnap, parts = path.split('.');
    for (var i = 0; i < parts.length && v !== undefined && v !== null; i++) v = v[parts[i]];
    return v;
  };
  // what the fake Kindle was asked to do since the last clear
  X.clearDevice = function (t) { return t.kernel('device-log', { clear: true }, function () { return true; }); };
  X.device = function (t, what, check, ms) {
    return t.step('the Kindle was asked: ' + what, function (done) {
      var end = Date.now() + (ms || 5000);
      (function poll() {
        ST.ask('kernel', { id: 'device-log', args: {} }, function (res) {
          var calls = (res && res.data) || [];
          if (check(calls)) return done();
          if (Date.now() > end) return done('the Kindle wasn’t asked ' + what + ' (log: ' + calls.slice(-8).join(', ') + ')');
          setTimeout(poll, 300);
        });
      })();
    });
  };
  X.has = function (calls, s) { for (var i = 0; i < calls.length; i++) if (calls[i] === s || calls[i].indexOf(s) === 0) return true; return false; };
  // a picture from the kernel, as a short fingerprint of its bytes
  X.fetchSig = function (path, cb) {
    var x = new XMLHttpRequest();
    x.open('GET', KOS.url(path), true);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status !== 200) return cb('answered ' + x.status);
      var s = x.responseText, h = 0;
      for (var i = 0; i < s.length; i++) h = (h * 31 + (s.charCodeAt(i) & 0xff)) | 0;
      cb(null, s.length + ':' + h, s);
    };
    x.send(null);
  };
  // the lock screen as the kernel draws it now
  X.lockSig = function (t, into, label) {
    return t.step(label || 'draw the lock screen', function (done) {
      X.fetchSig('/api/lockscreen/preview.png?w=300&t=' + Date.now(), function (err, sig, raw) {
        if (err) return done('the lock screen preview ' + err);
        if (raw.slice(1, 4) !== 'PNG') return done('the lock screen preview isn’t a PNG');
        into.push(sig);
        done();
      });
    });
  };
  // the preview picture on the Lock screen page reloaded and shows a picture
  X.previewReloaded = function (t, prev) {
    return t.until(function () {
      var img = ST.layer().querySelector('img');
      return img && img.src !== prev.src && img.complete && img.naturalWidth > 0;
    }, 'the preview picture was drawn again', 6000)
      .do('remember the picture', function () { prev.src = ST.layer().querySelector('img').src; });
  };
  X.openSettings = function (t, row, title) {
    return t.launch('settings').tap(row).until(function () {
      var tt = ST.layer().querySelector('.bar-t');
      return tt && ST.norm(tt.textContent).indexOf(title || row) === 0;
    }, 'the ' + (title || row) + ' page is open');
  };
  X.title = function () { var tt = ST.layer().querySelector('.bar-t'); return tt ? ST.norm(tt.firstChild ? tt.firstChild.nodeValue || tt.textContent : '') : ''; };

  // A test that reloads the page (Reload, Reset, a restore) loses what it
  // used after the runner last saved: save it as the page goes.
  window.addEventListener('beforeunload', function () { try { ST.save(); } catch (e) {} }, false);

  var T = function (name, fn, o) { ST.test('Settings', name, fn, o); };
  var SECTIONS = ['Name & device', 'Appearance', 'Accessibility', 'Home screen', 'Lock screen', 'Display & refresh', 'Date & time',
    'Weather & location', 'Wi-Fi', 'Night light', 'AI assistants', 'Kids profile', 'App lock', 'Store', 'Manage apps', 'Battery', 'Backup & restore', 'About', 'Advanced'];

  // ------------------------------------------------------------ the list

  T('The list shows every section with what is set', function (t) {
    t.launch('settings')
      .see('Personalise')
      // Known Kindles has its tests in the Beam suite, which opens it by its
      // section: its row here is tapped once too
      .tap('Known Kindles')
      .until(function () { return X.title() === 'Known Kindles'; }, 'Known Kindles opens from its row')
      .back()
      .see('Personalise')
      .do('every section has its row', function () {
        for (var i = 0; i < SECTIONS.length; i++) if (X.rowEnd(SECTIONS[i]) === null) throw new Error('no row ' + SECTIONS[i]);
      })
      .ok(function () { return X.rowEnd('Name & device') === S.get('owner'); }, 'Name & device shows the name')
      .ok(function () { return X.rowEnd('Appearance') === { paper: 'Paper', ink: 'Ink' }[S.get('theme', 'paper')]; }, 'Appearance shows the theme')
      .ok(function () { var n = S.get('fullRefreshEvery', 12); return X.rowEnd('Display & refresh') === (n ? (S.get('cleanMode', 'quiet') === 'flash' ? 'Flash' : 'Clean') + ' every ' + n : 'Never cleaned'); }, 'Display shows how often the screen is cleaned')
      .ok(function () { return X.rowEnd('Date & time') === (S.get('clock24h', true) ? '24-hour' : '12-hour'); }, 'Date & time shows the clock')
      .ok(function () { return X.rowEnd('Weather & location') === (S.get('location.name') || 'Not set'); }, 'Weather shows the place')
      .ok(function () { return X.rowEnd('Backup & restore') === (S.get('autoBackup', true) ? 'Daily' : 'Off'); }, 'Backups show the daily backup')
      // the card at the top: the device's name, the model and the version
      .ok(function () {
        var c = ST.layer().querySelector('.card.fill');
        return c && ST.textIn(c).indexOf(S.get('deviceName')) === 0 && ST.textIn(c).indexOf('KindleOS ' + KOS.version) > -1;
      }, 'the card shows the device name and the KindleOS version');
    X.tapEl(t, 'tap the card', X.card)
      .until(function () { return X.title() === 'Name & device'; }, 'the card opens Name & device')
      .tap('Back')
      .until(function () { return X.title() === 'Settings'; }, 'back on the list');
  });

  T('Find finds settings and opens their section', function (t) {
    t.do('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'time zone')
      .see('Settings')
      .see('Date & time')
      .tap('Date & time')
      .until(function () { return KOS.shell.current === 'settings' && X.title() === 'Date & time'; }, 'Date & time opens')
      .do('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'qr code')
      .see('Lock screen')
      .tap('Lock screen')
      .until(function () { return X.title() === 'Lock screen'; }, 'Lock screen opens')
      .do('open Find', function () { KOS.shell.openFind(); })
      .type('Search apps, notes, tasks, events…', 'webdav')
      .see('Backup & restore')
      .notSee('Date & time')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Find’s Back goes Home');
  });

  // ------------------------------------------------------------ personalise

  // The sweep of 28 Dec 2026, Mono at 140 % with larger targets: “KindleOS 0.3.0-” and “dev” under
  // it. A hyphen lets a line end; the card's facts were plain text, not a line of facts.
  T('The card’s facts stay whole on their line in every font at the largest text: no version parted at its hyphen', function (t) {
    var K = ST.kit;
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    U.each(['sans', 'serif', 'mono'], function (font) {
      K.set(t, { font: font, textScale: 1.4, bigTargets: true });
      t.launch('settings').until(function () { return !!ST.layer().querySelector('.card.fill .small'); }, 'the card').wait(150)
        .ok(function () {
          var el = ST.layer().querySelector('.card.fill .small'), w = document.createTreeWalker(el, 4, null, false), n, r = document.createRange(), bad = [];
          while ((n = w.nextNode())) {
            var s = n.nodeValue, re = /[^\s\u00B7][^\u00B7]*[^\s\u00B7]/g, m;
            while ((m = re.exec(s))) {
              if (m[0].length > 22) continue; // (a fact longer than a line may go on: the model's name)
              r.setStart(n, m.index); r.setEnd(n, m.index + 1); var a = r.getBoundingClientRect();
              r.setStart(n, re.lastIndex - 1); r.setEnd(n, re.lastIndex); var z = r.getBoundingClientRect();
              if (Math.abs(a.top - z.top) > a.height / 2) bad.push('“' + m[0] + '” is on two lines');
            }
          }
          var c = ST.layer().querySelector('.card.fill').getBoundingClientRect(), b = el.getBoundingClientRect();
          if (el.scrollWidth > el.clientWidth + 1 || b.right > c.right) bad.push('the line is wider than its card');
          return /KindleOS/.test(el.textContent) && !bad.length || bad.join('; ') || el.textContent;
        }, font + ': each fact whole, inside the card');
    });
    K.restore(t);
  });

  T('Name & device: saved, on the list, the card and in Home’s greeting', function (t) {
    X.begin(t);
    X.openSettings(t, 'Name & device')
      .ok(function () { return X.field('Your name').value === S.get('owner'); }, 'the name is filled in')
      .type('Your name', 'Grace')
      .type('Device name', 'Grace’s test Kindle')
      .tap('Save')
      .toast('Saved')
      .setting('owner', function (v) { return v === 'Grace'; })
      .setting('deviceName', function (v) { return v === 'Grace’s test Kindle'; })
      .until(function () { return X.title() === 'Settings'; }, 'back on the list')
      .see('Grace’s test Kindle')
      .ok(function () { return X.rowEnd('Name & device') === 'Grace'; }, 'the list shows the new name');
    X.tapEl(t, 'tap the card', X.card)
      .until(function () { return X.title() === 'Name & device' && X.field('Device name').value === 'Grace’s test Kindle'; }, 'the card opens the saved name')
      .back()
      .home()
      .until(function () { var g = document.querySelector('.hh-greet'); return g && ST.greets(g.textContent, 'Grace'); }, 'Home greets Grace');
    X.end(t);
  });

  T('Mono, the widest letters: no choice, name or hint is cut', function (t) {
    X.begin(t);
    // a word wider than its place (the browser would cut it)
    function cut(css) {
      var bad = [];
      U.each(document.querySelectorAll(css), function (e) {
        var words = document.createRange(), cs = window.getComputedStyle(e), room = e.getBoundingClientRect().width, w;
        U.each(['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'], function (k) { room -= parseFloat(cs[k]) || 0; });
        words.selectNodeContents(e); w = words.getBoundingClientRect().width;
        if (e.offsetHeight && w > room + 0.05) bad.push(ST.norm(e.textContent) + ' ' + w.toFixed(2) + ' in ' + room.toFixed(2));
      });
      return !bad.length || bad.join('; ');
    }
    ST.kit.set(t, { font: 'mono', textScale: 1, bigTargets: false });
    X.openSettings(t, 'Lock screen').ok(function () { return document.querySelectorAll('.seg').length > 1 && cut('.seg > button'); }, 'every choice of the lock screen is whole');
    t.back().tap('Manual').ok(function () { return cut('.row .r-title'); }, 'every page of the manual has its whole name')
      .home().launch('today').until(function () { return !!document.querySelector('.adder input'); }, 'Today is there')
      .ok(function () {
        var i = document.querySelector('.adder input'), cs = window.getComputedStyle(i), m = document.createElement('span'), w;
        m.style.cssText = 'position:absolute;white-space:nowrap;font-family:' + cs.fontFamily.replace(/"/g, "'") + ';font-size:' + cs.fontSize;
        m.appendChild(document.createTextNode(i.placeholder)); document.body.appendChild(m); w = m.offsetWidth; document.body.removeChild(m);
        return w <= i.clientWidth || i.placeholder + ': ' + w + ' in ' + i.clientWidth;
      }, 'and Today’s hint is whole');
    X.end(t);
  });

  // "Appearance" read "Appe…" at 140 % with high contrast: what stands at a row's end takes no letter of its name
  T('The list of Settings: every name is whole, in the largest text, each contrast and font', function (t) {
    function whole() {
      var l = ST.layer().querySelectorAll('.r-title'), bad = [], i;
      for (i = 0; i < l.length; i++) if (l[i].offsetWidth && l[i].scrollWidth > l[i].clientWidth + 1) bad.push(ST.norm(l[i].textContent) + ' (' + l[i].scrollWidth + ' in ' + l[i].clientWidth + '), beside “' + X.rowEnd(ST.norm(l[i].textContent)) + '”');
      return l.length > 20 && !bad.length || l.length + ' rows; cut short: ' + bad.join('; ');
    }
    X.begin(t);
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([1, 2, 3, 4, 5], function (n) {
        X.set(t, { textScale: 1.4, bigTargets: true, font: font, contrast: n, theme: n % 2 ? 'ink' : 'paper' }, font + ', step ' + n);
        t.launch('settings').wait(250).ok(whole, font + ', contrast ' + n + ': every name is whole');
      });
    });
    X.set(t, { textScale: 1, bigTargets: false, font: 'sans', contrast: 2, theme: 'paper' }, 'as it was');
    X.end(t);
  });

  // The five steps of the contrast, each for light and dark: what a quiet word, a word and a line
  // become, on the page itself (tone.js changes them where the styles stand).
  T('Contrast: five steps for Paper and for Ink, by a slide and a tap; drawn once, when the finger lifts; the same slider in Accessibility; an old “contrast” theme', function (t) {
    var WANT = {
      paper: [['rgb(102,102,102)', 'rgb(51,51,51)', 'rgb(170,170,170)'], ['rgb(68,68,68)', 'rgb(0,0,0)', 'rgb(119,119,119)'], ['rgb(51,51,51)', 'rgb(0,0,0)', 'rgb(68,68,68)'], ['rgb(0,0,0)', 'rgb(0,0,0)', 'rgb(0,0,0)'], ['rgb(0,0,0)', 'rgb(0,0,0)', 'rgb(0,0,0)']],
      ink: [['rgb(153,153,153)', 'rgb(204,204,204)', 'rgb(85,85,85)'], ['rgb(187,187,187)', 'rgb(255,255,255)', 'rgb(119,119,119)'], ['rgb(221,221,221)', 'rgb(255,255,255)', 'rgb(170,170,170)'], ['rgb(255,255,255)', 'rgb(255,255,255)', 'rgb(255,255,255)'], ['rgb(255,255,255)', 'rgb(255,255,255)', 'rgb(255,255,255)']]
    }, NAMES = ['Low', 'Normal', 'Medium', 'Strong', 'High'], sets = 0, off = null;
    function css(el, k) { return window.getComputedStyle(el)[k].replace(/\s/g, ''); }
    function row() { var l = document.querySelectorAll('#view > .page:last-child .list.boxed .row'), i; for (i = 0; i < l.length; i++) if (l[i].nextSibling && l[i].offsetWidth && l[i].querySelector('.r-sub')) return l[i]; return null; } // (a list's last row has no line)
    function looks(theme, n) {
      return t.until(function () {
        var r = row(), w = WANT[theme][n - 1], got;
        if (!r) return 'no row';
        got = [css(r.querySelector('.r-sub'), 'color'), css(r.querySelector('.r-title'), 'color'), css(r, 'borderBottomColor')];
        return got.join() === w.join() || theme + ' ' + n + ' has ' + got.join(' ') + ', not ' + w.join(' ');
      }, theme + ', ' + NAMES[n - 1] + ': the quiet words, the words and the lines')
        .ok(function () { return X.body('c' + n) && X.body('t-contrast') === (theme === 'paper' && n === 5) && (X.body('t-ink') === (theme === 'ink')) || document.body.className; }, 'and the page says so')
        .ok(function () { var b = css(row().querySelector('.r-sub'), 'fontWeight'); return (n === 5) === (b === 'bold' || +b >= 600) || 'weight ' + b; }, n === 5 ? 'every word is bold' : 'the small print is not bold');
    }
    function said() { var s = ST.layer().querySelector('.slider[aria-label="Contrast"]'); return s ? ST.norm(s.parentNode.querySelector('.sl-h b').textContent) : 'no slider'; }
    X.begin(t);
    U.each(['paper', 'ink'], function (theme) {
      X.set(t, { theme: theme, contrast: 2 }, theme);
      X.openSettings(t, 'Lock screen');
      U.each([1, 2, 3, 4, 5, 2], function (n) {
        X.set(t, { contrast: n }, theme + ', step ' + n);
        looks(theme, n);
      });
      t.back().back();
    });
    X.set(t, { theme: 'paper', contrast: 2 }, 'as it was');
    X.openSettings(t, 'Appearance')
      ['do']('count the changes', function () { sets = 0; off = S.onChange(function (p) { if ('contrast' in p) sets++; }); })
      .ok(function () { return said() === 'Normal' || said(); }, 'it says Normal');
    t.slide('Contrast', 4, { touch: true, from: 1 }).until(function () { return said() === 'Strong' && X.body('c4') || said(); }, 'slid to Strong')
      .ok(function () { return sets === 1 || sets + ' changes'; }, 'one change, at the end of the slide')
      .setting('contrast', function (v) { return v === 4; });
    t.wait(900).slide('Contrast', 1, { tap: true }).until(function () { return said() === 'Low' && X.body('c1') || said(); }, 'a tap: Low');
    t.slide('Contrast', -3, { touch: true }).ok(function () { return said() === 'Low' && sets === 2 || said() + ', ' + sets; }, 'past its end it stays, and nothing is set')
      .slide('Contrast', 9, { touch: true }).until(function () { return said() === 'High' && X.body('t-contrast') || said(); }, 'and High at the other')
      .back().ok(function () { return X.rowEnd('Appearance') === 'Paper' || X.rowEnd('Appearance'); }, 'the list names the theme')
      .tap('Accessibility').until(function () { return said() === 'High' || said(); }, 'the same in Accessibility')
      .slide('Contrast', 2, { tap: true }).until(function () { return said() === 'Normal' && X.body('t-paper') || said(); }, 'and it can be changed there')
      .setting('contrast', function (v) { return v === 2; }) // (kept, before somebody else writes it: the later of two on their way counts)
      ['do']('stop counting', function () { if (off) off(); })
      // a Store app, an old backup, the lab: “contrast” was a theme until 29 Dec 2026
      .api('POST', '/api/settings', { theme: 'contrast' }, null)
      .setting('contrast', function (v) { return v === 5; }).setting('theme', function (v) { return v === 'paper'; })
      .until(function () { return X.body('t-contrast') && X.body('c5') || document.body.className; }, 'taken as Paper with High contrast')
      .api('POST', '/api/settings', { contrast: 99 }, null).setting('contrast', function (v) { return v === 5; })
      .api('POST', '/api/settings', { contrast: 2 }, null);
    X.end(t);
  });

  // (done tasks, a note's ticked lines and the space bar's word were black on paper and stayed
  // grey on ink: the sweep, 29 Dec 2026). Every rule that makes a word black at the highest step
  // on paper is tried on ink, on an element built from its own selector.
  T('Contrast at High: what is black on paper is white on ink, every such rule, and a pressed key can be read', function (t) {
    var rules = [], box = null;
    function ink(el) { return window.getComputedStyle(el).color.replace(/\s/g, ''); }
    function build(sel) { // "body.t-contrast .row.done .r-title"
      var at = box, l = sel.split(/\s+/).slice(1), i, m, el;
      for (i = 0; i < l.length; i++) {
        if (l[i] === '>') continue;
        m = /^([a-z0-9]*)((?:\.[\w-]+)*)$/i.exec(l[i]);
        if (!m) return null; // (:active and the like)
        el = document.createElement(m[1] || 'div');
        el.className = m[2].replace(/\./g, ' ').replace(/^ /, '');
        at.appendChild(el); at = el;
      }
      return at;
    }
    function every(want, where) {
      return function () {
        var bad = [], n = 0;
        box = document.createElement('div');
        box.style.position = 'absolute'; box.style.left = '-9999px';
        document.body.appendChild(box);
        for (var i = 0; i < rules.length; i++) {
          box.innerHTML = '';
          var el = build(rules[i]);
          if (!el) continue;
          n++;
          if (ink(el) !== want) bad.push(rules[i].replace('body.t-contrast ', '') + ' is ' + ink(el));
        }
        document.body.removeChild(box);
        if (n < 40) return 'only ' + n + ' rules were found';
        return !bad.length || where + ': ' + bad.join('; ');
      };
    }
    function key(want) {
      return function () {
        box = document.createElement('div');
        box.innerHTML = '<div class="kb-keys"><div class="kb-k space down">space</div></div>';
        document.body.appendChild(box);
        var el = box.firstChild.firstChild, cs = window.getComputedStyle(el), got = ink(el) + ' on ' + cs.backgroundColor.replace(/\s/g, '');
        document.body.removeChild(box);
        return got === want || got;
      };
    }
    X.begin(t);
    t['do']('the rules for black words', function () {
      var l = document.styleSheets, i, j, k, r, s;
      for (i = 0; i < l.length; i++) {
        try { r = l[i].cssRules; } catch (e) { continue; }
        for (j = 0; r && j < r.length; j++) {
          if (!r[j].style || !/^(#000|#000000|black|rgb\(0, ?0, ?0\))$/.test(r[j].style.color || '')) continue;
          s = r[j].selectorText.split(/\s*,\s*/);
          for (k = 0; k < s.length; k++) if (/^body\.t-contrast /.test(s[k])) rules.push(s[k]);
        }
      }
    });
    X.set(t, { theme: 'paper', contrast: 5 });
    t.until(function () { return X.body('t-contrast'); }, 'paper, High')
      .ok(every('rgb(0,0,0)', 'paper'), 'every one of them is black').ok(key('rgb(255,255,255) on rgb(0,0,0)'), 'the space bar under the finger');
    X.set(t, { theme: 'ink', contrast: 5 });
    t.until(function () { return X.body('t-ink') && X.body('c5'); }, 'ink, High')
      .ok(every('rgb(255,255,255)', 'ink'), 'every one of them is white').ok(key('rgb(0,0,0) on rgb(255,255,255)'), 'the space bar under the finger');
    X.set(t, { theme: 'ink', contrast: 2 });
    t.until(function () { return X.body('c2'); }, 'ink as it always was').ok(key('rgb(0,0,0) on rgb(255,255,255)'), 'the space bar under the finger');
    X.set(t, { theme: 'paper', contrast: 2 });
    t.until(function () { return X.body('t-paper') && X.body('c2'); }, 'paper as it always was').ok(key('rgb(255,255,255) on rgb(0,0,0)'), 'the space bar under the finger');
    X.end(t);
  });

  T('Appearance: every theme, font and icon style', function (t) {
    X.begin(t);
    X.openSettings(t, 'Appearance')
      .tap('Ink').until(function () { return X.body('t-ink'); }, 'the page turns dark').setting('theme', function (v) { return v === 'ink'; })
      .tap('Paper').until(function () { return X.body('t-paper'); }, 'paper is on')
      .tap('Serif').until(function () { return X.body('f-serif'); }, 'the font is serif').setting('font', function (v) { return v === 'serif'; })
      .tap('Mono').until(function () { return X.body('f-mono') && !X.body('f-serif'); }, 'the font is mono')
      .tap('Sans').until(function () { return !X.body('f-mono') && !X.body('f-serif'); }, 'the font is sans').setting('font', function (v) { return v === 'sans'; })
      .tap('Filled').until(function () { return X.body('icons-filled'); }, 'icons are filled').setting('iconStyle', function (v) { return v === 'filled'; })
      .tap('Outline').until(function () { return !X.body('icons-filled'); }, 'icons are outlined')
      // saved: it is still Ink after leaving and coming back
      .tap('Ink').until(function () { return X.body('t-ink'); }, 'dark again')
      .back()
      .ok(function () { return X.rowEnd('Appearance') === 'Ink' || X.rowEnd('Appearance'); }, 'the list says Ink')
      .tap('Appearance')
      .ok(function () { return X.segOn('Theme', 'Ink') && X.segOn('Font', 'Sans') && X.segOn('App icons', 'Outline'); }, 'the page shows what is saved');
    X.end(t);
    t.until(function () { return X.body('t-' + (S.get('theme') || 'paper')); }, 'the theme is back');
  });

  T('Accessibility: text size, larger tap targets and one-hand mode', function (t) {
    var px = {}, start = 1;
    X.begin(t);
    t.step('from 100%', function (done) { S.set({ textScale: 1, bigTargets: false }, function (err) { done(err ? err.message : null); }); });
    X.openSettings(t, 'Accessibility')
      .do('read the text size', function () { start = Math.round(S.get('textScale', 1) * 100) / 100; px.a = parseFloat(document.documentElement.style.fontSize); });
    X.tapStep(t, 'Text size', 'More')
      .setting('textScale', function (v) { return Math.abs(v - Math.min(1.4, start + 0.05)) < 0.001; }, 4000)
      .until(function () { return parseFloat(document.documentElement.style.fontSize) > px.a; }, 'everything grew');
    // down to the smallest, and no further
    X.tapStep(t, 'Text size', 'Less', 14)
      .ok(function () { return X.stepVal('Text size') === '80%'; }, 'the smallest is 80%')
      .setting('textScale', function (v) { return Math.abs(v - 0.8) < 0.001; }, 4000)
      .until(function () { return parseFloat(document.documentElement.style.fontSize) < px.a; }, 'everything shrank');
    X.tapStep(t, 'Text size', 'More', 14)
      .ok(function () { return X.stepVal('Text size') === '140%'; }, 'the largest is 140%')
      .setting('textScale', function (v) { return Math.abs(v - 1.4) < 0.001; }, 4000);
    X.tapStep(t, 'Text size', 'Less', 8)
      .setting('textScale', function (v) { return Math.abs(v - 1) < 0.001; }, 4000)
      .tap('switch Larger tap targets')
      .until(function () { return X.body('a-big'); }, 'big targets are on')
      .setting('bigTargets', function (v) { return v === true; })
      .back()
      .ok(function () { return X.rowEnd('Accessibility') === '100% · Big targets'; }, 'the list says 100% · Big targets')
      .tap('Accessibility')
      .tap('switch Larger tap targets')
      .until(function () { return !X.body('a-big'); }, 'big targets are off')
      // one hand: Back and page up/down take the favourites' place
      .tap('Left hand')
      .until(function () { return X.body('one-hand') && !!seek({ text: 'Back', 'in': '#silk' }); }, 'the bar has Back for the left hand')
      .setting('oneHand', function (v) { return v === 'left'; })
      .ok(function () { return !document.querySelector('#silk .mirror'); }, 'not mirrored for the left hand')
      .tap('Right hand')
      .until(function () { return !!document.querySelector('#silk .mirror'); }, 'the bar is mirrored for the right hand')
      .setting('oneHand', function (v) { return v === 'right'; })
      .back()
      .ok(function () { return X.rowEnd('Accessibility') === '100% · Right hand'; }, 'the list says Right hand')
      .tap('Accessibility')
      // the bar's own buttons: next and previous page of the page on screen, and Back
      .tap({ text: 'Next page', 'in': '#silk' })
      .tap({ text: 'Previous page', 'in': '#silk' })
      .tap({ text: 'Back', 'in': '#silk' })
      .until(function () { return X.title() === 'Settings'; }, 'Back in the bar went back')
      .tap('Accessibility')
      .tap('Off')
      .until(function () { return !X.body('one-hand') && !seek({ text: 'Back', 'in': '#silk' }); }, 'the favourites are back')
      .setting('oneHand', function (v) { return v === 'off'; });
    X.end(t);
  }, { timeout: 180000 });

  // ------------------------------------------------------------ Home screen

  T('Home screen: start with Today, list or grid, columns, widgets on or off', function (t) {
    var cols0 = 4;
    X.begin(t);
    X.openSettings(t, 'Home screen')
      .tap('switch Start with Today').setting('todayFirst', function (v) { return v === true; })
      .ok(function () { return KOS.shell.morningToday() === (KOS.time.now().getHours() < 12); }, 'Today opens first only before noon')
      .tap('switch Start with Today').setting('todayFirst', function (v) { return v === false; })
      .ok(function () { return KOS.shell.morningToday() === false; }, 'Home opens first')
      .tap('List').setting('homeLayout', function (v) { return v === 'list'; })
      .home()
      .until(function () { return document.querySelectorAll('#view .home-apps .list .row').length > 5; }, 'Home lists the apps')
      .launch('settings', { section: 'home' })
      .tap('Grid').setting('homeLayout', function (v) { return v === 'grid'; })
      .do('read the columns', function () { cols0 = S.get('homeColumns', 4); });
    X.tapStep(t, 'Columns', 'More', 3)
      .ok(function () { return X.stepVal('Columns') === '6'; }, 'at most 6 columns')
      .setting('homeColumns', function (v) { return v === 6; })
      .home()
      .until(function () { var a = document.querySelector('#view .home-apps .apps .app'); return a && /16\.6/.test(a.style.width); }, 'Home has 6 columns')
      .launch('settings', { section: 'home' });
    X.tapStep(t, 'Columns', 'Less', 4)
      .ok(function () { return X.stepVal('Columns') === '3'; }, 'at least 3 columns')
      .setting('homeColumns', function (v) { return v === 3; })
      .home()
      .until(function () { var a = document.querySelector('#view .home-apps .apps .app'); return a && /33\.3/.test(a.style.width); }, 'Home has 3 columns')
      .launch('settings', { section: 'home' })
      .ok(function () { return X.stepVal('Columns') === '3' && X.segOn('Layout', 'Grid') && !X.swOn('Start with Today'); }, 'the page shows what is saved')
      .tap('switch Show widgets').setting('homeWidgets', function (v) { return v === false; })
      .home()
      .until(function () { return !document.querySelector('#view .widgets'); }, 'Home has no widgets')
      .launch('settings', { section: 'home' })
      .tap('switch Show widgets').setting('homeWidgets', function (v) { return v === true; })
      .home()
      .until(function () { return !!document.querySelector('#view .widgets'); }, 'Home has its widgets again');
    X.end(t);
  });

  // the chips under a section title
  function chips(heading) {
    var hd = X.heading(heading), out = [];
    for (var n = hd && hd.nextSibling; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      if (hasCls(n, 'section-title')) break;
      var cs = n.querySelectorAll('.chip');
      for (var i = 0; i < cs.length; i++) out.push(cs[i]);
    }
    return out;
  }
  function chip(heading, name) {
    var cs = chips(heading);
    for (var i = 0; i < cs.length; i++) if (ST.norm(cs[i].textContent) === name) return cs[i];
    return null;
  }
  function tapChip(t, heading, name) { return X.tapEl(t, heading + ' › ' + name, function () { return chip(heading, name); }); }
  function clearChips(t, heading, key) {
    return t.step('take every ' + heading + ' chip off', function (done) {
      (function next() {
        var on = null, cs = chips(heading);
        for (var i = 0; i < cs.length; i++) if (hasCls(cs[i], 'on')) { on = cs[i]; break; }
        if (!on) return done(S.get(key).length ? key + ' isn’t empty' : null);
        on.click();
        setTimeout(next, 150);
      })();
    });
  }

  T('Home screen: every widget can be picked, up to three, in tap order', function (t) {
    var ws = KOS.widgets.all();
    X.begin(t);
    X.openSettings(t, 'Home screen')
      .ok(function () { return chips('Widgets').length === ws.length; }, 'a chip for every widget');
    clearChips(t, 'Widgets', 'homeWidgetIds');
    U.each(ws, function (w) {
      tapChip(t, 'Widgets', w.name)
        .setting('homeWidgetIds', function (v) { return v.length === 1 && v[0] === w.id; })
        .ok(function () { return hasCls(chip('Widgets', w.name), 'on'); }, w.name + ' is marked');
      tapChip(t, 'Widgets', w.name)
        .setting('homeWidgetIds', function (v) { return v.length === 0; });
    });
    // three, in the order tapped; a fourth doesn't fit
    tapChip(t, 'Widgets', ws[2].name);
    tapChip(t, 'Widgets', ws[0].name);
    tapChip(t, 'Widgets', ws[1].name);
    tapChip(t, 'Widgets', ws[3].name)
      .toast('Up to 3 widgets fit on Home')
      .setting('homeWidgetIds', function (v) { return v.join() === [ws[2].id, ws[0].id, ws[1].id].join(); })
      .home()
      .until(function () {
        var ids = [], el = document.querySelectorAll('#view .widgets .widget[data-widget]');
        for (var i = 0; i < el.length; i++) ids.push(el[i].getAttribute('data-widget'));
        return ids.join() === [ws[2].id, ws[0].id, ws[1].id].join();
      }, 'Home shows the three in that order');
    X.end(t);
  });

  T('Home screen: every app can be a favourite in the bottom bar, up to four', function (t) {
    var apps = KOS.apps.list(), K = ST.kit;
    X.begin(t);
    X.openSettings(t, 'Home screen')
      .ok(function () { return chips('Bottom bar').length === KOS.apps.list().length; }, 'a chip for every app');
    clearChips(t, 'Bottom bar', 'dock')
      .until(function () { return !document.querySelector('#silk .sk-fav'); }, 'the bar has no favourites');
    // (the largest text with large targets leaves the bar no room for them: the page says so)
    var none = KOS.settings.get('textScale', 1) >= 1.4 && !!KOS.settings.get('bigTargets');
    function said() { return ST.norm([].map.call(ST.layer().querySelectorAll('.small.muted'), function (e) { return e.textContent; }).join(' ')); }
    U.each(apps, function (a) {
      tapChip(t, 'Bottom bar', a.name)
        .setting('dock', function (v) { return v.length === 1 && v[0] === a.id; });
      if (none) t.until(function () { return said().indexOf('leaves no room for them: they are on Home.') > 0 || said(); }, 'no room, and it is said')['do']('open it', function () { KOS.shell.launch(a.id); });
      else t.ok(function () { return !/leaves|room for/.test(said()) || said(); }, 'nothing about room').tap({ text: a.name, 'in': '#silk' }, 'tap ' + a.name + ' in the bottom bar');
      t.until(function () { return KOS.shell.current === a.id; }, a.name + ' opens from the bar')
        .launch('settings', { section: 'home' });
      tapChip(t, 'Bottom bar', a.name)
        .setting('dock', function (v) { return v.length === 0; })
        .until(function () { return !seek({ text: a.name, 'in': '#silk' }); }, a.name + ' left the bar');
    });
    U.each([0, 1, 2, 3], function (i) { tapChip(t, 'Bottom bar', apps[i].name); });
    tapChip(t, 'Bottom bar', apps[4].name)
      .toast('The bottom bar holds 4 favourite apps')
      .setting('dock', function (v) { return v.length === 4 && v[3] === apps[3].id; })
      .until(function () { var n = document.querySelectorAll('#silk .sk-fav').length; return n === 4 ? !/leaves|room for/.test(said()) : said().indexOf(n ? 'There is room for ' + n + ' now.' : 'leaves no room for them') > 0 || n + ': ' + said(); }, 'the bar shows them, or the page says for how many there is room');
    // the other way round: one hand, large text, and back
    K.save(t, [], ['oneHand', 'textScale', 'bigTargets']);
    U.each([[{ oneHand: 'right' }, 'One-hand mode has its own buttons in their place.'], [{ oneHand: 'off', textScale: 1.4, bigTargets: true }, 'leaves no room for them: they are on Home.'], [{ oneHand: 'off', textScale: 1, bigTargets: false }, '']], function (l) {
      K.set(t, l[0]);
      X.openSettings(t, 'Home screen').wait(300).ok(function () { return l[1] ? said().indexOf(l[1]) > 0 || said() : !/leaves|One-hand/.test(said()) && (said().indexOf('room for') < 0 || document.querySelectorAll('#silk .sk-fav').length < 4) || said(); }, l[1] || 'nothing more to say');
    });
    K.restore(t);
    X.end(t);
  }, { timeout: 400000 });

  T('Home screen: arrange the apps, then the default order again', function (t) {
    var first = null, second = null;
    X.begin(t);
    X.set(t, { homeApps: [], homeCategory: 'all' });
    X.openSettings(t, 'Home screen')
      .tap('Arrange apps')
      .until(function () { return X.title() === 'Arrange apps'; }, 'Arrange apps opens')
      .do('read the order', function () {
        var ts = ST.layer().querySelectorAll('.row .r-title');
        first = ST.norm(ts[0].textContent); second = ST.norm(ts[1].textContent);
        return ts.length === KOS.apps.list().length;
      });
    // up on the first does nothing; down on the first swaps it with the second
    X.tapEl(t, 'up on the first', function () { return ST.layer().querySelectorAll('.row')[0].querySelectorAll('button')[0]; })
      .ok(function () { return ST.norm(ST.layer().querySelector('.row .r-title').textContent) === first; }, 'the first stays first');
    X.tapEl(t, 'down on the first', function () { return ST.layer().querySelectorAll('.row')[0].querySelectorAll('button')[1]; })
      .ok(function () { var ts = ST.layer().querySelectorAll('.row .r-title'); return ST.norm(ts[0].textContent) === second && ST.norm(ts[1].textContent) === first; }, 'the first two swapped');
    X.tapEl(t, 'down on the last does nothing', function () { var rs = ST.layer().querySelectorAll('.row'); return rs[rs.length - 1].querySelectorAll('button')[1]; });
    X.tapEl(t, 'up on the second', function () { return ST.layer().querySelectorAll('.row')[1].querySelectorAll('button')[0]; })
      .ok(function () { return ST.norm(ST.layer().querySelector('.row .r-title').textContent) === first; }, 'back in the first place');
    X.tapEl(t, 'down on the first again', function () { return ST.layer().querySelectorAll('.row')[0].querySelectorAll('button')[1]; })
      .tap('Done')
      .setting('homeApps', function (v) { return v && v.length === KOS.apps.list().length && KOS.apps.get(v[0]).name === second; })
      .until(function () { return X.title() === 'Home screen'; }, 'back on Home screen')
      .home()
      .until(function () { var n = document.querySelector('#view .home-apps .app .a-name'); return n && n.textContent === second; }, 'Home starts with ' + 'the moved app')
      // an app installed after arranging, and one gone since: Arrange apps lists
      // what Home shows, the new app last, the gone one not at all
      .do('an app that is gone', function () { S.apply({ homeApps: S.get('homeApps').concat(['com.nobody.gone']) }); })
      .api('POST', '/api/store/install', { id: 'com.andrythebeast.nonograms' }, function (m) { return m && m.id === 'com.andrythebeast.nonograms'; })
      .until(function () { return !!KOS.apps.get('com.andrythebeast.nonograms'); }, 'Nonograms is installed')
      .launch('settings', { section: 'home' })
      .tap('Arrange apps')
      .until(function () { var ts = ST.layer().querySelectorAll('.row .r-title'); return ts.length === KOS.apps.list().length && ST.norm(ts[ts.length - 1].textContent) === 'Nonograms' && ST.norm(ts[0].textContent) === second; }, 'Units is listed last, the arranged order kept')
      .tap('Done')
      .setting('homeApps', function (v) { return v && v.length === KOS.apps.list().length && v[v.length - 1] === 'com.andrythebeast.nonograms' && v.indexOf('com.nobody.gone') < 0; })
      .api('POST', '/api/store/uninstall', { id: 'com.andrythebeast.nonograms', keepData: false }, function (d) { return d && d.ok === true; })
      .until(function () { return !KOS.apps.get('com.andrythebeast.nonograms'); }, 'Nonograms is gone again')
      .launch('settings', { section: 'home' })
      .tap('Reset order')
      .toast('Default order restored')
      .setting('homeApps', function (v) { return v && v.length === 0; })
      .home()
      .until(function () { var n = document.querySelector('#view .home-apps .app .a-name'); return n && n.textContent === first; }, 'Home is in the default order');
    X.end(t);
  });

  // ------------------------------------------------------------ lock screen

  // the Lock screen page opened again: its own first picture
  function reopened(t, prev) {
    return t.until(function () { var i = ST.layer().querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .do('remember it', function () { prev.src = ST.layer().querySelector('img').src; });
  }
  var STYLES = [['Classic', 'classic', 'Classic'], ['Minimal', 'minimal', 'Minimal'], ['Big', 'big', 'Big clock'], ['Dark', 'ink', 'Dark'], ['Word', 'word', 'Word'], ['Tab', 'tab', 'Tab']];

  T('Lock screen: every style draws its own picture, and the list says which', function (t) {
    var sigs = [], prev = {};
    X.begin(t);
    X.set(t, { lockscreen: { enabled: true, style: 'tab' } });
    X.openSettings(t, 'Lock screen')
      .until(function () { var i = ST.layer().querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .do('remember it', function () { prev.src = ST.layer().querySelector('img').src; });
    U.each(STYLES, function (s) {
      X.tapSeg(t, 'Style', s[0])
        .setting('lockscreen.style', function (v) { return v === s[1]; });
      X.previewReloaded(t, prev);
      X.lockSig(t, sigs, 'draw the ' + s[0] + ' style');
      t.back()
        .ok(function () { return X.rowEnd('Lock screen') === s[2]; }, 'the list says ' + s[2])
        .tap('Lock screen');
      reopened(t, prev);
    });
    t.ok(function () {
      var seen = {};
      for (var i = 0; i < sigs.length; i++) { if (seen[sigs[i]]) return false; seen[sigs[i]] = 1; }
      return sigs.length === STYLES.length;
    }, 'each style draws a different picture')
      .ok(function () { return X.segOn('Style', 'Tab'); }, 'the page shows the saved style');
    X.end(t);
  }, { timeout: 180000 });

  T('Lock screen: the styles stand beside the preview, and only what a style draws can be set', function (t) {
    var ALL = ['Weather', 'Events', 'Tasks', 'Battery', 'Morning brief', 'Live clock', 'Return QR code', 'From my highlights', 'Show the clock', 'Black and white only'];
    var HAS = {
      Tab: 'Weather|Events|Tasks|Battery|Morning brief|Live clock|Return QR code|From my highlights',
      Minimal: 'Weather|Battery|Morning brief|Live clock|Return QR code',
      Word: 'Weather|Battery|Morning brief|Live clock|Return QR code',
      Picture: 'Show the clock|Black and white only',
      Dark: 'Weather|Events|Tasks|Battery|Morning brief|Live clock|Return QR code|From my highlights'
    };
    X.begin(t);
    X.set(t, { lockscreen: { enabled: true, style: 'classic', widget: 'quote', liveClock: true, pictureClock: false } });
    X.openSettings(t, 'Lock screen')
      .until(function () { var i = ST.layer().querySelector('.lk-img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .ok(function () {
        var i = ST.layer().querySelector('.lk-img').getBoundingClientRect(), s = ST.layer().querySelector('.seg.col').getBoundingClientRect(), v = ST.layer().querySelector('.body').getBoundingClientRect();
        if (Math.abs(i.top - s.top) > 1.5) return 'the styles begin at ' + s.top + ', the preview at ' + i.top;
        if (i.left < s.right || i.bottom > v.bottom || s.bottom > v.bottom + 1) return 'not both on the screen';
        return Math.abs(i.height / i.width - 1448 / 1072) < 0.02 || 'the preview is ' + i.width + ' by ' + i.height;
      }, 'both are on the screen at once');
    U.each(['Tab', 'Minimal', 'Word', 'Picture', 'Dark'], function (n) {
      X.tapSeg(t, 'Style', n).ok(function () {
        var got = ALL.filter(function (x) { return X.shown(X.sw(x)); }).join('|');
        return got === HAS[n] || n + ' has ' + got;
      }, n + ' has what it draws');
    });
    X.tapSeg(t, 'Style', 'Picture')
      .tap('switch Show the clock')
      .until(function () { return X.shown(X.sw('Live clock')); }, 'a picture with a clock has its updates')
      .tap('switch Show the clock')
      .until(function () { return !X.sw('Live clock'); }, 'and without one, none');
    X.end(t);
  }, { timeout: 120000 });

  T('Lock screen: every item, the clock updates and Lock now', function (t) {
    var prev = {}, sigs = [];
    X.begin(t);
    X.set(t, { lockscreen: { enabled: true, style: 'classic', liveClock: true, showWeather: true, showEvents: true, showTasks: true, showBattery: true, smartWake: true, wakeMinutes: 1 } });
    X.openSettings(t, 'Lock screen')
      .until(function () { var i = ST.layer().querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .do('remember it', function () { prev.src = ST.layer().querySelector('img').src; });
    X.lockSig(t, sigs, 'draw it with everything on');
    var ITEMS = [['Live clock', 'liveClock'], ['Weather', 'showWeather'], ['Events', 'showEvents'], ['Tasks', 'showTasks'], ['Battery', 'showBattery']];
    U.each(ITEMS, function (s) {
      t.tap('switch ' + s[0])
        .setting('lockscreen.' + s[1], function (v) { return v === false; })
        .ok(function () { return !X.swOn(s[0]); }, s[0] + ' is off');
      X.previewReloaded(t, prev);
    });
    t.ok(function () { return !X.sw('Smart updates'); }, 'no updates to choose without a live clock');
    X.lockSig(t, sigs, 'draw it with everything off');
    t.ok(function () { return sigs[0] !== sigs[1]; }, 'the items change the picture');
    U.each(ITEMS, function (s) {
      t.tap('switch ' + s[0]).setting('lockscreen.' + s[1], function (v) { return v === true; });
    });
    // off: the Kindle's own; the page keeps only the styles and this switch
    t.tap('switch KindleOS lock screen')
      .setting('lockscreen.enabled', function (v) { return v === false; })
      .ok(function () { return !X.sw('Weather') && !X.sw('Live clock') && !X.sw('Return QR code'); }, 'nothing else to set while it is off');
    X.previewReloaded(t, prev);
    reopened(t.back().ok(function () { return X.rowEnd('Lock screen') === 'Off'; }, 'the list says Off').tap('Lock screen'), prev)
      .tap('switch KindleOS lock screen')
      .setting('lockscreen.enabled', function (v) { return v === true; })
      .ok(function () { return !!X.sw('Weather') && !!X.sw('Live clock'); }, 'on again: everything is back');
    U.each([['5 min', 5], ['15 min', 15], ['30 min', 30], ['1 min', 1]], function (m) {
      X.tapSeg(t, 'Update clock every', m[0]).setting('lockscreen.wakeMinutes', function (v) { return v === m[1]; });
    });
    t.tap('switch Smart updates').setting('lockscreen.smartWake', function (v) { return v === false; })
      .tap('switch Smart updates').setting('lockscreen.smartWake', function (v) { return v === true; })
      // Lock now: in the simulator the lock screen shows over everything; a tap wakes it
      .tap('Lock now')
      .until(function () { var i = document.querySelector('#overlay img'); return i && i.complete && i.naturalWidth > 0 && /lockscreen\/preview\.png/.test(i.src); }, 'the lock screen shows')
      .tap('$#overlay img', 'tap the lock screen')
      .noOverlay();
    X.end(t);
  }, { timeout: 180000 });

  T('Lock screen: the name label, the return QR code and every bottom card', function (t) {
    var prev = {}, sigs = [];
    var long = 'If found please return to Ada Lovelace, 12 Example Street, Lisbon, phone 000 000 000 — thank you!';
    X.begin(t);
    // notify.lock off, here and in the brief's test: an event's alert takes the
    // bottom card's place on the lock screen for the ten minutes before it
    // starts. Another suite's 12:00 event did, at 11:52 and 11:58 (2026-12-21):
    // "the QR text changes the picture" and "the plain picture already has
    // something there" failed then and passed after noon.
    X.set(t, { notify: { lock: false }, lockscreen: { enabled: true, style: 'tab', qr: false, widget: 'quote', quoteHighlights: false } });
    X.openSettings(t, 'Lock screen')
      .until(function () { var i = ST.layer().querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .do('remember it', function () { prev.src = ST.layer().querySelector('img').src; })
      .type('e.g. Sam’s Kindle', 'Self-test property', { blur: true })
      .setting('lockscreen.propertyText', function (v) { return v === 'Self-test property'; });
    X.previewReloaded(t, prev);
    // the QR code: its field only shows when it's on; long text is cut to fit
    t.ok(function () { return !X.shown(X.field('Name, phone or e-mail')); }, 'no QR text field while the QR is off')
      .tap('switch Return QR code')
      .setting('lockscreen.qr', function (v) { return v === true; })
      .until(function () { return X.shown(X.field('Name, phone or e-mail')); }, 'the QR text field shows');
    X.lockSig(t, sigs, 'draw it before the QR text');
    t.type('Name, phone or e-mail', long, { blur: true })
      .toast('Shortened to fit the code')
      .setting('lockscreen.qrText', function (v) { return v && unescape(encodeURIComponent(v)).length <= 80 && long.indexOf(v) === 0 && !/[\s·,;:\-]$/.test(v); })
      .ok(function () { return X.field('Name, phone or e-mail').value === S.get('lockscreen.qrText'); }, 'the field shows the shortened text')
      .type('Name, phone or e-mail', 'Ωμέγα Ada, ada@example.com', { blur: true })
      .setting('lockscreen.qrText', function (v) { return v === 'Ωμέγα Ada, ada@example.com'; });
    X.previewReloaded(t, prev);
    X.lockSig(t, sigs, 'draw it with the QR text');
    t.ok(function () { return sigs[0] !== sigs[1]; }, 'the QR text changes the picture')
      .tap('switch Return QR code')
      .setting('lockscreen.qr', function (v) { return v === false; })
      .until(function () { return !X.shown(X.field('Name, phone or e-mail')); }, 'the QR text field hides');
    // the bottom card: Quote has the highlights switch, Text and Days the field
    X.tapSeg(t, 'Bottom card', 'Quote')
      .until(function () { return X.shown(X.sw('From my highlights')); }, 'Quote offers my highlights')
      .tap('switch From my highlights').setting('lockscreen.quoteHighlights', function (v) { return v === true; })
      .tap('switch From my highlights').setting('lockscreen.quoteHighlights', function (v) { return v === false; });
    X.tapSeg(t, 'Bottom card', 'Text')
      .setting('lockscreen.widget', function (v) { return v === 'text'; })
      .until(function () { return X.shown(X.field('Anything you like')) && !X.shown(X.sw('From my highlights')); }, 'Text shows its field')
      .type('Anything you like', 'Hello from the self-test', { blur: true })
      .setting('lockscreen.widgetText', function (v) { return v === 'Hello from the self-test'; });
    X.previewReloaded(t, prev);
    X.tapSeg(t, 'Bottom card', 'Days')
      .setting('lockscreen.widget', function (v) { return v === 'countdown'; })
      .until(function () { return X.shown(X.field('Summer holidays')); }, 'Days asks for a date')
      .see('Counts the days to that day')
      .setDate('The day', '2030-01-01')
      .setting('lockscreen.widgetText', function (v) { return /^2030-01-01/.test(v); })
      .type('Summer holidays', 'The future', { blur: true })
      .setting('lockscreen.widgetText', function (v) { return v === '2030-01-01 The future'; });
    U.each([['Book', 'reading'], ['Habits', 'habits'], ['Word', 'word'], ['None', 'none']], function (c) {
      X.tapSeg(t, 'Bottom card', c[0])
        .setting('lockscreen.widget', function (v) { return v === c[1]; })
        .ok(function () { return !X.shown(X.field('Summer holidays')) && !X.shown(X.sw('From my highlights')); }, c[0] + ' needs no text');
      X.previewReloaded(t, prev);
    });
    // saved: all of it is still there after leaving and coming back
    t.back().tap('Lock screen')
      .ok(function () { return X.field('e.g. Sam’s Kindle').value === 'Self-test property' && X.segOn('Bottom card', 'None') && !X.swOn('Return QR code'); }, 'the page shows what is saved');
    X.end(t);
  }, { timeout: 180000 });

  // a field by its label (the time fields carry it as aria-label)
  function pickLabel(l) { return ST.layer().querySelector('[aria-label="' + l + '"]'); }
  // the lock screen (1072 wide) as a canvas: brief=1 draws the morning brief
  // whatever the time, when it's on
  // The lock screen's picture as one byte a pixel ({data, width, height}),
  // read through a canvas a strip at a time. Read whole it cost ~50 MB on the
  // Kindle (a 1072×1448 canvas has a 1.8× backing of 20 MB, its pixels are
  // 20 MB more) and this test pushed the browser from 90 to 127 MB: in a
  // full run, with no swap left, the Kindle killed it here twice
  // (2026-12-22). A strip of 192 rows costs about 5 MB.
  function lockPixels(brief, cb) {
    var img = new Image();
    img.onload = function () {
      var W = img.width, H = img.height, STRIP = 192, c = document.createElement('canvas'), g, d, y, h, i, j, k, o = 0, xs = null, px = null;
      var out = typeof Uint8Array !== 'undefined' ? new Uint8Array(W * H) : [];
      c.width = W; c.height = STRIP;
      g = c.getContext('2d');
      for (y = 0; y < H; y += STRIP) {
        h = Math.min(STRIP, H - y);
        g.clearRect(0, 0, W, STRIP);
        g.drawImage(img, 0, -y);
        // the strip as the canvas keeps it (1.8× on the Kindle), one sample a
        // pixel taken here: resampled to four bytes a pixel first, a picture
        // took 10 s on the Kindle and the test ran out of time
        d = KOS.ui.imageData(g, 0, 0, W, h, true);
        if (!xs) { xs = []; for (i = 0; i < W; i++) xs.push(Math.min(d.width - 1, Math.floor((i + 0.5) * d.scale)) * 4); }
        px = d.data;
        for (j = 0; j < h; j++) {
          k = Math.min(d.height - 1, Math.floor((j + 0.5) * d.scale)) * d.width * 4;
          for (i = 0; i < W; i++) out[o++] = px[k + xs[i]];
        }
        px = null;
        d = null;
      }
      // the canvas's backing and the picture go at once, not when the
      // collector gets to them (the handlers first: an emptied src fires
      // error, which would report a failure after all)
      c.width = c.height = 0;
      img.onload = img.onerror = null;
      img.src = '';
      cb(null, { data: out, width: W, height: H });
    };
    img.onerror = function () { cb('the preview didn’t load'); };
    ST.keep(img).src = KOS.url('/api/lockscreen/preview.png?w=1072&brief=' + (brief ? 1 : 0) + '&t=' + Date.now());
  }
  // dark pixels in rows y0..y1, columns x0..x1
  function darkIn(d, x0, x1, y0, y1) {
    var n = 0;
    for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) if (d.data[y * d.width + x] < 128) n++;
    return n;
  }

  T('Lock screen: the morning brief, its start time and its card', function (t) {
    var prev = {}, plain = {};
    X.begin(t);
    X.set(t, { notify: { lock: false }, lockscreen: { enabled: true, style: 'tab', widget: 'none', qr: false, brief: false, briefFrom: '07:00' } });
    t.step('draw the lock screen without it', function (done) {
      lockPixels(true, function (err, d) { plain.d = d; done(err); });
    });
    X.openSettings(t, 'Lock screen')
      .until(function () { var i = ST.layer().querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, 'the preview picture is drawn')
      .do('remember it', function () { prev.src = ST.layer().querySelector('img').src; })
      .ok(function () { return !X.shown(ST.pickField('Starts at')); }, 'no start time while it is off')
      .tap('switch Morning brief')
      .setting('lockscreen.brief', function (v) { return v === true; })
      .until(function () { return X.shown(ST.pickField('Starts at')); }, 'the start time shows')
      .see('On a day with an alarm before noon')
      .setTime('Starts at', '06:45')
      .setting('lockscreen.briefFrom', function (v) { return v === '06:45' || JSON.stringify(v); })
      .ok(function () { return ST.pickField('Starts at').get() === '06:45'; }, 'the field shows 06:45');
    X.previewReloaded(t, prev);
    // the card: outlined where the bottom card goes (H-200, 96 tall), with a
    // line of ink in its middle, and nothing else on the screen changed
    // (both pictures within one minute: on the Kindle the first was taken
    // half a minute before, and when the minute turned between them the
    // clock's digits were "9020 pixels changed above the card")
    function pair(tries, cb) {
      var m0 = KOS.time.clock();
      KOS.settings.set('lockscreen.brief', false, function (e1) {
        if (e1) return cb(e1.message);
        lockPixels(true, function (err, p) {
          KOS.settings.set('lockscreen.brief', true, function (e2) {
            if (err || e2) return cb(err || e2.message);
            lockPixels(true, function (err2, d) {
              if (err2) return cb(err2);
              if (KOS.time.clock() !== m0 && tries > 1) return pair(tries - 1, cb);
              plain.d = p;
              cb(null, d);
            });
          });
        });
      });
    }
    t.step('the brief is drawn in the bottom card', function (done) {
      pair(3, function (err, d) {
        if (err) return done(err);
        var H = d.height, top = H - 200;
        if (darkIn(plain.d, 64, 1008, top, top + 96) !== 0) return done('the plain picture already has something there');
        if (darkIn(d, 300, 772, top, top + 3) < 472 * 2) return done('no card outline at the top');
        if (darkIn(d, 300, 772, top + 93, top + 96) < 472 * 2) return done('no card outline at the bottom');
        var ink = darkIn(d, 100, 972, top + 20, top + 76);
        if (ink < 1500) return done('almost no text in the card (' + ink + ' dark pixels)');
        if (darkIn(d, 100, 972, top + 8, top + 14) + darkIn(d, 100, 972, top + 82, top + 88) !== 0) return done('the text touches the outline');
        var diff = 0;
        for (var i = 0; i < (H - 420) * d.width; i++) if (d.data[i] !== plain.d.data[i]) diff++;
        done(diff ? diff + ' pixels changed above the card' : null);
      });
    });
    t.tap('switch Morning brief')
      .setting('lockscreen.brief', function (v) { return v === false; })
      .until(function () { return !X.shown(ST.pickField('Starts at')); }, 'the start time hides');
    t.step('off, even brief=1 draws no brief', function (done) {
      lockPixels(true, function (err, d) { done(err || (darkIn(d, 64, 1008, d.height - 200, d.height - 104) ? 'still drawn' : null)); });
    });
    t['do']('let the pictures go', function () { plain.d = null; });
    X.end(t);
  }, { timeout: 180000 }); // five pictures read, about 4 s each on the Kindle

  // the computer's own AI, as the stand-in kosbridge plays it (kernel/selftest_ai.go)
  function pcAI(t, how) { return t.kernel('pc-ai', { how: how }, function (r) { return r.state === 'pass' || r.detail; }); }
  function pcPair(t, how) {
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    return pcAI(t, how || 'on');
  }
  // and away again: a test that leaves the stand-in computer connected has
  // the next suites talk to it (Markdown folder's "Sync now", 26 Dec 2026)
  function pcGone(t) {
    pcAI(t, 'none');
    return t.api('POST', '/api/claude/unpair', {}, function () { return true; });
  }
  function kvSet(t, app, key, v) { return t.step('set ' + app + '/' + key, function (done) { KOS.kv(app).put(key, v, function (e) { done(e ? e.message : null); }); }); }
  function kvKeep(t, app, key, into) { return t.step('remember ' + app + '/' + key, function (done) { KOS.kv(app).get(key, function (e, v) { into[app + '/' + key] = v; done(); }, null); }); }
  function kvBack(t, app, key, from) {
    return t.step('put back ' + app + '/' + key, function (done) {
      var v = from[app + '/' + key];
      if (v === undefined || v === null) KOS.kv(app).del(key, function () { done(); });
      else KOS.kv(app).put(key, v, function () { done(); });
    });
  }
  // what the stand-in computer was asked last: check({system, text, turns, shape, max}, how many)
  function pcAsked(t, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r.data || []).filter(function (e) { return e.kind === 'aiAsk'; });
      return check(l[l.length - 1] || {}, l.length);
    });
  }

  T('Lock screen: the morning brief in sentences, by your computer: written, kept, drawn, given up when the day changes', function (t) {
    var had = {}, pic = {}, now = KOS.time.now(), today = now.getHours() < 12;
    var day = U.ymd(new Date(now.getTime() + (today ? 0 : 86400000))), when = today ? 'This morning' : 'Tomorrow morning';
    var LINE = 'A quiet day ahead, and the first thing in it is Dentist at 09:30.';
    function line() { return X.rowSub('Write it now'); }
    X.begin(t);
    X.set(t, { clock24h: true, notify: { lock: false }, lockscreen: { enabled: true, style: 'tab', widget: 'none', qr: false, brief: true, briefAI: false, briefFrom: '07:00' } });
    kvKeep(t, 'calendar', 'events', had);
    kvKeep(t, 'todo', 'items', had);
    kvSet(t, 'calendar', 'events', [{ id: 'st-b1', title: 'Dentist', date: day, time: '09:30' }, { id: 'st-b2', title: 'Lunch with the secret society', date: day, time: '13:00' }]);
    kvSet(t, 'todo', 'items', [{ id: 'st-b3', text: 'Buy the secret present', due: day, done: false }]);
    kvSet(t, 'ai', 'brief', {});
    pcPair(t, 'on');
    t.step('the lock screen with the plain line', function (done) { lockPixels(true, function (err, d) { pic.plain = d; done(err); }); });
    X.openSettings(t, 'Lock screen')
      .until(function () { return !!X.sw('In sentences'); }, 'the brief can be had in sentences')
      .ok(function () { return !X.swOn('In sentences') && line() === null; }, 'off: nothing is written')
      .tap('switch In sentences')
      .setting('lockscreen.briefAI', function (v) { return v === true; })
      .until(function () { return line() === 'No line yet: it is written while the Kindle is awake' || line(); }, 'no line yet, and when it will be written')
      .see('The line stays on the Kindle')
      .tap('Write it now')
      .until(function () { return line() === when + ': “' + LINE + '”' || line(); }, 'the line it wrote, and the morning it is for', 20000);
    pcAsked(t, function (a) {
      var txt = String(a.text || '');
      if (!/^You write the morning line/.test(a.system || '')) return 'it was asked: ' + JSON.stringify(a).slice(0, 200);
      if (txt.indexOf('First event: 09:30 Dentist') < 0 || txt.indexOf('Other events that day: 1') < 0 || txt.indexOf('Tasks due: 1') < 0) return 'the facts: ' + txt;
      return !/secret|Lunch|present/.test(txt) || 'more than the facts went to the computer: ' + txt;
    });
    t.api('GET', '/api/ai/brief', null, function (d) { return d.text === LINE && d.fits === true && d.day === day && d.on === true || JSON.stringify(d); });
    // drawn in the card, in the plain line's place, clear of the outline
    t.step('the line in words is drawn in the card', function (done) {
      lockPixels(true, function (err, d) {
        if (err) return done(err);
        var top = d.height - 200, ink = darkIn(d, 100, 972, top + 16, top + 80), same = true, i, x, y;
        for (y = top + 16; y < top + 80 && same; y++) for (x = 100; x < 972; x++) { i = y * d.width + x; if ((d.data[i] < 128) !== (pic.plain.data[i] < 128)) { same = false; break; } }
        if (same) return done('the card still shows the plain line');
        if (ink < 1500) return done('almost no text in the card (' + ink + ' dark pixels)');
        if (darkIn(d, 100, 972, top + 6, top + 12) + darkIn(d, 100, 972, top + 84, top + 90) !== 0) return done('the text touches the outline');
        // as much room left of its ink as right of it
        var l = -1, r = -1;
        for (x = 70; x < 1002; x++) if (darkIn(d, x, x + 1, top + 16, top + 80)) { if (l < 0) l = x; r = x; }
        done(Math.abs((l - 0) - (d.width - 1 - r)) > 3 ? 'the line is not in the middle: its ink goes from ' + l + ' to ' + r + ' of ' + d.width : null);
      });
    });
    // the day changes after it was written: the plain line is back, and the page says why
    kvSet(t, 'calendar', 'events', [{ id: 'st-b0', title: 'Run', date: day, time: '08:00' }, { id: 'st-b1', title: 'Dentist', date: day, time: '09:30' }]);
    t.api('GET', '/api/ai/brief', null, function (d) { return d.text === LINE && d.fits === false || JSON.stringify(d); })
      .back().tap('Lock screen')
      .until(function () { return line() === 'The day has changed since “' + LINE + '” was written' || line(); }, 'the page says that the day changed');
    X.set(t, { lockscreen: { briefAI: false } }, 'in sentences off, for the plain picture');
    t.step('the plain line of the new day', function (done) { lockPixels(true, function (err, d) { pic.plain = d; done(err); }); });
    X.set(t, { lockscreen: { briefAI: true } }, 'and on again');
    t.step('a line that is no longer true is not drawn', function (done) {
      lockPixels(true, function (err, d) {
        if (err) return done(err);
        var top = d.height - 200, i, x, y;
        for (y = top; y < top + 96; y++) for (x = 64; x < 1008; x++) { i = y * d.width + x; if ((d.data[i] < 128) !== (pic.plain.data[i] < 128)) return done('the card differs from the plain line’s at ' + x + ',' + y); }
        done();
      });
    });
    // a new one for the new day
    t.back().tap('Lock screen').tap('Write it now')
      .until(function () { return line() === when + ': “A quiet day ahead, and the first thing in it is Run at 08:00.”' || line(); }, 'a new line for the day as it is now', 20000);
    // a model that makes numbers up: asked twice, then given up, in words
    kvSet(t, 'calendar', 'events', [{ id: 'st-b0', title: 'Tidy the odd shelf', date: day, time: '08:00' }]);
    var n0 = { n: 0 };
    pcAsked(t, function (a, n) { n0.n = n; return true; });
    t.tap('Write it now')
      .until(function () { return line() === 'Its line couldn’t be used (the number 97 is not among the facts): the plain line is shown instead.' || line(); }, 'a made-up number: said, and the plain line stays', 20000);
    pcAsked(t, function (a, n) { return n === n0.n + 2 || 'it was asked ' + (n - n0.n) + ' times, not twice'; });
    t.api('GET', '/api/ai/brief', null, function (d) { return d.fits === false || JSON.stringify(d); });
    // the computer is off
    pcAI(t, 'away');
    t.tap('Write it now')
      .until(function () { return /^Your computer doesn’t answer/.test(line()) || line(); }, 'the computer is away: said', 30000);
    // and off again
    t.tap('switch In sentences')
      .setting('lockscreen.briefAI', function (v) { return v === false; })
      .until(function () { return line() === null; }, 'off: the row is gone')
      .notSee('The line stays on the Kindle');
    kvBack(t, 'calendar', 'events', had);
    kvBack(t, 'todo', 'items', had);
    kvSet(t, 'ai', 'brief', {});
    pcGone(t);
    t['do']('let the pictures go', function () { pic.plain = null; });
    X.end(t);
  }, { timeout: 240000 });

  // "This morning" is the morning of the time zone chosen in Date & time. The
  // row took the device's own day: with a zone a day away from it, this
  // morning's line stood under "Tomorrow morning" (found by chance, when the
  // whole self-test ran in the evening with Kathmandu's clock left on, 26 Dec 2026).
  T('Lock screen: the brief in sentences names its morning by the time zone chosen, a day away from the device’s own', function (t) {
    var had = {}, LINE = 'A quiet day ahead, and the first thing in it is Dentist at 09:30.';
    var zone = '', day = '', when = '', was = 0, HOUR = 3600000;
    function line() { return X.rowSub('Write it now'); }
    // a zone whose day is another than the device's, and where the wrong day
    // gives the wrong word: ahead and before noon, or behind and after it
    function pick() {
      var here = U.ymd(new Date());
      for (var off = 14; off >= -12; off--) {
        var there = new Date(Date.now() + off * HOUR), d = there.toISOString().slice(0, 10), h = there.getUTCHours();
        if ((d > here && h < 12) || (d < here && h >= 12)) return 'Etc/GMT' + (off > 0 ? '-' : '+') + Math.abs(off);
      }
      return '';
    }
    X.begin(t);
    X.set(t, { clock24h: true, lockscreen: { enabled: true, style: 'tab', widget: 'none', qr: false, brief: true, briefAI: true, briefFrom: '07:00' } });
    kvKeep(t, 'calendar', 'events', had);
    kvKeep(t, 'todo', 'items', had);
    t.step('the clock goes to a zone a day away', function (done) {
      zone = pick();
      if (!zone) return done('no zone is a day away from this one');
      was = KOS.time.offsetMs;
      S.set('timezone', zone, function (e) { KOS.shell.syncClock(); done(e ? e.message : null); });
    })
      .until(function () { return KOS.time.offsetMs !== was; }, 'the clock moved')
      .ok(function () {
        var now = KOS.time.now(), today = now.getHours() < 12;
        day = U.ymd(new Date(now.getTime() + (today ? 0 : 86400000)));
        when = today ? 'This morning' : 'Tomorrow morning';
        return U.ymd(now) !== U.ymd(new Date()) || 'the zone ' + zone + ' has the device’s day';
      }, 'its day is another than the device’s')
      .step('a dentist on the brief’s day', function (done) {
        KOS.kv('calendar').put('events', [{ id: 'st-z1', title: 'Dentist', date: day, time: '09:30' }], function (e) {
          KOS.kv('todo').put('items', [], function (e2) { KOS.kv('ai').put('brief', {}, function (e3) { done((e || e2 || e3 || {}).message || null); }); });
        });
      });
    pcPair(t, 'on');
    X.openSettings(t, 'Lock screen')
      .tap('Write it now')
      .until(function () { return line() === when + ': “' + LINE + '”' || line(); }, 'the line, and the morning it is for by the chosen zone’s day', 20000)
      .api('GET', '/api/ai/brief', null, function (d) { return d.day === day && d.fits === true || JSON.stringify(d) + ', and the day is ' + day; })
      // and read again when the page is opened afresh
      .back().tap('Lock screen')
      .until(function () { return line() === when + ': “' + LINE + '”' || line(); }, 'the same after coming back');
    kvBack(t, 'calendar', 'events', had);
    kvBack(t, 'todo', 'items', had);
    kvSet(t, 'ai', 'brief', {});
    pcAI(t, 'none');
    t.api('POST', '/api/claude/unpair', {}, function () { return true; });
    X.end(t);
    t.step('the clock is back', function (done) { KOS.shell.syncClock(); setTimeout(done, 400); });
  }, { timeout: 120000 });

  // ------------------------------------------------------------ device

  T('Display & refresh: scrolling, cleaning the screen (how often, with or without a flash), refresh now', function (t) {
    var flashes = { n: 0 }, orig = null, cl = 0;
    X.begin(t);
    X.set(t, { fullRefreshEvery: 12, cleanMode: 'quiet', scrollMode: 'finger' });
    X.openSettings(t, 'Display & refresh')
      .tap('Page by page')
      .toast('Swipe or use ▲▼ to turn the page')
      .setting('scrollMode', function (v) { return v === 'pages'; })
      .until(function () { return X.title() === 'Display & refresh' && !!ST.layer().querySelector('.pager'); }, 'the page turns page by page')
      .tapIf('Next page')
      .tapIf('Previous page')
      .tap('Follow finger')
      .toast('Drag to scroll')
      .setting('scrollMode', function (v) { return v === 'finger'; })
      .until(function () { return X.title() === 'Display & refresh' && !ST.layer().querySelector('.pager') && !!ST.layer().querySelector('.scroll-ind'); }, 'the page follows the finger');
    X.tapStep(t, 'Clean the screen after', 'More')
      .setting('fullRefreshEvery', function (v) { return v === 14; });
    X.tapStep(t, 'Clean the screen after', 'Less', 8)
      .ok(function () { return X.stepVal('Clean the screen after') === 'Never'; }, 'down to Never')
      .setting('fullRefreshEvery', function (v) { return v === 0; })
      .back()
      .ok(function () { return X.rowEnd('Display & refresh') === 'Never cleaned'; }, 'the list shows it')
      .tap('Display & refresh');
    X.tapStep(t, 'Clean the screen after', 'More', 6)
      .setting('fullRefreshEvery', function (v) { return v === 12; })
      .do('watch the flashes', function () {
        orig = KOS.screen.flash;
        KOS.screen.flash = function () { flashes.n++; return orig.apply(this, arguments); };
      })
      // the clean-up: no flash by default; Flash, if chosen
      .do('clean, quietly', function () { cl = KOS.screen.cleans || 0; KOS.screen.clean(); })
      .ok(function () { return (KOS.screen.cleans || 0) === cl + 1 && flashes.n === 0 || 'cleans ' + cl + ' → ' + KOS.screen.cleans + ', flashes ' + flashes.n; }, 'a clean, without a flash')
      .ok(function () { return X.segOn('Cleaning', 'No flash'); }, 'No flash is the default')
      .tap('Flash')
      .setting('cleanMode', function (v) { return v === 'flash'; })
      .do('clean, with a flash', function () { KOS.screen.clean(); })
      .ok(function () { return flashes.n === 1 || 'flashes ' + flashes.n; }, 'Flash chosen: the clean-up flashes')
      .back()
      .ok(function () { return X.rowEnd('Display & refresh') === 'Flash every 12'; }, 'the list says Flash every 12')
      .tap('Display & refresh')
      .tap('No flash')
      .setting('cleanMode', function (v) { return v === 'quiet'; })
      .tap('Refresh the screen now')
      .do('stop watching', function () { KOS.screen.flash = orig; })
      .ok(function () { return flashes.n === 2 || 'flashes ' + flashes.n; }, 'Refresh the screen now flashes');
    X.end(t);
  }, { timeout: 180000 }); // 120 s once on the Kindle (2026-12-23)

  T('Display & refresh: the front light, asked of the Kindle', function (t) {
    var fl = 0;
    X.begin(t);
    X.openSettings(t, 'Display & refresh');
    X.clearDevice(t)
      .do('read the light', function () { fl = +ST.layer().querySelector('.slider').getAttribute('aria-valuenow'); return fl >= 0; })
      .slide('Front light', function () { return fl > 12 ? 5 : 18; });
    X.device(t, 'to change the front light', function (c) { return X.has(c, 'frontlight ' + (fl > 12 ? 5 : 18)); })
      .api('GET', '/api/system', null, function (s) { return s.frontlight === (fl > 12 ? 5 : 18) || 'the light is ' + s.frontlight; })
      .ok(function () { return ST.norm(ST.layer().querySelector('.sl-h b').textContent) === (fl > 12 ? '21%' : '75%'); }, 'in percent, as Quick settings says it')
      .slide('Front light', function () { return fl; });
    X.device(t, 'to put the light back', function (c) { return X.has(c, 'frontlight ' + fl); });
    X.end(t);
  });

  T('Date & time: 12 or 24 hours, the week start and the time zone', function (t) {
    var zone0 = '';
    X.begin(t);
    X.openSettings(t, 'Date & time')
      .do('remember the zone', function () { zone0 = S.get('timezone'); })
      .tap('switch 24-hour clock')
      .setting('clock24h', function (v) { return v === false; })
      .until(function () { return / (AM|PM)$/.test(X.rowSub('24-hour clock')); }, 'the row shows a 12-hour time')
      .ok(function () { return X.title() === 'Date & time'; }, 'still on the page')
      .back()
      .ok(function () { return X.rowEnd('Date & time') === '12-hour'; }, 'the list says 12-hour')
      .home()
      .until(function () { var c = document.querySelector('#view .home .bar-t'); return c && / (AM|PM)$/.test(c.textContent); }, 'Home’s clock is 12-hour')
      .launch('settings', { section: 'time' })
      .tap('switch 24-hour clock')
      .setting('clock24h', function (v) { return v === true; })
      .until(function () { return /^\d\d:\d\d$/.test(X.rowSub('24-hour clock')); }, 'the row shows a 24-hour time')
      .tap('Sunday').setting('weekStart', function (v) { return v === 0; })
      .tap('Monday').setting('weekStart', function (v) { return v === 1; })
      // the zone: from a list, by its city
      .step('the time zone’s row', function (done) { ST.layer().querySelectorAll('.list.boxed')[1].querySelector('.row').click(); done(); })
      .until(function () { return /^Time zone/.test(X.title()); }, 'the list of time zones')
      .type('Filter', 'tok')
      .until(function () { return ST.layer().querySelectorAll('.list .row').length === 1; }, 'one is left', 3000)
      .tap(/^Tokyo/)
      .toast('Time zone: Asia/Tokyo')
      .setting('timezone', function (v) { return v === 'Asia/Tokyo'; })
      .ok(function () { return X.title() === 'Date & time' && X.rowSub('Tokyo') === 'Asia/Tokyo'; }, 'back on the page, which says Tokyo')
      .api('GET', '/api/system/time', null, function (d) { return d.zone === 'Asia/Tokyo' && d.offsetMin === 540 || JSON.stringify(d); })
      .ok(function () { return Math.abs(X.minutesShown() - X.minutesAt(540)) <= 1; }, 'the clock shows Tokyo’s time')
      .tap(/^Tokyo/)
      .see('Asia/Tokyo · chosen')
      .tap('The Kindle’s own')
      .setting('timezone', function (v) { return v === 'system'; })
      .back().tap('Date & time')
      .ok(function () { return X.rowSub('The Kindle’s own') === 'Tap to choose another' && X.segOn('Week starts on', 'Monday') && X.swOn('24-hour clock'); }, 'the page shows what is saved')
      .step('and back to where it was', function (done) { S.set('timezone', zone0, function () { done(); }); })
      .setting('timezone', function (v) { return v === zone0; })
      .api('GET', '/api/system/time', null, function (d) { return zone0 === 'system' || d.zone === zone0 || 'the kernel is in ' + d.zone; });
    X.end(t);
  });

  T('Weather & location: search, pick a place, its time zone, and the units', function (t) {
    X.begin(t);
    X.openSettings(t, 'Weather & location')
      .ok(function () { return ST.textIn(ST.layer().querySelector('.card')).indexOf(S.get('location.name') || 'Not set') > -1; }, 'the card shows the current place')
      .tap('Search').toast('Type at least 2 letters')
      .ok(function () { return !ST.layer().querySelector('.list .row'); }, 'an empty search finds nothing')
      .type('City name', 'Nowhere at all', { enter: true })
      .see('No places found')
      .type('City name', 'Tok')
      .tap('Search')
      .see(/Tokyo.*Japan/)
      .tap(/^Tokyo/)
      .toast('Tokyo saved')
      .setting('location.name', function (v) { return v === 'Tokyo'; })
      .setting('location.lat', function (v) { return Math.abs(v - 35.6895) < 0.001; })
      // a time zone of its own isn't replaced by the place's
      .setting('timezone', function (v) { return v === X.orig('timezone'); })
      .until(function () { return X.title() === 'Settings' && X.rowEnd('Weather & location') === 'Tokyo'; }, 'the list says Tokyo');
    X.set(t, { timezone: 'system' });
    t.tap('Weather & location')
      .type('City name', 'Kathmandu', { enter: true })
      .tap(/^Kathmandu/)
      .setting('location.name', function (v) { return v === 'Kathmandu'; })
      .setting('timezone', function (v) { return v === 'Asia/Kathmandu'; })
      .until(function () { return Math.abs(X.minutesShown() - X.minutesAt(345)) <= 1; }, 'the clocks moved to Kathmandu’s time')
      // and on to the next city: the zone was the city's, so it goes along
      .tap('Weather & location')
      .type('City name', 'Tokyo', { enter: true })
      .tap(/^Tokyo/)
      .setting('timezone', function (v) { return v === 'Asia/Tokyo' || v; })
      .until(function () { return Math.abs(X.minutesShown() - X.minutesAt(540)) <= 1; }, 'the clocks moved to Tokyo’s time')
      .tap('Weather & location')
      .tap('°F, mph').setting('units', function (v) { return v === 'imperial'; })
      .back().tap('Weather & location')
      .ok(function () { return X.segOn('Units', '°F, mph'); }, 'the units are saved')
      .tap('°C, km/h').setting('units', function (v) { return v === 'metric'; });
    X.end(t);
  });

  T('Wi-Fi: Stay online while locked says what it costs, is off at first and is kept', function (t) {
    var row = 'Stay online while locked', sub = 'New weather, news and calendars every half hour. Uses about 1 to 3% more battery a day.';
    X.openSettings(t, 'Wi-Fi')
      .ok(function () { return X.swOn(row) === false; }, 'off until you want it')
      .ok(function () { return ST.norm(X.rowSub(row)) === sub || X.rowSub(row); }, 'it says how much more battery it uses')
      .tap('switch ' + row).setting('lockscreen.online', function (v) { return v === true; })
      .back().tap('Wi-Fi')
      .ok(function () { return X.swOn(row) === true; }, 'still on when the page is opened again')
      .tap('switch ' + row).setting('lockscreen.online', function (v) { return v === false; });
    X.end(t);
  });

  T('Wi-Fi: the switch turns the Kindle’s Wi-Fi off and on', function (t) {
    X.openSettings(t, 'Wi-Fi')
      .ok(function () { return /^(Connected to|Not connected)/.test(X.rowSub('Wi-Fi')); }, 'the row says whether it is connected')
      .ok(function () { return X.swOn('Wi-Fi'); }, 'Wi-Fi is on');
    X.clearDevice(t)
      .tap('switch Wi-Fi');
    X.device(t, 'to turn Wi-Fi off', function (c) { return X.has(c, 'wifi false'); })
      .api('GET', '/api/system', null, function (s) { return s.wifiOn === false || 'Wi-Fi is ' + s.wifiOn; })
      .tap('switch Wi-Fi');
    X.device(t, 'to turn Wi-Fi on', function (c) { return X.has(c, 'wifi true'); })
      .api('GET', '/api/system', null, function (s) { return s.wifiOn === true || 'Wi-Fi is ' + s.wifiOn; });
  });

  // The row was drawn once: with Wi-Fi turned off by the saver or from the
  // quick settings, its switch stayed on (the first tap then did nothing),
  // and turned on, its line said "Not connected" until the page was opened
  // again (found beside Remote testing's switch, 26 Dec 2026).
  T('Wi-Fi: the row follows the Kindle: turned off and on from elsewhere, its switch and its line change untouched, and one tap does what it shows', function (t) {
    X.openSettings(t, 'Wi-Fi')
      .until(function () { return X.swOn('Wi-Fi') && /^Connected to /.test(X.rowSub('Wi-Fi')); }, 'on and connected', 8000)
      .api('POST', '/api/system/wifi', { on: false })
      .until(function () { return !X.swOn('Wi-Fi') && X.rowSub('Wi-Fi') === 'Not connected'; }, 'off, untouched: the switch and the line', 8000)
      .ok(function () { return X.rowSub('Share this Wi-Fi') !== 'Checking…'; }, 'the other rows stay as they were');
    X.clearDevice(t)
      .tap('switch Wi-Fi');
    X.device(t, 'ONE tap turns Wi-Fi on', function (c) { return X.has(c, 'wifi true') && !X.has(c, 'wifi false'); })
      .until(function () { return X.swOn('Wi-Fi') && /^Connected to /.test(X.rowSub('Wi-Fi')); }, 'the line says it is connected, by itself', 8000)
      // closed, the page listens no more
      ['do']('home', function () { KOS.shell.home(); })
      .api('POST', '/api/system/wifi', { on: false })
      .until(function () { return KOS.shell.status.wifiOn === false; }, 'off again, with the page closed', 8000)
      .api('POST', '/api/system/wifi', { on: true })
      .until(function () { return KOS.shell.status.wifiOn !== false && KOS.shell.status.online; }, 'and on', 8000);
  });

  // ------------------------------------------------------------ apps

  T('AI assistants: Claude and Gemini, and the Gemini key never comes back', function (t) {
    var had = null;
    t.api('GET', '/api/secrets/gemini', null, function (d) { had = d; return true; })
      .api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (d) { return d.set === true; })
      .api('GET', '/api/secrets/gemini', null, function (d) {
        var raw = JSON.stringify(d);
        return d.set === true && d.hint === 'self…-key' && raw.indexOf('selftest-gemini-key') < 0 && raw.indexOf('gemini-ke') < 0 || 'the kernel sent back ' + raw;
      });
    X.openSettings(t, 'AI assistants')
      .until(function () { return X.rowSub('Gemini') === 'API key set (self…-key)'; }, 'Gemini says its key is set, by a hint only')
      .until(function () { return /^(On your computer, with your own Claude Code|Not connected yet)$/.test(X.rowSub('Claude')) || X.rowSub('Claude'); }, 'Claude says whether its computer is connected')
      .ok(function () { return ST.textIn().indexOf('selftest-gemini-key') < 0; }, 'the key itself is nowhere on the page')
      .api('DELETE', '/api/secrets/gemini', null, function (d) { return d.set === false; })
      .back().tap('AI assistants')
      .until(function () { return X.rowSub('Gemini') === 'No API key yet'; }, 'without a key, Gemini says so')
      .tap('Gemini')
      .until(function () { return KOS.shell.current === 'gemini'; }, 'Gemini opens')
      .launch('settings', { section: 'ai' })
      .tap('Claude')
      .until(function () { return KOS.shell.current === 'claude'; }, 'Claude opens')
      .step('put the key back as it was', function (done) {
        if (!had || !had.set) return done();
        // it was set by another test with the stand-in's key
        KOS.api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (e) { done(e ? e.message : null); });
      });
  });

  T('AI assistants: your computer in every state, “Only my computer”, and who is asked first', function (t) {
    var OFF = 'Off: only your computer is asked', had = null;
    function pcSub() { return X.rowSub('Local AI'); }
    function again(t) { return t.back().tap('AI assistants'); }
    function names() { var out = []; U.each(KOS.ask.ways(), function (w) { out.push(w.name); }); return out.join('|'); }
    function seg() { var b = ST.layer().querySelectorAll('.seg > button'), out = []; U.each(b, function (x) { out.push(ST.norm(x.textContent) + (hasCls(x, 'on') ? '*' : '')); }); return out.join('|'); }
    X.begin(t);
    X.set(t, { ai: { only: false }, ask: { way: '' } });
    t.api('GET', '/api/secrets/gemini', null, function (d) { had = d; return true; })
      .api('PUT', '/api/secrets/gemini', { value: 'selftest-gemini-key' }, function (d) { return d.set === true; })
      .api('POST', '/api/claude/unpair', {}, function () { return true; });
    pcAI(t, 'none');
    X.openSettings(t, 'AI assistants')
      .until(function () { return pcSub() === 'Not connected yet' || pcSub(); }, 'no computer yet')
      .until(function () { return X.rowSub('Your computer') === 'Not connected yet: Local AI and Claude run there' || X.rowSub('Your computer'); }, 'and its own row says so')
      .until(function () { return X.rowSub('Asked this week') !== 'Checking…'; }, 'this week’s count is there')
      .ok(function () { return seg() === ''; }, 'one to ask: no choice of who is first');
    pcPair(t, 'none');
    again(t).until(function () { return pcSub() === 'The local AI isn’t set up yet: open kosbridge on the computer' || pcSub(); }, 'connected, but no model there yet')
      .until(function () { return X.rowSub('Your computer') === 'selftest-pc' || X.rowSub('Your computer'); }, 'which computer it is')
      .tap('Your computer').until(function () { return X.title() === 'Your computer' || X.title(); }, 'its row leads to its page').back();
    pcAI(t, 'off');
    again(t).until(function () { return pcSub() === 'The local AI is switched off in kosbridge on the computer' || pcSub(); }, 'switched off on the computer');
    pcAI(t, 'old');
    again(t).until(function () { return pcSub() === 'Its kosbridge is an older one, without a local AI' || pcSub(); }, 'an older kosbridge');
    pcAI(t, 'on');
    again(t).until(function () { return pcSub() === 'Stand-in Small · sleeps until you ask' || pcSub(); }, 'ready: its model, asleep until asked')
      .until(function () { return seg() === 'Local AI*|Gemini|Claude' || seg(); }, 'three to ask, the computer first')
      .ok(function () { return names() === 'Local AI|Gemini|Claude' || names(); }, 'and so the panel asks');
    pcAI(t, 'away');
    again(t).until(function () { return pcSub() === 'Stand-in Small · it doesn’t answer just now' || pcSub(); }, 'away: what it was, and that it doesn’t answer', 15000);
    pcAI(t, 'on');
    // who is asked first
    again(t).until(function () { return pcSub() === 'Stand-in Small · sleeps until you ask' || pcSub(); }, 'back again')
      ;
    X.tapSeg(t, 'Who is asked first', 'Claude')
      .setting('ask.way', function (v) { return v === 'claude' || JSON.stringify(v); })
      .ok(function () { return names() === 'Claude|Local AI|Gemini' || names(); }, 'Claude is asked first now');
    again(t).until(function () { return seg() === 'Local AI|Gemini|Claude*' || seg(); }, 'and the page remembers it');
    // only my computer: the two clouds are off, here and in the kernel
    t.ok(function () { return !X.swOn('Only my computer') && X.rowSub('Only my computer') === 'Nothing is ever sent to Gemini or Claude'; }, 'off to begin with')
      .tap('switch Only my computer')
      .setting('ai.only', function (v) { return v === true; })
      .until(function () { return X.rowSub('Claude') === OFF && X.rowSub('Gemini') === OFF || X.rowSub('Claude') + ' / ' + X.rowSub('Gemini'); }, 'Claude and Gemini say that they are off')
      .until(function () { return names() === 'Local AI' || names(); }, 'only the computer is asked for marked words')
      .until(function () { return seg() === ''; }, 'nothing left to choose')
      .api('POST', '/api/ai/ask', { kind: 'chat', brain: 'gemini', text: 'Hello' }, function (d, st, err) { return /Only my computer/.test(err && err.message || '') || 'Gemini was asked: ' + JSON.stringify(d); })
      .api('POST', '/api/ai/ask', { kind: 'chat', brain: 'claude', text: 'Hello' }, function (d, st, err) { return /Only my computer/.test(err && err.message || '') || 'Claude was asked: ' + JSON.stringify(d); })
      .api('POST', '/api/ask', { way: 'gemini', kind: 'ask', text: 'lamp', q: 'What is it?' }, function (d, st, err) { return !!err || 'Ask went to Gemini: ' + JSON.stringify(d); })
      .api('GET', '/api/ai', null, function (d) { return d.only === true || JSON.stringify(d); });
    again(t).until(function () { return X.swOn('Only my computer') && X.rowSub('Gemini') === OFF; }, 'still so when the page opens again')
      .tap('switch Only my computer')
      .setting('ai.only', function (v) { return v === false; })
      .until(function () { return X.rowSub('Gemini') === 'API key set (self…-key)' && X.rowSub('Claude') === 'On your computer, with your own Claude Code' || X.rowSub('Gemini'); }, 'on again, they say what they said')
      .until(function () { return seg() === 'Local AI|Gemini|Claude*' || seg(); }, 'and can be chosen again')
      .tap('Local AI')
      .until(function () { return KOS.shell.current === 'computer'; }, 'its row opens the chat with it');
    t.step('the Gemini key as it was', function (done) {
      if (had && had.set) return done();
      KOS.api('DELETE', '/api/secrets/gemini', null, function () { done(); });
    });
    pcGone(t);
    X.end(t);
    X.set(t, { ai: { only: false }, ask: { way: '' } });
  }, { timeout: 240000 });

  T('AI assistants: a test question and the time it took, its turn, Stop, a computer that is away, this week’s count, the brief in sentences', function (t) {
    function q() { var s = X.rowSub('Stop'); return s === null ? X.rowSub('Ask it a test question') : s; } // (the row is "Stop" while it asks)
    function title() { return X.rowSub('Stop') !== null ? 'Stop' : 'Ask it a test question'; }
    var n0 = { n: 0, stops: 0 };
    X.begin(t);
    X.set(t, { ai: { only: false }, lockscreen: { brief: false, briefAI: false } });
    kvSet(t, 'ai', 'week', {});
    kvSet(t, 'ai', 'brief', {});
    pcPair(t, 'on');
    X.openSettings(t, 'AI assistants')
      .until(function () { return X.rowSub('Asked this week') === 'Nothing yet' || X.rowSub('Asked this week'); }, 'nothing asked this week')
      .ok(function () { return q() === 'How long your computer takes to answer' || q(); }, 'what the test question is for')
      .tap('Ask it a test question')
      .until(function () { return /^“Hello from your computer\.” · (in|first words after) [\d.]+ s/.test(q()) || q(); }, 'its answer, and the time it took', 20000)
      .until(function () { return X.rowSub('Asked this week') === '1 question, 4 words written' || X.rowSub('Asked this week'); }, 'counted: one question, four words');
    pcAsked(t, function (a, n) { n0.n = n; return /Say hello/.test(a.text || '') && a.turns === 1 || JSON.stringify(a).slice(0, 200); });
    // its turn: others are before it, then the model wakes
    pcAI(t, 'queue');
    t.tap('Ask it a test question')
      .until(function () { return q() === '2 questions are before this one…' || q(); }, 'two are before it', 15000)
      .ok(function () { return title() === 'Stop'; }, 'the row stops it now')
      .until(function () { return /^“Hello from your computer\.”/.test(q()) || q(); }, 'then its answer', 40000)
      .ok(function () { return title() === 'Ask it a test question'; }, 'and the row asks again');
    // Stop
    pcAI(t, 'slow');
    t.tap('Ask it a test question')
      .until(function () { return title() === 'Stop'; }, 'asking')
      .wait(1500)
      .tap('Stop')
      .until(function () { return q() === 'Stopped' && title() === 'Ask it a test question' || q(); }, 'stopped, said so')
      .step('the computer was told to stop', function (done) {
        var end = Date.now() + 8000;
        (function look() {
          ST.ask('kernel', { id: 'fixtures-log', args: {} }, function (r) {
            var l = ((r && r.data) || []).filter(function (x) { return x.kind === 'aiStop'; });
            if (l.length) return done();
            if (Date.now() > end) return done('no stop reached the computer');
            setTimeout(look, 300);
          });
        })();
      });
    // it goes wrong: away, off, an answer of nothing
    pcAI(t, 'away');
    t.tap('Ask it a test question').until(function () { return /^Your computer doesn’t answer/.test(q()) || q(); }, 'away: said', 30000);
    pcAI(t, 'off');
    t.tap('Ask it a test question').until(function () { return q() === 'The local AI is switched off in kosbridge on the computer.' || q(); }, 'switched off: said in kosbridge’s words', 20000);
    pcAI(t, 'silent');
    t.tap('Ask it a test question').until(function () { return /no answer/i.test(q()) || q(); }, 'no answer: said', 20000);
    // leaving the page while it asks stops the question
    pcAI(t, 'slow');
    t.tap('Ask it a test question').until(function () { return title() === 'Stop'; }, 'asking again').wait(800).back()
      .wait(1500)
      .api('GET', '/api/ai', null, function (d) { return !d.computer.waiting || JSON.stringify(d.computer); });
    // what can wait: kept while the computer is away, answered when it is back
    pcAI(t, 'on');
    t.tap('AI assistants').until(function () { return /written$/.test(X.rowSub('Asked this week')) || X.rowSub('Asked this week'); }, 'nothing waits');
    pcAI(t, 'away');
    t.api('POST', '/api/ai/later', { key: 'st.wait', kind: 'sentence', 'for': 'selftest', text: 'Say hello' }, function (d) { return d.ok === true && d.n === 1 || JSON.stringify(d); })
      .api('POST', '/api/ai/later', { key: 'Not A Key', text: 'x' }, function (d, st) { return st === 400 || 'kept under a bad name'; })
      .back().tap('AI assistants')
      .until(function () { return /written · 1 waits for your computer$/.test(X.rowSub('Asked this week')) || X.rowSub('Asked this week'); }, 'one waits for the computer', 15000)
      .api('GET', '/api/ai/later?key=st.wait', null, function (d) { return d.waiting === true && d.text === '' || JSON.stringify(d); });
    // (the sandbox kernel runs no loops of its own: a round is asked for, as the loop does it
    // each minute, when a question is kept and when the computer is reached again)
    t.kernel('ai-later', {}, function (r) { return r.data === 0 && /doesn’t answer/.test(r.detail || '') || JSON.stringify(r); })
      .api('GET', '/api/ai/later?key=st.wait', null, function (d) { return d.waiting === true || 'a round with the computer away dropped it: ' + JSON.stringify(d); });
    pcAI(t, 'on');
    t.kernel('ai-later', {}, function (r) { return r.data === 1 || JSON.stringify(r); })
      .api('GET', '/api/ai/later?key=st.wait', null, function (d) { return d.waiting === false && d.text === 'Hello from your computer.' && d.model === 'Stand-in Small' || JSON.stringify(d); })
      .back().tap('AI assistants')
      .until(function () { return /written$/.test(X.rowSub('Asked this week')) || X.rowSub('Asked this week'); }, 'nothing waits any more')
      .api('DELETE', '/api/ai/later?key=st.wait', null, function (d) { return d.ok === true && d.n === 0 || JSON.stringify(d); })
      .api('GET', '/api/ai/later?key=st.wait', null, function (d) { return d.waiting === false && d.text === '' || JSON.stringify(d); })
      .back();
    // the brief in sentences, from here: both switches at once
    t.tap('AI assistants')
      .until(function () { return !!X.sw('In sentences'); }, 'the brief in sentences is offered here too')
      .ok(function () { return !X.swOn('In sentences') && X.rowSub('Write it now') === null; }, 'off')
      .tap('switch In sentences')
      .setting('lockscreen.briefAI', function (v) { return v === true; })
      .setting('lockscreen.brief', function (v) { return v === true || 'the morning brief itself stayed off'; })
      .until(function () { return X.rowSub('Write it now') === 'No line yet: it is written while the Kindle is awake' || X.rowSub('Write it now'); }, 'no line yet')
      .tap('Write it now')
      .until(function () { return /^(This|Tomorrow) morning: “A quiet day ahead/.test(X.rowSub('Write it now')) || X.rowSub('Write it now'); }, 'written from here', 20000)
      .tap('switch In sentences')
      .setting('lockscreen.briefAI', function (v) { return v === false; })
      .setting('lockscreen.brief', function (v) { return v === true || 'the morning brief went off with it'; })
      .until(function () { return X.rowSub('Write it now') === null; }, 'off again: the row is gone');
    kvSet(t, 'ai', 'brief', {});
    pcGone(t);
    X.end(t);
  }, { timeout: 300000 });

  T('Kids profile: its entry says what is set up', function (t) {
    t.launch('settings')
      .ok(function () { var n = (S.get('kids.apps', []) || []).length; return X.rowEnd('Kids profile') === (n ? n + (n === 1 ? ' app' : ' apps') : 'Not set up'); }, 'the list says how many apps')
      .tap('Kids profile')
      .until(function () { return X.title() === 'Kids profile'; }, 'the Kids profile page opens')
      .see('Leaving takes your PIN')
      .until(function () { return /^(Set\. Tap to change it\.|Not set yet: 4 to 8 digits)$/.test(X.rowSub('PIN')); }, 'the PIN row says whether a PIN is set')
      .ok(function () { return !seek('switch Store') && !seek('switch Settings') && !seek('switch Self-test'); }, 'Store, Settings and Self-test can’t be given to a child');
  });

  T('Store settings: the catalog, the GitHub token and Open Store', function (t) {
    var had = null;
    t.api('GET', '/api/secrets/github', null, function (d) { had = d; return true; });
    X.openSettings(t, 'Store')
      .see(S.get('store.registry'))
      .type('Optional: a higher limit', 'ghp_selftest_store_1234')
      .tap('Save token')
      .toast('Saved')
      .api('GET', '/api/secrets/github', null, function (d) {
        var raw = JSON.stringify(d);
        return d.set === true && d.hint === 'ghp_…1234' && raw.indexOf('selftest_store') < 0 || 'the kernel sent back ' + raw;
      })
      .ok(function () { return X.field('Optional: a higher limit').type === 'password'; }, 'the token is typed hidden')
      // an empty token removes it
      .type('Optional: a higher limit', '')
      .tap('Save token')
      .api('GET', '/api/secrets/github', null, function (d) { return d.set === false || 'still set'; })
      .tap('Open Store')
      .until(function () { return KOS.shell.current === 'store'; }, 'the Store opens')
      .step('put the token back as it was', function (done) {
        if (!had || !had.set) return done();
        done('a GitHub token was set before this test and can’t be put back (it is never read back)');
      });
  });

  T('Manage apps: every app, open it, view it in the Store, clear its data', function (t) {
    t.api('PUT', '/api/kv/calculator/selftest-probe', { n: 1 }, function () { return true; });
    X.openSettings(t, 'Manage apps')
      .do('every app has a row', function () {
        var apps = KOS.apps.list();
        for (var i = 0; i < apps.length; i++) {
          var sub = X.rowSub(apps[i].name);
          var want = apps[i].store ? 'From the Store · v' + apps[i].manifest.version : 'Built in';
          if (sub !== want) throw new Error(apps[i].name + ': ' + sub);
        }
      })
      .tap('Calculator')
      .see('Clear app data')
      .notSee('View in Store')
      .tap('Open')
      .until(function () { return KOS.shell.current === 'calculator'; }, 'Calculator opens')
      .launch('settings', { section: 'apps' })
      // a built-in app's own page: its part of the manual
      .tap('Calculator')
      .tap('How it works')
      .until(function () { return X.title() === 'Calculator' && !!ST.layer().querySelector('.md p'); }, 'its page opens, with its part of the manual')
      .see('Part of KindleOS ' + KOS.version)
      .ok(function () { return ST.layer().querySelectorAll('.md li').length > 3 && !/\*\*|\]\(/.test(ST.textIn(ST.layer().querySelector('.md'))); }, 'the text is laid out')
      .tap('Open')
      .until(function () { return KOS.shell.current === 'calculator'; }, 'Open opens it')
      .launch('settings', { section: 'apps' })
      .tap('Calculator')
      .tap('$.scrim')
      .noOverlay()
      .tap('Calculator')
      .tap('Clear app data')
      .see('Deletes everything Calculator has saved')
      .tap('Cancel')
      .noOverlay()
      .kv('calculator', 'selftest-probe', function (v) { return !!(v && v.n === 1); })
      .tap('Calculator')
      .tap('Clear app data')
      .tap('Clear')
      .toast('Calculator data cleared')
      .step('Calculator has no data', function (done) {
        var end = Date.now() + 5000;
        (function poll() {
          KOS.get('/api/kv/calculator', function (e, keys) {
            if (!e && keys && keys.length === 0) return done();
            if (Date.now() > end) return done('still saved: ' + JSON.stringify(keys));
            setTimeout(poll, 250);
          });
        })();
      })
      // a Store app: View in Store opens its page. (Nonograms, put on for this
      // test and taken off again: the Store suite updates the test app.)
      .api('POST', '/api/store/install', { id: 'com.andrythebeast.nonograms' }, function (m) { return m && m.id === 'com.andrythebeast.nonograms'; })
      .until(function () { return !!KOS.apps.get('com.andrythebeast.nonograms'); }, 'Nonograms is installed')
      .launch('settings', { section: 'apps' })
      .ok(function () { return X.rowSub('Nonograms') === 'From the Store · v' + KOS.apps.get('com.andrythebeast.nonograms').manifest.version; }, 'Nonograms is from the Store')
      .tap('Nonograms')
      .see('View in Store')
      .tap('View in Store')
      .until(function () { return KOS.shell.current === 'store' && X.title() === 'Nonograms'; }, 'the Store opens its page')
      .until(function () { return !!seek('Open'); }, 'the page offers Open')
      .tap('Open')
      .until(function () { return KOS.shell.current === 'com.andrythebeast.nonograms' && !!document.querySelector('#view .app-frame'); }, 'Nonograms opens')
      .tap('Refresh the screen')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'back Home')
      .api('POST', '/api/store/uninstall', { id: 'com.andrythebeast.nonograms', keepData: false }, function (d) { return d && d.ok === true; })
      .until(function () { return !KOS.apps.get('com.andrythebeast.nonograms'); }, 'Nonograms is gone again');
  });

  T('Manual: every chapter is there, a chapter and an app’s part open', function (t) {
    var list = null;
    t.api('GET', '/api/manual', null, function (d) { list = d; return d instanceof Array && d.length > 40 || 'no manual'; })
      .step('every page has its text', function (done) {
        var i = 0;
        (function next() {
          if (i === list.length) return done();
          var c = list[i++];
          KOS.get('/api/manual?page=' + c.page, function (e, d) {
            if (e || !d || d.text.length < 40) return done(c.title + ': ' + (e ? e.message : 'empty'));
            next();
          });
        })();
      })
      .api('GET', '/api/manual?page=../index', null, function (d, s) { return s === 400; });
    X.openSettings(t, 'Manual')
      .until(function () { return ST.layer().querySelectorAll('.row').length === list.length; }, 'a row for every chapter')
      .see('Using KindleOS').see('The apps').see('More')
      .do('every app with a part of its own is in it', function () {
        var apps = KOS.apps.list(), have = {};
        U.each(list, function (c) { have[c.page] = true; });
        for (var i = 0; i < apps.length; i++) if (!apps[i].store && !have[apps[i].id]) throw new Error(apps[i].name + ' has no part in the manual');
      })
      .tap('Screen basics')
      .until(function () { var m = ST.layer().querySelector('.md'); return m && m.querySelectorAll('p, li').length > 5; }, 'a chapter opens')
      .ok(function () { return ST.norm(ST.layer().querySelector('h2').textContent) === 'Screen basics'; }, 'with its name on top')
      .back()
      .tap('Notes')
      .until(function () { return /Notes/.test(ST.textIn(ST.layer().querySelector('h2'))) && !!ST.layer().querySelector('.md li'); }, 'and an app’s part')
      .back()
      .until(function () { return X.title() === 'Manual'; }, 'Back is the list again');
  });

  // ------------------------------------------------------------ system

  T('Battery: the last 24 hours, the saver and its idle time', function (t) {
    X.begin(t);
    X.set(t, { batterySaver: { enabled: false, restoreWifi: true, idleMinutes: 15 } });
    X.openSettings(t, 'Battery')
      .see('Used in 24 h')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 24; }, 'a bar for each of 24 hours')
      .see('24 h ago')
      .see(/Now|Charging/)
      .tap('switch Turn Wi-Fi off when idle')
      .setting('batterySaver.enabled', function (v) { return v === true; })
      .back()
      .ok(function () { return X.rowEnd('Battery') === 'Saver on'; }, 'the list says Saver on')
      .tap('Battery')
      .tap('switch Turn Wi-Fi back on')
      .setting('batterySaver.restoreWifi', function (v) { return v === false; })
      .tap('switch Turn Wi-Fi back on')
      .setting('batterySaver.restoreWifi', function (v) { return v === true; });
    X.tapStep(t, 'Idle time', 'More')
      .setting('batterySaver.idleMinutes', function (v) { return v === 20; });
    X.tapStep(t, 'Idle time', 'Less', 4)
      .ok(function () { return X.stepVal('Idle time') === '5 minutes'; }, 'at least 5 minutes')
      .setting('batterySaver.idleMinutes', function (v) { return v === 5; });
    X.tapStep(t, 'Idle time', 'More', 12)
      .ok(function () { return X.stepVal('Idle time') === '60 minutes'; }, 'at most 60 minutes')
      .tap('switch Turn Wi-Fi off when idle')
      .setting('batterySaver.enabled', function (v) { return v === false; })
      .back()
      .ok(function () { return /^\d+%$/.test(X.rowEnd('Battery')); }, 'the list shows the charge');
    X.end(t);
  });

  // Battery details (kernel/batterylife.go): a row only where this Kindle has an answer.
  var DETAILS = '/api/system/battery/details';
  function dayBack(n) { var d = KOS.time.now(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }
  function batterySays(over) {
    var now = Math.floor(Date.now() / 1000), d = { now: now, battery: 63, charging: false, plugged: false, sim: false, mah: 643, full: 1021, volts: 3.94, maNow: -17.4, maAvg: -31, mw: 69, tempC: 21, 'new': 1023, lasts: 20.7,
      since: now - 40 * 86400, days: [], fulls: [{ t: now - 40 * 86400, mah: 1021 }], fullMoves: false, run: { t0: now - 9 * 86400, t1: now - 5 * 86400, from: 96, to: 20, mah: 780 } };
    for (var i = 30; i >= 0; i--) d.days.push({ day: dayBack(i), used: 20, low: 30, high: 90, fulls: i % 10 === 5 ? 1 : 0, uses: { locked: { min: 1080, mah: 48 }, light: { min: 90, mah: 90 }, dark: { min: 60, mah: 30 } } });
    for (var k in over) if (over[k] === null) delete d[k]; else d[k] = over[k];
    return d;
  }
  function rowsNow() { var l = [], r = ST.layer().querySelectorAll('.r-title'); for (var i = 0; i < r.length; i++) l.push(ST.norm(r[i].textContent)); return l.join(', '); }
  function heads() { var l = [], r = ST.layer().querySelectorAll('.section-title'); for (var i = 0; i < r.length; i++) l.push(ST.norm(r[i].textContent)); return l.join(', '); }
  function said(title, end, sub) { return function () { var e = X.rowEnd(title), s = X.rowSub(title); return e === end && (sub === undefined || s === sub) || title + ': ' + e + ' | ' + s; }; }
  function details(t, over, what) {
    return ST.kit.fake(t, DETAILS, null, batterySays(over)).home().launch('settings', { section: 'batterymore', only: true })
      .until(function () { return X.title() === 'Battery details' && !!X.rowEnd('Charge') || rowsNow(); }, what);
  }

  T('Battery: 7 and 30 days, a bar for each day, and what they add up to', function (t) {
    ST.kit.fake(t, DETAILS, null, batterySays({}));
    X.openSettings(t, 'Battery')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 24; }, 'a bar for each of 24 hours')
      .tap('7 days')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 7; }, 'seven days')
      .ok(function () { return ST.layer().querySelectorAll('.bt-chart i').length === 7 && ST.layer().querySelectorAll('.bt-chart i.chg').length === 1; }, 'each has its bar, one was charged to full')
      .ok(function () { return heads().indexOf('Last 7 days') === 0 || heads(); }, 'its heading')
      .see('6 days ago').see('Used 140% in 7 days, about 20% a day. Charged to full once (outlined days). Full height is 25%.')
      .tap('30 days')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 30; }, 'thirty days')
      .ok(function () { return ST.layer().querySelectorAll('.bt-chart i.chg').length === 3; }, 'three were charged to full')
      .see('Used 600% in 30 days, about 20% a day. Charged to full 3 times (outlined days). Full height is 25%.')
      .tap('24 hours')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 24; }, 'the hours again')
      .see('24 h ago');
    ST.kit.fake(t, DETAILS, null, batterySays({ days: [] })).home();
    X.openSettings(t, 'Battery').tap('30 days')
      .until(function () { return /come back tomorrow/.test(ST.textIn(ST.layer())); }, 'on its first day it says so')
      .ok(function () { return ST.layer().querySelectorAll('.bt-chart i').length === 0; }, 'and draws no bar');
    ST.kit.fake(t, DETAILS, null, batterySays({ days: [{ day: dayBack(0), used: 0, low: 90, high: 90, fulls: 0, uses: {} }] })).home();
    X.openSettings(t, 'Battery').tap('7 days')
      .see('Used 0% in 1 day. Full height is 10%.');
    ST.kit.fake(t, DETAILS, 'no battery').home();
    X.openSettings(t, 'Battery').tap('7 days')
      .see('Couldn’t read the battery’s record.')
      .tap('24 hours')
      .until(function () { return ST.layer().querySelectorAll('.bt-chart td').length === 24; }, 'the hours are there all the same');
    ST.kit.unfake(t);
  });

  T('Battery details: what the chip says, on the battery, on a cable, and when little or nothing comes in', function (t) {
    X.begin(t);
    X.set(t, { units: 'metric' });
    details(t, {}, 'on the battery')
      .ok(function () { return heads() === 'Now, The battery itself, What used it in 7 days' || heads(); }, 'three parts')
      .ok(said('Charge', '643 mAh (63%)'), 'the charge')
      .ok(said('Right now', '17 mA out', 'About 69 mW, 31 mA out on average'), 'what flows')
      .ok(said('At this rate it lasts', 'about 21 h'), 'how long')
      .ok(said('Voltage', '3.94 V'), 'the voltage').ok(said('Temperature', '21 °C'), 'the temperature')
      .ok(function () { return X.rowEnd('On the cable') === null; }, 'no word of a cable')
      .ok(said('Counted by KindleOS', '780 mAh', 'From 96% down to 20%, so a whole battery gives about 1026 mAh.'), 'what was counted')
      .ok(said('In use, light on', '630 mAh', '10 h 30 min, about 60 mA'), 'with the light')
      .ok(said(KOS.can('light') ? 'In use, light off' : 'In use', '210 mAh', '7 h, about 30 mA'), 'without it')
      .ok(said('Locked or asleep', '336 mAh', '126 h, about 2.7 mA'), 'asleep')
      .ok(function () { return X.rowEnd('Holds when full') === '1021 mAh' && /^The same since \d+ [A-Z][a-z]+\. It may be a fixed figure, so no age is made from it yet\.$/.test(X.rowSub('Holds when full')) && X.rowEnd('Age') === null || X.rowSub('Holds when full'); }, 'a figure that never moved makes no age');
    details(t, { charging: true, plugged: true, lasts: null, maNow: 412, maAvg: 398, mw: 1623, cable: { kind: 'charger', volts: 5.1, state: 'charging', fullAt: Math.floor(Date.now() / 1000) + 3600 } }, 'charging')
      .ok(function () { return X.rowEnd('On the cable') === 'Charging' && /^A wall charger, 5\.1 V\. Full at about \d+:\d\d( [AP]M)?\.$/.test(X.rowSub('On the cable')) || X.rowSub('On the cable'); }, 'when it is full')
      .ok(said('Right now', '412 mA in', 'About 1623 mW, 398 mA in on average'), 'what comes in')
      .ok(function () { return X.rowEnd('At this rate it lasts') === null; }, 'and not how long it lasts');
    details(t, { battery: 97, plugged: true, lasts: null, maNow: -0.7, maAvg: -2, cable: { kind: 'charger', volts: 5.1, state: 'full' } }, 'full')
      .ok(said('On the cable', 'Full', 'A wall charger, 5.1 V. It charges again when it has gone down a little.'), 'full');
    details(t, { plugged: true, lasts: null, cable: { kind: 'computer', state: 'nothing' } }, 'a dead cable')
      .ok(said('On the cable', 'Not charging', 'A computer’s USB, and nothing comes in. If it stays so, try another charger or cable.'), 'nothing comes in');
    details(t, { charging: true, plugged: true, lasts: null, maNow: 61, maAvg: 58, cable: { kind: 'cable', volts: 4.7, state: 'slow' } }, 'a slow one')
      .ok(said('On the cable', 'Slow', 'A cable, 4.7 V, and only 58 mA comes in. Try another charger or cable.'), 'little comes in');
    X.set(t, { units: 'imperial' });
    details(t, { lasts: 0.4 }, 'in °F').ok(said('Temperature', '70 °F'), 'as Weather has it').ok(said('At this rate it lasts', 'about 24 min'), 'minutes');
    details(t, { lasts: 311 }, 'very long').ok(said('At this rate it lasts', 'about 13 days'), 'days');
    ST.kit.unfake(t);
    X.end(t);
  });

  T('Battery details: one that ages, an old Kindle that says next to nothing, no answer, and read again by hand', function (t) {
    var now = Math.floor(Date.now() / 1000), fulls = [];
    for (var i = 5; i >= 0; i--) fulls.push({ t: now - i * 7 * 86400, mah: 871 + i * 28 });
    details(t, { since: now - 86400 }, 'on its first days')
      .ok(function () { return /^Watched since \d+ [A-Z][a-z]+\. An age comes once it has moved\.$/.test(X.rowSub('Holds when full')) || X.rowSub('Holds when full'); }, 'it says since when it looks');
    details(t, { full: 871, 'new': 1130, fullMoves: true, age: 77, cycles: 412, fulls: fulls }, 'one that ages')
      .ok(said('Holds when full', '871 mAh', ''), 'no word of a fixed figure')
      .ok(said('Age', '77% of new', 'What it holds now, of what it held when new'), 'its age').ok(said('Times charged', '412'), 'how often it was charged')
      .ok(function () { return ST.layer().querySelectorAll('.bt-chart i').length === 6 && /What it held when full$/.test(heads()) || heads(); }, 'and how it went down')
      .see('Full height is 1130 mAh.');
    details(t, { mah: null, full: null, volts: null, maNow: null, maAvg: null, mw: null, tempC: null, 'new': null, lasts: null, days: [], fulls: [], run: null }, 'an old Kindle')
      .ok(function () { return rowsNow() === 'Charge' && X.rowEnd('Charge') === '63%' && heads() === 'Now' || rowsNow() + ' | ' + heads(); }, 'one row, and nothing made up')
      .ok(function () { return !/Out is what/.test(ST.textIn(ST.layer())); }, 'and no word of what flows');
    details(t, { run: null, days: [], running: { t0: now - 86400, t1: now, from: 98, to: 63, mah: 351 } }, 'counting still')
      .ok(said('Counted by KindleOS', '351 mAh', 'From 98% down to 63% so far. A long use without the cable makes a figure.'), 'what was counted so far');
    ST.kit.fake(t, DETAILS, null, batterySays({ maNow: -40, battery: 62 }))
      .tap('Read it again')
      .until(function () { return X.rowEnd('Right now') === '40 mA out' && X.rowEnd('Charge') === '643 mAh (62%)' || X.rowEnd('Right now'); }, 'read again');
    ST.kit.fake(t, DETAILS, 'gone')
      .tap('Read it again').wait(400)
      .ok(function () { return X.rowEnd('Right now') === '40 mA out'; }, 'what it knew stays when nobody answers')
      .home().launch('settings', { section: 'batterymore', only: true })
      .see('Couldn’t read the battery.')
      .ok(function () { return rowsNow() === '' || rowsNow(); }, 'and no empty rows');
    ST.kit.unfake(t);
  });

  T('Battery details: by its way from Settings, with this Kindle’s own figures', function (t) {
    var d = null;
    X.openSettings(t, 'Battery').tap('Battery details')
      .until(function () { return X.title() === 'Battery details' && !!X.rowEnd('Charge'); }, 'its page')
      .api('GET', DETAILS, null, function (r) { d = r; return typeof r.battery === 'number' && r.battery >= 0 && r.battery <= 100 && r.now > 0 || JSON.stringify(r).slice(0, 200); })
      .tap('Read it again').wait(600)
      .ok(function () { var e = X.rowEnd('Charge'); return e.indexOf(d.battery + '%') >= 0 || e + ', and the kernel says ' + d.battery + '%'; }, 'the same charge')
      .ok(function () {
        var want = { Voltage: 'volts', Temperature: 'tempC', 'Right now': 'maNow', 'Holds when full': 'full', 'When new': 'new', Age: 'age', 'On the cable': 'cable', 'Times charged': 'cycles' };
        for (var k in want) if ((X.rowEnd(k) !== null) !== (d[want[k]] !== undefined)) return k + ': ' + X.rowEnd(k) + ', and the kernel says ' + d[want[k]];
        return true;
      }, 'a row for each thing it says, and none for what it doesn’t')
      .back().until(function () { return X.title() === 'Battery'; }, 'Back is Battery');
    t.api('POST', DETAILS, {}, function (d, status) { return status === 405 || 'POST: ' + status; });
  });

  T('About: the version, the device and the kernel', function (t) {
    X.openSettings(t, 'About')
      .see('Version ' + KOS.version)
      .until(function () { return /^kosd .+ \(simulator\)$/.test(X.rowEnd('Kernel') || ''); }, 'the kernel answers, in the simulator')
      .do('every row has a value', function () {
        var want = ['Device', 'Firmware', 'Battery', 'Storage free', 'Uptime', 'Kernel'];
        for (var i = 0; i < want.length; i++) if (!X.rowEnd(want[i])) throw new Error('no ' + want[i]);
      })
      .api('GET', '/api/system', null, function (s) { return X.rowEnd('Device') === s.model && X.rowEnd('Battery') === s.battery + '%' || 'the page doesn’t show the device'; });
  });

  T('Advanced: Full screen is on by default and turns off and on', function (t) {
    X.begin(t);
    X.openSettings(t, 'Advanced')
      .ok(function () { return X.swOn('Full screen'); }, 'on by default (the Kindle’s bar is hidden while KindleOS is open)')
      .tap('switch Full screen').setting('fullScreen', function (v) { return v === false; })
      .back().tap('Advanced')
      .ok(function () { return !X.swOn('Full screen'); }, 'it stays off')
      .tap('switch Full screen').setting('fullScreen', function (v) { return v === true; });
    X.end(t);
  });

  T('Advanced: Stay on top', function (t) {
    X.begin(t);
    X.openSettings(t, 'Advanced')
      .tap('switch Stay on top').setting('sticky', function (v) { return v === true; })
      .back().tap('Advanced')
      .ok(function () { return X.swOn('Stay on top'); }, 'it stays on')
      .tap('switch Stay on top').setting('sticky', function (v) { return v === false; });
    X.end(t);
  });

  T('Advanced: Start with the Kindle asks first, and is written and removed', function (t) {
    t.api('POST', '/api/boot', { on: false }, function (d) { return d && d.on === false; });
    X.openSettings(t, 'Advanced')
      .ok(function () { return !X.swOn('Start with the Kindle'); }, 'off by default')
      .tap('switch Start with the Kindle')
      .see('Start with the Kindle?').see('one small file')
      .tap('Cancel').noOverlay()
      .ok(function () { return !X.swOn('Start with the Kindle'); }, 'Cancel leaves it off')
      .api('GET', '/api/boot', null, function (d) { return d && d.on === false; })
      .tap('switch Start with the Kindle').tap('Turn on')
      .until(function () { return X.swOn('Start with the Kindle'); }, 'it is on')
      .api('GET', '/api/boot', null, function (d) { return d && d.on === true && d.held === '' || JSON.stringify(d); })
      .back().tap('Advanced')
      .until(function () { return X.swOn('Start with the Kindle'); }, 'it stays on')
      .tap('switch Start with the Kindle')
      .until(function () { return !X.swOn('Start with the Kindle'); }, 'and goes off without asking')
      .wait(400)
      .api('GET', '/api/boot', null, function (d) { return d && d.on === false; });
  });

  T('Memory: Amazon’s programs stop one by one and start again', function (t) {
    function all(state) {
      return function () {
        var n = ['Usage statistics', 'Web reader', 'Book reader', 'Home screen', 'Java framework'];
        for (var i = 0; i < n.length; i++) if (X.rowEnd(n[i]) !== state) return false;
        return true;
      };
    }
    X.begin(t);
    t.api('POST', '/api/stock', { on: false }, function (d) { return d && d.on === false; });
    X.openSettings(t, 'Advanced')
      .tap('Memory')
      .until(all('Running'), 'every program runs')
      .see('MB free').see('Holds 106 MB')
      .ok(function () { return !X.swOn('Stop Amazon’s Home'); }, 'turned off, the switch says so (a new Kindle has it on: the kernel’s own test)')
      .ok(function () { return !/beta/i.test(ST.textIn()) && !/in its reader/.test(ST.textIn()) || ST.textIn().slice(0, 400); }, 'no “beta”, and no word of a book in Amazon’s reader')
      .see('they stay stopped for as long as KindleOS is open')
      .tap('switch Stop Amazon’s Home')
      .setting('freeMemory', function (v) { return v === true; })
      .until(all('Stopped'), 'all five stopped', 40000)
      .see('Freed 106 MB').see('169')
      // nothing in KindleOS starts them any more; only leaving it does: Amazon's side starts
      // first, and the page says so
      .api('POST', '/api/books/open', { path: 'documents/Self-test Guide.pdf' }, function (d, st) { return st === 404 || st + ' ' + JSON.stringify(d); })
      .wait(1500)
      .ok(all('Stopped'), 'asking for a book in Amazon’s reader starts nothing: there is no such way')
      .api('POST', '/api/system/home', {}, function (d) { return d && d.starting === true || JSON.stringify(d); })
      ['do']('the page that waits', function () { KOS.shell.waitStock('Starting the Kindle’s Home'); })
      .see('Starting the Kindle’s Home').see('about a minute')
      .until(function () { return !KOS.ui.hasOverlay(); }, 'it goes away by itself', 20000)
      .until(all('Running'), 'they run again')
      ['do']('one that fails', function () { KOS.shell.waitStock('Starting the Kindle’s Home'); KOS.events.emit('stockReady', { error: 'start framework: no' }); })
      .see('Something didn’t start').see('Start framework: no')
      .tap('OK').noOverlay()
      .tap('switch Stop Amazon’s Home')
      .setting('freeMemory', function (v) { return v === false; })
      .until(all('Running'), 'and they stay', 20000)
      .back()
      .until(function () { return X.title() === 'Advanced'; }, 'back in Advanced');
    X.end(t);
  }, { timeout: 120000 });

  T('Advanced: Run setup again, all the way through, keeps everything', function (t) {
    X.begin(t);
    X.openSettings(t, 'Advanced')
      .tap('Run setup again')
      .until(function () { return KOS.shell.current === 'welcome'; }, 'the setup opens')
      .setting('setupDone', function (v) { return v === false; })
      .tap('Get started')
      .ok(function () { return X.field('Your name').value === S.get('owner'); }, 'the name is filled in')
      .tap('Continue')
      .see('Pick a look')
      .tap('Continue')
      .see('Where are you?')
      .tap('Skip')
      .see('Your lock screen')
      .tap('Continue')
      .see('All set')
      .setting('setupDone', function (v) { return v === true; })
      .setting('owner', function (v) { return v === X.orig('owner'); })
      .setting('location.name', function (v) { return v === X.orig('location.name'); })
      .tap('Start using KindleOS')
      .until(function () { return !KOS.shell.current; }, 'Home opens');
    X.end(t);
  });

  T('Advanced: Restart Kindle asks first', function (t) {
    X.clearDevice(t);
    X.openSettings(t, 'Advanced')
      .tap('Restart Kindle')
      .see('Restart the Kindle?')
      .tap('Cancel')
      .noOverlay()
      .wait(900);
    X.device(t, 'nothing on Cancel', function (c) { return !X.has(c, 'reboot'); }, 10)
      .tap('Restart Kindle')
      .tap('Restart');
    X.device(t, 'to restart', function (c) { return X.has(c, 'reboot'); });
  });

  T('Advanced: Reload KindleOS', function (t) {
    t.do('mark this page', function () { window.ST_E_BEFORE_RELOAD = 1; });
    X.openSettings(t, 'Advanced')
      .tap('Reload KindleOS')
      .wait(8000)
      .do('it didn’t reload', function () { return false; });
  }, { reloads: true, after: function (t) {
    t.ok(function () { return !window.ST_E_BEFORE_RELOAD; }, 'a new page')
      .until(function () { return !KOS.shell.current && !!document.querySelector('#view .home-apps'); }, 'KindleOS starts on Home');
  } });

  T('Advanced: Reset all settings (asks first), then setup opens', function (t) {
    X.begin(t);
    X.set(t, { theme: 'ink', font: 'serif' });
    t.do('keep the settings for after the reload', function () { ST.state.eReset = ST.state.eSnap; delete ST.state.eSnap; ST.save(); });
    X.openSettings(t, 'Advanced')
      .tap('Reset all settings')
      .see('Reset settings?')
      .see('and setup runs again')
      .tap('Cancel')
      .noOverlay()
      .setting('theme', function (v) { return v === 'ink'; })
      .tap('Reset all settings')
      .tap('Reset')
      .wait(8000)
      .do('it didn’t reload', function () { return false; });
  }, { reloads: true, after: function (t) {
    t.until(function () { return KOS.shell.current === 'welcome'; }, 'the setup opens: setup is part of the settings')
      .ok(function () { return X.body('t-paper') && !X.body('f-serif'); }, 'the look is the default')
      .setting('theme', function (v) { return v === 'paper'; })
      .setting('owner', function (v) { return v === ''; })
      .setting('setupDone', function (v) { return !v; })
      .step('put the settings back', function (done) {
        var snap = ST.state.eReset;
        delete ST.state.eReset;
        ST.save();
        if (!snap) return done('the settings from before were lost');
        S.set(snap, function (err) { if (err) return done(err.message); X.syncClock(function () { done(); }); });
      })
      .home()
      .setting('store.registry', function (v) { return /^file:/.test(v); })
      .setting('setupDone', function (v) { return v === true; })
      .ok(function () { return X.body('t-' + (S.get('theme') || 'paper')); }, 'the look is back');
  } });
  // ------------------------------------------------------------ night light

  T('Night light: off; sunset to sunrise needs a place; custom times (a wrong one refused); Ink at night and back; wind-down’s reminder', function (t) {
    var K = ST.kit;
    function hm(min) { var d = new Date(Date.now() + min * 60000); return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); }
    function nl(check, what) { return t.api('GET', '/api/nightlight', null, function (d) { return check(d) || (what || 'night light') + ': ' + JSON.stringify(d); }); }
    K.save(t, [], ['nightLight', 'location', 'theme']);
    K.set(t, { theme: 'paper', location: { name: '', lat: 0, lon: 0 }, nightLight: { mode: 'off', from: '21:00', to: '07:00', warmth: 18, level: 6, ink: false, windDown: false, bedtime: hm(600), windLevel: 2 } }); // a bedtime ten hours off: at 23:00 sharp, a run in the hour before it was winding down (with the wrong time in its reminder) the moment the switch went on
    t.launch('settings')
      .until(function () { return X.rowEnd('Night light') === 'Off'; }, 'the list says Off')
      .tap('Night light')
      .until(function () { return X.title() === 'Night light'; }, 'the page')
      .see('The schedule is off.')
      .ok(function () { return !/warm/i.test(ST.textIn()) || ST.textIn(); }, 'nothing warm on a Kindle without warm light')
      .tap('Sunset to sunrise')
      .see('Set your location in Weather & location first')
      .setting('nightLight.mode', function (v) { return v === 'sun'; });
    nl(function (d) { return d.phase === 'day' && d.from === ''; }, 'no place: no schedule');
    K.set(t, { location: { name: 'Lisbon', lat: 38.72, lon: -9.14 } });
    t.back().tap('Night light')
      .until(function () { return /^(Tonight from \d\d:\d\d to \d\d:\d\d\.|Now: night, until \d\d:\d\d\.)$/.test(ST.norm(ST.layer().querySelectorAll('p')[1].textContent)); }, 'tonight’s times from the place');
    nl(function (d) { return /^\d\d:\d\d$/.test(d.from) && /^\d\d:\d\d$/.test(d.to) && +d.from.slice(0, 2) >= 15 && +d.to.slice(0, 2) <= 9; }, 'a sunset in the evening and a sunrise in the morning');
    // Ink first, then a night that is now
    t.tap('switch Ink theme at night')
      .setting('nightLight.ink', function (v) { return v === true; })
      .tap('Custom')
      .setTime('To', hm(60))
      .setTime('From', hm(-60))
      .setting('nightLight.from', function (v) { return v === hm(-60) || v === hm(-61); })
      .until(function () { return /^Now: night, until \d\d:\d\d\.$/.test(ST.norm(ST.layer().querySelectorAll('p')[1].textContent)); }, 'now: night', 10000)
      .until(function () { return U.hasClass(document.body, 't-ink'); }, 'the kernel turned the theme to Ink', 10000)
      .tap('Off')
      .until(function () { return U.hasClass(document.body, 't-paper'); }, 'off: the theme is back', 10000);
    nl(function (d) { return d.phase === 'day'; });
    // wind-down: the reminder in Notifications
    // one bedtime for the typing and the check: read twice, the minute could
    // turn in between (it failed about every other run)
    var bed = hm(20);
    t.tap('switch Wind-down')
      .until(function () { return !!ST.pickField('Bedtime') && ST.layer().querySelectorAll('.slider').length === 2; }, 'Bedtime and its light')
      .slide('Light, at most', 5).setting('nightLight.windLevel', function (v) { return v === 5; })
      .slide('Light, at most (never brighter than it is)', 9).setting('nightLight.level', function (v) { return v === 9; })
      .slide('Light, at most', 0).setting('nightLight.windLevel', function (v) { return v === 0; })
      .slide('Light, at most', 2).setting('nightLight.windLevel', function (v) { return v === 2; })
      .setTime('Bedtime', bed);
    nl(function (d) { return d.phase === 'wind'; }, 'winding down');
    t.api('GET', '/api/notify', null, function (d) {
      var w = null;
      U.each(d.items, function (x) { if (x.kind === 'winddown') w = x; });
      return w && w.title === 'Time to wind down' && w.body === 'Bedtime at ' + bed + ': the light is dimming' || JSON.stringify(d.items).slice(0, 200);
    })
      .tap('switch Wind-down')
      .api('GET', '/api/notify', null, function (d) { var n = 0; U.each(d.items, function (x) { if (x.kind === 'winddown') n++; }); return n === 0 || 'still there'; })
      .back()
      .until(function () { return X.rowEnd('Night light') === 'Off'; }, 'the list: Off again');
    K.restore(t);
    t.until(function () { return U.hasClass(document.body, 't-' + (S.get('theme') || 'paper')); }, 'the theme as before', 10000);
  }, { timeout: 150000 });
  // ------------------------------------------------------------ standby

  T('Standby while charging: off by default; on, it holds the Kindle awake on the charger, shows the desk clock when untouched, a tap leaves, unplugging closes', function (t) {
    var K = ST.kit;
    function plug(on) {
      return t.api('POST', '/api/sim/charging', { on: on }, function (d) { return d.charging === on || JSON.stringify(d); })
        .until(function () { return !!(KOS.shell.status && KOS.shell.status.charging) === on; }, on ? 'the status says charging' : 'the status says on battery', 5000);
    }
    function idle() { return t.do('nobody touched it for 3 minutes', function () { KOS.standby.lastTouch = Date.now() - 3 * 60000; KOS.standby.tick(); }); }
    function shown() { return !!document.querySelector('.standby'); }
    K.save(t, [], ['standby']);
    K.set(t, { standby: { on: false, after: 2 } });
    plug(true);
    t.api('GET', '/api/standby', null, function (d) { return d.charging === true && d.on === false && d.awake.indexOf('standby') < 0 || JSON.stringify(d); });
    idle();
    t.ok(function () { return !shown(); }, 'off: no desk clock');
    X.openSettings(t, 'Display & refresh')
      .see('Standby while charging')
      .tap('switch Standby')
      .setting('standby.on', function (v) { return v === true; })
      .see('2 minutes untouched');
    ST.sa.tapEl(t, 'Less on Shown after', function () { var st = ST.layer().querySelectorAll('.stepper'); return st[st.length - 1].querySelector('[aria-label="Less"]'); })
      .setting('standby.after', function (v) { return v === 1; })
      .see('1 minute untouched')
      .api('GET', '/api/standby', null, function (d) { return d.on === true && d.awake.indexOf('standby') > -1 || JSON.stringify(d); });
    idle();
    t.until(shown, 'the desk clock')
      .ok(function () {
        var b = document.querySelector('.standby');
        return b.querySelector('.sb-time').textContent.replace(/\s/g, '') === KOS.time.clock().replace(/\s/g, '') && ST.norm(b.querySelector('.sb-date').textContent) === ST.dateLong() &&
          /^Charging · \d+%$/.test(ST.norm(b.querySelectorAll('.sb-line')[b.querySelectorAll('.sb-line').length - 1].textContent));
      }, 'the time, the date and the charge');
    ST.sa.tapEl(t, 'the desk clock', function () { return document.querySelector('.standby'); })
      .until(function () { return !shown(); }, 'a tap leaves')
      .ok(function () { return X.title() === 'Display & refresh'; }, 'back where it was');
    idle();
    t.until(shown, 'the desk clock again')
      // the battery is full: nothing charges, the cable is still in (on the Kindle, 25 Dec 2026)
      .api('POST', '/api/sim/charging', { on: true, full: true }, function (d) { return d.charging === false && d.plugged === true || JSON.stringify(d); })
      .until(function () { return KOS.shell.status.charging === false; }, 'the status says it charges no more', 5000)
      .do('looked at again', function () { KOS.standby.tick(); })
      .ok(function () { return shown() || 'the desk clock closed'; }, 'full, on the cable: it stays')
      .api('GET', '/api/standby', null, function (d) { return d.on === true && d.awake.indexOf('standby') > -1 || JSON.stringify(d); });
    plug(false);
    t.until(function () { return !shown(); }, 'unplugged: it closes', 5000)
      .api('GET', '/api/standby', null, function (d) { return d.on === false && d.awake.indexOf('standby') < 0 || JSON.stringify(d); });
    idle();
    t.ok(function () { return !shown(); }, 'on battery: no desk clock')
      .tap('switch Standby')
      .setting('standby.on', function (v) { return v === false; })
      .ok(function () { return ST.textIn(ST.layer()).indexOf('Shown after') < 0; }, 'off: no Shown after');
    K.restore(t);
  }, { timeout: 120000 });

  T('Standby can show the Wall: it opens on top, taps stay on it, unplugging goes back, and it never covers the Wall', function (t) {
    var K = ST.kit;
    function plug(on) {
      return t.api('POST', '/api/sim/charging', { on: on }, function (d) { return d.charging === on || JSON.stringify(d); })
        .until(function () { return !!(KOS.shell.status && KOS.shell.status.charging) === on; }, on ? 'the status says charging' : 'the status says on battery', 5000);
    }
    function idle() { return t.do('nobody touched it for 3 minutes', function () { KOS.standby.lastTouch = Date.now() - 3 * 60000; KOS.standby.tick(); }); }
    function onWall() { return KOS.shell.current === 'wall' && !!document.querySelector('#view .wall'); }
    K.save(t, [], ['standby']);
    K.set(t, { standby: { on: true, after: 2, show: 'clock' } });
    X.openSettings(t, 'Display & refresh')
      .ok(function () { return X.segOn('Standby while charging', 'Desk clock'); }, 'Desk clock is the default')
      .see('A big clock, the next event, the weather and the charge');
    X.tapSeg(t, 'Standby while charging', 'The Wall')
      .setting('standby.show', function (v) { return v === 'wall'; })
      .see('Taps work its tiles; its menu leaves it');
    plug(true);
    idle();
    t.until(onWall, 'the Wall opens')
      .ok(function () { return !document.querySelector('.standby') && KOS.standby.shown(); }, 'no desk clock; standby says shown');
    ST.sa.tapEl(t, 'the Wall’s clock', function () { return document.querySelector('#view .wall-time'); })
      .ok(onWall, 'a tap stays on the Wall');
    idle();
    t.ok(function () { return onWall() && !document.querySelector('.standby'); }, 'standby doesn’t cover it again');
    plug(false);
    t.until(function () { return X.title() === 'Display & refresh'; }, 'unplugged: back where it was', 5000)
      .ok(function () { return !KOS.standby.shown(); }, 'standby is over');
    // a Wall opened by hand: the desk clock never covers it, unplugging leaves it
    X.tapSeg(t, 'Standby while charging', 'Desk clock')
      .setting('standby.show', function (v) { return v === 'clock'; });
    t.launch('wall').until(onWall, 'the Wall, opened by hand');
    plug(true);
    idle();
    t.ok(function () { return onWall() && !document.querySelector('.standby'); }, 'no desk clock over the Wall');
    plug(false);
    t.ok(onWall, 'unplugging leaves a Wall opened by hand');
    // the Wall's own menu leaves it
    t.tap('More').tap('Leave the wall')
      .until(function () { return KOS.shell.current === null; }, 'Leave the wall goes home');
    K.restore(t);
  }, { timeout: 120000 });
  T('Share this Wi-Fi: typed once (the password never comes back), a warning, then its QR code; a blank password keeps it; Change; Forget', function (t) {
    if (!ST.qrShows || !ST.daily) return t.ok(function () { return 'the Notes suite’s helpers (ST.qrShows, ST.daily) aren’t loaded'; }, 'ST.qrShows');
    var D = ST.daily, pick = ST.pick;
    t.api('POST', '/api/wifi/share', { forget: true })
      .launch('settings', { section: 'network' })
      .until(function () { return /^A QR code a phone scans to join$/.test(ST.norm((pick('Share this Wi-Fi') || {}).textContent || '').replace(/^Share this Wi-Fi/, '')); }, 'the row: nothing kept yet')
      .tap('Share this Wi-Fi')
      .until(function () { return D.bar() === 'Share this Wi-Fi'; }, 'the setup page, as nothing is kept')
      .ok(function () { return pick('$input[placeholder="Network name"]').value === ((KOS.shell.status || {}).ssid || ''); }, 'the name of the network the Kindle is on')
      .type('Network name', 'ST Home')
      .tap('Save and show')
      .see('Not saved').see('Type the network’s password').tap('OK')
      .type('Password', 'short')
      .tap('Save and show')
      .see('A WPA password has 8 to 63 characters').tap('OK')
      .type('Password', 'st-pass;word')
      .tap('Save and show')
      .see('Show the password?')
      .see('The QR code holds the password of “ST Home”: anyone who can see the screen can scan it.')
      .tap('Cancel')
      .noOverlay()
      .api('GET', '/api/wifi/share', null, function (d) { return d.saved === true && d.ssid === 'ST Home' && d.security === 'WPA' && JSON.stringify(d).indexOf('st-pass') < 0 || JSON.stringify(d); })
      .api('GET', '/api/settings', null, function (d) { return JSON.stringify(d).indexOf('st-pass') < 0 || 'the password is in the settings'; })
      .until(function () { return /A QR code for “ST Home”/.test(ST.textIn()); }, 'the row says which network')
      .tap('Share this Wi-Fi')
      .see('Show the password?')
      .tap('Show')
      .until(function () { return D.bar() === 'Wi-Fi ST Home'; }, 'the QR code page')
      .see('Scan with a phone’s camera to join “ST Home”');
    ST.qrShows(t, 'WIFI:T:WPA;S:ST Home;P:st-pass\\;word;;', 'the code joins ST Home, the ; escaped');
    // Change: a blank password keeps it; None needs none; hidden goes in
    t.tap('Change')
      .until(function () { return D.bar() === 'Share this Wi-Fi'; }, 'the setup page again')
      .see('Saved on this Kindle. Type a new one to replace it.')
      .ok(function () { return pick('$input[type=password]').value === ''; }, 'the password field stays empty')
      .tap('switch Hidden network')
      .tap('Save and show')
      .tap('Show');
    ST.qrShows(t, 'WIFI:T:WPA;S:ST Home;P:st-pass\\;word;H:true;;', 'the kept password, and hidden');
    t.tap('Change')
      .tap('WEP')
      .ok(function () { var f = ST.layer().querySelector('input[type=password]'); return !!f && f.offsetParent !== null; }, 'WEP has a password')
      .tap('WPA')
      .tap('None')
      .ok(function () { var f = ST.layer().querySelector('input[type=password]'); return !!f && f.offsetParent === null; }, 'None hides the password')
      .tap('Save and show')
      .tap('Show');
    ST.qrShows(t, 'WIFI:T:nopass;S:ST Home;H:true;;', 'an open network: no password in it');
    t.tap('Change')
      .tap('Forget this network')
      .see('Forget the network?')
      .tap('Forget')
      .toast('Forgotten')
      .until(function () { return D.bar() === 'Wi-Fi'; }, 'back on the Wi-Fi page')
      .until(function () { return /A QR code a phone scans to join/.test(ST.textIn()); }, 'the row: nothing kept')
      .api('POST', '/api/wifi/qr', {}, function (d, st) { return st === 409 || st; });
  });

  // Found on 2026-12-22 by opening every page at this size (tools/page-sweep.js):
  // the lock screen's styles, Sketch's inks and a dialog's field were out of reach.
  T('The biggest text with larger tap targets: every choice, tool and field is within reach', function (t) {
    // a shown button (or a settings row's text) past the box that holds it
    function out() {
      var l = ST.layer(), b = l.querySelectorAll('.seg > button, .foot button, .list.boxed .r-title, .list.boxed .r-sub'), W = window.innerWidth;
      for (var i = 0; i < b.length; i++) {
        var e = b[i], r = e.getBoundingClientRect(), p = e.parentNode.getBoundingClientRect();
        if (!r.width) continue;
        if (r.right > p.right + 1 || r.left < p.left - 1 || r.right > W || r.left < 0) return 'past the side: ' + (e.getAttribute('aria-label') || e.textContent);
        if (e.scrollWidth > e.clientWidth + 1) return 'cut: ' + e.textContent;
      }
      return b.length > 0 || 'nothing to look at';
    }
    X.begin(t);
    X.set(t, { textScale: 1.4, bigTargets: true, font: 'sans', lockscreen: { enabled: true, style: 'tab' } });
    t.until(function () { return X.body('a-big') && X.body('big-text'); }, 'big text, big targets');
    t.launch('settings').until(out, 'Settings: every row says all of it');
    U.each(['Lock screen', 'Accessibility', 'Keyboard', 'Night light'], function (n) {
      X.openSettings(t, n).until(out, n + ': every choice and text is whole');
    });
    t.do('the text as large as 140% is on the whole screen', ST.fullText);
    X.openSettings(t, 'Lock screen')
      .until(function () { return !!ST.layer().querySelector('.seg.lines'); }, 'the styles take more than one line')
      .until(out, 'and each is whole');
    X.tapSeg(t, 'Style', 'Minimal');
    t.setting('lockscreen.style', function (v) { return v === 'minimal'; });
    X.set(t, { textScale: 1.4 }, '140% again');
    // (an empty sketch and an empty note are not kept)
    t.launch('sketch').tap('New sketch')
      .until(function () { return ST.layer().querySelectorAll('.sk-tools button').length === 10 && out(); }, 'Sketch: all ten tools are on the screen')
      .until(function () {
        var c = ST.layer().querySelector('.sk-wrap canvas'), f = ST.layer().querySelector('.foot');
        return !!c && c.offsetHeight > 100 && c.getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1;
      }, 'and the drawing ends above them')
      .launch('notes').tap('New note')
      .until(function () {
        var x = ST.layer().querySelector('textarea'), k = document.querySelector('#kbd');
        if (!x || !k || !k.offsetHeight) return false;
        return x.offsetHeight > 90 && x.getBoundingClientRect().bottom <= k.getBoundingClientRect().top || 'the writing box is ' + x.offsetHeight + ' px high';
      }, 'a new note keeps room to write over the keyboard')
      .back();
    // the calendar's third button is behind ⋯
    t.do('the whole screen’s 140%', ST.fullText);
    t.launch('calendar').tap('More')
      .until(function () { return /Next month/.test((document.querySelector('#overlay') || {}).textContent || ''); }, 'the title bar’s ⋯ opens its menu')
      .tap('$.scrim').noOverlay();
    X.set(t, { textScale: 1.4 }, '140% again');
    t.do('a dialog with a long text and a field', function () {
        KOS.ui.prompt('Self-test address', { type: 'url', placeholder: 'https://example.org', ok: 'Add',
          message: 'Paste the address. Google: Settings \u203a the calendar \u203a Secret address in iCal format. iCloud: share it as a public calendar. Outlook: Settings \u203a Calendar \u203a Shared calendars \u203a Publish.' }, function () {});
      })
      .until(function () {
        var d = document.querySelector('#overlay .dialog'), k = document.querySelector('#kbd');
        if (!d || !k || !k.offsetHeight) return false;
        var top = k.getBoundingClientRect().top, f = d.querySelectorAll('input, button');
        for (var i = 0; i < f.length; i++) { var r = f[i].getBoundingClientRect(); if (r.bottom > top || r.top < d.getBoundingClientRect().top) return false; }
        return f.length > 2;
      }, 'its field and buttons are above the keyboard')
      .type('https://example.org', 'example.org/c')
      .tap('Cancel').noOverlay();
    X.end(t);
  }, { timeout: 180000 });
  // Found on 27 Dec 2026 by the sweep at 100 % with larger targets: "Hide the Kindle's own status bar while
  // KindleOS is op…", "…the Kindle's own Home (b…", "From the left: ba…". A larger switch leaves its
  // explanation less room, and below the big text nothing let it take a second line. No test opened
  // these pages at that size: every section that has a switch is opened here, in four looks.
  T('Larger tap targets at the usual text and a little above: what explains a switch is read whole, in every section of Settings', function (t) {
    var SECTIONS = ['advanced', 'access', 'display', 'night', 'keyboard', 'home', 'lockscreen', 'time', 'network', 'notify', 'suggestions', 'companion', 'ai', 'battery', 'backup', 'backuppush', 'mdsync', 'memory', 'kids'];
    var seen = 0;
    function cut() {
      var r = ST.layer().querySelectorAll('.row'), n = 0;
      for (var i = 0; i < r.length; i++) {
        if (!r[i].querySelector('.switch') || !r[i].offsetWidth) continue;
        n++;
        var l = r[i].querySelectorAll('.r-title, .r-sub');
        for (var j = 0; j < l.length; j++) if (l[j].offsetWidth && l[j].scrollWidth > l[j].clientWidth + 1) return '\u201c' + ST.norm(l[j].textContent) + '\u201d is ' + l[j].scrollWidth + ' px wide in a place of ' + l[j].clientWidth;
      }
      seen += n;
      return true;
    }
    function looked(set, what) {
      X.set(t, set, what);
      U.each(SECTIONS, function (id) {
        t.home().launch('settings', { section: id, only: true })
          .until(function () { return KOS.shell.current === 'settings' && !!ST.layer().querySelector('.bar-t') && !!ST.layer().querySelector('.body') || KOS.shell.current; }, what + ', ' + id + ': its page', 8000)
          .wait(300)
          .ok(cut, what + ', ' + id + ': every switch says all of it');
      });
    }
    X.begin(t);
    looked({ textScale: 1, bigTargets: true, font: 'sans' }, 'the usual text, larger targets');
    looked({ textScale: 1.15, bigTargets: true, font: 'sans' }, '115 %, larger targets');
    looked({ textScale: 1, bigTargets: true, font: 'serif' }, 'a serif, larger targets');
    looked({ textScale: 1, bigTargets: true, font: 'mono' }, 'Mono, larger targets');
    t.ok(function () { return seen >= 120 || 'only ' + seen + ' switches were looked at'; }, 'switches enough were looked at');
    X.end(t);
  }, { timeout: 600000 });
  // Found on 28 Dec 2026 by the sweep at 140 % in High contrast: "The book you're in: its cover and how
  // far you / are." Four explanations in the OS were written straight onto their page, past the rule that
  // keeps a sentence's last two words together (ui.lastTwo); none of them had a test at a size that wraps.
  T('What a choice explains under it never ends in a word alone on its line: the lock screen\u2019s Book, Pet, Countdown and Word, and what Standby shows; at the biggest text in High contrast, in a serif and in Mono', function (t) {
    // the words on the last line of a text that takes more than one
    function lone(el) {
      var w = [], n, r = document.createRange(), m, re, b, last = -1e9, first = 1e9, on = 0, i;
      for (n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType !== 3) continue;
        re = /[^\s\u00a0]+/g;
        while ((m = re.exec(n.nodeValue))) { r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); b = r.getBoundingClientRect(); if (b.height) w.push({ t: b.top, s: m[0] }); }
      }
      for (i = 0; i < w.length; i++) { if (w[i].t > last) last = w[i].t; if (w[i].t < first) first = w[i].t; }
      for (i = 0; i < w.length; i++) if (w[i].t > last - 3) on++;
      if (w.length < 4) return 'only ' + w.length + ' words found in \u201c' + el.textContent + '\u201d';
      return last - first < 3 || on > 1 || '\u201c' + w[w.length - 1].s + '\u201d stands alone on the last line of \u201c' + ST.norm(el.textContent) + '\u201d';
    }
    function says(re) {
      var l = ST.layer().querySelectorAll('.small, .muted'), i;
      for (i = 0; i < l.length; i++) if (l[i].offsetWidth && !l[i].children.length && re.test(ST.norm(l[i].textContent.replace(/\u00a0/g, ' ')))) return l[i];
      return null;
    }
    function whole(t, what, re) {
      return t.until(function () { return !!says(re) || 'no line like ' + re; }, what + ': its explanation is there', 8000)
        .ok(function () { return lone(says(re)); }, what + ': its last line holds two words or more');
    }
    function looked(set, what) {
      U.each([['reading', /^The book you.re in: its cover/], ['pet', /^Your Companion: a word in the morning/], ['countdown', /^Counts the days to that day/], ['word', /^A word of the day/]], function (c) {
        X.set(t, U.extend({ lockscreen: { enabled: true, style: 'tab', widget: c[0] } }, set), what + ', ' + c[0]);
        t.home().launch('settings', { section: 'lockscreen', only: true });
        whole(t, what + ', the lock screen\u2019s ' + c[0], c[1]);
      });
      U.each([['clock', /^A big clock, the next event/], ['wall', /^The Wall app.s tiles, weather/]], function (c) {
        X.set(t, U.extend({ standby: { on: true, show: c[0] } }, set), what + ', standby ' + c[0]);
        t.home().launch('settings', { section: 'display', only: true });
        whole(t, what + ', what Standby shows: ' + c[0], c[1]);
      });
    }
    X.begin(t);
    looked({ textScale: 1.4, bigTargets: true, font: 'sans', contrast: 5 }, '140 %, High contrast');
    looked({ textScale: 1.4, bigTargets: true, font: 'serif', contrast: 2 }, '140 %, a serif');
    looked({ textScale: 1.4, bigTargets: true, font: 'mono', theme: 'paper' }, '140 %, Mono');
    looked({ textScale: 1.15, bigTargets: false, font: 'mono', theme: 'paper' }, '115 %, Mono');
    X.end(t);
  }, { timeout: 400000 });
})();

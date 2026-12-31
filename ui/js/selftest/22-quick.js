/* Quick settings (shell.js quickSettings): every tile, the front light and
 * warmth sliders, Lock (simulator and Kindle), Screenshot, Kindle UI with its
 * confirm, and the Kids profile's version with Leave Kids and its PIN pad.
 * What the fake Kindle was asked is read from the kernel's device log.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Quick settings', name, function (t) { A.adult(t); return fn(t); }, o); };
  var TILES = ['Wi-Fi', 'Bluetooth', 'Wi-Fi saver', 'Dark', 'Refresh', 'Lock', 'Screenshot', 'Stay on top', 'Today', 'Battery', 'Settings', 'Kindle UI'];

  function open(t) {
    return t.tap(A.stat).until(function () { return !!sheet(); }, 'quick settings open');
  }
  function sheet() { return document.querySelector('#overlay .sheet .qs-grid') && document.querySelector('#overlay .sheet'); }
  function tile(label) {
    var all = document.querySelectorAll('#overlay .qs-tile');
    for (var i = 0; i < all.length; i++) if (ST.norm(all[i].textContent) === label) return all[i];
    return null;
  }
  function isOn(label) { var x = tile(label); return !!x && /(^| )on( |$)/.test(x.className); }
  function labels() {
    var out = [], all = document.querySelectorAll('#overlay .qs-tile');
    for (var i = 0; i < all.length; i++) out.push(ST.norm(all[i].textContent));
    return out;
  }
  function log(t, check, what) {
    return t.kernel('device-log', { clear: true }, function (r) {
      var calls = (r && r.data) || [];
      return check(calls) ? true : what + ' (the Kindle was asked: ' + JSON.stringify(calls) + ')';
    });
  }
  function has(calls, s) { return calls.indexOf(s) >= 0; }
  // counts the screen's full refreshes (flashes) and its clean, no-flash
  // ones (KOS.screen.cleans) while a test runs
  var flashes = 0, origFlash = null, cleans0 = 0;
  function cleans() { return (KOS.screen.cleans || 0) - cleans0; }
  function countFlashes(t) {
    return t['do']('count full refreshes', function () {
      if (!origFlash) { origFlash = KOS.screen.flash; KOS.screen.flash = function () { flashes++; return origFlash.apply(this, arguments); }; }
      flashes = 0;
      cleans0 = KOS.screen.cleans || 0;
    });
  }
  function stopCounting(t) {
    return t['do']('stop counting', function () { if (origFlash) { KOS.screen.flash = origFlash; origFlash = null; } });
  }
  // records what the shell posts to the kernel
  var posts = [], origPost = null;
  function watchPosts(t) {
    return t['do']('watch posts', function () {
      posts = [];
      if (!origPost) {
        origPost = KOS.post;
        KOS.post = function (path, body, cb) {
          var rec = { path: path, body: body, answer: null };
          posts.push(rec);
          return origPost.call(KOS, path, body, function (err, res) { rec.answer = err ? 'error: ' + err.message : res; if (cb) cb.apply(this, arguments); });
        };
      }
    });
  }
  function unwatchPosts(t) {
    return t['do']('stop watching', function () { if (origPost) { KOS.post = origPost; origPost = null; } });
  }
  function posted(path) { for (var i = 0; i < posts.length; i++) if (posts[i].path === path) return posts[i]; return null; }

  T('Quick settings show the time, battery and network, every tile and the front light', function (t) {
    var st = null;
    t.home()
      .api('GET', '/api/system', null, function (s) { st = s; return !!s; });
    open(t)
      // until: opened in the second the minute turns, the line follows it
      // (it was drawn once and stayed: failed in a full run, 2026-12-21)
      .until(function () { return ST.textIn(sheet()).indexOf(KOS.time.clock() + ' · ' + KOS.time.dateShort()) >= 0; }, 'the time and date', 5000)
      // (the page's own figure, asked for anew: on the charger the Kindle went from 99 to 100 %
      // between this test's question and the page's last, and the sheet was "wrong": 28 Dec 2026)
      ['do']('the status is asked for anew', function () { KOS.shell.refreshStatus(); })
      .until(function () { var b = KOS.shell.status.battery; return Math.abs(b - st.battery) <= 1 && ST.textIn(sheet()).indexOf(b + '% battery') >= 0 || 'the Kindle says ' + st.battery + ', the page ' + b; }, 'the battery', 6000)
      .ok(function () { return ST.textIn(sheet()).indexOf(st.ssid) >= 0; }, 'the Wi-Fi network (' + 'its name)')
      .ok(function () { return A.same(labels(), TILES); }, 'the twelve tiles in order')
      .ok(function () {
        var all = document.querySelectorAll('#overlay .qs-tile'), top = [];
        for (var i = 0; i < all.length; i++) if (top.indexOf(all[i].offsetTop) < 0) top.push(all[i].offsetTop);
        return top.length === 3;
      }, 'three even rows of four')
      // the pictogram and its label sit in the tile's middle (asked by the user,
      // 2026-12-21: they hung from the top of a box of fixed height): as much
      // room above the pictogram as under the label, and the same on both sides
      .ok(function () {
        var ts = document.querySelectorAll('#overlay .qs-tile > div');
        for (var i = 0; i < ts.length; i++) {
          // measured from the tile's own padding and the label's box: the Kindle's
          // browser gives an SVG's rectangle as its ink, not its box, so the
          // pictogram itself can't be asked (found on the Kindle, 2026-12-21);
          // the pixel audit measures the ink. The label's box holds its
          // descender's room: a twentieth of the tile is allowed.
          var b = ts[i].getBoundingClientRect(), nm = ts[i].querySelector('span').getBoundingClientRect(), cs = getComputedStyle(ts[i]);
          var above = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth), under = b.bottom - nm.bottom, side = (nm.left - b.left) - (b.right - nm.right);
          if (cs.textAlign !== 'center') return 'tile ' + i + ': not centred (' + cs.textAlign + ')';
          if (Math.abs(above - under) > b.height / 20 || Math.abs(side) > 2) return 'tile ' + i + ': ' + above.toFixed(1) + ' px above the pictogram, ' + under.toFixed(1) + ' under the label, ' + side.toFixed(1) + ' off centre';
          var lb = ts[i].querySelector('span');
          if (lb.scrollWidth > lb.clientWidth + 1) return 'tile ' + i + ': the label “' + lb.textContent + '” is cut';
        }
        return true;
      }, 'every tile’s pictogram and label are in its middle')
      .ok(function () { return isOn('Wi-Fi') === (st.wifiOn !== false); }, 'the Wi-Fi tile shows Wi-Fi is on')
      .see('Front light')
      .ok(function () { var s = sheet().getBoundingClientRect(), l = document.querySelector('#overlay .slider[aria-label="Contrast"]').getBoundingClientRect(), f = document.querySelector('#overlay .slider[aria-label="Front light"]').getBoundingClientRect(); return f.bottom < l.top && l.bottom <= s.bottom - 10 && !document.querySelector('#overlay .sheet-body') || st.hasWarmth || 'the sheet ends at ' + Math.round(s.bottom) + ', the contrast at ' + Math.round(l.bottom); }, 'the contrast under it, and all of the sheet on the screen without scrolling')
      .ok(function () { return ST.textIn(sheet()).indexOf(Math.round(st.frontlight / st.frontlightMax * 100) + '%') >= 0; }, 'the front light level')
      .ok(function () { return st.hasWarmth || ST.textIn(sheet()).indexOf('Warmth') < 0; }, 'no warmth on a Kindle without warm light')
      // a tap outside closes it
      .tap('$#overlay .scrim')
      .noOverlay();
  });

  // A tile's word by its ink: "Play" and "Heal" stood a pixel to the right of
  // their tiles' middle on the Kindle (a P has more room at its left than a y
  // at its right; measured on its own picture of the Companion's room, 27 Dec
  // 2026). Every word a tile has, in the three fonts and at the largest text.
  T('A tile\u2019s word stands in the middle of its tile by its ink: Quick settings\u2019 and the Companion\u2019s care, in every font and at the largest text', function (t) {
    var K = ST.kit, ui = KOS.ui, WORDS = TILES.concat(['Feed', 'Wash', 'Play', 'Heal', 'Sleep', 'Wake', 'Rinse', 'Dry', 'Soap', 'Call out', 'Games']), box = null;
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    U.each([['sans', 1, false], ['serif', 1, false], ['mono', 1, false], ['sans', 1.4, true], ['serif', 1.4, true], ['mono', 1.4, true]], function (l) {
      var name = l[0] + (l[1] > 1 ? ' at 140 % with larger targets' : '');
      K.set(t, { font: l[0], textScale: l[1], bigTargets: l[2] });
      t.wait(300).step(name + ': a sheet of tiles', function (done) {
        box = ui.h('div', { cls: 'qs-grid', style: 'position:absolute;left:0;top:0;width:100%;background:#fff;z-index:50' });
        U.each(WORDS, function (w) { box.appendChild(ui.tile({ icon: 'moon', label: w, onclick: function () {} })); });
        document.body.appendChild(box);
        setTimeout(function () { done(); }, 120);
      }).step(name + ': each word in its tile\u2019s middle', function (done) {
        var bad = [], ts = box.querySelectorAll('.qs-tile > div'), i, sp, b, k, off;
        for (i = 0; i < ts.length; i++) {
          sp = ts[i].querySelector('span'); b = ts[i].getBoundingClientRect(); k = ST.inkSides(sp);
          if (sp.scrollWidth > sp.clientWidth + 1) continue; // (cut short: it begins at the tile's edge)
          if (!k) { bad.push(WORDS[i] + ': no ink found'); continue; }
          off = ((k.left + k.right) - (b.left + b.right)) / 2;
          // (half a pixel of the screen: words move by whole ones. Until 28 Dec 2026 a whole pixel passed
          // here, and "Wash" stood 54/52 on the Kindle, a pixel out, with this test content)
          if (Math.abs(off) > 0.5 / ui.canvasRatio() + 0.1) bad.push(WORDS[i] + ' ' + Math.round(off * 100) / 100 + ' px');
        }
        document.body.removeChild(box); box = null;
        done(bad.length ? 'off the middle (to the right): ' + bad.join(', ') : null);
      });
    });
    K.restore(t);
  }, { timeout: 120000 });

  // The sheet's second line and the Wi-Fi tile's sign were written when it opened and stayed:
  // a Kindle on its charger said 99 % there and 100 % in the bar under it, and a Wi-Fi switched
  // on again kept its crossed-out sign (the night's run and the sweep of 28 Dec 2026).
  T('An open sheet follows the Kindle: its battery and network line, and the Wi-Fi tile’s sign', function (t) {
    var real = null;
    function line() { var s = sheet(); return s ? ST.norm(ST.textIn(s)) : ''; }
    function sign() { var x = tile('Wi-Fi'); return x ? x.getAttribute('data-ic') : 'no tile'; }
    t.home();
    open(t)
      ['do']('remember what the Kindle said', function () { real = U.clone(KOS.shell.status); })
      ['do']('the Kindle says: 41 %, charging, another network, not joined yet', function () {
        KOS.events.emit('system', U.extend(U.clone(real), { battery: 41, charging: true, ssid: 'Net of the test', online: false }));
      })
      .until(function () { return line().indexOf('41% battery, charging') >= 0 || line().slice(0, 90); }, 'the sheet says 41 %, charging', 4000)
      .ok(function () { return line().indexOf('Net of the test') >= 0 || line().slice(0, 90); }, 'and names the other network')
      .ok(function () { return sign() === 'wifiOff' || 'its sign is ' + sign(); }, 'the Wi-Fi tile has the crossed-out sign')
      .ok(function () { return isOn('Wi-Fi') === (real.wifiOn !== false); }, 'and is still on or off as the switch is')
      ['do']('the Kindle says: joined', function () {
        KOS.events.emit('system', U.extend(U.clone(real), { battery: 41, charging: false, ssid: 'Net of the test', online: true }));
      })
      .until(function () { return sign() === 'wifi' || 'its sign is ' + sign(); }, 'the tile has the plain sign', 4000)
      .ok(function () { return line().indexOf('41% battery') >= 0 && line().indexOf('charging') < 0 || line().slice(0, 90); }, 'and “charging” is gone')
      ['do']('the Kindle says how it really is', function () { KOS.events.emit('system', real); })
      .until(function () { return line().indexOf(real.battery + '% battery' + (real.charging ? ', charging' : '')) >= 0 && line().indexOf('Net of the test') < 0 || line().slice(0, 90); }, 'the sheet says the real figure again', 4000)
      .ok(function () { return sign() === (real.online ? 'wifi' : 'wifiOff') || 'its sign is ' + sign(); }, 'and the tile its real sign')
      .tap('$#overlay .scrim').noOverlay();
  }, { after: function () { KOS.shell.refreshStatus(); } });

  T('Wi-Fi tile: turns Wi-Fi off and on', function (t) {
    t.home();
    log(t, function () { return true; }, 'clear');
    open(t)
      .tap({ text: 'Wi-Fi', 'in': '#overlay' })
      .ok(function () { return !isOn('Wi-Fi'); }, 'the tile shows off');
    log(t, function (c) { return has(c, 'wifi false'); }, 'Wi-Fi was turned off')
      .api('GET', '/api/system', null, function (s) { return s.wifiOn === false || 'wifiOn is ' + s.wifiOn; })
      .until(function () { return KOS.shell.status.wifiOn === false && !document.querySelector('#silk .sk-wifi svg'); }, 'the bar drops the Wi-Fi icon', 8000)
      .tap({ text: 'Wi-Fi', 'in': '#overlay' })
      .ok(function () { return isOn('Wi-Fi'); }, 'the tile shows on');
    log(t, function (c) { return has(c, 'wifi true'); }, 'Wi-Fi was turned on')
      .api('GET', '/api/system', null, function (s) { return s.wifiOn === true || 'wifiOn is ' + s.wifiOn; })
      .until(function () { return KOS.shell.status.wifiOn !== false && !!document.querySelector('#silk .sk-wifi svg'); }, 'the bar shows the Wi-Fi icon again', 8000)
      .tap('$#overlay .scrim').noOverlay();
  });

  T('Wi-Fi saver tile: on and off, saved', function (t) {
    A.set(t, 'batterySaver.enabled', false).home();
    open(t)
      .ok(function () { return !isOn('Wi-Fi saver'); }, 'off to start')
      .tap({ text: 'Wi-Fi saver', 'in': '#overlay' })
      .toast('Wi-Fi turns off after ' + (KOS.settings.get('batterySaver.idleMinutes') || 15) + ' idle minutes')
      .ok(function () { return isOn('Wi-Fi saver'); }, 'the tile shows on')
      .setting('batterySaver.enabled', function (v) { return v === true; })
      .tap('$#overlay .scrim').noOverlay();
    // reopened, it still shows on
    open(t)
      .ok(function () { return isOn('Wi-Fi saver'); }, 'still on when reopened')
      .tap({ text: 'Wi-Fi saver', 'in': '#overlay' })
      .toast('Wi-Fi saver is off')
      .ok(function () { return !isOn('Wi-Fi saver'); }, 'the tile shows off')
      .setting('batterySaver.enabled', function (v) { return v === false; })
      .tap('$#overlay .scrim').noOverlay();
  });

  T('The Dark tile and the Contrast slider: each for itself, together too; saved, and back to Paper', function (t) {
    function word() { var s = document.querySelector('#overlay .slider[aria-label="Contrast"]'); return s ? ST.norm(s.parentNode.querySelector('.sl-h b').textContent) : 'no slider'; }
    A.set(t, 'theme', 'paper');
    A.set(t, 'contrast', 2).home();
    countFlashes(t);
    open(t)
      .tap({ text: 'Dark', 'in': '#overlay' })
      .until(function () { return /(^| )t-ink( |$)/.test(document.body.className); }, 'the dark look is on')
      .ok(function () { return isOn('Dark') && word() === 'Normal' || word(); }, 'Dark shows on, the contrast is Normal')
      .ok(function () { return cleans() > 0 && flashes === 0 || cleans() + ' clean, ' + flashes + ' flashes'; }, 'the whole screen cleaned, without a black flash')
      .setting('theme', function (v) { return v === 'ink'; })
      // High contrast while it is dark (until 29 Dec 2026 one put an end to the other)
      .slide('Contrast', 5, { touch: true })
      .until(function () { return /(^| )t-ink c5( |$)/.test(document.body.className) && word() === 'High' || document.body.className; }, 'dark, and high contrast')
      .setting('theme', function (v) { return v === 'ink'; }).setting('contrast', function (v) { return v === 5; })
      .tap('$#overlay .scrim').noOverlay();
    open(t)
      .ok(function () { return isOn('Dark') && word() === 'High' || word(); }, 'reopened: both as they were left')
      .tap({ text: 'Dark', 'in': '#overlay' })
      .until(function () { return /(^| )t-contrast c5( |$)/.test(document.body.className) || document.body.className; }, 'Dark off: black on white, still high contrast')
      .setting('theme', function (v) { return v === 'paper'; }).wait(900)
      .slide('Contrast', 2, { tap: true })
      .until(function () { return /(^| )t-paper c2( |$)/.test(document.body.className) && word() === 'Normal' || document.body.className; }, 'and Normal again by a tap')
      // changed from elsewhere while the panel is open: it follows, bar and word
      ['do']('from elsewhere', function () { KOS.settings.set({ contrast: 4 }); })
      .until(function () { return word() === 'Strong' || word(); }, 'the slider says so')
      .ok(function () { var s = document.querySelector('#overlay .slider[aria-label="Contrast"]'), f = s.querySelector('.sl-f').getBoundingClientRect(); return f.width > 0.6 * s.offsetWidth || 'the bar is ' + Math.round(f.width) + ' of ' + s.offsetWidth; }, 'and its bar')
      ['do']('back', function () { KOS.settings.set({ contrast: 2 }); }).until(function () { return word() === 'Normal' || word(); }, 'and back')
      .tap({ text: 'Dark', 'in': '#overlay' })
      .until(function () { return /(^| )t-ink( |$)/.test(document.body.className); }, 'dark again')
      .tap({ text: 'Dark', 'in': '#overlay' })
      .until(function () { return /(^| )t-paper( |$)/.test(document.body.className); }, 'Dark off: Paper again')
      .setting('theme', function (v) { return v === 'paper'; })
      .tap('$#overlay .scrim').noOverlay();
    stopCounting(t);
  });

  T('Refresh tile: closes the sheet and refreshes the whole screen', function (t) {
    t.home();
    countFlashes(t);
    open(t)
      .tap({ text: 'Refresh', 'in': '#overlay' })
      .noOverlay()
      .ok(function () { return flashes === 1; }, 'one full refresh');
    // on a Kindle the kernel is asked for a full (flashing) refresh
    log(t, function () { return true; }, 'clear')
      ['do']('as on a Kindle', function () { KOS.screen.onKindle = true; });
    open(t)
      .tap({ text: 'Refresh', 'in': '#overlay' })
      .wait(600)
      ['do']('back to the simulator', function () { KOS.screen.onKindle = false; });
    log(t, function (c) { return has(c, 'refresh full'); }, 'the Kindle was asked for a full refresh');
    stopCounting(t);
  });

  // The device checks draw FBInk's test card over the page behind WebKit's
  // back; a flash alone left its black on the Kindle (2026-12-17)
  T('After the kernel draws over the page, all of it repaints, then one clean refresh', function (t) {
    var covered = false;
    t.home();
    countFlashes(t);
    t['do']('the kernel says it drew over the page', function () {
      KOS.events.emit('screen', 'repaint');
      var last = document.body.lastChild;
      covered = !!(last && last.style && last.style.position === 'fixed' && last.style.background.indexOf('255') >= 0);
    })
      .ok(function () { return covered || 'no white cover over the page'; }, 'a white cover goes over the whole page')
      .until(function () { var l = document.body.lastChild; return !(l && l.style && l.style.zIndex === '99999'); }, 'the cover is gone again', 2000)
      .until(function () { return cleans() === 1 && flashes === 0 || false; }, 'one clean refresh after it, no flash', 2000);
    stopCounting(t);
  });

  T('Lock tile (simulator): shows the lock screen; a tap closes it', function (t) {
    function img() { return document.querySelector('#overlay img[src*="/api/lockscreen/preview.png"]'); }
    t.home();
    open(t)
      .tap({ text: 'Lock', 'in': '#overlay' })
      .until(function () { return !!img(); }, 'the lock screen is shown')
      .ok(function () { return !document.querySelector('#overlay .qs-grid'); }, 'the sheet closed first')
      // a lock screen takes ~1 s to draw on the Kindle, more while the self-test runs
      .until(function () { return img().complete && img().naturalWidth > 0; }, 'the lock screen picture loaded', 30000)
      .ok(function () { return Math.abs(img().naturalWidth - document.getElementById('view').clientWidth) <= 2; }, 'drawn at the screen’s width')
      .tap('$#overlay img[src*="preview.png"]')
      .noOverlay();
  });

  T('Lock tile (on a Kindle): the Kindle is asked to lock and the lock screen draws', function (t) {
    t.home();
    log(t, function () { return true; }, 'clear')
      ['do']('as on a Kindle', function () { KOS.screen.onKindle = true; });
    open(t)
      .tap({ text: 'Lock', 'in': '#overlay' })
      .noOverlay()
      ['do']('back to the simulator', function () { KOS.screen.onKindle = false; })
      .step('the Kindle locks and draws the lock screen', function (done) {
        var end = Date.now() + 20000, seen = []; // kosd waits 1.5 s, then ~1 s to draw on the Kindle
        (function poll() {
          ST.ask('kernel', { id: 'device-log', args: { clear: false } }, function (r) {
            seen = (r && r.data) || [];
            if (has(seen, 'lock') && has(seen, 'show true')) return done();
            if (Date.now() > end) return done('the Kindle was asked: ' + JSON.stringify(seen));
            setTimeout(poll, 400);
          });
        })();
      })
      .api('GET', '/api/lockscreen/state', null, function (s) { return s.locked === true || 'not locked'; })
      // unlock it again (the power button, played by the kernel's lock cycle)
      .kernel('lock-cycle')
      .api('GET', '/api/lockscreen/state', null, function (s) { return s.locked === false || 'still locked'; });
    log(t, function () { return true; }, 'clear');
  });

  T('Screenshot tile: a picture is saved in Your files › Screenshots', function (t) {
    var before = [], made = null;
    function names(l) { return (l || []).map(function (f) { return f.name; }); }
    t.home()
      .api('GET', '/api/fs/list?path=kindleos/user/Screenshots', null, function (l) { before = names(l); return true; });
    open(t)
      .tap({ text: 'Screenshot', 'in': '#overlay' })
      .noOverlay()
      .toast('Saved in Your files › Screenshots (simulator image)', 8000)
      .api('GET', '/api/fs/list?path=kindleos/user/Screenshots', null, function (l) {
        U.each(l || [], function (f) { if (before.indexOf(f.name) < 0) made = f; });
        return made && /\.png$/.test(made.name) && made.size > 1000 || 'no new picture: ' + JSON.stringify(names(l));
      })
      .step('it is a PNG', function (done) {
        var x = new XMLHttpRequest();
        x.open('GET', KOS.url('/api/fs/read?path=' + encodeURIComponent(made.path)), true);
        x.responseType = 'arraybuffer';
        x.onload = function () {
          var b = new Uint8Array(x.response || new ArrayBuffer(0));
          done(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? null : 'not a PNG (' + x.status + ')');
        };
        x.onerror = function () { done('couldn’t read it'); };
        x.send();
      })
      // leave the folder as it was
      .step('delete it', function (done) { KOS.post('/api/fs/delete', { path: made.path }, function (err) { done(err ? err.message : null); }); });
  });

  T('Stay on top tile: on and off, saved', function (t) {
    A.set(t, 'sticky', false).home();
    open(t)
      .ok(function () { return !isOn('Stay on top'); }, 'off to start')
      .tap({ text: 'Stay on top', 'in': '#overlay' })
      .toast('KindleOS will come back when the Kindle Home opens')
      .ok(function () { return isOn('Stay on top'); }, 'the tile shows on')
      .setting('sticky', function (v) { return v === true; })
      .tap('$#overlay .scrim').noOverlay();
    open(t)
      .ok(function () { return isOn('Stay on top'); }, 'still on when reopened')
      .tap({ text: 'Stay on top', 'in': '#overlay' })
      .toast('Stay on top is off')
      .setting('sticky', function (v) { return v === false; })
      .tap('$#overlay .scrim').noOverlay();
  });

  T('Today, Battery and Settings tiles open their places', function (t) {
    t.home();
    open(t)
      .tap({ text: 'Today', 'in': '#overlay' })
      .noOverlay()
      .until(function () { return KOS.shell.current === 'today'; }, 'Today opens')
      .home();
    open(t)
      .tap({ text: 'Battery', 'in': '#overlay' })
      .noOverlay()
      .until(function () { return KOS.shell.current === 'settings'; }, 'Settings opens')
      .until(function () { var b = ST.layer().querySelector('.bar-t'); return b && b.textContent === 'Battery'; }, 'on its Battery page')
      .home();
    open(t)
      .tap({ text: 'Settings', 'in': '#overlay' })
      .noOverlay()
      .until(function () { return KOS.shell.current === 'settings'; }, 'Settings opens')
      .until(function () { var b = ST.layer().querySelector('.bar-t'); return b && b.textContent === 'Settings'; }, 'on its first page');
  });

  T('Kindle UI tile: asks first; Cancel stays, Leave goes to the Kindle Home', function (t) {
    t.home();
    watchPosts(t);
    open(t)
      .tap({ text: 'Kindle UI', 'in': '#overlay' })
      .see('Leave KindleOS?')
      .see('Go to the stock Kindle home screen. Open KindleOS again from your Library or KUAL.')
      .ok(function () { return !document.querySelector('#overlay .qs-grid'); }, 'the sheet closed first')
      .tap('Cancel')
      .noOverlay()
      .wait(300)
      .ok(function () { return !posted('/api/system/home'); }, 'Cancel leaves nothing');
    open(t)
      .tap({ text: 'Kindle UI', 'in': '#overlay' })
      .tap('Leave')
      .noOverlay()
      .until(function () { var p = posted('/api/system/home'); return p && p.answer && p.answer.ok === true; }, 'the kernel was asked to show the Kindle Home, and agreed');
    unwatchPosts(t);
  });

  // (it stands there on a Kindle where Bluetooth isn't used: 55-bluetooth.js)
  function blue(t, step) {
    ST.kit.set(t, { bluetooth: { step: step } });
    t.step('the page asks after Bluetooth', function (done) { KOS.bluetooth.ask(function (d) { done(d ? null : 'no answer'); }); });
  }
  T('Night light, where Bluetooth isn\u2019t used: on from sunset to sunrise where the place is known, else by the hours of Settings; off again', function (t) {
    ST.kit.save(t, [], ['nightLight', 'location', 'bluetooth']);
    blue(t, 1);
    U.each([[{ lat: 38, lon: 23.7, name: 'Athens' }, 'sun', 'Night light: from sunset to sunrise'], [{ lat: 0, lon: 0, name: '' }, 'custom', 'Night light: 21:00 to 07:00']], function (c) {
      ST.kit.set(t, { location: c[0], nightLight: { mode: 'off', from: '21:00', to: '07:00' } });
      open(t).ok(function () { return !isOn('Night light'); }, 'off')
        .tap({ text: 'Night light', 'in': '#overlay' }).toast(c[2])
        .ok(function () { return isOn('Night light'); }, 'the tile shows on').setting('nightLight.mode', function (v) { return v === c[1]; })
        .tap('$#overlay .scrim').noOverlay();
      open(t).ok(function () { return isOn('Night light'); }, 'still on when reopened')
        .tap({ text: 'Night light', 'in': '#overlay' }).toast('Night light is off')
        .ok(function () { return !isOn('Night light'); }, 'off again').setting('nightLight.mode', function (v) { return v === 'off'; })
        .tap('$#overlay .scrim').noOverlay();
    });
    blue(t, 5);
    ST.kit.restore(t);
  });

  T('Front light: the slider, by a drag, a tap and a touch; Off and 100%; a scroll over it changes nothing', function (t) {
    var start = 12, max = 24;
    function sl() { return document.querySelector('#overlay .slider[aria-label="Front light"]'); }
    function val() { return ST.norm(sl().parentNode.querySelector('.sl-h b').textContent); }
    function pct(v) { return v === 0 ? 'Off' : Math.round(v / max * 100) + '%'; }
    function is(v) {
      t.until(function () {
        var f = sl().querySelector('.sl-f').getBoundingClientRect(), w = sl().clientWidth;
        return val() === pct(v) && +sl().getAttribute('aria-valuenow') === v && Math.abs(f.width - v / max * w) < 1.5 || val() + ', ' + Math.round(f.width) + ' of ' + w + ' px';
      }, pct(v) + ', and the bar filled as far');
      // (the shell's request may still be on its way when the bar has moved: wait for it)
      t.step('the Kindle’s light: ' + v, function (done) {
        var end = Date.now() + 6000;
        (function poll() {
          ST.ask('kernel', { id: 'device-log', args: {} }, function (r) {
            var c = (r && r.data) || [];
            if (c[c.length - 1] === 'frontlight ' + v) return done();
            if (Date.now() > end) return done('the Kindle’s light should be ' + v + ' (the Kindle was asked: ' + JSON.stringify(c) + ')');
            setTimeout(poll, 200);
          });
        })();
      });
      log(t, function () { return true; }, 'clear');
    }
    t.api('POST', '/api/system/frontlight', { level: start }, function (s) { max = s.frontlightMax || 24; return s.frontlight === start || 'frontlight ' + s.frontlight; })
      ['do']('refresh the status', function () { KOS.shell.refreshStatus(); })
      .until(function () { return KOS.shell.status.frontlight === start; }, 'the shell knows the level')
      .home();
    log(t, function () { return true; }, 'clear');
    open(t).ok(function () { return val() === pct(start) || val(); }, 'shows ' + pct(start));
    t.slide('Front light', 19); is(19);
    t.slide('Front light', 6, { tap: true }); is(6);
    t.slide('Front light', 21, { touch: true }); is(21);
    t.slide('Front light', 2, { touch: true, tap: true }); is(2);
    // past the ends: Off, and as bright as it goes
    t.slide('Front light', -9, { touch: true }); is(0);
    t.slide('Front light', 60, { touch: true }); is(24);
    t.wait(900); // (after a touch, a browser’s made-up mouse is not listened to)
    // back and forth in one press: the last place counts
    t.step('to and fro', function (done) {
      var r = sl().getBoundingClientRect();
      ST.mouse(sl(), 'mousedown', r.right - 20, r.top + 9);
      for (var i = 0; i < 30; i++) ST.mouse(document, 'mousemove', r.left + r.width * (i % 2 ? 0.1 : 0.9), r.top + 9);
      ST.mouse(document, 'mousemove', r.left + r.width / 2, r.top + 300); // the finger left the bar: still held
      ST.mouse(document, 'mouseup', r.left + r.width / 2, r.top + 300);
      done();
    });
    is(12);
    // a finger that goes up or down scrolls: no change, no question
    log(t, function () { return true; }, 'clear');
    t.slide('Front light', 20, { touch: true, from: 18, dy: -160 }).wait(300)
      .ok(function () { return val() === pct(12) || val(); }, 'a scroll over it leaves the light alone');
    log(t, function (c) { return !c.filter(function (x) { return /^frontlight/.test(x); }).length || c.join(', '); }, 'and the Kindle was not asked');
    // two fingers at once: not a level
    t['do']('two fingers', function () {
      var ev = document.createEvent('Event');
      ev.initEvent('touchstart', true, true);
      ev.touches = [{ clientX: 60, clientY: 500 }, { clientX: 400, clientY: 500 }];
      sl().dispatchEvent(ev);
      ev = document.createEvent('Event'); ev.initEvent('touchend', true, true); ev.touches = []; sl().dispatchEvent(ev);
    }).ok(function () { return val() === pct(12) || val(); }, 'two fingers do nothing');
    t.tap('$#overlay .scrim').noOverlay()
      .until(function () { return KOS.shell.status.frontlight === 12; }, 'the shell has the new level');
    open(t).ok(function () { return val() === pct(12) || val(); }, 'reopened, it shows it')
      .tap('$#overlay .scrim').noOverlay();
  }, { timeout: 150000 });

  T('Front light: the Kindle says no: the bar goes back and says why', function (t) {
    var post = KOS.post, lvl = 0;
    function sl() { return document.querySelector('#overlay .slider[aria-label="Front light"]'); }
    t.home()['do']('the light can’t be set', function () {
      lvl = KOS.shell.status.frontlight;
      KOS.post = function (url, body, cb) { if (url === '/api/system/frontlight') return setTimeout(function () { cb(new Error('no answer')); }, 50); return post.apply(KOS, arguments); };
    });
    open(t).slide('Front light', function () { return lvl > 12 ? 3 : 20; })
      .toast('The light didn’t change: no answer')
      .until(function () { return +sl().getAttribute('aria-valuenow') === lvl; }, 'the bar is back')
      ['do']('as before', function () { KOS.post = post; })
      .tap('$#overlay .scrim').noOverlay();
  });

  T('Warmth: a slider too, only on a Kindle with warm light; Settings › Display shows the same two', function (t) {
    function warm() { return ST.layer().querySelector('.slider[aria-label="Warmth"]'); }
    function said() { return ST.norm(warm().parentNode.querySelector('.sl-h b').textContent); }
    t.home()
      .kernel('play-kindle', { id: 'pw11-warm' })
      ['do']('ask it again', function () { KOS.shell.refreshStatus(); })
      .until(function () { return KOS.can('warm') === 24; }, 'a Kindle with warm light');
    log(t, function () { return true; }, 'clear');
    open(t)
      .see('Warmth')
      .ok(function () { return said() === 'Off' || said(); }, 'warmth starts at Off')
      .slide('Warmth', 8)
      .ok(function () { return said() === '33%' || said(); }, '8 of 24: 33%');
    log(t, function (c) { return c[c.length - 1] === 'warmth 8' || c.join(', '); }, 'the Kindle’s warmth went up');
    t.slide('Warmth', 0);
    log(t, function (c) { return c[c.length - 1] === 'warmth 0' || c.join(', '); }, 'and back to 0')
      .tap('$#overlay .scrim').noOverlay()
      .launch('settings', { section: 'display' })
      .ok(function () { return ST.layer().querySelectorAll('.slider').length === 2; }, 'Settings › Display: the light and the warmth')
      .kernel('play-kindle', { id: 'basic-11' })
      ['do']('ask it again', function () { KOS.shell.refreshStatus(); })
      .until(function () { return KOS.can('warm') === 0; }, 'the simulator’s own Kindle again')
      .launch('settings', { section: 'display' })
      .ok(function () { return ST.layer().querySelectorAll('.slider').length === 1; }, 'one slider without a warm light');
  });

  T('Kids profile: Home, the bar, Find and quick settings follow it; Leave Kids needs the PIN', function (t) {
    var KIDS = ['notes', 'todo', 'calculator'];
    function pin(t2, digits) {
      U.each(digits.split(''), function (d) { t2.tap({ text: d, 'in': '#overlay .pin-keys' }); });
      return t2;
    }
    t.api('POST', '/api/kids/pin', { pin: A.KIDS_PIN })
      .api('POST', '/api/kids/start', { apps: KIDS }, function (d) { return d && d.on === true || JSON.stringify(d); })
      // as Settings does once the kernel started it
      ['do']('the shell takes it in', function () { KOS.settings.apply({ kids: { on: true, apps: KIDS } }); })
      .until(function () { return !!A.home() && /^Kids( profile)?$/.test(A.home().querySelector('.hh-greet').textContent); }, 'Home says Kids profile')
      .ok(function () { return !A.home().querySelector('.widgets'); }, 'no widgets (they show the grown-up’s day)')
      .ok(function () { return A.same(A.homeTiles(), A.names(KOS.apps.list())) && A.homeTiles().length === 3; }, 'only the chosen apps on Home')
      .ok(function () { return A.same(A.homeTiles().slice().sort(), ['Calculator', 'Notes', 'To-Do']); }, 'exactly Notes, To-Do and Calculator');
    A.is(t, 'the bar’s favourites are the chosen apps', A.eq(function () {
      var b = document.querySelectorAll('#silk .sk-favs .sk-btn'), l = [];
      for (var i = 0; i < b.length; i++) l.push(b[i].getAttribute('aria-label'));
      return l;
    }, function () { return A.names(KOS.apps.list()); }));
    t
      ['do']('open an app that isn’t allowed', function () { KOS.shell.launch('weather'); })
      .toast('Weather isn’t in the Kids profile')
      .ok(function () { return KOS.shell.current === null; }, 'it didn’t open')
      .tap({ text: 'Find', 'in': '#silk' })
      .type('Search apps, notes, tasks, events…', 'weather')
      .see('No matches')
      .type('Search apps, notes, tasks, events…', 'calc')
      .see('Calculator')
      .tap({ text: 'Home', 'in': '#silk' });
    open(t)
      .ok(function () { return A.same(labels(), ['Wi-Fi', 'Wi-Fi saver', 'Dark', 'Night light', 'Refresh', 'Lock', 'Screenshot', 'Leave Kids']); }, 'seven tiles and Leave Kids: nothing leads to Settings or the Kindle UI')
      .tap({ text: 'Leave Kids', 'in': '#overlay' })
      .see('Leave the Kids profile')
      .tap('Cancel')
      .noOverlay()
      .setting('kids.on', function (v) { return v === true; });
    open(t)
      .tap({ text: 'Leave Kids', 'in': '#overlay' })
      .see('Enter the PIN to see every app again.')
      .ok(function () { return A.look('Unlock').disabled; }, 'Unlock waits for four digits');
    pin(t, '13')
      .tap({ text: 'Clear', 'in': '#overlay' })
      .ok(function () { return !document.querySelector('#overlay .pin-dots i.on'); }, 'Clear empties the PIN');
    pin(t, '11119')
      .tap({ text: 'Delete', 'in': '#overlay' })
      .ok(function () { return document.querySelectorAll('#overlay .pin-dots i.on').length === 4; }, 'Delete takes the last digit away')
      .tap('Unlock')
      .see('That’s not the PIN.')
      .ok(function () { return KOS.settings.get('kids.on') === true; }, 'still in the Kids profile');
    pin(t, A.KIDS_PIN)
      .tap('Unlock')
      .noOverlay()
      .toast('The Kids profile is off')
      .setting('kids.on', function (v) { return v === false; })
      .until(function () { return !!A.home() && A.home().querySelector('.hh-greet').textContent !== 'Kids profile'; }, 'Home is the grown-up’s again')
      .ok(function () { return A.homeTiles().length === KOS.apps.list().length && KOS.apps.list().length > 3; }, 'every app is back')
      .ok(function () { return !!A.home().querySelector('.widgets'); }, 'the widgets are back')
      .until(function () { return document.querySelectorAll('#silk .sk-favs .sk-btn').length === 4; }, 'the usual favourites are back');
    open(t)
      .ok(function () { return A.same(labels(), TILES); }, 'all twelve tiles again')
      .tap('$#overlay .scrim').noOverlay();
  }, { timeout: 150000 });
})();

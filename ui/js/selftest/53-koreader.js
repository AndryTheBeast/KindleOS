/* KOReader (kernel/koreader.go, kopackage.go, readers.js): its page in the
 * Store, the download from its own releases (the sandbox has a small package
 * of its own), its tile on Home, KindleOS waiting underneath while it is open,
 * and what is offered for one that was there already.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf || !ST.ex) return;
  var MF = ST.mf, X = ST.ex, seek = X.seek, U = KOS.util;
  var T = function (name, fn, o) { ST.test('KOReader', name, fn, o); };
  var OPEN = /^\/api\/koreader\/open$/, GET = /^\/api\/koreader\/install$/;

  function bare(t) {
    // (its folder can't be deleted in one go, only what is in it: a slip in
    // Files must not cost anybody their reader)
    U.each(['koreader.sh', 'git-rev', 'settings.reader.lua', 'reader.lua', 'kindleos-files.txt'], function (f) { MF.remove(t, 'koreader/' + f); });
    t.home();
    return t.step('no KOReader, no tile', function (done) { KOS.readers.tile(false); KOS.readers.check(function (there) { done(there ? 'it is there' : null); }); });
  }
  function page(t) {
    return t.launch('store', { app: 'koreader' }).until(function () { return X.title() === 'KOReader'; }, 'its page in the Store', 15000);
  }
  function fact(k) {
    var td = ST.layer().querySelectorAll('.sto-info td.k');
    for (var i = 0; i < td.length; i++) if (td[i].textContent === k) return ST.norm(td[i].nextSibling.textContent);
    return null;
  }
  function onHome() { return !!KOS.apps.get('koreader'); }
  function hidden(id) { return getComputedStyle(document.getElementById(id)).visibility === 'hidden'; }

  T('From the Store: size and version first, the download with Stop, a tile on Home', function (t) {
    bare(t);
    t.api('GET', '/api/koreader', null, function (d) { return d.there === false && d.open === false || JSON.stringify(d); })
      .api('POST', '/api/koreader/open', {}, function (d, s) { return s === 400 && /isn’t on this Kindle/.test(d.error); })
      .api('POST', '/api/koreader/remove', {}, function (d, s) { return s === 400; })
      .api('GET', '/api/koreader/release', null, function (d) { return d.version === '2026.07.1' && d.size > 4e7 && d.newer === false || JSON.stringify(d); })
      .launch('store')
      .until(function () { return !!ST.layer().querySelector('.st-hero'); }, 'the catalog is in', 15000)
      .tap('Search').type('$input', 'koreader')
      .until(function () { var r = ST.layer().querySelectorAll('.sto-row'); return r.length === 1 && /KOReader/.test(r[0].textContent) && /Get/.test(r[0].textContent); }, 'the Store’s search finds it')
      .tap(/^KOReader/)
      .until(function () { return !!seek('Download · 38.8 MB'); }, 'its size on the button')
      .ok(function () { return /^2026\.07\.1 \(.*1 Aug\)$/.test(fact('Newest version')) && fact('Download') === '38.8 MB' && fact('Licence') === 'AGPL 3.0' && fact('On this Kindle') === null || fact('Newest version'); }, 'version, date, size and licence')
      .see('Features').see('Books you open in KindleOS still open in KindleOS');
    MF.mark(t, 'get', 'POST', GET);
    t.tap('Download · 38.8 MB')
      .see('Download KOReader?').see('Version 2026.07.1, 38.8 MB, from KOReader’s own releases on GitHub').see('outside KindleOS')
      .tap('Cancel').noOverlay();
    MF.noMore(t, 'get', 'POST', GET, 'nothing was downloaded');
    t.tap('Download · 38.8 MB').tap('Download')
      .until(function () { var b = ST.layer().querySelector('.btn.primary'); return b && b.disabled && /^Downloading… \d+%$/.test(ST.norm(b.textContent)); }, 'how far it is')
      .tap('Stop')
      .until(function () { return !!seek('Download · 38.8 MB'); }, 'stopped: offered again', 10000);
    MF.exists(t, 'koreader/koreader.sh', false);
    // a download that can't begin
    t['do']('GitHub is out of reach', function () { MF.fail('POST', GET, 'KOReader’s releases can’t be reached. Is the Wi-Fi on?'); })
      .tap('Download · 38.8 MB').tap('Download')
      .see('Couldn’t get KOReader').see('Is the Wi-Fi on?').tap('OK').noOverlay()
      ['do']('works again', function () { MF.rules = []; });
    MF.markToasts(t);
    t.tap('Download · 38.8 MB').tap('Download')
      .until(function () { return !!seek('Take off Home'); }, 'it is there', 20000);
    MF.toast(t, 'KOReader is on Home');
    t.see('Open').see('Remove from this Kindle')
      .ok(function () { return fact('On this Kindle') === '2026.07.1' || fact('On this Kindle'); }, 'its version')
      .ok(onHome, 'its tile is on Home');
    MF.exists(t, 'koreader/koreader.sh', true);
    t.api('GET', '/api/koreader', null, function (d) { return d.there && d.ours && !d.busy && d.version === '2026.07.1' || JSON.stringify(d); })
      .back()
      .launch('store').tap('Installed')
      .until(function () { return /KOReader\s*Version 2026\.07\.1 · program/i.test(ST.norm(ST.layer().textContent)); }, 'listed under Installed', 15000)
      .tap({ text: 'View', 'in': '.list' })
      .until(function () { return X.title() === 'KOReader'; }, 'View is its page')
      .step('Open, from there', function (done) {
        var post = KOS.post, asked = '';
        // (only its own question is caught: a click also tells the kernel that somebody is here, at most once
        // a minute, and on the Kindle, where a minute had passed, that was the first thing asked: 28 Dec 2026)
        KOS.post = function (p, b, cb) { if (p !== '/api/koreader/open') return post.apply(KOS, arguments); asked = p; KOS.post = post; cb(new Error('Not now')); };
        seek('Open').click();
        setTimeout(function () { KOS.post = post; done(asked === '/api/koreader/open' ? null : 'asked ' + (asked || 'nothing')); }, 400);
      })
      .see('KOReader didn’t open').tap('OK').home();
  });

  T('Its tile opens it: KindleOS waits underneath, and comes back', function (t) {
    var real, ticks, stopTicks;
    MF.write(t, 'koreader/koreader.sh', '#!/bin/sh\n');
    t.step('its tile is on Home', function (done) { KOS.readers.check(function () { KOS.readers.tile(true); done(onHome() ? null : 'no tile'); }); });
    t.home();
    MF.mark(t, 'ko', 'POST', OPEN);
    t.launch('koreader');
    MF.more(t, 'ko', 'POST', OPEN, 'it is asked to open');
    t.until(function () { return KOS.readers.covered; }, 'KindleOS shows its waiting page')
      .ok(function () {
        var c = document.querySelector('.covered-page'), b = c.getBoundingClientRect(), o = document.getElementById('os').getBoundingClientRect();
        if (Math.abs(b.width - o.width) > 1 || Math.abs(b.height - o.height) > 1) return 'it doesn’t cover the screen';
        if (!/KOReader.*choose Exit/.test(ST.norm(c.textContent))) return 'it says: ' + c.textContent;
        return hidden('view') && hidden('silk') && hidden('overlay') && hidden('toast') || 'something under it is still drawn';
      }, 'one still page over everything')
      .api('POST', '/api/koreader/open', {}, function (d, s) { return s === 409; })
      .api('POST', '/api/koreader/install', {}, function (d, s) { return s === 400 && /Close KOReader first/.test(d.error); })
      .step('a tap meant for it does nothing here', function (done) {
        var was = KOS.shell.current, n = 0, home = document.querySelector('#silk [aria-label="Home"]') || document.getElementById('silk').querySelector('button, [role=button], div');
        function hit() { n++; }
        home.addEventListener('click', hit, false);
        home.click();
        home.removeEventListener('click', hit, false);
        done(n || KOS.shell.current !== was ? 'the tap went through' : null);
      })
      // (a new battery percentage left a white patch on the page of the book)
      .ok(function () {
        var stat = document.querySelector('#silk .sk-stat'), was = stat.innerHTML;
        real = KOS.shell.status; ticks = 0;
        KOS.events.emit('system', { battery: real.battery === 37 ? 38 : 37, charging: !real.charging, online: real.online, wifiOn: real.wifiOn });
        stopTicks = KOS.time.everyMinute(function () { ticks++; });
        return stat.innerHTML !== was ? 'the bar was drawn over it' : ticks ? 'a clock was drawn over it' : true;
      }, 'nothing of KindleOS draws over it')
      .until(function () { return !KOS.readers.covered && !document.querySelector('.covered-page') && !hidden('view'); }, 'closed: KindleOS is back', 15000)
      .ok(function () {
        var got = document.querySelector('#silk .sk-pct').textContent, n = ticks;
        stopTicks();
        KOS.events.emit('system', real);
        return got !== (real.battery === 37 ? '38%' : '37%') ? 'the bar still says ' + got : n !== 1 ? 'the clocks were drawn ' + n + ' times' : true;
      }, 'the bar and the clocks catch up, once')
      .until(function () { return !KOS.shell.current; }, 'on Home, where it was opened')
      .api('GET', '/api/koreader', null, function (d) { return d.open === false; })
      // it fails to open, or closes at once
      ['do']('it doesn’t start', function () { MF.fail('POST', OPEN, 'KOReader is open already.'); })
      .launch('koreader')
      .see('KOReader didn’t open').see('KOReader is open already.')
      .ok(function () { return !KOS.readers.covered; }, 'no waiting page')
      .tap('OK').noOverlay()
      ['do']('works again', function () { MF.rules = []; })
      .launch('koreader')
      .until(function () { return KOS.readers.covered; }, 'open')
      ['do']('it closed at once', function () { KOS.events.emit('koreader', { open: false, error: 'KOReader closed again at once.' }); })
      .see('KOReader didn’t open').see('KOReader closed again at once.')
      .tap('OK').noOverlay()
      .step('the pretend one has closed', function (done) {
        (function look() { KOS.get('/api/koreader', function (e, d) { if (d && !d.open) return done(); setTimeout(look, 400); }); })();
      });
  });

  T('Off Home and back; an older one that was there: updated, not removed', function (t) {
    bare(t);
    MF.write(t, 'koreader/koreader.sh', '#!/bin/sh\n');
    MF.write(t, 'koreader/git-rev', 'v2024.11_2024-11-30\n');
    MF.write(t, 'koreader/settings.reader.lua', 'mine');
    page(t)
      .until(function () { return !!seek('Add to Home') && !!seek('Update to 2026.07.1 · 38.8 MB'); }, 'there already: Add, and the update')
      .ok(function () { return fact('On this Kindle') === '2024.11' && !seek('Remove from this Kindle') && !seek('Take off Home'); }, 'KindleOS didn’t put it there, so it doesn’t remove it');
    MF.markToasts(t);
    t.tap('Add to Home');
    MF.toast(t, 'KOReader is on Home');
    t.until(function () { return onHome() && !!seek('Open') && !!seek('Take off Home'); }, 'on Home')
      .tap('Take off Home')
      .until(function () { return !onHome() && !!seek('Add to Home'); }, 'off Home, and still on the Kindle')
      .setting('koreader.home', function (v) { return v === false; })
      .tap('Update to 2026.07.1 · 38.8 MB')
      .see('Update KOReader?').see('Its settings and your places in books stay.')
      .tap('Update')
      .until(function () { return fact('On this Kindle') === '2026.07.1' && !seek('Update to 2026.07.1 · 38.8 MB'); }, 'updated', 20000)
      .api('GET', '/api/fs/read?path=koreader/settings.reader.lua', null, function (d) { return d === 'mine' || d; }, { text: true })
      .tap('Remove from this Kindle')
      .see('Remove KOReader?').see('stay in the koreader folder')
      .tap('Remove')
      .until(function () { return !!seek('Download · 38.8 MB'); }, 'gone: offered again', 10000)
      .ok(function () { return !onHome(); }, 'and off Home');
    MF.exists(t, 'koreader/koreader.sh', false);
    MF.exists(t, 'koreader/settings.reader.lua', true);
    // GitHub not answering
    t['do']('no answer', function () { MF.fail('GET', /^\/api\/koreader\/release/, 'KOReader’s releases can’t be reached. Is the Wi-Fi on?'); });
    page(t).see('KOReader’s releases can’t be reached').see('Try again')
      ['do']('works again', function () { MF.rules = []; })
      .tap('Try again')
      .until(function () { return !!seek('Download · 38.8 MB'); }, 'and now it is offered');
    bare(t);
  });
})();

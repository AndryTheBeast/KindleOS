/* Backgrounds (ui/js/apps/backgrounds.js, kernel/backgrounds.go): the lock
 * screen's Picture style in Settings, the Backgrounds page and its three ways
 * to a new one: a scene KindleOS draws, words (drawn by Gemini or Claude's
 * stand-in), a photo from Wikimedia Commons' stand-in; Gemini making a
 * picture (the stand-in's image model, kernel/selftest_fixtures.go: a sky, a
 * hill and a sun; "nothing to draw" in the words gets words back and no
 * picture), the preview with its three answers, and the picture on the lock
 * screen as the kernel draws it (the lock-pixels tool measures it).
 * Claude's make_background tool is in the Claude suite. */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  var T = function (name, fn, o) { ST.test('Backgrounds', name, fn, o); };
  var KEY = 'selftest-gemini-key';
  var S = { id: '', other: '' };

  // the tiles of Backgrounds (the pictures are named after the ideas that
  // made them), then the six ideas on the make page: one control each
  ST.alike('settings', /^(Ferns, close up|Ferns|The Moon over the sea)(, on your lock screen)?$/, 'a background');
  ST.alike('settings', /^(Mountains in mist|A night sky|A forest in fog|Dunes|A city in the rain|Waves|A map of heights)$/, 'a scene');
  ST.alike('settings', /^(Galaxy|The Moon|Mountains|Lighthouse|Forest|Birds|Old map|Woodcut)( \d+)?$/, 'a photo to look for');
  ST.alike('settings', /^(A quiet lake at dawn|Mountains in mist|A lighthouse in a storm|A city street in the rain)$/, 'an idea for a background');
  ST.alike('gemini', /^(A quiet lake at dawn|Mountains in mist|A lighthouse in a storm|Ferns, close up|A city street in the rain|The Moon over the sea)$/, 'an idea for a background');

  function title() { var tt = ST.layer().querySelector('.bar-t'); return tt ? ST.norm(tt.firstChild ? tt.firstChild.nodeValue || tt.textContent : '') : ''; }
  function sub() { var s = ST.layer().querySelector('.bar-t small'); return s ? ST.norm(s.textContent) : ''; }
  function tiles() { return ST.layer().querySelectorAll('.bg-tile'); }
  function review() { return document.querySelector('#overlay .bg-review'); }
  function loaded(img) { return !!img && img.complete && img.naturalWidth > 0; }

  // no pictures, no drafts, the Tab lock screen, and the stand-in's key
  function fresh(t) {
    return t.step('no backgrounds, the Tab lock screen', function (done) {
      KOS.get('/api/backgrounds?drafts=1', function (err, d) {
        if (err) return done('the list: ' + err.message);
        var l = d.items || [], left = l.length + 1;
        function one() { if (--left === 0) KOS.settings.set({ lockscreen: { enabled: true, style: 'tab', picture: '', pictureClock: false, pictureMode: 'gray' }, textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); }
        U.each(l, function (x) { KOS.api('DELETE', '/api/backgrounds/' + x.id, null, one); });
        one();
      });
    }).api('PUT', '/api/secrets/gemini', { value: KEY }, function (d) { return d && d.set === true; });
  }
  function list(t, check, drafts) {
    return t.api('GET', '/api/backgrounds' + (drafts ? '?drafts=1' : ''), null, function (d) { return check(d.items || [], d); });
  }
  function pixels(t, check) { return t.kernel('lock-pixels', {}, function (r) { return check(r.data || {}); }); }
  function lockPage(t) {
    return t.launch('settings', { section: 'lockscreen' }).until(function () { return title() === 'Lock screen'; }, 'the Lock screen page is open');
  }
  // asks Gemini for the idea on the page and waits for the preview
  function makeOne(t, idea) {
    return t.tap(idea)
      .ok(function () { return ST.layer().querySelector('textarea').value === idea; }, 'the idea is in the box')
      .tap('Make a picture with Gemini')
      .until(function () { return !!review() && loaded(review().querySelector('img')); }, 'the preview shows the picture', 20000)
      .ok(function () { return ST.norm(review().querySelector('.bg-rname').textContent) === idea; }, 'named after the words')
      .ok(function () { return ST.norm(review().querySelector('p').textContent) === 'Gemini made this for your lock screen.'; }, 'it says who made it');
  }

  T('Settings › Lock screen: the Picture style and its rows; Backgrounds starts empty', function (t) {
    fresh(t);
    lockPage(t)
      .ok(function () { return !ST['find']('switch Show the clock') && !/Backgrounds/.test(ST.textIn()); }, 'the picture’s own rows only show with that style')
      .tap('Picture')
      .setting('lockscreen.style', function (v) { return v === 'picture'; })
      .see('Backgrounds').see('Choose the picture, or have one made')
      .see('Show the clock')
      .see('Black and white only')
      .see('No picture is chosen yet: the lock screen keeps the Tab style until one is.');
    pixels(t, function (p) { return p.picture === '' || 'a picture is drawn with none chosen'; });
    t.tap('Backgrounds')
      .until(function () { return title() === 'Backgrounds'; }, 'Backgrounds opens')
      .see('No backgrounds yet')
      .tap('Make one from words')
      .until(function () { return title() === 'Make a background'; }, 'Make a background opens')
      .back()
      .until(function () { return title() === 'Backgrounds'; }, 'back on Backgrounds')
      .back()
      .until(function () { return title() === 'Lock screen'; }, 'back on Lock screen')
      .back()
      .ok(function () {
        var rs = ST.layer().querySelectorAll('.row');
        for (var i = 0; i < rs.length; i++) if (ST.norm(rs[i].querySelector('.r-title').textContent) === 'Lock screen') return ST.norm(rs[i].querySelector('.r-end').textContent) === 'Picture';
        return 'no Lock screen row';
      }, 'the list says Picture');
  });

  T('Gemini makes a background: nothing without words, the preview, Don’t, words but no picture, Keep, Use it', function (t) {
    fresh(t);
    t.launch('gemini')
      .see('Make a background')
      .see('A picture for your lock screen')
      .tap('Make a background')
      .until(function () { return title() === 'Make a background'; }, 'Make a background opens')
      .tap('Make a picture with Gemini')
      .toast('Say what the picture should show')
      .ok(function () { return document.activeElement && document.activeElement.getAttribute('aria-label') === 'What the picture shows' || 'the keyboard doesn’t write into the empty box'; }, 'the box waits for the words');
    makeOne(t, 'Mountains in mist');
    list(t, function (l) { return l.length === 1 && l[0].draft === true && l[0].maker === 'gemini' || JSON.stringify(l); }, true);
    list(t, function (l) { return l.length === 0 || 'a draft is among the kept'; });
    t.tap('Don’t').noOverlay();
    list(t, function (l) { return l.length === 0 || 'the draft was left behind'; }, true);
    // Back on the preview is a no as well (seen 26 Dec 2026: it left the draft behind, and its asker waiting)
    makeOne(t, 'Mountains in mist');
    t.back().noOverlay();
    list(t, function (l) { return l.length === 0 || 'Back left the draft behind'; }, true);
    // words come back instead of a picture
    t.type('What the picture shows', 'nothing to draw')
      .tap('Make a picture with Gemini')
      .see('No picture')
      .see('Gemini sent no picture. It said: I can only describe that one.')
      .tap('OK')
      .noOverlay();
    makeOne(t, 'Ferns, close up').tap('Keep').toast('Kept in Backgrounds', 20000).noOverlay();
    list(t, function (l) { S.other = l[0] && l[0].id; return l.length === 1 && !l[0].draft && l[0].name === 'Ferns, close up' && l[0].kind === 'picture' || JSON.stringify(l); });
    t.setting('lockscreen.style', function (v) { return v === 'tab'; });
    makeOne(t, 'The Moon over the sea').tap('Use it').toast('On your lock screen', 20000).noOverlay();
    list(t, function (l, d) { S.id = d.current; return l.length === 2 && d.current === l[0].id || JSON.stringify(d); });
    t.setting('lockscreen.style', function (v) { return v === 'picture'; })
      .setting('lockscreen.picture', function (v) { return v === S.id; });
    // the lock screen is the picture: a light sky over a dark hill, in the panel's 16 grays, no card
    pixels(t, function (p) {
      if (p.picture !== S.id) return 'the lock screen draws ' + JSON.stringify(p.picture);
      if (!p.only16 || p.grays < 6 || p.grays > 16) return p.grays + ' grays, only the 16: ' + p.only16;
      if (!(p.top > 120 && p.bottom < 40)) return 'top ' + p.top + ', bottom ' + p.bottom;
      return p.cardWhite < 5 || 'something white where the clock card would be (' + p.cardWhite + '%)';
    });
  });

  T('The Picture style: Show the clock, Black and white only, and the preview follows', function (t) {
    var prev = { src: '' };
    lockPage(t)
      .ok(function () { return S.id !== ''; }, 'the picture of the test before is the lock screen')
      .see('Choose the picture, or have one made')
      .until(function () { var i = ST.layer().querySelector('img'); if (loaded(i)) { prev.src = i.src; return true; } return false; }, 'the preview shows', 8000)
      .tap('switch Show the clock')
      .setting('lockscreen.pictureClock', function (v) { return v === true; })
      .until(function () { var i = ST.layer().querySelector('img'); return loaded(i) && i.src !== prev.src; }, 'the preview was drawn again', 8000);
    pixels(t, function (p) { return p.cardWhite > 55 && p.cardDark > 4 && p.only16 || 'the clock card: ' + p.cardWhite + '% white, ' + p.cardDark + '% dark'; });
    t.tap('switch Black and white only')
      .setting('lockscreen.pictureMode', function (v) { return v === 'bw'; });
    pixels(t, function (p) { return p.grays === 2 || p.grays + ' grays in black and white'; });
    t.tap('switch Black and white only')
      .setting('lockscreen.pictureMode', function (v) { return v === 'gray'; })
      .tap('switch Show the clock')
      .setting('lockscreen.pictureClock', function (v) { return v === false; });
    pixels(t, function (p) { return p.grays > 2 && p.cardWhite < 5 || 'back to grays with no card: ' + p.grays + ', ' + p.cardWhite + '%'; });
  });

  T('Backgrounds: three to a row, the lock screen’s mark, one picture’s page, Rename, Use, Delete puts the Tab style back', function (t) {
    lockPage(t)
      .tap('Backgrounds')
      .until(function () { return title() === 'Backgrounds' && tiles().length === 2; }, 'both pictures are listed')
      .ok(function () { return sub() === '2 of 20'; }, 'the count')
      .until(function () { return loaded(tiles()[0].querySelector('img')) && loaded(tiles()[1].querySelector('img')); }, 'the small pictures show', 8000)
      .ok(function () {
        var a = tiles()[0], b = tiles()[1], ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), body = ST.layer().querySelector('.body').getBoundingClientRect();
        if (Math.abs(ra.top - rb.top) > 1) return 'the tiles are not on one row';
        if (Math.abs(ra.width - rb.width) > 1) return 'the tiles differ in width';
        var ia = a.querySelector('img').getBoundingClientRect();
        if (Math.abs(ia.width / ia.height - 1072 / 1448) > 0.02) return 'the picture is ' + ia.width + '×' + ia.height;
        // three fit: the third would end at the body's right edge
        var third = rb.right + (rb.left - ra.right) + rb.width;
        return Math.abs(third - (body.right - (ra.left - body.left))) < 2 || 'a third tile would end at ' + third + ', the page at ' + body.right;
      }, 'the tiles: one row, one size, the screen’s shape, three to a row')
      .ok(function () {
        var a = tiles()[0];
        return /(^| )on( |$)/.test(a.className) && ST.norm(a.querySelector('.bg-by').textContent) === 'Lock screen' &&
          ST.norm(tiles()[1].querySelector('.bg-by').textContent) === 'Gemini' || 'the marks are wrong';
      }, 'the lock screen’s picture is marked, the other says who made it')
      .tap('Ferns, close up')
      .until(function () { return title() === 'Ferns, close up'; }, 'the picture’s page opens')
      .until(function () { return loaded(ST.layer().querySelector('.bg-big')); }, 'the picture shows', 8000)
      .ok(function () { return /^Made by Gemini · /.test(ST.norm(ST.layer().querySelector('.bg-meta').textContent)); }, 'who made it and when')
      .see('Asked for')
      .tap('Rename')
      .type('', 'Ferns')
      .tap('Rename')
      .until(function () { return title() === 'Ferns'; }, 'the new name is the title');
    list(t, function (l) { return l[1].name === 'Ferns' || JSON.stringify(l); });
    t.tap('Use on the lock screen')
      .toast('On your lock screen', 20000)
      .setting('lockscreen.picture', function (v) { return v === S.other; })
      .until(function () { return / · On your lock screen$/.test(ST.norm(ST.layer().querySelector('.bg-meta').textContent)); }, 'the page says so')
      .ok(function () { return !ST['find']('Use on the lock screen'); }, 'nothing to use twice')
      .tap('Delete')
      .see('It is your lock screen now: the lock screen goes back to the Tab style.')
      .tap('Cancel')
      .noOverlay()
      .tap('Delete')
      .tap('Delete')
      .toast('Deleted')
      .until(function () { return title() === 'Backgrounds' && tiles().length === 1; }, 'back on Backgrounds, one picture left')
      .setting('lockscreen.style', function (v) { return v === 'tab'; })
      .setting('lockscreen.picture', function (v) { return v === ''; })
      .ok(function () { return ST.norm(tiles()[0].querySelector('.bg-by').textContent) === 'Gemini'; }, 'no picture is marked');
    pixels(t, function (p) { return p.picture === '' && p.style === 'tab' || JSON.stringify(p); });
  });

  T('With 140% text and large targets: the tiles, the preview’s three buttons and the make page stay inside the screen', function (t) {
    function inside(els, box, what) {
      for (var i = 0; i < els.length; i++) {
        var r = els[i].getBoundingClientRect();
        if (r.width < 1 || r.left < box.left - 1 || r.right > box.right + 1) return what + ' ' + i + ' goes from ' + Math.round(r.left) + ' to ' + Math.round(r.right) + ' (the box: ' + Math.round(box.left) + ' to ' + Math.round(box.right) + ')';
      }
      return true;
    }
    t.step('140% text and large targets', function (done) { KOS.settings.set({ textScale: 1.4, bigTargets: true }, function (e) { done(e ? e.message : null); }); });
    lockPage(t)
      .tap('Picture')
      .tap('Backgrounds')
      .until(function () { return title() === 'Backgrounds' && tiles().length === 1; }, 'Backgrounds opens')
      .ok(function () { return inside(ST.layer().querySelectorAll('.bg-tile, .bg-tile .bg-name, .btn.block'), ST.layer().querySelector('.body').getBoundingClientRect(), 'piece'); }, 'the tiles and the button are inside the page')
      .tap('Make one from words')
      .until(function () { return title() === 'Make a background'; }, 'Make a background opens')
      .ok(function () { return inside(ST.layer().querySelectorAll('.bg-ideas .btn, textarea, .btn.block'), ST.layer().querySelector('.body').getBoundingClientRect(), 'control'); }, 'the ideas and the box are inside the page')
      .type('What the picture shows', 'A pond');
    makeOne(t, 'A quiet lake at dawn')
      .ok(function () {
        var box = review(), bs = box.querySelectorAll('.btn-row .btn'), r = box.getBoundingClientRect();
        if (bs.length !== 3) return bs.length + ' buttons';
        var a = bs[0].getBoundingClientRect(), c = bs[2].getBoundingClientRect();
        if (Math.abs(a.top - c.top) > 1) return 'the buttons are not on one row';
        for (var i = 0; i < 3; i++) if (bs[i].scrollWidth > bs[i].clientWidth + 1) return 'the words of “' + bs[i].textContent + '” are cut';
        if (r.bottom > window.innerHeight || r.top < 0) return 'the dialog goes past the screen (' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ')';
        return inside(bs, r, 'button');
      }, 'Don’t, Keep and Use it: one row, whole words, inside the dialog, the dialog inside the screen')
      .ok(function () {
        // what is too long for the screen ends between two lines, not in one
        var b = review().querySelector('.dialog-body'), rg = document.createRange(), end, rs, i;
        if (!b) return true;
        end = b.getBoundingClientRect().bottom;
        rg.selectNodeContents(b);
        rs = rg.getClientRects();
        for (i = 0; i < rs.length; i++) if (rs[i].width > 2 && rs[i].height < 60 && rs[i].top < end - 1.5 && rs[i].bottom > end + 1.5) return 'a line is cut: ' + Math.round(end - rs[i].top) + ' of its ' + Math.round(rs[i].height) + ' px show';
        return true;
      }, 'no line of it is cut in half')
      // all three from here too (Settings' own way in), at this size
      .tap('Don’t')
      .noOverlay();
    makeOne(t, 'A lighthouse in a storm')
      .tap('Keep')
      .toast('Kept in Backgrounds', 20000)
      .noOverlay();
    makeOne(t, 'Mountains in mist')
      .tap('Use it')
      .toast('On your lock screen', 20000)
      .noOverlay()
      .setting('lockscreen.style', function (v) { return v === 'picture'; })
      .step('the text and targets as they were', function (done) { KOS.settings.set({ textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); });
  });

  T('A key on Google’s free plan, which makes no pictures: it says so in words, OK is there to be tapped, and the page is ready for another try', function (t) {
    fresh(t);
    U.each([{}, { textScale: 1.4, bigTargets: true }], function (look) {
      t.step(look.textScale ? '140% text and large targets' : 'as it comes', function (done) { KOS.settings.set(look, function (e) { done(e ? e.message : null); }); });
      lockPage(t).tap('Picture').tap('Backgrounds').tap('Make one from words')
        .type('What the picture shows', 'A hill on the free plan')
        .tap('Make a picture with Gemini')
        .see('No picture', 15000)
        .ok(function () {
          var b = document.querySelector('#overlay .dialog'), s = ST.norm(b.querySelector('p').textContent), ok = b.querySelector('.btn').getBoundingClientRect();
          if (!/^Google’s free plan makes no pictures: this key’s limit for gemini-3\.1-flash-image is 0\. .*AI Studio\. Claude can draw a background instead/.test(s)) return 'it says: ' + s;
          return ok.top > 0 && ok.bottom < window.innerHeight || 'OK goes to ' + Math.round(ok.bottom) + ' of ' + window.innerHeight;
        }, 'what is wrong and what can be done, with OK in sight')
        .tap('OK').noOverlay()
        .ok(function () { var a = ST.layer().querySelector('textarea'), g = ST.layer().querySelector('.btn.primary.block'); return title() === 'Make a background' && !a.disabled && !g.disabled && a.value === 'A hill on the free plan'; }, 'the words are still there, and it can be tried again');
    });
    t.tap('A quiet lake at dawn').tap('Make a picture with Gemini')
      .until(function () { return !!review() && loaded(review().querySelector('img')); }, 'and with billing on, it works', 20000)
      .tap('Don’t').noOverlay()
      .step('the text and targets as they were', function (done) { KOS.settings.set({ textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); });
  });

  // the kernel says no, and in these words
  function no(words) { return function (d, status, err) { return !!err && words.test(err.message) || "it said " + (err ? err.message : JSON.stringify(d).slice(0, 200)); }; }
  function layout(look) { return function (done) { KOS.settings.set(look, function (e) { done(e ? e.message : null); }); }; }
  // the tiles three to a row, inside the page, each picture there
  function rowsOf3(n) {
    var ts = tiles(), g = ST.layer().querySelector('.bg-grid').getBoundingClientRect(), i, r, first;
    if (ts.length !== n) return ts.length + ' tiles';
    for (i = 0; i < n; i++) {
      if (!loaded(ts[i].firstChild)) return 'no picture in tile ' + (i + 1);
      r = ts[i].getBoundingClientRect();
      if (i % 3 === 0) first = r.top;
      if (Math.abs(r.top - first) > 1 || r.right > g.right + 1) return 'tile ' + (i + 1) + ' isn’t in its row';
    }
    return true;
  }

  T('Draw a scene: every one of the eight, another of its kind, Keep, Use, the same picture again for the same number', function (t) {
    fresh(t);
    U.each([{}, { textScale: 1.4, bigTargets: true }], function (look, n) {
      t.step(n ? '140% text and large targets' : 'as it comes', layout(look));
      lockPage(t).tap('Picture').tap('Backgrounds').until(function () { return title() === 'Backgrounds'; }, 'Backgrounds opens');
      if (!n) t.see('No backgrounds yet');
      t.tap('Draw a scene').until(function () { return title() === 'Draw a scene' && rowsOf3(8); }, 'eight scenes, three to a row', 30000);
      U.each(n ? ['Dunes'] : ['Mountains in mist', 'The Moon over the sea', 'A night sky', 'A forest in fog', 'Dunes', 'A city in the rain', 'Waves', 'A map of heights'], function (name) {
        var was = '';
        t.tap(name).until(function () { return title() === name && loaded(ST.layer().querySelector('.bg-big')); }, name + ', large', 20000)
          .ok(function () { was = ST.layer().querySelector('.bg-big').src; return /seed=1&/.test(was) || was; }, 'as its tile showed it')
          .tap('Another one').until(function () { var i = ST.layer().querySelector('.bg-big'); return i.src !== was && loaded(i); }, 'another one', 20000);
        if (name === 'A night sky') t.see('The Moon is as it is tonight.').tap('Keep').toast('Kept in Backgrounds', 20000);
        if (name === 'Dunes') t.tap('Use on the lock screen').toast('On your lock screen', 20000).setting('lockscreen.style', function (v) { return v === 'picture'; });
        t.back();
      });
      t.back().until(function () { return title() === 'Backgrounds' && rowsOf3(n ? 3 : 2); }, 'they are in Backgrounds', 15000);
    });
    list(t, function (l) { return l.length === 3 && l[0].maker === 'kindleos' && l[0].kind === 'drawing' && l[0].name === 'Dunes' || JSON.stringify(l); });
    pixels(t, function (p) { return p.picture && p.only16 && p.grays > 8 || JSON.stringify(p); });
    t.step('the text and targets as they were', layout({ textScale: 1, bigTargets: false }))
      .step('the same number, the same picture; no scene, no picture', function (done) {
        var got = [], n = 0;
        function one(q) {
          var x = new XMLHttpRequest();
          x.open('GET', KOS.url('/api/backgrounds/scene.png?w=120&' + q), true);
          x.onreadystatechange = function () {
            if (x.readyState !== 4) return;
            got[n] = x.status + ':' + x.responseText.length;
            if (++n < 4) return one(['scene=waves&seed=7', 'scene=waves&seed=7', 'scene=waves&seed=8', 'scene=nothing&seed=1'][n]);
            done(got[0] === got[1] && got[1] !== got[2] && got[3].indexOf('404') === 0 ? null : got.join(' '));
          };
          x.send();
        }
        one('scene=waves&seed=7');
      })
      .api('POST', '/api/backgrounds/scene', { scene: 'nothing', seed: 1 }, no(/There is no such scene/));
  });

  T('Find a photo: nothing without words, an idea, Show more, who took it and its licence, Use it, nothing found, words that are orders to the search', function (t) {
    fresh(t);
    lockPage(t).tap('Picture').tap('Backgrounds').tap('Find a photo').until(function () { return title() === 'Find a photo'; }, 'Find a photo opens')
      .step('Enter in the empty box', function (done) { var q = ST.layer().querySelector('input'), e = document.createEvent('Event'); e.initEvent('keydown', true, true); e.keyCode = 13; q.dispatchEvent(e); done(); })
      .toast('Say what the photo should show')
      .tap('Lighthouse')
      .until(function () { return rowsOf3(12); }, 'the good ones first, each with its picture', 20000)
      .ok(function () { var x = tiles()[0]; return ST.norm(x.children[1].textContent) === 'Lighthouse 1' && ST.norm(x.children[2].textContent) === 'Ana Silva' || ST.norm(x.textContent); }, 'its name and who took it')
      .tap('Show more')
      .until(function () { return tiles().length > 12 && rowsOf3(tiles().length); }, 'then all the others', 20000)
      .ok(function () { var seen = {}, d = ''; U.each(tiles(), function (x) { var n = x.children[1].textContent; if (seen[n]) d = n; seen[n] = 1; }); return !d || d + ' is there twice'; }, 'none twice')
      .tap('Lighthouse 5')
      .until(function () { return !!review() && loaded(review().querySelector('img')); }, 'the photo, first to look at', 20000)
      .ok(function () { var s = ST.norm(review().querySelector('p').textContent); return s === 'Ana Silva · CC BY-SA 4.0 · Wikimedia Commons' || s; }, 'whose it is and its licence')
      .tap('Use it').toast('On your lock screen', 20000).noOverlay();
    list(t, function (l, d) { var x = l[0] || {}; return l.length === 1 && d.current === x.id && x.maker === 'commons' && x.credit === 'Ana Silva · CC BY-SA 4.0 · Wikimedia Commons' && x.name === 'Lighthouse 5' && x.kind === 'picture' || JSON.stringify(d); });
    t.type('What the photo shows', 'zzz').step('Enter', function (done) { var q = ST.layer().querySelector('input'), e = document.createEvent('Event'); e.initEvent('keydown', true, true); e.keyCode = 13; q.dispatchEvent(e); done(); })
      .see('Nothing found', 15000)
      .back().until(function () { return title() === 'Backgrounds' && tiles().length === 1; }, 'Backgrounds').tap('Lighthouse 5, on your lock screen').see('CC BY-SA 4.0').back()
      .api('GET', '/api/backgrounds/photos?q=' + encodeURIComponent('insource:"x" ordinary'), null, function (d) { return d.photos.length > 5 && d.photos[0].name.indexOf(':') < 0 || JSON.stringify(d).slice(0, 200); })
      .api('GET', '/api/backgrounds/photos?q=+', null, no(/should show/))
      .api('GET', '/api/backgrounds/photos?q=' + new Array(202).join('a'), null, no(/too long/))
      .api('POST', '/api/backgrounds/photo', { id: 'https://example.com/x.jpg' }, no(/There is no such photo/))
      .api('POST', '/api/backgrounds/photo', { id: 'File:Gone.jpg' }, no(/no longer on Wikimedia Commons/));
  });

  T('From words: Gemini and Claude draw it, words but no drawing, one that can’t be drawn, nobody set up', function (t) {
    fresh(t);
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); });
    lockPage(t).tap('Picture').tap('Backgrounds').tap('Make one from words')
      .until(function () { return title() === 'Make a background' && !!ST['find']('Draw it with Claude'); }, 'both can be asked')
      .ok(function () { return /Your words go to Google with Gemini; to your computer, and from there to Anthropic with Claude, only when you tap\./.test(ST.textIn()) || ST.textIn(); }, 'it says where the words go')
      .tap('Draw it with Gemini').toast('Say what the picture should show');
    U.each(['Gemini', 'Claude'], function (who) {
      t.type('What the picture shows', 'A hill under the Moon').tap('Draw it with ' + who)
        .until(function () { return !!review() && loaded(review().querySelector('img')); }, 'the drawing, first to look at', 30000)
        .ok(function () { var s = ST.norm(review().querySelector('p').textContent); return s === who + ' drew this for your lock screen.' || s; }, 'who drew it')
        .tap('Keep').toast('Kept in Backgrounds', 20000).noOverlay()
        .type('What the picture shows', 'nothing to draw').tap('Draw it with ' + who).see(who + ' sent no drawing. It said: I can only describe that one.', 30000).tap('OK').noOverlay()
        .type('What the picture shows', 'a broken one').tap('Draw it with ' + who).see(who + '’s drawing came out empty', 30000).tap('OK').noOverlay();
    });
    list(t, function (l) { return l.length === 2 && l[0].maker === 'claude' && l[1].maker === 'gemini' && l[0].kind === 'drawing' && l[1].prompt === 'A hill under the Moon' || JSON.stringify(l); });
    t.api('POST', '/api/backgrounds/draw', { way: 'nobody', prompt: 'x' }, no(/Gemini or Claude/))
      .api('POST', '/api/backgrounds/draw', { way: 'gemini', prompt: ' ' }, no(/should show/))
      .api('DELETE', '/api/secrets/gemini', null, null)
      .api('POST', '/api/claude/unpair', {}, function () { return true; })
      .back().tap('Make one from words').see('Neither is set up yet').see('Connect your computer')
      .tap('Draw a scene instead').until(function () { return title() === 'Draw a scene'; }, 'a scene instead').back()
      .tap('Set up Gemini').until(function () { return title() !== 'Make a background' && title() !== 'Backgrounds'; }, 'the Gemini app');
    t.api('PUT', '/api/secrets/gemini', { value: KEY }, function (d) { return d && d.set === true; });
  });

  T('Kernel: a picture sent in, a drawing, what is refused, and the list is put away', function (t) {
    var svg = '<svg viewBox="0 0 30 40"><rect width="30" height="40" fill="#fff"/><circle cx="15" cy="20" r="10" fill="#000"/></svg>';
    t.api('POST', '/api/backgrounds', { svg: svg, name: 'A dot' }, function (d) { S.id = d.id; return d.kind === 'drawing' && d.maker === 'you' && !d.draft && d.w > 0 || JSON.stringify(d); })
      .api('GET', '/api/backgrounds/models', null, function (d) { return d.models.length === 1 && d.models[0].id === 'gemini-3.1-flash-image' || JSON.stringify(d); })
      .api('GET', '/api/ai/models?provider=gemini', null, function (d) { return JSON.stringify(d).indexOf('image') < 0 || 'the chat lists an image model'; })
      .step('what isn’t a picture is refused, in words', function (done) {
        KOS.api('POST', '/api/backgrounds', { svg: '<p>hello</p>' }, function (err) {
          done(err && /not a PNG, a JPEG or an SVG/.test(err.message) ? null : 'answered ' + (err ? err.message : 'with a picture'));
        });
      })
      .step('a draft can’t be the lock screen', function (done) {
        KOS.api('POST', '/api/backgrounds', { svg: svg, draft: true }, function (err, d) {
          if (err) return done(err.message);
          KOS.api('POST', '/api/backgrounds/use', { id: d.id }, function (e2) { done(e2 ? null : 'a draft became the lock screen'); });
        });
      })
      .step('use the drawing', function (done) { KOS.api('POST', '/api/backgrounds/use', { id: S.id }, function (e) { done(e ? e.message : null); }); });
    pixels(t, function (p) { return p.picture === S.id && p.grays <= 16 && p.only16 && p.top > 250 || JSON.stringify(p); });
    fresh(t);
    list(t, function (l) { return l.length === 0 || l.length + ' left'; }, true);
    t.api('DELETE', '/api/secrets/gemini', null, function () { return true; });
  });
})();

/* Backgrounds (ui/js/apps/backgrounds.js, kernel/backgrounds.go): the lock
 * screen's Picture style in Settings, the Backgrounds page, Gemini making a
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
      .tap('Make it')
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
      .tap('Make one with Gemini')
      .until(function () { return title() === 'Make a background' && sub() === 'Gemini'; }, 'Make a background opens')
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
      .tap('Make it')
      .toast('Say what the picture should show')
      .ok(function () { return document.activeElement && document.activeElement.getAttribute('aria-label') === 'What the picture shows' || 'the keyboard doesn’t write into the empty box'; }, 'the box waits for the words');
    makeOne(t, 'Mountains in mist');
    list(t, function (l) { return l.length === 1 && l[0].draft === true && l[0].maker === 'gemini' || JSON.stringify(l); }, true);
    list(t, function (l) { return l.length === 0 || 'a draft is among the kept'; });
    t.tap('Don’t').noOverlay();
    list(t, function (l) { return l.length === 0 || 'the draft was left behind'; }, true);
    // words come back instead of a picture
    t.type('What the picture shows', 'nothing to draw')
      .tap('Make it')
      .see('No picture')
      .see('Gemini sent no picture. It said: I can only describe that one.')
      .tap('OK')
      .noOverlay();
    makeOne(t, 'Ferns, close up').tap('Keep').toast('Kept in Backgrounds').noOverlay();
    list(t, function (l) { S.other = l[0] && l[0].id; return l.length === 1 && !l[0].draft && l[0].name === 'Ferns, close up' && l[0].kind === 'picture' || JSON.stringify(l); });
    t.setting('lockscreen.style', function (v) { return v === 'tab'; });
    makeOne(t, 'The Moon over the sea').tap('Use it').toast('On your lock screen').noOverlay();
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
      .toast('On your lock screen')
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
      .tap('Make one with Gemini')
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
      .toast('Kept in Backgrounds')
      .noOverlay();
    makeOne(t, 'Mountains in mist')
      .tap('Use it')
      .toast('On your lock screen')
      .noOverlay()
      .setting('lockscreen.style', function (v) { return v === 'picture'; })
      .step('the text and targets as they were', function (done) { KOS.settings.set({ textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); });
  });

  T('A key on Google’s free plan, which makes no pictures: it says so in words, OK is there to be tapped, and the page is ready for another try', function (t) {
    fresh(t);
    U.each([{}, { textScale: 1.4, bigTargets: true }], function (look) {
      t.step(look.textScale ? '140% text and large targets' : 'as it comes', function (done) { KOS.settings.set(look, function (e) { done(e ? e.message : null); }); });
      lockPage(t).tap('Picture').tap('Backgrounds').tap('Make one with Gemini')
        .type('What the picture shows', 'A hill on the free plan')
        .tap('Make it')
        .see('No picture', 15000)
        .ok(function () {
          var b = document.querySelector('#overlay .dialog'), s = ST.norm(b.querySelector('p').textContent), ok = b.querySelector('.btn').getBoundingClientRect();
          if (!/^Google’s free plan makes no pictures: this key’s limit for gemini-3\.1-flash-image is 0\. .*AI Studio\. Claude can draw a background instead/.test(s)) return s;
          return ok.top > 0 && ok.bottom < window.innerHeight || 'OK goes to ' + Math.round(ok.bottom) + ' of ' + window.innerHeight;
        }, 'what is wrong and what can be done, with OK in sight')
        .tap('OK').noOverlay()
        .ok(function () { var a = ST.layer().querySelector('textarea'), g = ST.layer().querySelector('.btn.primary.block'); return title() === 'Make a background' && !a.disabled && !g.disabled && a.value === 'A hill on the free plan'; }, 'the words are still there, and it can be tried again');
    });
    t.tap('A quiet lake at dawn').tap('Make it')
      .until(function () { return !!review() && loaded(review().querySelector('img')); }, 'and with billing on, it works', 20000)
      .tap('Don’t').noOverlay()
      .step('the text and targets as they were', function (done) { KOS.settings.set({ textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); });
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

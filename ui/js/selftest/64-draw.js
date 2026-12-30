/* Drawings from words (kernel/drawing.go, drawparts.go, drawask.go): on the page "Make a
 * background" ("Draw it here"), and in Local AI's chat ("Draw me a fox"). The preview says what is
 * in the picture and what is left out, "Another one", its three answers; a wish that nothing in it
 * can be drawn of; a word that has its like (a spaniel is drawn as a dog) and one that only the
 * computer's AI knows (the stand-in says that a weimaraner is a breed of dog); saved as a file in the owner's folder; at 140 % too; none of it for a child.
 * How the pictures look: kernel/drawing_test.go draws thirty wishes on a sheet, for an eye.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('Drawings', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var S = { src: '', id: '' };
  ST.alike('settings', /^(A quiet lake at dawn|Mountains in mist|A lighthouse in a storm|Ferns, close up|A city street in the rain|The Moon over the sea)$/, 'an idea for a background');

  function title() { var tt = ST.layer().querySelector('.bar-t'); return tt ? ST.norm(tt.firstChild ? tt.firstChild.nodeValue || tt.textContent : '') : ''; }
  function review() { return document.querySelector('#overlay .bg-review'); }
  function pic() { var r = review(), i = r && r.querySelector('img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }
  function says() { var r = review(); return r ? ST.norm(r.querySelector('p').textContent) : ''; }
  function layout(look) { return function (done) { KOS.settings.set(look, function (e) { done(e ? e.message : null); }); }; }
  function fresh(t) {
    return t.step('no backgrounds, the Tab lock screen', function (done) {
      KOS.get('/api/backgrounds?drafts=1', function (err, d) {
        if (err) return done('the list: ' + err.message);
        var l = d.items || [], left = l.length + 1;
        function one() { if (--left === 0) KOS.settings.set({ lockscreen: { enabled: true, style: 'tab', picture: '', pictureClock: false, pictureMode: 'gray' }, textScale: 1, bigTargets: false }, function (e) { done(e ? e.message : null); }); }
        U.each(l, function (x) { KOS.api('DELETE', '/api/backgrounds/' + x.id, null, one); });
        one();
      });
    }).api('DELETE', '/api/secrets/gemini', null, null).api('POST', '/api/claude/unpair', {}, function () { return true; });
  }
  function words(t) {
    return t.launch('settings', { section: 'lockscreen' }).tap('Picture').tap('Backgrounds').tap('Make one from words').until(function () { return title() === 'Make a background' && !!ST['find']('Draw it here'); }, 'the page', 9000);
  }
  function list(t, check, drafts) { return t.api('GET', '/api/backgrounds' + (drafts ? '?drafts=1' : ''), null, function (d) { return check(d.items || []); }); }
  // how much of the picture is dark and how much light: a drawing, not a gray sheet
  function drawn() {
    var i = pic(), c = document.createElement('canvas'), x, d, n = 0, k = 0, q;
    if (!i) return false;
    c.width = 60; c.height = 80;
    x = c.getContext('2d');
    x.drawImage(i, 0, 0, 60, 80);
    d = x.getImageData(0, 0, 60, 80).data;
    for (q = 0; q < d.length; q += 4) { if (d[q] < 70) n++; if (d[q] > 185) k++; }
    return n > 60 && k > 60 || 'dark: ' + n + ', light: ' + k + ' of 4800';
  }

  T('Draw it here: what is in it stands over the picture; another one; kept, renamed by its words, in your folder as a file, on the lock screen', function (t) {
    fresh(t);
    U.each([{}, { textScale: 1.4, bigTargets: true }], function (look, n) {
      t.step(n ? '140% text and large targets' : 'as it comes', layout(look));
      words(t).tap('Draw it here').toast('Say what the picture should show');
      if (!n) t.see('Neither is set up yet').see('Connect your computer').see('Set up Gemini');
      t.type('What the picture shows', 'Please draw a cat on a hill with a full moon').tap('Draw it here')
        .until(function () { return !!pic(); }, 'the drawing, first to look at', 30000)
        .ok(function () { return says() === 'A cat, hills and the full Moon, at night.' || says(); }, 'what is in it')
        .ok(function () { return ST.norm(review().querySelector('.bg-rname').textContent) === 'Cat on a hill with a full moon' || review().querySelector('.bg-rname').textContent; }, 'its name: the words without “please draw”')
        .ok(drawn, 'dark and light in it')
        .ok(function () { var r = review().getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight || Math.round(r.top) + ' to ' + Math.round(r.bottom); }, 'all of the dialog is on the screen')
        ['do']('remember it', function () { S.src = pic().src; })
        .tap('Another one').until(function () { return !!pic() && pic().src !== S.src; }, 'another one of the same words', 30000)
        .ok(function () { return says() === 'A cat, hills and the full Moon, at night.' || says(); }, 'with the same in it');
      list(t, function (l) { return l.length === n + 1 || l.length + ' in the list, the first one stays'; }, true);
      if (n) t.tap('Don’t').noOverlay();
      else t.tap('Keep').toast('Kept in Backgrounds', 20000).noOverlay();
    });
    t.step('as it comes', layout({ textScale: 1, bigTargets: false }));
    list(t, function (l) { return l.length === 1 && l[0].maker === 'kindleos' && l[0].kind === 'drawing' && l[0].prompt === 'Please draw a cat on a hill with a full moon' || JSON.stringify(l); }, true);
    t.back().tap('Cat on a hill with a full moon').see('Drawn by KindleOS').tap('Save it to your folder').toast('It is in Pictures, in your folder')
      .api('GET', '/api/fs/list?path=' + encodeURIComponent('kindleos/user/Pictures'), null, function (d) { return JSON.stringify(d).indexOf('Cat on a hill with a full moon.png') > 0 || JSON.stringify(d).slice(0, 300); })
      .tap('Save it to your folder').wait(700)
      .api('GET', '/api/fs/list?path=' + encodeURIComponent('kindleos/user/Pictures'), null, function (d) { return JSON.stringify(d).indexOf('Cat on a hill with a full moon (2)') < 0 || 'the same file twice'; })
      .tap('Use on the lock screen').toast('On your lock screen', 20000)
      .kernel('lock-pixels', {}, function (r) { var p = r.data || {}; return p.picture && p.only16 && p.grays > 8 || JSON.stringify(p); });
    MF.remove(t, 'kindleos/user/Pictures/Cat on a hill with a full moon.png');
    t.home();
  });

  T('What it can’t draw it says: a word left out, nothing it knows, too long; a word that Local AI knows', function (t) {
    fresh(t);
    words(t).type('What the picture shows', 'A dragon over a castle').tap('Draw it here')
      .until(function () { return !!pic(); }, 'the castle', 30000)
      .ok(function () { return says() === 'A castle and hills. It has no shape for “dragon”, so that is left out.' || says(); }, 'and no dragon').tap('Don’t').noOverlay()
      .type('What the picture shows', 'Albert Einstein').tap('Draw it here').see('No picture', 20000)
      .see('KindleOS can’t draw “albert” and “einstein”.').tap('OK').noOverlay()
      .api('POST', '/api/backgrounds/draw', { way: 'here', prompt: ' ' }, function (d, st, err) { return st === 400 && /should show/.test(err) || st + ' ' + err; })
      .api('POST', '/api/backgrounds/draw', { way: 'here', prompt: new Array(1002).join('a') }, function (d, st, err) { return st === 400 && /too long/.test(err) || st + ' ' + err; })
      .api('POST', '/api/backgrounds/export', { id: 'nothere1' }, function (d, st, err) { return st === 400 && /no longer on the Kindle/.test(err) || st + ' ' + err; });
    list(t, function (l) { return l.length === 0 || JSON.stringify(l); }, true);
    // the same number, the same picture
    t.step('the same number draws the same', function (done) {
      var sizes = [];
      (function next(n) {
        if (n === 3) return done(sizes[0] === sizes[1] && sizes[1] !== sizes[2] ? null : sizes.join(' '));
        KOS.api('POST', '/api/backgrounds/draw', { way: 'here', prompt: 'a boat', seed: [5, 5, 6][n] }, function (e, d) {
          if (e) return done(e.message);
          var x = new XMLHttpRequest();
          x.open('GET', KOS.url('/api/backgrounds/' + d.id + '.png'), true);
          x.onreadystatechange = function () { if (x.readyState === 4) { sizes.push(x.responseText.length); KOS.api('DELETE', '/api/backgrounds/' + d.id, null, function () { next(n + 1); }); } };
          x.send();
        });
      })(0);
    });
    // with the computer's AI: a weimaraner is a dog, and it is said; a zeppelin has no shape either way
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); })
      .kernel('pc-ai', { how: 'on', fresh: true }, function (r) { return r.state === 'pass' || r.detail; })
      .home();
    words(t).see('A word that it doesn’t know goes to Local AI, on your own computer.')
      .type('What the picture shows', 'Two weimaraners under a zeppelin').tap('Draw it here')
      .until(function () { return !!pic(); }, 'two dogs', 40000)
      .ok(function () { return says() === 'Two dogs and hills. “weimaraners” is drawn as dog. It has no shape for “zeppelin”, so that is left out.' || says(); }, 'what was taken for what').tap('Don’t').noOverlay().home();
  });

  function last() { var l = document.querySelectorAll('#view .chat .msg.ai'); return l[l.length - 1] || null; }
  function text() { var m = last(); return m ? ST.norm(ST.textIn(m)).replace(/\s+/g, ' ') : ''; }
  function busy() { var b = document.querySelector('#view .composer .c-send button'); return !!b && b.getAttribute('aria-label') === 'Stop'; }
  function settled(t, re) { return t.until(function () { return !busy() && re.test(text()) || text().slice(0, 300); }, 'the answer ' + re, 20000); }
  function say(t, s) { return t.type('Ask your computer…', s).tap('Send'); }

  T('In Local AI’s chat: “Draw me a fox” shows the drawing, and Use it, Keep and Don’t; another one; what it can’t; the picture stands in the chat', function (t) {
    fresh(t);
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); })
      .kernel('pc-ai', { how: 'on', fresh: true }, function (r) { return r.state === 'pass' || r.detail; })
      .launch('computer').tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat');
    settled(say(t, 'Can you draw?'), /Yes, a picture for your lock screen\. Say what it should show/);
    say(t, 'Draw me a fox in a forest in winter').until(function () { return !!pic(); }, 'the drawing', 30000)
      .ok(function () { return says() === 'A fox, a forest and snow.' || says(); }, 'what is in it').ok(drawn, 'dark and light in it').tap('Don’t').noOverlay();
    settled(t, /I drew it, and you didn’t keep it\. Say “another one”, or say it in other words\./).ok(function () { return /This Kindle/.test(text()) || text(); }, 'the Kindle says it, no model');
    say(t, 'Another one').until(function () { return !!pic() && says() === 'A fox, a forest and snow.'; }, 'the same words again', 30000).tap('Use it');
    settled(t, /I drew it, and it is your lock screen now\./)
      .until(function () { var i = last().querySelector('.aic-pic'); return !!i && i.naturalWidth === 400 && i.offsetWidth > 100; }, 'the picture stands in the chat')
      .setting('lockscreen.style', function (v) { return v === 'picture'; });
    list(t, function (l) { S.id = l[0] && l[0].id; return l.length === 1 && l[0].prompt === 'Draw me a fox in a forest in winter' || JSON.stringify(l); }, true);
    settled(say(t, 'Draw me a zeppelin'), /I can’t draw “zeppelin”\. I know animals/);
    say(t, 'Make a picture of two swans on a lake').until(function () { return !!pic(); }, 'two swans', 30000).tap('Keep');
    settled(t, /I drew it, and it is in your Backgrounds\./).home();
    // deleted since: no broken picture in the chat
    t.step('one of them is deleted', function (done) { KOS.api('DELETE', '/api/backgrounds/' + S.id, null, function (e) { done(e ? e.message : null); }); })
      .launch('computer').tap('Can you draw?').until(function () { return document.querySelectorAll('#view .aic-pic').length === 2; }, 'the chat', 9000)
      ['do']('load it anew (the browser still has it)', function () { var i = document.querySelector('#view .aic-pic'); i.src = i.src + '&again=1'; })
      .until(function () { var l = document.querySelectorAll('#view .aic-pic'); return l.length === 1 && l[0].naturalWidth === 400 || l.length + ' pictures'; }, 'one picture left', 9000).home();
  });

  T('In the Kids profile nothing is drawn from words', function (t) {
    fresh(t);
    t.api('POST', '/api/claude/pair', { address: ST.fixtures, code: '246810' }, function (d) { return d && d.ok === true || JSON.stringify(d); })
      .kernel('pc-ai', { how: 'on', fresh: true }, function (r) { return r.state === 'pass' || r.detail; })
      .step('a PIN is set', function (done) { KOS.get('/api/kids', function (e, d) { if (d && d.hasPin) return done(); KOS.post('/api/kids/pin', { pin: ST.sa.KIDS_PIN }, function (er) { done(er ? er.message : null); }); }); })
      .api('POST', '/api/kids/start', { apps: ['clock', 'computer'] }, function (d, st) { return st === 200 && d.on ? true : 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['clock', 'computer'] } }); })
      .api('POST', '/api/backgrounds/draw', { way: 'here', prompt: 'a cat' }, function (d, st) { return st === 403 || st; })
      .launch('computer').tap('New chat').until(function () { return !!document.querySelector('#view .composer textarea'); }, 'a new chat');
    settled(say(t, 'Draw me a cat'), /You asked: “Draw me a cat”/).ok(function () { return !review(); }, 'talk, and no picture');
    ST.sa.adult(t);
    t.home();
  });
})();

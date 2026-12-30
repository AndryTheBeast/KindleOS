/* Sketch: the gallery (empty, with drawings and thumbnails), drawing with
 * the mouse, the pen, marker and eraser in every size and ink, undo and
 * redo, paper, rename, export as SVG, clear, delete, and sketch pages of a
 * note. What the suite draws is deleted again and Sketch's settings put back.
 * Uses ST.mf (40-library.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var MF = ST.mf, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Sketch', name, fn, o); };
  var kept = {};
  var NOTE = 'selftest-sketch-note';

  ST.alike('sketch', /^(?!(Back|New sketch|Options|Open the note|Rename|Export as SVG|Delete|Undo|Redo|More|Pen|Marker|Eraser|Size #|Black ink|Gray ink|White ink|Paper|Clear page|Refresh the screen|Delete sketch|Cancel|Save|Export|Clear|OK|Previous page|Next page|field .*|hold .*|\(no label.*)$)/, 'a sketch');

  // the screen flashes counted (Refresh the screen, Clear)
  var flashes = 0;
  var flash = KOS.screen.flash;
  KOS.screen.flash = function () { flashes++; return flash.apply(this, arguments); };

  function canvases() { return ST.layer().querySelectorAll('.sk-wrap canvas'); }
  function ink() { var c = canvases(); return c[1]; }
  function paper() { return canvases()[0]; }
  function px(cv, x, y) {
    var r = KOS.ui.canvasRatio();
    return KOS.ui.imageData(cv.getContext('2d'), Math.round(x * r), Math.round(y * r), 1, 1).data;
  }
  // a stroke through these points (canvas coordinates), with the mouse
  function draw(t, pts, what) {
    return t.step(what || 'draw', function (done) {
      var cv = ink();
      if (!cv) return done('no canvas');
      // (a mouse is on whole pixels, and the canvas may begin between two: the
      // nearer one, or the line stands a pixel off where it is looked for)
      var r = cv.getBoundingClientRect();
      r = { left: Math.ceil(r.left - 0.5), top: Math.ceil(r.top - 0.5) };
      ST.mouse(cv, 'mousedown', r.left + pts[0][0], r.top + pts[0][1]);
      for (var i = 1; i < pts.length; i++) ST.mouse(cv, 'mousemove', r.left + pts[i][0], r.top + pts[i][1]);
      ST.mouse(cv, 'mouseup', r.left + pts[pts.length - 1][0], r.top + pts[pts.length - 1][1]);
      setTimeout(function () { done(); }, 150);
    });
  }
  function line(y, x0, x1) { var p = []; for (var x = x0; x <= x1; x += 20) p.push([x, y]); return p; }
  function inkAt(x, y) { return px(ink(), x, y)[3]; }
  function items(fn) { return function (v) { return fn(v || []); }; }
  function byTitle(list, title) { for (var i = 0; i < list.length; i++) if (list[i].title === title) return list[i]; return null; }
  function onBtn(label) { var b = ST.layer().querySelector('[aria-label="' + label + '"]'); return b && /(^| )(on|sk-on)( |$)/.test(b.className); }
  function subtitle() { return MF.title(); }
  function sheetText() { var s = document.querySelector('#overlay .sheet'); return s ? ST.norm(s.textContent) : ''; }
  // the ⋯ of a sketch's row in the gallery
  function tapOptions(t, title) {
    return t.step('tap ⋯ of ' + title, function (done) {
      var end = Date.now() + 6000;
      (function poll() {
        var rs = ST.layer().querySelectorAll('.list .row');
        for (var i = 0; i < rs.length; i++) {
          var tt = rs[i].querySelector('.r-title');
          if (tt && tt.textContent === title) { rs[i].querySelector('button[aria-label="Options"]').click(); return setTimeout(function () { done(); }, 200); }
        }
        if (Date.now() > end) return done('no row ' + title);
        setTimeout(poll, 120);
      })();
    });
  }
  // each test starts with no sketches and the first tools
  function fresh(t) {
    MF.kvPut(t, 'sketch', 'items', []);
    return MF.kvPut(t, 'sketch', 'prefs', { tool: 'p', size: 0, color: 0, paper: 'blank' });
  }
  function rename(t, name) {
    return t.type('$input', name).tap('Save').noOverlay();
  }

  T('Keep the sketches there are, to put them back at the end', function (t) {
    MF.kvSave(t, 'sketch', 'items', kept);
    MF.kvSave(t, 'sketch', 'prefs', kept);
  });

  T('A first sketch: drawn with the pen, kept with a thumbnail', function (t) {
    var id = null;
    fresh(t)
      .launch('sketch')
      .until(function () { return MF.title() === 'Sketch'; }, 'no drawings yet')
      .see('No sketches yet').see('Sketches are saved here and can be exported as SVG files.')
      .tap({ text: 'New sketch', 'in': '#view .empty' })
      .until(function () { return new RegExp('^Sketch ' + KOS.time.dateShort().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' Blank paper$').test(subtitle()); }, 'a new sketch, named by the date, on blank paper')
      .ok(function () { return onBtn('Pen') && onBtn('Size 1') && onBtn('Black ink'); }, 'the pen, the thinnest size and black ink');
    draw(t, line(200, 40, 240), 'a line with the pen');
    t.ok(function () { var p = px(ink(), 140, 200); return p[3] > 200 && p[0] < 40; }, 'black ink on the line')
      .ok(function () { return inkAt(140, 230) === 0; }, 'nothing beside it');
    draw(t, [[300, 300]], 'a tap');
    t.ok(function () { return inkAt(300, 300) > 0; }, 'a tap leaves a dot')
      .back()
      .until(function () { return MF.title() === 'Sketch 1 drawing'; }, 'the gallery counts it')
      .kv('sketch', 'items', items(function (v) {
        var s = v[0];
        if (!s || v.length !== 1) return JSON.stringify(v).slice(0, 200);
        id = s.id;
        return s.strokes.length === 2 && s.strokes[0].t === 'p' && s.strokes[0].c === 0 && s.strokes[0].s === 0 && s.strokes[0].p.length >= 20 && s.strokes[1].p.join() === '300,300' && s.w > 0 && s.h > 0 && s.paper === 'blank' ? true : JSON.stringify(s).slice(0, 200);
      }))
      .until(function () { return /^Today \d+:\d+ · 2 strokes$/.test(MF.rowSub(MF.titles()[0])); }, 'the row: when, and 2 strokes')
      .step('the thumbnail is kept', function (done) {
        KOS.get('/api/kv/sketch/thumb-' + id, function (err, v) { done(typeof v === 'string' && v.indexOf('data:image/png;base64,') === 0 ? null : 'no thumbnail'); });
      })
      .ok(function () { var i = ST.layer().querySelector('img.sk-thumb'); return i && i.src.indexOf('data:image/png') === 0; }, 'the gallery shows it')
      // a new sketch left empty is never kept
      .tap('New sketch')
      .until(function () { return /Blank paper$/.test(subtitle()); }, 'a second sketch')
      .back()
      .kv('sketch', 'items', items(function (v) { return v.length === 1; }))
      .until(function () { return MF.title() === 'Sketch 1 drawing'; }, 'still one drawing')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Home');
  });

  // Sketch's own styles stay in Sketch. Its pen-size dots were ".sk-dot", the
  // class of the bar's notification dot: once Sketch had been opened, the
  // bar's dot was painted over its whole box, a tall oval (the user saw it
  // on the Kindle, 2026-12-22; its inner circle still measured round).
  T('Sketch’s styles leave the bottom bar alone: the notification dot’s box is not painted', function (t) {
    t.launch('sketch')
      .ok(function () {
        var n = document.querySelector('#silk .sk-dot');
        if (!n) return 'no dot in the bar';
        var c = window.getComputedStyle(n), bg = c.backgroundColor;
        if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)) return 'the dot’s box is painted ' + bg;
        var rules = window.getMatchedCSSRules ? window.getMatchedCSSRules(n, '') : null, bad = [];
        for (var i = 0; rules && i < rules.length; i++) if (!/^(\*|#silk )/.test(rules[i].selectorText)) bad.push(rules[i].selectorText);
        return !bad.length || 'styles from elsewhere reach the bar’s dot: ' + bad.join(', ');
      }, 'only the bar’s own styles reach its dot')
      .home();
  });

  // the Kindle draws with a finger: touch events
  function touch(el, type, pts) {
    var r = el.getBoundingClientRect(), list = [];
    for (var i = 0; i < pts.length; i++) list.push(new Touch({ identifier: i + 1, target: el, clientX: r.left + pts[i][0], clientY: r.top + pts[i][1] }));
    var e = new TouchEvent(type, { touches: type === 'touchend' ? [] : list, changedTouches: list, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
  }
  T('Drawing with a finger; the mouse a touch sends after it, and two fingers, draw nothing', function (t) {
    // the Kindle's WebKit has no touch events at all (a finger arrives as the
    // mouse; that path has its own test): nothing to send here
    if (typeof Touch === 'undefined' || typeof TouchEvent === 'undefined') return t.skip('this browser has no touch events (the Kindle sends a finger as the mouse)');
    fresh(t)
      .launch('sketch')
      .tap('New sketch')
      .step('a stroke with a finger', function (done) {
        var cv = ink(), pts = line(260, 40, 240);
        try {
          touch(cv, 'touchstart', [pts[0]]);
          for (var i = 1; i < pts.length; i++) touch(cv, 'touchmove', [pts[i]]);
          touch(cv, 'touchend', [pts[pts.length - 1]]);
        } catch (e) { return done('touch events: ' + e.message); }
        // the browser follows a touch with mouse events: they must not draw
        var r = cv.getBoundingClientRect();
        ST.mouse(cv, 'mousedown', r.left + 300, r.top + 300);
        ST.mouse(cv, 'mouseup', r.left + 300, r.top + 300);
        setTimeout(function () { done(); }, 100);
      })
      .ok(function () { return inkAt(140, 260) > 0; }, 'the finger drew')
      .ok(function () { return inkAt(300, 300) === 0; }, 'no second dot from the mouse a touch sends')
      .step('two fingers', function (done) {
        var cv = ink();
        touch(cv, 'touchstart', [[60, 120], [200, 120]]);
        touch(cv, 'touchmove', [[80, 120], [220, 120]]);
        touch(cv, 'touchend', [[80, 120], [220, 120]]);
        setTimeout(function () { done(); }, 100);
      })
      .ok(function () { return inkAt(60, 120) === 0; }, 'two fingers draw nothing')
      .back()
      .kv('sketch', 'items', items(function (v) { return v[0] && v[0].strokes.length === 1 && v[0].strokes[0].p.length >= 20 ? true : JSON.stringify(v).slice(0, 160); }));
  });

  T('Marker, eraser, every size and ink, undo and redo; the tools are remembered', function (t) {
    fresh(t)
      .launch('sketch')
      .tap('New sketch')
      // every size dot and ink circle in the middle of its box (they sat
      // 6.5 px low: the owner saw it on the Kindle); the pictograms' boxes
      // too (their ink is the pixel audit's to measure on the Kindle)
      .until(function () {
        var bs = document.querySelectorAll('.sk-tools button'), bad = [];
        if (bs.length !== 10) return bs.length + ' tools';
        for (var i = 0; i < bs.length; i++) {
          var c = bs[i].firstChild, r = bs[i].getBoundingClientRect(), q = c.getBoundingClientRect();
          if (/svg/i.test(c.tagName)) { var cs = window.getComputedStyle(c); q = { left: r.left + (r.width - parseFloat(cs.width)) / 2, right: r.left + (r.width + parseFloat(cs.width)) / 2, top: q.top, bottom: q.bottom, skipY: true }; }
          var dx = (q.left - r.left) - (r.right - q.right), dy = q.skipY ? 0 : (q.top - r.top) - (r.bottom - q.bottom);
          if (Math.abs(dx) > 1.01 || Math.abs(dy) > 1.01) bad.push(bs[i].getAttribute('aria-label') + ' is off by ' + dx.toFixed(1) + ' across and ' + dy.toFixed(1) + ' down');
        }
        return !bad.length || bad.join('; ');
      }, 'every size dot and ink circle is in the middle of its box')
      .tap('Marker')
      .ok(function () { return onBtn('Marker') && !onBtn('Pen'); }, 'the marker is on')
      .tap('Size 3')
      .tap('Gray ink')
      .kv('sketch', 'prefs', function (v) { return v && v.tool === 'm' && v.size === 2 && v.color === 1; });
    draw(t, line(150, 40, 240), 'a thick gray marker line');
    t.ok(function () { var p = px(ink(), 140, 160); return p[3] > 200 && p[0] > 90 && p[0] < 150; }, 'gray, 26 px wide (10 px off the line)')
      .tap('Size 2')
      .tap('White ink')
      .tap('Pen');
    draw(t, line(250, 40, 240), 'a white pen line');
    t.ok(function () { var p = px(ink(), 140, 250); return p[3] > 200 && p[0] > 240; }, 'white ink')
      .ok(function () { return inkAt(140, 251) > 0 && inkAt(140, 256) === 0; }, 'the middle size: 4 px')
      .tap('Size 1')
      .tap('Black ink');
    draw(t, line(350, 40, 240), 'a black pen line');
    t.tap('Eraser')
      .ok(function () { return onBtn('Eraser') && !onBtn('Pen'); }, 'the eraser is on')
      .tap('Size 2')
      .kv('sketch', 'prefs', function (v) { return v && v.tool === 'e' && v.size === 1 && v.color === 0; });
    draw(t, line(350, 100, 180), 'rub out the middle of the black line');
    t.ok(function () { return inkAt(140, 350) === 0 && inkAt(50, 350) > 0; }, 'rubbed out where the eraser went, only there')
      // an ink puts the pen back in the hand
      .tap('Gray ink')
      .ok(function () { return onBtn('Pen') && !onBtn('Eraser'); }, 'choosing an ink takes the pen')
      .tap('Black ink')
      // undo the eraser, then the black line; redo them
      .tap('Undo')
      .ok(function () { return inkAt(140, 350) > 0; }, 'Undo: the line is whole again')
      .tap('Undo')
      .ok(function () { return inkAt(140, 350) === 0 && inkAt(50, 350) === 0; }, 'Undo: the line is gone')
      .tap('Redo')
      .ok(function () { return inkAt(140, 350) > 0; }, 'Redo: the line is back')
      .tap('Redo')
      .ok(function () { return inkAt(140, 350) === 0; }, 'Redo: rubbed out again');
    // gray when there is nothing left to redo or undo
    function off(l) { return ST['find'](l).disabled; }
    t.ok(function () { return off('Redo') && !off('Undo'); }, 'nothing left to redo: gray')
      .tap('Undo').tap('Undo').tap('Undo').tap('Undo')
      .ok(function () { return off('Undo') && !off('Redo'); }, 'nothing left to undo: gray');
    t.ok(function () { return inkAt(140, 150) === 0 && inkAt(140, 250) === 0; }, 'everything undone');
    // a new stroke after undo drops the redo list
    t.tap('Redo').tap('Redo');
    draw(t, line(420, 40, 120), 'a new stroke');
    t.ok(function () { return off('Redo') && !off('Undo'); }, 'the undone lines are gone for good')
      .back()
      .kv('sketch', 'items', items(function (v) {
        var s = v[0];
        if (!s) return 'not saved';
        var k = [];
        U.each(s.strokes, function (x) { k.push(x.t + x.c + x.s); });
        return k.join() === 'm12,p21,p01' ? true : k.join();
      }))
      // the tools are remembered for the next sketch
      .tap('New sketch')
      .ok(function () { return onBtn('Pen') && onBtn('Size 2') && onBtn('Black ink'); }, 'the last tools');
  });

  function pickPaper(t, name) {
    return t.tap('Paper')
      .see('Paper')
      .tap(name)
      .until(function () { var s = subtitle() || ''; return s.slice(-(name.length + 6)) === name + ' paper'; }, name.toLowerCase() + ' paper');
  }
  function dark(x, y, under) { var p = px(paper(), x, y); return p[0] < (under || 200); }
  function white(x, y) { return px(paper(), x, y)[0] === 255; }

  T('Paper: blank, grid, lined from the menu; kept for the sketch and for new ones', function (t) {
    fresh(t)
      .launch('sketch')
      .tap('New sketch');
    draw(t, line(330, 40, 100));
    t.ok(function () { return white(40, 100); }, 'blank paper is white')
      .tap('Paper')
      .ok(function () {
        var got = [];
        U.each(ST.layer().querySelectorAll('.menu-item'), function (b) { got.push((b.querySelector('svg') ? '✓' : '') + ST.norm(b.textContent)); });
        return got.join('|') === '✓Blank|Lined|Grid|Dot grid|Checklist|Cornell notes|Week planner|Music staff' || got.join('|');
      }, 'eight papers, the current one ticked')
      .tap('$.scrim').noOverlay();
    pickPaper(t, 'Grid')
      .ok(function () { return dark(40, 100, 240) && white(60, 100); }, 'a grid line every 40 px')
      .kv('sketch', 'prefs', function (v) { return v && v.paper === 'grid'; });
    pickPaper(t, 'Lined')
      .ok(function () { return dark(100, 96) && white(100, 120); }, 'a line every 48 px');
    pickPaper(t, 'Blank');
    pickPaper(t, 'Grid')
      .back()
      .kv('sketch', 'items', items(function (v) { return v[0] && v[0].paper === 'grid'; }))
      .tap(/^Sketch /)
      .until(function () { return /Grid paper$/.test(subtitle()); }, 'the sketch opens on its grid')
      .ok(function () { return dark(40, 100, 240); }, 'drawn as a grid')
      .ok(function () { return inkAt(60, 330) > 0; }, 'with its stroke')
      .back()
      .tap('New sketch')
      .until(function () { return /Grid paper$/.test(subtitle()); }, 'new sketches start on the last paper');
  });

  T('Templates: dot grid, checklist, Cornell notes, week planner, music staff; the eraser leaves them', function (t) {
    var W = 0;
    fresh(t)
      .launch('sketch')
      .tap('New sketch')
      ['do']('measure the page', function () { W = paper().getBoundingClientRect().width; });
    pickPaper(t, 'Dot grid')
      .ok(function () { return dark(40, 40) && white(60, 40) && white(40, 60); }, 'a dot every 40 px');
    pickPaper(t, 'Checklist')
      .ok(function () { return dark(18, 76) && white(28, 76) && dark(100, 96) && white(40, 96); }, 'a box to tick before each line');
    pickPaper(t, 'Cornell notes')
      .ok(function () { var cue = Math.round(W * 0.3); return dark(300, 72) && dark(cue, 200) && white(cue + 6, 100) && white(Math.round(cue / 2), 300); }, 'the topic band, the cue column')
      .ok(function () {
        var o = KOS.sketchPaper.shapes('cornell', 500, 600), t2 = [];
        U.each(o.t, function (x) { t2.push(x[2]); });
        return t2.join() === 'Topic,Cues,Notes,Summary';
      }, 'its four parts are named');
    pickPaper(t, 'Week planner')
      .ok(function () { return dark(300, 44) && dark(Math.round(W / 2), 200); }, 'a box for each day')
      .ok(function () {
        var o = KOS.sketchPaper.shapes('week', 500, 600, { week: '2026-12-14' }), t2 = [];
        U.each(o.t, function (x) { t2.push(x[2]); });
        return t2.join() === 'Week of 14 December 2026,Monday 14,Tuesday 15,Wednesday 16,Thursday 17,Friday 18,Saturday 19,Sunday 20,Notes' || t2.join();
      }, 'the days of its week, dated');
    pickPaper(t, 'Music staff')
      .ok(function () { return dark(100, 56) && white(100, 61) && dark(100, 66) && dark(100, 96) && white(10, 56); }, 'five lines a staff, inside the margins');
    // the eraser takes strokes, never the paper
    draw(t, line(56, 40, 200), 'a pen stroke along a staff line');
    t.tap('Eraser');
    draw(t, line(56, 40, 200), 'erase it');
    t.ok(function () { return inkAt(100, 56) === 0 && dark(100, 56); }, 'the stroke is gone, the staff line stays')
      .back()
      .kv('sketch', 'items', items(function (v) { var it = v[0]; return it && it.paper === 'music' && it.week === KOS.sketchPaper.weekOf(KOS.time.now()); }))
      .ok(function () {
        var d = KOS.sketchPaper.svg({ paper: 'check' }, 200, 200);
        return /<line x1="52" y1="96" x2="200" y2="96" stroke="#aaaaaa" stroke-width="1"\/>/.test(d) && /<rect x="18" y="66" width="20" height="20" fill="none" stroke="#777777" stroke-width="2"\/>/.test(d) || d.slice(0, 200);
      }, 'the SVG export draws the same paper');
  });

  T('In a sketch: rename, export as SVG, refresh the screen, clear, delete', function (t) {
    var path = 'kindleos/user/Sketches/Self-test drawing.svg', before = 0, cleaned = 0;
    fresh(t);
    MF.remove(t, path);
    t.launch('sketch')
      .tap('New sketch');
    draw(t, line(200, 40, 200));
    t.tap('More')
      .ok(function () { return /Clear page/.test(sheetText()) && /Rename/.test(sheetText()) && /Export as SVG/.test(sheetText()) && /Refresh the screen/.test(sheetText()) && !/Delete sketch/.test(sheetText()); }, 'no Delete before it is kept')
      .tap('Rename')
      .see('Rename sketch');
    rename(t, 'Self-test drawing');
    t.until(function () { return /^Self-test drawing Blank paper$/.test(subtitle()); }, 'the new name in the title')
      .tap('More')
      .tap('Export as SVG')
      .see('Saved in Your files › Sketches.')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'Self-test drawing'; }, 'named after the sketch');
    MF.markToasts(t);
    t.tap('Export');
    MF.toast(t, 'Saved Self-test drawing.svg');
    t.api('GET', '/api/fs/read?path=' + MF.enc(path), null, function (d) {
      return /^<\?xml/.test(d) && /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+" height="\d+"/.test(d) && d.indexOf('<title>Self-test drawing</title>') > 0 && /<path d="M40 200L60 200[^"]*" fill="none" stroke="#000000" stroke-width="2"/.test(d) ? true : d.slice(0, 300);
    }, { text: true })
      // exporting saved it
      .kv('sketch', 'items', items(function (v) { return v[0] && v[0].title === 'Self-test drawing'; }))
      ['do']('count flashes', function () { before = flashes; cleaned = KOS.screen.cleans || 0; })
      .tap('More')
      .ok(function () { return /Delete sketch/.test(sheetText()); }, 'Delete, now it is kept')
      .tap('Refresh the screen')
      .ok(function () { return flashes === before + 1; }, 'the screen flashed')
      .tap('More')
      .tap('Clear page')
      .toast('Page cleared')
      .ok(function () { return inkAt(100, 200) === 0 && flashes === before + 1 && (KOS.screen.cleans || 0) === cleaned + 1; }, 'cleared, the screen cleaned without a flash')
      .tap('Undo')
      .ok(function () { return inkAt(100, 200) > 0; }, 'Undo puts the whole drawing back')
      .tap('More').tap('Clear page')
      .tap({ text: 'Undo', 'in': '#toast' })
      .ok(function () { return inkAt(100, 200) > 0; }, 'and so does the toast’s Undo')
      .tap('More').tap('Clear page')
      .wait(2300)
      .kv('sketch', 'items', items(function (v) { return v[0] && v[0].strokes.length === 0; }))
      .tap('More')
      .tap('Delete sketch')
      .see('Delete sketch?').see('“Self-test drawing” will be deleted. Exported files are kept.')
      .tap('Delete')
      .until(function () { return MF.title() === 'Sketch'; }, 'back in the gallery, empty')
      .kv('sketch', 'items', items(function (v) { return v.length === 0; }));
    MF.exists(t, path, true);
    MF.remove(t, path);
  });

  T('The gallery’s ⋯: rename, export, delete; an empty drawing has nothing to export', function (t) {
    var path = 'kindleos/user/Sketches/Self-test gallery.svg', id = null;
    fresh(t);
    MF.remove(t, path);
    t.launch('sketch').tap('New sketch');
    draw(t, line(120, 40, 140));
    t.back()
      .kv('sketch', 'items', items(function (v) { id = v[0] && v[0].id; return !!id; }));
    tapOptions(t, 'Sketch ' + KOS.time.dateShort());
    t.ok(function () { return /Rename/.test(sheetText()) && /Export as SVG/.test(sheetText()) && /Delete/.test(sheetText()) && !/Open the note/.test(sheetText()); }, 'Rename, Export and Delete')
      .tap('Rename');
    rename(t, 'Self-test gallery');
    t.see('Self-test gallery')
      .kv('sketch', 'items', items(function (v) { return v[0].title === 'Self-test gallery'; }));
    tapOptions(t, 'Self-test gallery');
    t.tap('Export as SVG')
      .type('$input', 'Self-test: gallery?');
    MF.markToasts(t);
    t.tap('Export');
    MF.toast(t, 'Saved Self-test- gallery-.svg');
    MF.exists(t, 'kindleos/user/Sketches/Self-test- gallery-.svg', true);
    MF.remove(t, 'kindleos/user/Sketches/Self-test- gallery-.svg');
    // emptied: nothing to export
    t.tap('Self-test gallery')
      .tap('More').tap('Clear page')
      .back();
    tapOptions(t, 'Self-test gallery');
    MF.markToasts(t);
    t.tap('Export as SVG');
    MF.toast(t, 'Nothing to export yet');
    t.ok(function () { return MF.rowSub('Self-test gallery').indexOf('0 strokes') > 0; }, 'the row says 0 strokes');
    tapOptions(t, 'Self-test gallery');
    t.tap('Delete')
      .see('Delete sketch?')
      .tap('Cancel');
    t.see('Self-test gallery');
    tapOptions(t, 'Self-test gallery');
    t.tap('Delete').tap('Delete')
      .see('No sketches yet')
      .kv('sketch', 'items', items(function (v) { return v.length === 0; }))
      .step('its thumbnail is gone', function (done) {
        KOS.get('/api/kv/sketch/thumb-' + id, function (err, v) { done(!v ? null : 'the thumbnail is still kept'); });
      });
    // a sketch that was deleted (from Find, an old link)
    MF.markToasts(t);
    t.step('open the deleted sketch', function (done) { KOS.shell.launch('sketch', { open: id }); done(); });
    MF.toast(t, 'That sketch was deleted');
    t.see('No sketches yet');
  });

  T('Sketch pages of a note: drawn from the note, shown with it, open it', function (t) {
    var id = null;
    fresh(t);
    t.step('a note to draw in', function (done) {
      KOS.kv('notes').get('items', function (err, items) {
        items = (items || []).filter(function (n) { return n.id !== NOTE; });
        items.unshift({ id: NOTE, title: 'Self-test sketch note', body: 'Has a sketch page.', pinned: false, tags: [], created: Date.now(), updated: Date.now() });
        KOS.kv('notes').put('items', items, function () { done(); });
      }, []);
    });
    t.launch('notes', { id: NOTE, only: true })
      .launch('sketch', { attach: { note: NOTE, title: 'Self-test sketch note' }, only: true }, true)
      .until(function () { return /^Self-test sketch note Blank paper$/.test(subtitle()); }, 'a sketch page for the note opens at once');
    draw(t, line(220, 40, 160));
    t.back()
      .until(function () { return KOS.shell.current === 'notes'; }, 'Back returns to the note')
      .kv('sketch', 'items', items(function (v) { var s = v[0]; if (s) id = s.id; return s && s.note === NOTE && s.title === 'Self-test sketch note' && s.strokes.length === 1; }))
      // in the gallery it says whose page it is
      .launch('sketch')
      .until(function () { return /^In Self-test sketch note · Today/.test(MF.rowSub('Self-test sketch note') || ''); }, 'In Self-test sketch note');
    tapOptions(t, 'Self-test sketch note');
    t.tap('Open the note')
      .until(function () { return KOS.shell.current === 'notes'; }, 'the note opens')
      .until(function () {
        var f = ST.layer().querySelectorAll('input, textarea');
        for (var i = 0; i < f.length; i++) if (f[i].value === 'Self-test sketch note' || f[i].value === 'Has a sketch page.') return true;
        return ST.textIn().indexOf('Self-test sketch note') >= 0;
      }, 'it is the note')
      .back()
      .until(function () { return KOS.shell.current === 'sketch'; }, 'back in Sketch');
    // opened from the note's list of sketch pages
    MF.tapLater(t, function () { return 'Self-test sketch note'; }, 'open it from the gallery');
    t.until(function () { return /^Self-test sketch note Blank paper$/.test(subtitle()) && inkAt(100, 220) > 0; }, 'it opens with its drawing')
      .home()
      .step('open it as the note does', function (done) { KOS.shell.launch('sketch', { open: id, only: true }); done(); })
      .until(function () { return KOS.shell.current === 'sketch' && /^Self-test sketch note Blank paper$/.test(subtitle()) && document.querySelectorAll('#view > .page').length === 1; }, 'only the sketch page opens, no gallery')
      .back();
    MF.dropNotes(t, function (n) { return n.id === NOTE; });
  });

  T('Put the sketches back', function (t) {
    MF.kvRestore(t, 'sketch', 'items', kept);
    MF.kvRestore(t, 'sketch', 'prefs', kept);
  });
})();

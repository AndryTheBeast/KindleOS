/* Fingers: what the other suites do with clicks, done here with the touches a
 * real finger sends (and a mouse's wheel, for the simulator): a page turned by
 * a swipe, a hold that slips away, a second finger, a touch the Kindle takes
 * back (touchcancel), the handles of the held words, the keyboard's keys, the
 * Calculator's graph, a Store app's page. A touch's own made-up mouse events
 * must do nothing twice. */
(function () {
  'use strict';
  if (!window.ST || !ST.words || !ST.storeKit) return;
  var U = KOS.util, K = ST.kit, W = ST.words, SK = ST.storeKit, KB = KOS.keyboard, S = KOS.settings;
  var T = function (name, fn, o) { ST.test('Fingers', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var TEST_APP = 'com.kindleos.selftest', TRY = 'Try the keyboard here';

  // One touch event as WebKit sends it. pts: the fingers on the screen after
  // it ([[x, y], …]); at: the finger it is about
  function touch(el, type, at, pts) {
    var d = el.ownerDocument || el, e = d.createEvent('Event');
    function f(p) { return { clientX: p[0], clientY: p[1], pageX: p[0], pageY: p[1], target: el, identifier: 0 }; }
    e.initEvent(type, true, true);
    e.touches = (pts || (/end|cancel/.test(type) ? [] : [at])).map(f);
    e.changedTouches = [f(at)];
    ST.lastAction = Date.now();
    el.dispatchEvent(e);
    return e;
  }
  ST.touch = touch;
  // a finger along points on what target() gives; hold: ms before it moves
  function draw(t, what, target, pts, o) {
    o = o || {};
    return t.step(what, function (done) {
      var el = target(), p = typeof pts === 'function' ? pts(el) : pts;
      if (!el) return done('nothing to touch');
      touch(el, 'touchstart', p[0]);
      setTimeout(function () {
        for (var i = 1; i < p.length; i++) touch(el, 'touchmove', p[i]);
        touch(el, o.cancel ? 'touchcancel' : 'touchend', p[p.length - 1]);
        if (o.then) o.then(el); // (what the browser sends right after the lift, in the same turn)
        setTimeout(done, o.after || 250);
      }, o.hold || 0);
    });
  }
  function mid(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  function body() { var l = ST.layer().querySelectorAll('.body'); return l[l.length - 1]; }
  function wheel(type, more) {
    return function () {
      var e = document.createEvent('Event');
      e.initEvent(type, true, true);
      for (var k in more) e[k] = more[k];
      body().dispatchEvent(e);
      if (!e.defaultPrevented) return false;
    };
  }
  function scrolled(t, fn, what) { return t.until(function () { return fn(body().scrollTop) || 'at ' + body().scrollTop; }, what, 3000); }

  T('Page by page: a swipe up and down turns the page, a short or sideways one doesn’t; the wheel too', function (t) {
    var at = 0;
    K.save(t, [], ['scrollMode']);
    K.set(t, { scrollMode: 'pages' });
    t.launch('settings', { section: 'display' });
    scrolled(t, function (y) { return y === 0; }, 'at the top');
    draw(t, 'swipe up', body, [[260, 600], [262, 450], [264, 300]]);
    scrolled(t, function (y) { at = y; return y > 200; }, 'the next page');
    draw(t, 'a short one', body, [[260, 600], [260, 560]]);
    draw(t, 'a sideways one', body, [[400, 600], [100, 500]]);
    t['do']('two fingers', function () { touch(body(), 'touchstart', [200, 500], [[200, 500], [300, 500]]); touch(body(), 'touchend', [200, 200]); });
    scrolled(t, function (y) { return y === at; }, 'the same page');
    draw(t, 'swipe down', body, [[260, 300], [260, 600]]);
    scrolled(t, function (y) { return y === 0; }, 'back at the top');
    t['do']('the wheel', wheel('wheel', { deltaY: 40, deltaMode: 0 }));
    scrolled(t, function (y) { return y === at; }, 'a page down');
    t['do']('and back', wheel('mousewheel', { wheelDelta: 120 }));
    scrolled(t, function (y) { return y === 0; }, 'a page up');
    K.restore(t);
  });

  // Every page of what is on the screen, turned with its own buttons, there and
  // back. Says what a reader would miss: something whole on no page at all, or
  // always under the buttons; a page that begins in the middle of a row; a last
  // page that ends under the buttons; Previous going to other places than Next.
  var WHOLE = '.a-ic, .a-name, .row, .chip, .btn, .btn-ic, .seg, .stepper, .switch, .section-title, .wall-tile';
  function everyPage(inside) {
    var all = (inside || ST.layer()).querySelectorAll('.pager'), bar = null, i, n, was, bad = [], tops = [], back = [], ok = [];
    for (i = 0; i < all.length; i++) if (all[i].offsetWidth && !U.hasClass(all[i], 'hidden')) bar = all[i];
    if (!bar) return { pages: 1, bad: bad };
    // (Home's page buttons stand under its apps, not over them)
    var sc = bar.parentNode.querySelector('.home-apps') || bar.parentNode, down = bar.querySelector('[aria-label="Next page"]'), up = bar.querySelector('[aria-label="Previous page"]'), els = [];
    U.each(sc.querySelectorAll(WHOLE), function (e) { if (e.offsetHeight && !bar.contains(e) && e.offsetHeight < sc.clientHeight * 0.45) els.push(e); });
    function name(e) { return '“' + ST.norm(e.textContent || e.getAttribute('aria-label') || e.className).slice(0, 30) + '”'; }
    sc.scrollTop = 0;
    for (n = 0; n < 60; n++) {
      var s = sc.getBoundingClientRect(), b = bar.getBoundingClientRect();
      tops.push(sc.scrollTop);
      for (i = 0; i < els.length; i++) {
        var r = els[i].getBoundingClientRect();
        if (r.top < s.top - 1.5 && r.bottom > s.top + 1.5) bad.push('page ' + (n + 1) + ' begins in the middle of ' + name(els[i]));
        if (r.top >= s.top - 1.5 && r.bottom <= s.bottom + 1 && !(r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom)) ok[i] = 1;
      }
      // (the square code of a pass was cut in half at the top of its second page)
      U.each(sc.querySelectorAll('svg, img, canvas, [role=img]'), function (e) {
        var q = e.getBoundingClientRect(), high = q.bottom - q.top;
        if (high > 60 && high < sc.clientHeight * 0.8 && q.top < s.top - 1.5 && q.bottom > s.top + 1.5) bad.push('page ' + (n + 1) + ' begins in the middle of a picture');
      });
      // (a card's bottom edge, a line under the bar on the Library's second page)
      U.each(sc.querySelectorAll('.list.boxed, .card'), function (e) {
        var q = e.getBoundingClientRect();
        if (!n || q.bottom <= s.top + 0.6 || q.top >= s.top || q.bottom > s.top + sc.clientHeight / 5) return;
        var holds = false; // (Receive's third page had the empty foot of its card at the top)
        U.each(e.querySelectorAll('*'), function (x) { if (!x.firstElementChild && x.getBoundingClientRect().bottom > s.top + 1.5 && x.offsetHeight) holds = true; });
        if (!holds || q.bottom < s.top + 6) bad.push('page ' + (n + 1) + ' begins with the edge of a card');
      });
      // (Week in review's last page had "NEXT WEEK" 7 px under the bar, and an empty foot)
      if (n) {
        var low = 0, top = null;
        U.each(els, function (e) { var q = e.getBoundingClientRect(); if (q.top >= s.top - 1.5 && q.bottom <= s.bottom + 1) { low = Math.max(low, q.bottom); if (!top || q.top < top.y) top = { y: q.top, el: e, air: q.top - s.top + parseFloat(window.getComputedStyle(e).paddingTop) }; } });
        if (top && U.hasClass(top.el, 'section-title') && top.air < 8 && low < b.top - 30) bad.push('page ' + (n + 1) + ' begins with ' + name(top.el) + ' ' + Math.round(top.air) + ' px under the bar, and its foot is empty');
      }
      was = sc.scrollTop;
      down.click();
      if (sc.scrollTop === was) break;
    }
    var says = bar.querySelector('.pg-n').textContent;
    if (says !== tops.length + ' / ' + tops.length) bad.push(tops.length + ' pages, and the last says ' + says);
    for (i = 0; i < els.length; i++) if (!ok[i]) bad.push(name(els[i]) + ' (' + els[i].offsetHeight + ' px high) is whole on no page of ' + sc.clientHeight);
    for (n = 0; n < 60; n++) {
      was = sc.scrollTop;
      back.unshift(was);
      up.click();
      if (sc.scrollTop === was) break;
    }
    if (back.join() !== tops.join()) bad.push('forward ' + tops.join() + ', back ' + back.join());
    return { pages: tops.length, bad: bad };
  }
  var PAGES = [['home'], ['settings'], ['settings', 'display'], ['settings', 'home'], ['settings', 'advanced'], ['settings', 'backup'], ['todo'], ['habits'], ['notes'], ['wallet'], ['files'], ['library'], ['calendar'], ['clock'], ['selftest'], ['cook'], ['cards'], ['highlights'], ['gemini'], ['today'], ['today', 'week'], ['wall']];
  T('Page by page: a pass’s square code is whole on its page, and no page begins inside it', function (t) {
    K.save(t, ['wallet/items'], ['scrollMode']);
    K.put(t, 'wallet', 'items', [{ id: 'pp-w', name: 'ST Paged ticket', kind: 'qr', code: 'https://example.com/t/ST-123', note: 'Seat 14C' }]);
    K.set(t, { scrollMode: 'pages' });
    t.launch('wallet').tap('ST Paged ticket')
      .until(function () { return !!ST.layer().querySelector('.wl-code i'); }, 'the code is drawn', 8000)
      .step('every page of the pass', function (done) { var a = everyPage(); done(a.bad.length ? a.bad.slice(0, 4).join('; ') : null); });
    K.restore(t);
  });
  U.each([['as it comes', {}, 1], ['at the largest size', { textScale: 1.4, bigTargets: true, font: 'serif', homeWidgets: false }, 1.4]], function (look) { // (a run's frame is shorter than the screen: no row of apps fits under the widgets there)
    T('Page by page, ' + look[0] + ': everything is whole on some page, no page begins in the middle of a row, Previous goes back the same way', function (t) {
      var turned = 0, i, tasks = [];
      for (i = 0; i < 25; i++) tasks.push({ id: 'pp' + i, text: 'Task number ' + (i + 1) + (i % 3 ? '' : ', with a longer name that goes on to a second line'), done: false, list: 'inbox', created: 1766000000000 + i });
      K.save(t, ['todo/items', 'calendar/events', 'wall/config'], ['scrollMode', 'textScale', 'bigTargets', 'font', 'homeWidgets']);
      K.put(t, 'wall', 'config', { tiles: ['light.kitchen', 'sensor.living_room_temperature', 'lock.front_door', 'scene.movie_night', 'climate.living_room'] }); // (the simulator’s sample home)
      K.put(t, 'todo', 'items', tasks);
      var monday = 8 - (KOS.time.now().getDay() || 7);
      K.put(t, 'calendar', 'events', [{ id: 'pp-e1', title: 'ST Birthday', date: ST.sa.ymd(monday), time: '', end: '', allDay: true, repeat: 'none' },
        { id: 'pp-e2', title: 'ST Standup', date: ST.sa.ymd(monday + 3), time: '09:30', end: '', allDay: false, repeat: 'none' }]);
      K.set(t, look[1]);
      K.set(t, { scrollMode: 'pages' });
      if (look[2] > 1) t['do']('the text as large as on the whole screen', ST.fullText);
      U.each(PAGES, function (p) {
        (p[0] === 'home' ? t.home() : t.launch(p[0], p[1] === 'week' ? { week: true } : p[1] ? { section: p[1] } : {})).wait(500);
        t.step('every page of ' + p.join(' › '), function (done) {
          var a = everyPage();
          if (a.pages > 1) turned++;
          done(a.bad.length ? a.bad.slice(0, 4).join('; ') : null);
        });
      });
      t.ok(function () { return turned >= 8 || 'only ' + turned + ' had more than one page'; }, 'most of them have pages to turn');
      K.restore(t);
    }, { timeout: 180000 });
  });

  // The same page 20 times, each time 4 px longer under the heading, so that the
  // last page begins on every place around it.
  T('Page by page: the last page’s heading never sticks to the title bar while the foot is empty', function (t) {
    K.save(t, [], ['scrollMode']);
    K.set(t, { scrollMode: 'pages' });
    t.launch('today').wait(400).step('twenty lengths of a page', function (done) {
      var h = KOS.ui.h, bad = [], ROW = 'display:block;height:80px;min-height:0;padding:0;margin:0;overflow:hidden', i, k;
      for (i = 0; i < 20; i++) {
        var sc = h('div', { style: 'position:absolute;left:0;right:0;top:0;height:500px;overflow:hidden;background:#fff;z-index:50;padding:0 1.1rem 60px' });
        for (k = 0; k < 6; k++) sc.appendChild(h('div', { cls: 'row', style: ROW, text: 'ST row ' + k }));
        sc.appendChild(h('div', { cls: 'caps section-title', style: 'margin:40px 0 ' + i * 4 + 'px;padding:0', text: 'ST heading' }));
        for (k = 0; k < 3; k++) sc.appendChild(h('div', { cls: 'row', style: ROW, text: 'ST end ' + k }));
        body().appendChild(sc);
        var pg = KOS.ui.pager(sc, { paged: true });
        pg.now();
        U.each(everyPage(sc).bad, function (b) { bad.push(i * 4 + ' px: ' + b); });
        body().removeChild(sc);
      }
      done(bad.length ? bad.length + ' faults: ' + bad.slice(0, 4).join('; ') : null);
    });
    K.restore(t);
  });

  // The Kindle's browser forgets a page's room at its foot whenever something
  // positioned in it moves (ui.wholeFoot): an article's last line lay under the
  // page buttons (its own self-test, 25 Dec 2026)
  T('At the end of every page its foot is there: with the finger, by cards and by lines, there and back', function (t) {
    var ui = KOS.ui, h = ui.h, own = ui.forgetsFoot, box, p;
    K.save(t, [], ['scrollMode']);
    U.each([['finger', false, 'the finger'], ['pages', false, 'cards'], ['pages', true, 'lines']], function (m) {
      K.set(t, { scrollMode: m[0] });
      U.each([null, true], function (as) { // (true: as if this were the Kindle's browser)
        t.step('a page of 40 paragraphs, ' + m[2] + (as ? ', the Kindle’s way' : ''), function (done) {
          ui.forgetsFoot = as ? function () { return true; } : own;
          box = h('div', { cls: 'body', style: 'position:absolute;left:0;top:0;width:500px;height:600px;overflow:hidden;background:#fff;z-index:50;padding:0 0 ' + (m[1] ? 200 : 60) + 'px' });
          for (var i = 0; i < 40; i++) box.appendChild(h('p', { style: 'margin:0 0 30px', text: i + ' The harbour was quiet, and the old boats lay on the sand until the tide came back for them.' }));
          document.body.appendChild(box);
          p = ui.pager(box, { lines: m[1] });
          setTimeout(function () { ui.forgetsFoot = own; done(); }, 80);
        }).step('to its end and back, twice', function (done) {
          if (as) ui.forgetsFoot = function () { return true; };
          var all = box.querySelectorAll('p'), last = all[all.length - 1], bad = [], n, was;
          for (var round = 1; round < 3; round++) {
            for (n = 0; n < 60; n++) { was = box.scrollTop; p.go(1); if (box.scrollTop === was) break; }
            var e = box.getBoundingClientRect(), r = last.getBoundingClientRect(), b = m[0] === 'pages' ? box.querySelector('.pager').getBoundingClientRect() : null, room = Math.round(e.bottom - r.bottom);
            if (n === 60) bad.push('it never ends');
            if (b ? r.bottom > b.top + 1 : Math.abs(room - 90) > 1) bad.push('round ' + round + ': ' + room + ' px under the last line' + (b ? ', the buttons ' + Math.round(b.height) + ' px high' : ', not 90'));
            for (n = 0; n < 60; n++) { was = box.scrollTop; p.go(-1); if (box.scrollTop === was) break; }
            if (box.scrollTop !== 0) bad.push('back at ' + box.scrollTop + ', not at the top');
          }
          document.body.removeChild(box);
          ui.forgetsFoot = own;
          done(bad.length ? bad.join('; ') : null);
        });
      });
    });
    K.restore(t);
  });

  T('Page by page: no page begins with the empty foot of a card', function (t) {
    K.save(t, [], ['scrollMode']);
    K.set(t, { scrollMode: 'pages' });
    t.launch('today').wait(400).step('twenty lengths of a card', function (done) {
      var h = KOS.ui.h, bad = [], ROW = 'height:60px;overflow:hidden', i, k, turned = 0;
      for (i = 0; i < 20; i++) {
        var card = h('div', { cls: 'card', style: 'margin:0;padding:20px 20px 44px' });
        for (k = 0; k < 7; k++) card.appendChild(h('div', { style: ROW, text: 'ST line ' + k }));
        var sc = h('div', { style: 'position:absolute;left:0;right:0;top:0;height:500px;overflow:hidden;background:#fff;z-index:50;padding:0 1.1rem ' + i * 8 + 'px' }, [card]);
        for (k = 0; k < 5; k++) sc.appendChild(h('div', { style: ROW, text: 'ST end ' + k }));
        body().appendChild(sc);
        KOS.ui.pager(sc, { paged: true }).now();
        var a = everyPage(sc);
        if (a.pages > 1) turned++;
        U.each(a.bad, function (b) { bad.push(i * 8 + ' px: ' + b); });
        body().removeChild(sc);
      }
      done(bad.length ? bad.length + ' faults: ' + bad.slice(0, 4).join('; ') : turned < 20 ? 'only ' + turned + ' had pages' : null);
    });
    K.restore(t);
  });

  // Facts beside their names in small capitals, one, two and nine lines long, as
  // in Wikipedia's articles: the lines of the two sides never stand level.
  U.each([['100%', { textScale: 1 }], ['140%, serif', { textScale: 1.4, bigTargets: true, font: 'serif' }]], function (look) {
    T('Page by page: a table’s row is whole or not there, ' + look[0], function (t) {
      K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
      K.set(t, look[1]);
      K.set(t, { scrollMode: 'pages' });
      t.launch('today').wait(400).step('a page of facts', function (done) {
        var h = KOS.ui.h, bad = [], i, k, n, rows = '', whole = {}, MORE = 'Myanmar Army · Myanmar Navy · Myanmar Air Force ';
        for (i = 0; i < 30; i++) rows += '<tr><th>' + (i % 4 === 1 ? 'Commander-in-chief of the services' : 'Fact ' + i) + '</th><td>ST value ' + i + ' ' + (i === 13 ? new Array(24).join(MORE) : i % 3 === 2 ? MORE + MORE : '') + '</td></tr>';
        var sc = h('div', { cls: 'wk-art', style: 'position:absolute;left:0;right:0;top:0;height:1000px;overflow:hidden;background:#fff;z-index:50;padding:0 1.1rem 60px' });
        sc.innerHTML = '<p style="line-height:1.55">' + new Array(12).join('Words before the facts. ') + '</p><table style="width:100%;border-collapse:collapse;line-height:1.35">' + rows + '</table><p style="line-height:1.55">' + new Array(40).join('Words after the facts. ') + '</p>';
        U.each(sc.querySelectorAll('th'), function (e) { e.style.cssText = 'width:35%;font-size:0.75em;text-align:left;vertical-align:baseline;padding:0.45em 0.8em 0.45em 0'; });
        U.each(sc.querySelectorAll('td'), function (e) { e.style.cssText = 'vertical-align:baseline;padding:0.45em 0;border-bottom:1px dotted #777'; });
        body().appendChild(sc);
        var pg = KOS.ui.pager(sc, { paged: true, lines: true }), all = sc.querySelectorAll('tr'), down;
        pg.now();
        down = pg.bar.querySelector('[aria-label="Next page"]');
        for (n = 1; n < 40; n++) {
          var s = sc.getBoundingClientRect(), b = pg.bar.getBoundingClientRect(), was = sc.scrollTop, rg = document.createRange();
          rg.selectNodeContents(sc);
          var rs = rg.getClientRects();
          for (k = 0; k < rs.length; k++) {
            var q = rs[k], in4 = q.height / 4;
            // (the tall row's name may be cut: its value goes line by line)
            if (q.height && q.height < 90 && q.top + in4 < s.top && q.bottom - in4 > s.top && q.left > s.left + s.width * 0.3) { bad.push('page ' + n + ' begins ' + Math.round(s.top - q.top) + ' px into a line'); break; }
          }
          U.each(all, function (tr, j) { var q = tr.getBoundingClientRect(); if (q.top >= s.top - 1.5 && q.bottom <= b.top + 1) whole[j] = 1; });
          down.click();
          if (sc.scrollTop === was) break;
        }
        if (n < 4 || n > 30) bad.push(n + ' pages');
        for (i = 0; i < 30; i++) if (i !== 13 && !whole[i]) bad.push('row ' + i + ' is whole on no page');
        body().removeChild(sc);
        done(bad.length ? bad.length + ' faults: ' + bad.slice(0, 5).join('; ') : null);
      });
      K.restore(t);
    });
  });

  T('Following the finger: the page moves with it, not under a second finger; the wheel’s lines and pixels', function (t) {
    K.save(t, [], ['scrollMode']);
    K.set(t, { scrollMode: 'finger' });
    t.launch('settings', { section: 'display' });
    draw(t, 'the finger 200 px up', body, [[260, 600], [260, 560], [260, 480], [260, 400]]);
    scrolled(t, function (y) { return y > 120 && y < 420; }, 'moved with it');
    t.wait(700)['do']('the top', function () { body().scrollTop = 0; })
      ['do']('the wheel, in lines', wheel('wheel', { deltaY: 3, deltaMode: 1 }));
    scrolled(t, function (y) { return y === 90; }, 'three lines');
    t['do']('in pixels', wheel('wheel', { deltaY: -50, deltaMode: 0 }));
    scrolled(t, function (y) { return y === 40; }, 'fifty pixels back');
    K.restore(t);
  });

  // A finger as the Kindle's screen sends it: a mouse, whose press gives the
  // field under it the focus.
  function rub(t, what, target, by, side) {
    return t.step(what, function (done) {
      var el = target(), r = el.getBoundingClientRect(), s = el, x = r.left + 60, y, i;
      while (s && !/(^| )(body|p-box|dialog)( |$)/.test(s.className)) s = s.parentNode;
      s = s.getBoundingClientRect();
      y = by < 0 ? Math.min(r.bottom, s.bottom) - 30 : Math.max(r.top, s.top) + 30;
      ST.mouse(el, 'mousedown', x, y);
      if (document.activeElement !== el) HTMLElement.prototype.focus.call(el);
      for (i = 1; i <= 5; i++) ST.mouse(el, 'mousemove', x + (side || 0) * i / 5, y + by * i / 5);
      ST.mouse(el, 'mouseup', x + (side || 0), y + by);
      ST.mouse(el, 'click', x + (side || 0), y + by);
      setTimeout(done, 700);
    });
  }
  function lines(n) { for (var i = 1, l = []; i <= n; i++) l.push('Line ' + i + ' of a long text'); return l.join('\n'); }
  function box() { var l = ST.layer().querySelectorAll('textarea'); return l[l.length - 1]; }

  T('A finger over a writing box scrolls and brings no keys; a tap that slips a little writes, and marks nothing', function (t) {
    var at = 0;
    K.save(t, ['notes/items', 'journal/entries'], ['scrollMode']);
    K.set(t, { scrollMode: 'finger' });
    K.put(t, 'notes', 'items', [{ id: 'fw', title: 'ST Long', body: lines(60), tags: [], created: 1, updated: 1 }]);
    t.launch('notes', { id: 'fw' }).tap('Write').until(function () { return !!box(); }, 'to write').wait(300);
    function still() { return !KB.shown() && document.activeElement !== box() && box().selectionStart === box().selectionEnd || JSON.stringify([KB.shown(), box().selectionStart, box().selectionEnd]); }
    t['do']('from its first line', function () { KB.hide(); box().blur(); body().scrollTop = 0; box().setSelectionRange(3, 3); }).wait(600);
    rub(t, 'a finger up the text', box, -200);
    scrolled(t, function (y) { at = y; return y > 150 && y < 260; }, 'the page came along');
    t.ok(still, 'no keys, nothing marked').ok(function () { return box().selectionStart === 3 || 'it is at ' + box().selectionStart + ', not at 3'; }, 'the cursor where it was');
    rub(t, 'and down again', box, 200);
    scrolled(t, function (y) { return y < 20; }, 'back').ok(still, 'no keys');
    rub(t, 'a tap that slips by a few pixels', box, -8, 5);
    t.until(function () { return KB.shown() && document.activeElement === box(); }, 'the keys')
      .ok(function () { return box().selectionStart === box().selectionEnd || 'marked ' + box().selectionStart + ' to ' + box().selectionEnd; }, 'nothing is marked')
      ['do']('from the top', function () { body().scrollTop = 0; });
    rub(t, 'a finger up the text, with the keys there', box, -160);
    scrolled(t, function (y) { return y > 110; }, 'it scrolls');
    t.ok(function () { return KB.shown() && document.activeElement === box(); }, 'and one can go on writing')
      ['do']('the keys away', function () { KB.hide(); }).wait(600)
      // a text longer than its box in a dialog
      ['do']('a dialog with a long text', function () { KOS.ui.prompt('ST A long one', { value: lines(30), multiline: true }, function () {}); })
      .until(function () { return KB.shown() && box().value.length > 300; }, 'it is there').wait(300)
      ['do']('where it stands', function () { at = box().scrollTop; });
    rub(t, 'a finger down over it', box, 120);
    t.ok(function () { return at - box().scrollTop > 60 || at + ' → ' + box().scrollTop; }, 'its text moves')
      .ok(function () { var lh = parseFloat(window.getComputedStyle(box(), null).lineHeight), o = box().scrollTop % lh; return Math.min(o, lh - o) < 1.6 || 'cut by ' + o; }, 'and rests on a whole line')
      ['do']('page by page', function () { KOS.settings.set('scrollMode', 'pages'); at = box().scrollTop; });
    rub(t, 'a finger down over it', box, 120);
    t.ok(function () { var lh = parseFloat(window.getComputedStyle(box(), null).lineHeight), n = Math.round((at - box().scrollTop) / lh), all = Math.round(box().clientHeight / lh); return n === all || n + ' lines of ' + all; }, 'on by all the lines it shows')
      .tap('Cancel');
    K.restore(t);
  }, { timeout: 90000 });

  T('A writing box is as high as its text: in a note, the journal, a card, a task; page by page no line is cut', function (t) {
    var was = 0;
    K.save(t, ['notes/items', 'journal/entries', 'cards/decks', 'todo/items'], ['scrollMode']);
    K.set(t, { scrollMode: 'finger' });
    function whole() { var b = box(); return b.scrollHeight <= b.clientHeight + 1 || b.scrollHeight + ' px of text in ' + b.clientHeight; }
    function write(s) { return function () { var b = box(), e = document.createEvent('HTMLEvents'); b.value = s; e.initEvent('input', true, true); b.dispatchEvent(e); }; }
    U.each([
      ['a journal entry', function () { t.launch('journal'); }],
      ['a new note', function () { t.launch('notes').tap('New note'); }],
      ['a card', function () { K.put(t, 'cards', 'decks', [{ id: 'fw-d', name: 'ST Deck', created: 1, updated: 1, cards: [{ id: 'c1', front: 'ST front', back: 'ST back' }] }]); t.launch('cards').tap('ST Deck').tap('ST front'); }],
      ['a task', function () { K.put(t, 'todo', 'items', [{ id: 'fw-t', text: 'ST Task', done: false, list: 'inbox', created: 1 }]); t.launch('todo').tap('ST Task'); }]
    ], function (p) {
      p[1]();
      t.until(function () { return !!box(); }, p[0]).wait(400)
        ['do']('nothing in it', write('')).wait(100)
        ['do']('how high it is', function () { was = box().offsetHeight; })
        ['do']('forty lines', write(lines(40)))
        .ok(whole, 'all of them are on the page')
        .ok(function () { var c = window.getComputedStyle(box(), null), p = box().kosRows.pitch, h = Math.round(40 * p + parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + parseFloat(c.borderTopWidth) * 2); return Math.abs(box().offsetHeight - h) < 3 || box().offsetHeight + ' px, not ' + h; }, 'with the same air above and below')
        ['do']('one line', write('one'))
        .ok(function () { return box().offsetHeight === was || box().offsetHeight + ' px, not ' + was; }, 'and it is as low as before');
    });
    K.put(t, 'notes', 'items', [{ id: 'fw', title: 'ST Long', body: lines(60), tags: [], created: 1, updated: 1 }]);
    K.set(t, { scrollMode: 'pages' });
    t.launch('notes', { id: 'fw' }).tap('Write').until(function () { return !!box(); }, 'a long note').wait(400)
      .step('its pages', function (done) {
        var bar = null, all = ST.layer().querySelectorAll('.pager'), i, bad = [], sc = body(), n = 0, seen = {};
        for (i = 0; i < all.length; i++) if (all[i].offsetWidth) bar = all[i];
        if (!bar) return done('no page buttons');
        for (n = 0; n < 30; n++) {
          var k = box().kosRows, s = sc.getBoundingClientRect(), b = bar.getBoundingClientRect(), y0 = box().getBoundingClientRect().top + k.top;
          var first = (s.top - y0) / k.pitch;
          if (n && first > 0 && first - Math.floor(first) > 0.12 && first - Math.floor(first) < 0.8) bad.push('page ' + (n + 1) + ' begins ' + Math.round((first - Math.floor(first)) * k.pitch) + ' px into a line');
          for (i = 0; i < 60; i++) if (y0 + i * k.pitch >= s.top - 2 && y0 + (i + 1) * k.pitch <= b.top + 2) seen[i] = 1;
          var before = sc.scrollTop;
          bar.querySelector('[aria-label="Next page"]').click();
          if (sc.scrollTop === before) break;
        }
        for (i = 0; i < 60; i++) if (!seen[i]) bad.push('line ' + (i + 1) + ' is whole on no page');
        done(bad.length ? bad.slice(0, 4).join('; ') : n < 1 ? 'only one page' : null);
      });
    K.restore(t);
  }, { timeout: 120000 });

  T('A hold: a finger that stays runs it; one that slips, lifts early, is joined or taken back doesn’t', function (t) {
    var n = 0, taps = 0, box = null;
    t.home()['do']('something to hold', function () {
      box = document.createElement('div');
      box.className = 'btn';
      box.style.cssText = 'position:absolute;left:150px;top:300px;width:200px;height:90px;z-index:50';
      document.getElementById('os').appendChild(box);
      KOS.ui.hold(box, function () { n++; });
      box.addEventListener('click', function () { taps++; }, false);
    });
    function me() { return box; }
    draw(t, 'stays', me, [[250, 340]], { hold: 700 });
    t.ok(function () { return n === 1 || n + ' holds'; }, 'held')
      ['do']('the click its end makes', function () { box.click(); })
      .ok(function () { return taps === 0 || taps + ' taps'; }, 'is not a tap');
    draw(t, 'a finger that trembles', me, [[250, 340], [255, 344]], { hold: 700 });
    t.ok(function () { return n === 2 || n + ' holds'; }, 'still a hold').wait(600);
    t.step('slips away before', function (done) {
      touch(box, 'touchstart', [250, 340]);
      touch(box, 'touchmove', [250, 310]);
      setTimeout(function () { touch(box, 'touchend', [250, 310]); done(); }, 700);
    }).step('lifts early', function (done) {
      touch(box, 'touchstart', [250, 340]);
      touch(box, 'touchend', [250, 340]);
      setTimeout(done, 700);
    }).step('taken back', function (done) {
      touch(box, 'touchstart', [250, 340]);
      touch(box, 'touchcancel', [250, 340]);
      setTimeout(done, 700);
    }).step('the mouse leaves', function (done) {
      // (pressed, moved off it and kept down. The hold follows the mouse over the whole page, since the
      // Kindle's browser sends no mouseleave. This step sent a mouseleave alone until 28 Dec 2026, which
      // no hand can do and which the hold no longer hears: it was a hold, the count said 3, and the check
      // below, written "n === 2 || n", passed with the 3.)
      ST.mouse(box, 'mousedown');
      ST.mouse(document, 'mousemove', 250, 520);
      setTimeout(function () { ST.mouse(document, 'mouseup', 250, 520); done(); }, 700);
    }).ok(function () { return n === 2 || n + ' holds, where 2 were'; }, 'none of them is a hold')
      .step('the mouse stays', function (done) {
        ST.mouse(box, 'mousedown');
        setTimeout(function () { ST.mouse(box, 'mouseup'); done(); }, 700);
      })
      .ok(function () { return n === 3 || n + ' holds, where 3 are'; }, 'a mouse that stays is a hold too')
      .ok(function () { var e = document.createEvent('Event'); e.initEvent('contextmenu', true, true); box.dispatchEvent(e); return e.defaultPrevented; }, 'no menu of the browser’s own')
      ['do']('away', function () { box.parentNode.removeChild(box); });
  });

  T('A swipe the Kindle takes back, or with two fingers, is no gesture', function (t) {
    function h() { return window.innerHeight; }
    function v() { return document.getElementById('silk'); }
    t.launch('clock').step('up from the bar, taken back', function (done) {
      touch(v(), 'touchstart', [260, h() - 10]);
      touch(v(), 'touchcancel', [260, h() - 200]);
      touch(v(), 'touchend', [260, h() - 300]);
      setTimeout(done, 200);
    }).ok(function () { return KOS.shell.current === 'clock'; }, 'still in Clock')
      .step('two fingers', function (done) {
        touch(v(), 'touchstart', [260, h() - 10], [[260, h() - 10], [300, h() - 10]]);
        touch(v(), 'touchend', [260, h() - 300]);
        setTimeout(done, 200);
      }).ok(function () { return KOS.shell.current === 'clock'; }, 'still there');
    draw(t, 'up from the bar', v, function () { return [[260, h() - 10], [260, h() - 150], [260, h() - 300]]; });
    t.until(function () { return !KOS.shell.current; }, 'Home');
  });

  // ------------------------------------------------------------ held words

  T('Held words: a finger holds one, stays down and stretches it; the handles follow a finger too', function (t) {
    K.save(t, ['notes/items'], []);
    K.put(t, 'notes', 'items', [{ id: 'fg', title: 'ST Fingers', body: 'The quick brown fox jumps over the lazy dog.', tags: [], created: 1, updated: 1 }]);
    var page = null;
    t.launch('notes', { id: 'fg' });
    function text() { return page && document.body.contains(page) ? page : (page = ST.layer().querySelector('.md, .note-view, .body')); }
    function at(w) { var p = W.where(text(), w); return [p.x, p.y]; }
    t.until(function () { return !!W.where(text(), 'brown'); }, 'the note')
      .step('hold “brown” and draw on to “jumps”', function (done) {
        var p = at('brown'), q = at('jumps'), el = W.where(text(), 'brown').n.parentNode;
        touch(el, 'touchstart', p);
        setTimeout(function () {
          touch(el, 'touchmove', [(p[0] + q[0]) / 2, p[1]]);
          setTimeout(function () { touch(el, 'touchmove', q); touch(el, 'touchend', q); setTimeout(done, 400); }, 120);
        }, 700);
      });
    W.shows(t, 'brown fox jumps');
    t.step('the first handle to “quick”', function (done) {
      var hd = document.querySelectorAll('#overlay .wd-h')[0], q = at('quick'), b = hd.getBoundingClientRect(), x = (b.left + b.right) / 2, y = b.bottom - 8;
      var to = [q[0] + x - hd.at.x, q[1] + y - hd.at.y];
      touch(hd, 'touchstart', [x, y]);
      touch(hd, 'touchmove', to);
      setTimeout(function () { touch(hd, 'touchend', to); setTimeout(done, 400); }, 120);
    });
    W.shows(t, 'quick brown fox jumps').back().noOverlay();
    K.restore(t);
  });

  // ------------------------------------------------------------ the keyboard

  function field() { return ST.layer().querySelector('[placeholder="' + TRY + '"]'); }
  function openTry(t, v) {
    return t.launch('settings', { section: 'keyboard' }).until(function () { return !!field(); }, 'the Keyboard page')
      .step('its field', function (done) { var el = field(); ST.typed(el); el.value = v || ''; el.focus(); KOSField.setCaret(el, el.value.length); if (!KB.shown()) KB.show(el); setTimeout(done, 200); })
      .until(function () { return KB.shown(); }, 'the keyboard is open');
  }
  function keyEl(label) { return ST['find']({ text: label, 'in': '#kbd' }); }
  function said(t, v) { return t.until(function () { return field().value === v || '“' + field().value + '”'; }, 'the field says “' + v + '”', 3000); }

  T('The keyboard’s keys under a finger: a tap types once, a slip doesn’t, Delete held goes on', function (t) {
    K.save(t, [], ['keyboard']);
    openTry(t, 'one two three four five ');
    // (the click comes in the turn of the lift, as the browser sends it. As a step of its own it came
    // after the guard's half second on the Kindle, where the runner looks at the screen for longer
    // between two steps, and the test typed “xx”: 28 Dec 2026)
    draw(t, 'x, and the click the browser makes after it', function () { return keyEl('Key x'); }, function (el) { return [mid(el)]; }, { then: function (el) { el.click(); } });
    said(t, 'one two three four five x');
    // The same with a letter whose own work takes the page longer than the guard waits (a field that
    // searches as it is typed in, on a Kindle): the click that follows is still that touch's.
    t['do']('the field’s own work on the next letter takes 700 ms', function () {
      var f = field();
      function slow() { f.removeEventListener('input', slow, false); for (var end = Date.now() + 700; Date.now() < end;) { /* as a Kindle searches */ } }
      f.addEventListener('input', slow, false);
    });
    draw(t, 'q, and the click after it', function () { return keyEl('Key q'); }, function (el) { return [mid(el)]; }, { then: function (el) { el.click(); } });
    said(t, 'one two three four five xq');
    draw(t, 'a finger that slips off y, over the keys', function () { return keyEl('Key y'); }, function (el) { var m = mid(el); return [m, [m[0] + 40, m[1]]]; });
    said(t, 'one two three four five xqy');
    draw(t, 'a finger that slips off Shift', function () { return keyEl('Shift'); }, function (el) { var m = mid(el); return [m, [m[0], m[1] - 90]]; });
    draw(t, 'and off the keyboard, from u', function () { return keyEl('Key u'); }, function (el) { var m = mid(el); return [m, [m[0], 200]]; });
    draw(t, 'a touch taken back on z', function () { return keyEl('Key z'); }, function (el) { return [mid(el)]; }, { cancel: true });
    said(t, 'one two three four five xqy')
      .ok(function () { return !document.querySelector('#kbd .down'); }, 'no key stays pressed');
    draw(t, 'Delete, held for a second and a half', function () { return keyEl('Delete'); }, function (el) { return [mid(el)]; }, { hold: 1500 });
    t.until(function () { var n = field().value.split(' ').length; return field().value.length < 15 && field().value.length > 0 || field().value; }, 'word after word is gone, and it stops when the finger lifts')
      .ok(function () { var e = document.createEvent('Event'); e.initEvent('contextmenu', true, true); document.getElementById('kbd').dispatchEvent(e); return e.defaultPrevented; }, 'no menu of the browser’s own')
      ['do']('a tap in the field', function () { field().click(); }).wait(80)
      .ok(function () { var c = document.querySelector('.kb-caret'); return c && c.style.display !== 'none'; }, 'the cursor shows')
      ['do']('away', function () { KB.hide(); });
    K.restore(t);
  });

  // The Kindle, 28 Dec 2026, in the test above: “five X”. There a writing box that is given its text has
  // its cursor at 0 until it is put elsewhere (the simulator's browser puts it at the end), and the
  // keyboard decided on a capital in the moment the focus came, before the page had put the cursor at
  // the text's end (Notes: focus(), then the cursor). It put that right within 0.4 s, when it next
  // looked at the field: a letter typed sooner came as a capital, and the keys were drawn twice.
  // Here the cursor is at 0 when the focus comes, as the Kindle has it, and the look is a turn later.
  T('A field with words in it gets the focus and then its cursor at the end: no capital waits on the keys, and the next letter is none; at a text’s beginning it is one', function (t) {
    var shift = -1;
    function open(words, at) {
      return function (done) {
        var el = field();
        ST.typed(el); el.value = words; el.setSelectionRange(0, 0); el.focus(); KOSField.setCaret(el, at);
        if (!KB.shown()) KB.show(el);
        setTimeout(function () { shift = KB.shiftState(); done(); }, 0);
      };
    }
    K.save(t, [], ['keyboard']);
    t.launch('settings', { section: 'keyboard' }).until(function () { return !!field(); }, 'the Keyboard page')
      .step('its field: words, the cursor at 0, the focus, and only then the cursor at the end', open('one two ', 8))
      .ok(function () { return shift === 0 || 'Shift is ' + shift + ' a turn after the cursor was put at the end'; }, 'no capital waits on the keys');
    draw(t, 'x, and the click the browser makes after it', function () { return keyEl('Key x'); }, function (el) { return [mid(el)]; }, { then: function (el) { el.click(); } });
    said(t, 'one two x');
    t['do']('away', function () { KB.hide(); field().blur(); }).wait(300)
      .step('the same field, empty: the focus, and the cursor stays at the beginning', open('', 0))
      .ok(function () { return shift === 1 || 'Shift is ' + shift + ' at the beginning of a text'; }, 'a capital waits');
    draw(t, 'x again', function () { return keyEl('Key x'); }, function (el) { return [mid(el)]; }, { then: function (el) { el.click(); } });
    said(t, 'X');
    t['do']('away', function () { KB.hide(); });
    K.restore(t);
  });

  // A press, its way and its lift as the Kindle's web engine sends them: mouse
  // events only, each to what is under the finger, no mouseleave, a click only
  // where it was pressed (recorded on the Kindle 11th gen, 23 Dec 2026).
  function at(x, y) { return document.elementFromPoint(Math.max(1, Math.min(window.innerWidth - 1, x)), Math.max(1, Math.min(window.innerHeight - 1, y))) || document.body; }
  function press(p) { ST.mouse(at(p[0], p[1]), 'mousemove', p[0], p[1]); var el = at(p[0], p[1]); ST.mouse(el, 'mousedown', p[0], p[1]); return el; }
  function slide(a, b) { for (var i = 1; i <= 5; i++) { var x = a[0] + (b[0] - a[0]) * i / 5, y = a[1] + (b[1] - a[1]) * i / 5; ST.mouse(at(x, y), 'mousemove', x, y); } }
  function lift(p, el) { var u = at(p[0], p[1]); ST.mouse(u, 'mouseup', p[0], p[1]); if (u === el) ST.mouse(u, 'click', p[0], p[1]); }
  function flick(a, b) { var el = press(a); if (b) slide(a, b); lift(b || a, el); }

  T('Fast thumbs on the Kindle’s keys: a finger that slides off Delete, Shift, a letter or Hide leaves nothing going on; 200 quick presses type what was pressed', function (t) {
    var text = 'one two three four five six ', want, app, dm, de;
    K.save(t, [], ['keyboard']);
    openTry(t, text);
    function off(name) {
      t['do']('press ' + name + ' and slide up off the keyboard', function () { app = KOS.shell.current; var m = mid(keyEl(name)); flick(m, [m[0] - 20, 200]); })
        .wait(1300)
        .ok(function () { return !document.querySelector('#kbd .down') && !document.querySelector('.kb-pop') && KB.shiftState() !== 2; }, 'no key down, no accents, no locked capitals')
        .ok(function () { return KB.shown() && KOS.shell.current === app; }, 'the keyboard and the page are still there');
      said(t, text);
    }
    off('Delete'); off('Shift'); off('Key a'); off('Hide the keyboard'); off('Enter');
    t['do']('Shift, drawn anew under a finger that slides right', function () {
      var m = mid(keyEl('Shift')), el = press(m);
      KB.show(field());
      keyEl('Shift').innerHTML = KOS.icon('shift');
      slide(m, [m[0] + 500, m[1]]);
      lift([m[0] + 500, m[1]], el);
    }).wait(300).ok(function () { return KOS.shell.current === app && KB.shown(); }, 'that is no swipe back');
    said(t, text);
    t['do']('Delete held, then the finger slides away', function () { dm = mid(keyEl('Delete')); de = press(dm); })
      .wait(1000)
      ['do']('it slides off and lifts', function () { slide(dm, [dm[0], 300]); lift([dm[0], 300], de); want = field().value; })
      .wait(1000)
      .ok(function () { return want.length < text.length && field().value === want || field().value + ' / ' + want; }, 'the words stop going at once');
    t['do']('p, and at once Hide above it', function () { flick(mid(keyEl('Key p'))); flick(mid(keyEl('Hide the keyboard'))); flick(mid(keyEl('Move left'))); })
      .ok(function () { return KB.shown() && /p$/.test(field().value) || field().value; }, 'a slip: the keyboard stays');
    // (ten in a turn: all 200 in one turn took the Kindle 12.8 s once and 13.8 s the next time, when its
    // browser ended the script in the middle, as it does after about ten seconds: 28 Dec 2026)
    t.step('200 quick presses, half of them sliding, ten in a turn', function (done) {
      var seed = 7, all = [].slice.call(document.querySelectorAll('#kbd .kb-keys .kb-k')).filter(function (e) { return e.kbKey.t === 'char' || e.kbKey.t === 'space'; });
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      var kb = document.getElementById('kbd').getBoundingClientRect(), i = 0;
      want = field().value;
      (function turn() {
        for (var end = Math.min(200, i + 10); i < end; i++) {
          var el = all[Math.floor(rnd() * all.length)], m = mid(el), to = rnd() < 0.5 ? null : [m[0] + (rnd() - 0.5) * 500, m[1] - rnd() * 260];
          if (!to || to[0] >= kb.left && to[0] <= kb.right && to[1] >= kb.top) want += el.kbKey.t === 'space' ? ' ' : KB.shiftState() ? el.kbKey.v.toUpperCase() : el.kbKey.v;
          flick(m, to);
        }
        if (i < 200) setTimeout(turn, 0); else done();
      })();
    })
      .ok(function () {
        // (where the two part, not their ends: on the Kindle the last sixty letters were the same, 28 Dec 2026)
        var got = field().value, n = 0;
        while (n < got.length && n < want.length && got.charAt(n) === want.charAt(n)) n++;
        return got === want || 'typed ' + got.length + ' letters, wanted ' + want.length + '; they part at ' + n + ': typed “' + got.slice(Math.max(0, n - 12), n + 20) + '”, wanted “' + want.slice(Math.max(0, n - 12), n + 20) + '”';
      }, 'every letter that was pressed, none twice')
      .ok(function () { return KB.shown() && KOS.shell.current === app && !document.querySelector('#kbd .down'); }, 'still typing on the same page');
    K.restore(t);
  });

  T('The keys go while somebody still types: the next presses don’t fall on the bar under them, nor count as a swipe Home', function (t) {
    var app;
    function bar() { var r = document.getElementById('silk').getBoundingClientRect(); return [r.width / 2, r.top + r.height / 2]; }
    function home() { return mid(document.querySelector('#silk [aria-label="Home"]')); }
    K.save(t, [], ['keyboard']);
    openTry(t, 'a');
    t['do']('a letter; the keyboard closes; a tap on Home and a swipe up from the bar, at once', function () {
      app = KOS.shell.current;
      flick(mid(keyEl('Key b')));
      KB.hide();
      flick(home());
      flick(bar(), [bar()[0], 200]);
    }).wait(200)
      .ok(function () { return KOS.shell.current === app || 'went to ' + (KOS.shell.current || 'Home'); }, 'the page stays')
      .wait(500)
      ['do']('a moment later the swipe', function () { flick(bar(), [bar()[0], 200]); })
      .until(function () { return KOS.shell.current === null; }, 'goes Home as always');
    K.restore(t);
  });

  T('A keyboard on a cable: Delete, Home, End and the arrows in a text of two lines', function (t) {
    K.save(t, ['notes/items'], []);
    K.put(t, 'notes', 'items', [{ id: 'fk', title: 'ST Keys', body: 'one\ntwo 😀', tags: [], created: 1, updated: 1 }]);
    function ta() { return document.querySelector('#view textarea'); }
    // (straight to the field: a key event a script makes is not taken for a real one)
    function hit(code) { return function () { return KOSField.physical(ta(), { type: 'keydown', keyCode: code, which: code, preventDefault: function () {} }); }; }
    function is(v, s) { return function () { return ta().value === v && ta().selectionStart === s || JSON.stringify([ta().value, ta().selectionStart]); }; }
    t.launch('notes', { id: 'fk' }).until(function () { return !!ta(); }, 'its text')
      ['do']('the cursor before the picture', function () { ST.typed(ta()); ta().focus(); KB.show(ta()); KOSField.setCaret(ta(), 8); })
      ['do']('Delete', hit(46)).ok(is('one\ntwo ', 8), 'the whole picture goes, not half of it')
      ['do']('Delete at the end', hit(46)).ok(is('one\ntwo ', 8), 'nothing')
      ['do']('Home', hit(36)).ok(is('one\ntwo ', 4), 'the line’s beginning')
      ['do']('left', hit(37)).ok(is('one\ntwo ', 3), 'over the line’s end')
      ['do']('Home', hit(36)).ok(is('one\ntwo ', 0), 'the text’s beginning')
      ['do']('End', hit(35)).ok(is('one\ntwo ', 3), 'the first line’s end')
      ['do']('Delete', hit(46)).ok(is('onetwo ', 3), 'the lines are one')
      ['do']('End', hit(35)).ok(is('onetwo ', 7), 'the end')
      ['do']('some of it is marked', function () { ta().setSelectionRange(0, 3); }) ['do']('Delete', hit(46)).ok(is('two ', 0), 'what was marked goes')
      ['do']('done', function () { KB.hide(); }).home();
    K.restore(t);
  });

  T('The words it learns: the most used first, and never more than it can hold', function (t) {
    K.save(t, ['keyboard/learned'], []);
    t.step('three thousand words, and three of its owner’s', function (done) {
      var l = { zorblax: 5, zorblin: 9, zorbette: 5 };
      for (var i = 0; i < 3000; i++) l['w' + String.fromCharCode(97 + i % 26, 97 + (i / 26 | 0) % 26, 97 + (i / 676 | 0)) + 'q'] = 1 + i % 3;
      KOS.kv('keyboard').put('learned', l, function () { KOS.events.emit('kvChanged', { app: 'keyboard', key: 'learned' }); done(); });
    })
      .ok(function () { return KB.learnedCount() === 3003 || KB.learnedCount(); }, 'all known')
      .ok(function () { var s = KB.suggest('zorb').join(' '); return s === 'zorblin zorbette zorblax' || s; }, 'by use, then by the alphabet')
      ['do']('one more', function () { KB.learn('zorbling'); })
      .ok(function () { return KB.learnedCount() === 2000 || KB.learnedCount(); }, 'the least used are forgotten')
      .ok(function () { return KB.suggest('zorbli')[0] === 'zorblin'; }, 'the most used are not');
    K.restore(t);
    t['do']('and is read again', function () { KOS.events.emit('kvChanged', { app: 'keyboard', key: 'learned' }); });
  });

  // ------------------------------------------------------------ the graph

  T('The Calculator’s graph: a finger moves it, a tap reads a point, a touch taken back does nothing', function (t) {
    var KEYS = ['calculator/graph', 'calculator/face'], x0 = 0;
    K.save(t, KEYS, []);
    t['do']('a graph', function () { KOS.shell.launch('calculator', { plot: { fns: ['x^2-2'] } }); });
    function pic() { return ST.layer().querySelector('.clg-fig'); }
    function win() { return KOS.kv('calculator').peek('graph', {}).win; }
    t.until(function () { return !!pic(); }, 'it is drawn').wait(800)
      .step('two fingers, and a touch taken back', function (done) {
        var m = mid(pic());
        x0 = JSON.stringify(win());
        touch(pic(), 'touchstart', m, [m, [m[0] + 50, m[1]]]); touch(pic(), 'touchend', [m[0] + 90, m[1]]);
        touch(pic(), 'touchstart', m); touch(pic(), 'touchcancel', m); touch(pic(), 'touchend', [m[0] + 90, m[1]]);
        setTimeout(done, 800);
      }).ok(function () { return JSON.stringify(win()) === x0 || JSON.stringify(win()); }, 'it stands where it was');
    draw(t, 'a finger to the left', pic, function (el) { var m = mid(el); return [m, [m[0] - 40, m[1]], [m[0] - 100, m[1]]]; }, { after: 900 });
    t.ok(function () { var w = win(); var was = JSON.parse(x0); return w && w.x0 > was.x0 + 0.5 && w.x1 > was.x1 + 0.5 && w.y0 === was.y0 || JSON.stringify([was, w]); }, 'more of the right side shows')
      .step('a tap on the curve, away from its marked points', function (done) { var m = mid(pic()); setTimeout(function () { ST.mouse(pic(), 'click', m[0] - 37, m[1] - 60); setTimeout(done, 300); }, 600); })
      .ok(function () { return /x = −?\d+(\.\d{1,2})?\b/.test(ST.textIn()) || ST.textIn().slice(0, 200); }, 'an x that can be read');
    K.restore(t);
  });

  // ------------------------------------------------------------ a Store app

  T('A Store app under a finger: a word held, a slip, its field, the browser’s menu; what it logs', function (t) {
    SK.on(t);
    function fr(type, el, at, pts) { return touch(el, type, at, pts); }
    t.openApp(TEST_APP, null, 15000)
      .step('words of its own to hold', function (done) {
        var d = SK.doc(), p = d.createElement('p');
        p.id = 'fgw'; p.textContent = 'An owl in an old tree'; p.style.cssText = 'position:fixed;left:20px;top:20px;margin:0;padding:10px;background:#fff;z-index:9;font-size:22px';
        d.body.appendChild(p);
        SK.win().KOS.words(p, { lang: 'en', from: 'ST' });
        setTimeout(done, 500);
      })
      .step('a finger that slips, one joined by another, one taken back', function (done) {
        var p = SK.doc().getElementById('fgw'), w = W.where(p, 'owl'), a = [w.x, w.y];
        fr('touchstart', p, a); fr('touchmove', p, [a[0], a[1] + 40]);
        setTimeout(function () {
          fr('touchend', p, a);
          fr('touchstart', p, a); fr('touchstart', p, a, [a, [a[0] + 30, a[1]]]);
          setTimeout(function () { fr('touchend', p, a); fr('touchstart', p, a); fr('touchcancel', p, a); setTimeout(done, 700); }, 700);
        }, 700);
      }).ok(function () { return !W.pop(); }, 'nothing is marked')
      .step('hold “owl”', function (done) {
        var p = SK.doc().getElementById('fgw'), w = W.where(p, 'owl'), a = [w.x, w.y];
        fr('touchstart', p, a);
        setTimeout(function () { fr('touchend', p, a); setTimeout(done, 400); }, 700);
      });
    W.shows(t, 'owl').back().noOverlay()
      .fok(function (d) { var e = d.createEvent('Event'); e.initEvent('contextmenu', true, true); d.getElementById('fgw').dispatchEvent(e); return e.defaultPrevented; }, 'no menu of the browser’s own')
      .step('its field gets the focus, scrolls, is tapped and loses the focus', function (done) {
        var d = SK.doc(), f = d.getElementById('kf');
        function ev(el, type) { var e = d.createEvent('Event'); e.initEvent(type, type !== 'focus' && type !== 'blur', true); el.dispatchEvent(e); }
        f.focus(); ev(f, 'focus');
        setTimeout(function () {
          if (!KB.shown()) return done('no keyboard');
          ev(d, 'scroll'); f.click();
          fr('touchstart', f, mid(f)); fr('touchend', f, mid(f));
          f.blur(); ev(f, 'blur');
          setTimeout(function () { done(KB.shown() ? 'the keyboard stays' : null); }, 500);
        }, 300);
      });
    t.home();
  });
})();

/* Odd situations: what hardly ever happens but can, if somebody does it
 * (docs/BREAK-IT.md lists them by number). Messages of any length, two things
 * at once, answers that come too late, values nobody would have written. The
 * rule for all of them: nothing on the screen gets stuck, nothing is lost, and
 * the way out is always in sight. */
(function () {
  'use strict';
  if (!window.ST || !ST.kit || !ST.mf) return;
  var U = KOS.util, ui = KOS.ui, S = 'Odd situations';
  function T(name, fn, o) { ST.test(S, name, function (t) { ST.sa.adult(t); return fn(t); }, o); }
  function L() { return ST.layer(); }
  function box() { var l = document.querySelectorAll('#overlay .dialog, #overlay .sheet'); return l[l.length - 1] || null; }

  // what Google answers a key that has had enough: addresses, long names, twenty lines
  var GOOGLE = 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits. ';
  for (var i = 0; i < 14; i++) GOOGLE += '\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 0, model: gemini-3.1-flash-image ' + (i + 1);
  var WORD = new Array(400).join('abcdefghij'); // 3,990 letters without a space

  // every button of the dialog on top can be seen and is what a finger there hits
  function reach(what) {
    var b = box(), H = window.innerHeight, W = window.innerWidth;
    if (!b) return what + ': no dialog';
    var r = b.getBoundingClientRect(), bs = b.querySelectorAll('button, .btn');
    if (r.top < 0 || r.bottom > H || r.left < 0 || r.right > W) return what + ': it goes from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' of ' + H;
    if (!bs.length) return what + ': no button';
    for (var i = 0; i < bs.length; i++) {
      var q = bs[i].getBoundingClientRect(), e = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
      if (q.top < r.top || q.bottom > r.bottom) return what + ': “' + bs[i].textContent + '” is outside its dialog';
      if (e !== bs[i] && !bs[i].contains(e)) return what + ': something lies over “' + bs[i].textContent + '”';
    }
    var wide = b.querySelectorAll('h2, p');
    for (var j = 0; j < wide.length; j++) if (wide[j].scrollWidth > wide[j].clientWidth + 1) return what + ': its words run out at the side';
    return true;
  }
  // the text between can be read to its last word
  function toTheEnd(what, last) {
    var m = box().querySelector('.dialog-body');
    if (!m) return what + ': it should scroll';
    m.scrollTop = m.scrollHeight;
    var ps = m.querySelectorAll('p'), p = ps[ps.length - 1], rg = document.createRange();
    rg.selectNodeContents(p);
    var rs = rg.getClientRects(), e = rs[rs.length - 1], r = m.getBoundingClientRect();
    m.scrollTop = 0;
    return ST.norm(p.textContent).slice(-last.length) === last && e.bottom <= r.bottom + 1 && e.top >= r.top || what + ': the last line ends at ' + Math.round(e.bottom) + ', the text’s part at ' + Math.round(r.bottom);
  }

  // looks: [name, settings]
  var LOOKS = [['as it comes', {}], ['page by page', { scrollMode: 'pages' }], ['140% and larger targets', { textScale: 1.4, bigTargets: true }],
    ['140%, serif, one hand', { textScale: 1.4, bigTargets: true, font: 'serif', oneHand: 'right' }]];
  T('A message of any length: OK, Cancel and the text’s end are always within reach, in every look', function (t) {
    var ok = 0, was = KOS.settings.get('font', 'sans');
    U.each(LOOKS, function (k) {
      t.step(k[0], function (done) { KOS.settings.set(k[1], function (e) { setTimeout(function () { done(e && e.message); }, 250); }); });
      t['do']('Google’s answer', function () { ok = 0; ui.alert('No picture', GOOGLE, function () { ok++; }); }).wait(80)
        .ok(function () { return reach('Google’s answer'); }, 'OK is in sight')
        .ok(function () { return toTheEnd('Google’s answer', 'image 14.'); }, 'read to its end')
        .tap('OK').noOverlay().ok(function () { return ok === 1 || ok + ' times'; }, 'put away, and said so once');
      t['do']('one word of 3,990 letters', function () { ui.alert(WORD, WORD); }).wait(80)
        .ok(function () { return reach('one word'); }, 'OK is in sight').tap('OK').noOverlay();
      t['do']('a question about a very long name', function () { ok = 0; ui.confirm('Delete “' + GOOGLE + '”?', GOOGLE + GOOGLE, 'Delete', function () { ok++; }, true); }).wait(80)
        .ok(function () { return reach('the question'); }, 'both buttons are in sight')
        .ok(function () { var s = box().querySelector('h2').textContent; return s.length <= 81 && /^Delete “You exceeded.*…”\?$/.test(s) || s; }, 'the question is whole, the name in it shortened')
        .tap('Cancel').noOverlay().ok(function () { return ok === 0; }, 'nothing was done');
      t['do']('a name asked for, with all of that over the field', function () { ui.prompt('Rename “' + WORD + '”', { value: WORD, message: 'Up to 60 letters.', max: 60 }, function () {}); }).wait(500)
        .ok(function () { return reach('the field'); }, 'its buttons are in sight over the keyboard').tap('Cancel').noOverlay();
      t['do']('a short one', function () { ui.alert('No picture', 'Try other words.'); })
        .ok(function () { return !box().querySelector('.dialog-body') && reach('a short one'); }, 'as it always was').tap('OK').noOverlay();
    });
    t.step('as before', function (done) { KOS.settings.set({ textScale: 1, bigTargets: false, scrollMode: 'finger', oneHand: 'off', font: was }, function () { done(); }); });
  });

  T('A tap beside a message puts it away too, but not the second tap of a double one; a long passing message is cut', function (t) {
    var n = 0;
    function beside() { var s = document.querySelectorAll('#overlay .scrim'); s[s.length - 1].click(); }
    t['do']('a message', function () { n = 0; ui.alert('ST', 'Something', function () { n++; }); beside(); })
      .ok(function () { return !!box() && n === 0; }, 'still there: nobody has read it')
      .wait(800)['do']('beside it', beside).noOverlay().ok(function () { return n === 1 || n; }, 'and what waited for it goes on');
    t['do']('a passing one', function () { ui.toast(GOOGLE); })
      .ok(function () { var e = document.getElementById('toast'), s = e.textContent; return s.length <= 220 && /…$/.test(s) && e.getBoundingClientRect().top > window.innerHeight * 0.4 || s.length + ' letters from ' + Math.round(e.getBoundingClientRect().top); }, 'some lines, not a page');
  });

  T('Back to a long page: where one was reading, also when it draws itself again late, is shorter now, or a finger is quicker', function (t) {
    var at = 0;
    function sc() { return ST.layer().querySelector('.body'); }
    function low() { var s = sc(); s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) * 0.6); at = s.scrollTop; }
    function same() { return Math.abs(sc().scrollTop - at) <= 2 || 'it is at ' + sc().scrollTop + ', it was at ' + at; }
    // page by page, the buttons are at the foot of what is seen
    function buttons() {
      var b = sc().querySelector('.pager'), r = b && b.offsetWidth && b.getBoundingClientRect(), s = sc().getBoundingClientRect();
      return !r || r.bottom <= s.bottom && r.bottom > s.bottom - 40 || 'the page buttons end at ' + Math.round(r.bottom) + ', the page at ' + Math.round(s.bottom);
    }
    // off the page and on again after half a second, as a list does that asks the kernel first
    function late(then) {
      var inner = sc().firstChild, kids = [];
      while (inner.firstChild) { kids.push(inner.firstChild); inner.removeChild(inner.firstChild); }
      setTimeout(function () { then(inner, kids); }, 500);
    }
    function all(inner, kids) { for (var i = 0; i < kids.length; i++) inner.appendChild(kids[i]); }
    KOS.util.each(['settings', 'store'], function (id) {
      t.launch(id).until(function () { var s = sc(); return s && s.scrollHeight > s.clientHeight * 1.4; }, id + ', a long page', 15000)
        ['do']('down', low).ok(function () { return at > 40 || 'only ' + at; }, 'well down')
        ['do']('another app over it', function () { KOS.shell.launch('clock', null, { stack: true }); }).wait(300)
        .ok(function () { return sc().scrollTop === 0 || 'the new page is at ' + sc().scrollTop; }, 'the new page begins at its top')
        ['do']('back', function () { KOS.shell.back(); }).ok(same, id + ': the same place, at once').wait(700).ok(same, 'and it stays').ok(buttons, 'with its page buttons');
    });
    t.launch('settings').until(function () { var s = sc(); return s.scrollHeight > s.clientHeight * 1.4; }, 'a long page')['do']('down', low)
      ['do']('over it', function () { KOS.shell.launch('clock', null, { stack: true }); }).wait(200)
      ['do']('back, and its rows come late', function () { KOS.shell.back(); late(all); })
      .ok(function () { return sc().scrollTop === 0; }, 'nothing there yet').wait(1300).ok(same, 'the same place once they are there').ok(buttons, 'and the page buttons')
      ['do']('over it', function () { KOS.shell.launch('clock', null, { stack: true }); }).wait(200)
      ['do']('back, late, and a finger is quicker', function () {
        KOS.shell.back(); late(all);
        var e = document.createEvent('Event'); e.initEvent('touchstart', true, true); e.touches = [{ clientX: 5, clientY: 300 }]; document.dispatchEvent(e);
      }).wait(1500).ok(function () { return sc().scrollTop === 0 || 'it moved under the finger, to ' + sc().scrollTop; }, 'then it stays where the finger has it')
      ['do']('down', low)['do']('over it', function () { KOS.shell.launch('clock', null, { stack: true }); }).wait(200)
      ['do']('back, and only two rows are left', function () { KOS.shell.back(); late(function (inner, kids) { all(inner, kids.slice(0, 2)); }); }).wait(4000)
      .ok(function () { return sc().scrollTop <= Math.max(0, sc().scrollHeight - sc().clientHeight); }, 'no further than its end')
      ['do']('two pages over it, and home in between', function () { KOS.shell.launch('clock', null, { stack: true }); KOS.shell.back(); KOS.shell.home(true); }).wait(700)
      .ok(function () { return KOS.shell.current === null; }, 'Home is left alone');
  });

  T('Something scrolls the frame round the pages: it is back at once', function (t) {
    var low = null, os = document.getElementById('os'), view = document.getElementById('view');
    function still() { return os.scrollTop + '/' + os.scrollLeft + '/' + view.scrollTop + '/' + window.pageYOffset; }
    function below(where) {
      // (a thing that takes the focus, and not a field: on the Kindle this test's own field stood there for
      // longer than the runner waits before it calls a control out of reach, "“” is 60 px past the edge of
      // div., and nothing scrolls there": 28 Dec 2026. The runner is right about a field; this is none.)
      low = ui.h('div', { style: 'position:absolute;left:0;bottom:-60px;width:40px;height:40px' });
      low.setAttribute('tabindex', '0');
      where.appendChild(low);
      where.scrollTop = 2;
      if (!where.scrollTop) throw new Error('it can’t be scrolled: this test looks at nothing');
    }
    t.home()['do']('something below the bar that takes the focus', function () { below(os); })
      .until(function () { return still() === '0/0/0/0' || still(); }, 'the frame is where it was', 2000)
      ['do']('it is gone to', function () { low.scrollIntoView(); try { low.focus(); } catch (e) {} })
      .until(function () { return still() === '0/0/0/0' || still(); }, 'and again', 2000)
      ['do']('away', function () { os.removeChild(low); })
      .launch('clock')['do']('one below the page', function () { below(view); })
      .until(function () { return still() === '0/0/0/0' || still(); }, 'the pages too', 2000)
      ['do']('away', function () { view.removeChild(low); })
      .ok(function () { return Math.abs(view.getBoundingClientRect().top - os.getBoundingClientRect().top) < 0.01; }, 'the page begins at the top of the screen');
  });

  T('Two dialogs, the lower one closed first: Back still closes the one on top', function (t) {
    var low = null, high = 0;
    t.launch('clock')['do']('one over the other', function () {
      low = ui.sheet('ST low', function (el) { el.appendChild(ui.h('p', { text: 'low' })); });
      ui.sheet('ST high', function (el) { el.appendChild(ui.h('p', { text: 'high' })); }, { onclose: function () { high++; } });
      low();
    }).ok(function () { return document.querySelectorAll('#overlay .sheet').length === 1 && ui.hasOverlay(); }, 'the upper one is left')
      .back().ok(function () { return high === 1 && !ui.hasOverlay() && KOS.shell.current === 'clock' || high + ' ' + ui.hasOverlay(); }, 'Back closes it, and nothing else')
      ['do']('closed twice', function () { low(); }).ok(function () { return !ui.hasOverlay(); }, 'nothing happens').noOverlay();
  });
})();

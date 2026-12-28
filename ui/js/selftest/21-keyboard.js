/* The on-screen keyboard (keyboard.js, sdk/kos-field.js): it opens on every
 * field (Find, Settings, a ui.prompt dialog, Notes and its [[ picker; Store
 * apps in 70-sdk.js), the page makes room for it, every key does what it
 * says (letters, Shift and Caps lock, the number and symbol pages, Delete,
 * Space, Enter, the arrows, Hide), holds (accents, delete a word, caps
 * lock), suggestions and the words it learns, the fast E-Ink refresh it asks
 * the Kindle for, and its Settings page (on or off, layout, key size,
 * suggestions, capitals, fast refresh, forgetting learned words).
 *
 * Keys are tapped the way the Self-test taps anything (a click with no press
 * before it); a hold is a press, a wait and a release.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var KB = KOS.keyboard, F = window.KOSField;
  var T = function (name, fn, o) { ST.test('Keyboard', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var TRY = 'Try the keyboard here';
  var FIND = 'Search apps, notes, tasks, events…';

  // every character key is one control; so is every suggestion
  ST.alike('keyboard', /^Key .+$/, 'a character key');
  ST.alike('keyboard', /^Suggestion /, 'a suggestion');

  function kbd() { return document.getElementById('kbd'); }
  function keyEl(label) { return ST['find']({ text: label, 'in': '#kbd' }); }
  function key(t, label) { return t.tap({ text: label, 'in': '#kbd' }, 'key ' + label); }
  // a word, one key at a time (capitals come from Shift or the auto-capitals)
  function keys(t, s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      key(t, c === ' ' ? 'Space' : 'Key ' + c.toLowerCase());
    }
    return t;
  }
  function field(ph) {
    var ins = document.querySelectorAll('input, textarea');
    for (var i = 0; i < ins.length; i++) if (ins[i].getAttribute('placeholder') === ph && ins[i].offsetWidth) return ins[i];
    return null;
  }
  // focus a field the way an app does (the keyboard opens on it)
  function focus(t, ph, value) {
    return t.step('focus “' + ph + '”', function (done) {
      var el = field(ph);
      if (!el) return done('no field “' + ph + '” (screen: ' + ST.textIn().slice(0, 120) + ')');
      ST.typed(el);
      if (value !== undefined) { el.value = value; }
      el.focus();
      if (value !== undefined) F.setCaret(el, value.length);
      done();
    }).until(function () { var tg = KB.target(); return KB.shown() && tg && tg.el === field(ph); }, 'the keyboard opened on “' + ph + '”');
  }
  function value(ph) { var el = field(ph); return el ? el.value : null; }
  function hasValue(t, ph, want) {
    return t.until(function () { return value(ph) === want; }, '“' + ph + '” says “' + want + '”', 3000)
      .note(function () { return 'value: ' + JSON.stringify(value(ph)); });
  }
  function sugWords() {
    var out = [], c = kbd() ? kbd().querySelectorAll('.kb-w') : [];
    for (var i = 0; i < c.length; i++) if (ST.norm(c[i].textContent)) out.push(ST.norm(c[i].textContent));
    return out;
  }
  function rect(el) { return el.getBoundingClientRect(); }
  // the keyboard is open and the page made room for it
  function roomMade(t) {
    return t.ok(function () {
      var k = kbd(), h = k.offsetHeight, H = window.innerHeight, view = document.getElementById('view');
      if (!/(^| )kb-on( |$)/.test(document.body.className)) return false;
      if (h > Math.ceil(0.46 * H)) throw new Error('the keyboard is ' + h + 'px of ' + H);
      if (Math.round(rect(k).bottom) !== H) throw new Error('it doesn’t sit on the bottom edge');
      if (Math.round(rect(view).bottom) !== H - h) throw new Error('the page ends at ' + rect(view).bottom + ', the keyboard starts at ' + (H - h));
      var silk = document.getElementById('silk');
      if (silk && silk.offsetHeight) throw new Error('the bottom bar still shows');
      return true;
    }, 'the page ends where the keyboard starts; the bottom bar is hidden');
  }
  function closed(t) {
    return t.until(function () { return !KB.shown(); }, 'the keyboard closed', 3000).ok(function () {
      var silk = document.getElementById('silk'), view = document.getElementById('view');
      return !/(^| )kb-on( |$)/.test(document.body.className) && (!silk || silk.offsetHeight > 0) && !view.style.bottom;
    }, 'the page and the bottom bar are back');
  }
  function openTry(t) {
    return t.launch('settings', { section: 'keyboard' }).until(function () { return !!field(TRY); }, 'the Keyboard page is open');
  }

  T('Find: the keyboard opens, the page makes room, typing searches, Hide puts it away', function (t) {
    t.tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .until(function () { return KB.shown() && KB.target() && KB.target().el === field(FIND); }, 'the keyboard opened on Find’s field');
    roomMade(t)
      .ok(function () { var el = field(FIND); return el.readOnly && F.claimed(el); }, 'the field is ours: read-only, so the Kindle’s own keyboard stays shut')
      .ok(function () {
        var c = document.querySelector('.kb-caret'), r = rect(field(FIND)), cr = rect(c);
        return c.style.display !== 'none' && cr.left >= r.left && cr.right <= r.right && cr.top >= r.top && cr.bottom <= r.bottom;
      }, 'the caret is drawn inside the field')
      .ok(function () { return KB.shiftState() === 0; }, 'a search starts in small letters');
    keys(t, 'calc');
    hasValue(t, FIND, 'calc')
      .see('Calculator')
      .ok(function () { var r = rect(field(FIND)); return r.bottom <= rect(kbd()).top; }, 'the field is above the keyboard');
    key(t, 'Hide the keyboard');
    closed(t).ok(function () { return document.activeElement !== field(FIND); }, 'the field let go of the focus');
  });

  T('Every key: letters, capitals, Shift, Caps lock, numbers, symbols, Delete, the arrows, Space, Enter', function (t) {
    var X = ST.ex;
    X.begin(t);
    X.openSettings(t, 'Keyboard');
    focus(t, TRY, '')
      .ok(function () { return KB.shiftState() === 1; }, 'a capital to start with');
    keys(t, 'hi');
    hasValue(t, TRY, 'Hi')
      .ok(function () { return KB.shiftState() === 0; }, 'Shift lets go after one letter');
    key(t, 'Key .');
    key(t, 'Space');
    t.ok(function () { return KB.shiftState() === 1; }, 'a capital after a full stop');
    keys(t, 'ok');
    hasValue(t, TRY, 'Hi. Ok');
    key(t, 'Delete');
    hasValue(t, TRY, 'Hi. O');
    key(t, 'Shift');
    t.ok(function () { return KB.shiftState() === 1; }, 'Shift is on').wait(450);
    key(t, 'Shift');
    t.ok(function () { return KB.shiftState() === 0; }, 'a second (slow) tap turns it off')
      .do('Shift tapped twice quickly', function () { var s = keyEl('Shift'); s.click(); s.click(); })
      .ok(function () { return KB.shiftState() === 2 && !!keyEl('Caps lock'); }, 'a double tap locks the capitals');
    keys(t, 'ab');
    hasValue(t, TRY, 'Hi. OAB')
      .ok(function () { return KB.shiftState() === 2; }, 'Caps lock stays on');
    key(t, 'Caps lock');
    t.ok(function () { return KB.shiftState() === 0 && !!keyEl('Shift'); }, 'a tap unlocks it');
    keys(t, 'c');
    key(t, 'Numbers and symbols');
    t.ok(function () { return KB.page() === '123' && !!keyEl('Key 1') && !keyEl('Key q'); }, 'the number page');
    key(t, 'Key 1');
    key(t, 'More symbols');
    t.ok(function () { return KB.page() === 'sym' && !!keyEl('Key #'); }, 'the symbol page');
    key(t, 'Key #');
    key(t, 'Numbers');
    t.ok(function () { return KB.page() === '123'; }, 'back to numbers');
    key(t, 'Letters');
    t.ok(function () { return KB.page() === 'abc' && !!keyEl('Key q'); }, 'back to letters');
    hasValue(t, TRY, 'Hi. OABc1#');
    key(t, 'Move left');
    key(t, 'Move left');
    t.ok(function () { return F.caret(field(TRY)).s === 8; }, 'the arrows move the caret');
    keys(t, 'x');
    hasValue(t, TRY, 'Hi. OABcx1#');
    key(t, 'Move right');
    t.ok(function () { return F.caret(field(TRY)).s === 10; }, 'and back');
    key(t, 'Enter');
    hasValue(t, TRY, 'Hi. OABcx1#')
      .ok(function () { return KB.shown(); }, 'Enter in a one-line field adds nothing and keeps the keyboard');
    key(t, 'Hide the keyboard');
    closed(t);
    X.end(t);
  });

  // A finger, not a click: down on the key's own drawing (Shift's icon),
  // up on whatever is there once the key has redrawn. On the real Kindle
  // Shift and 123 hid the keyboard (2026-12-17): the node pressed was gone
  // from the keyboard when the finger lifted, so it counted as a tap outside.
  function press(t, label, what) {
    return t.step('a finger presses ' + label, function (done) {
      var el = keyEl(label);
      if (!el) return done('no key ' + label);
      var inner = el.querySelector('svg, path') || el, r = el.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      ST.mouse(inner, 'mousedown', x, y);
      setTimeout(function () {
        var now = document.elementFromPoint(x, y) || kbd();
        ST.mouse(now, 'mouseup', x, y);
        setTimeout(function () { done(); }, 250); // past the release check (40 ms)
      }, 120);
    }).ok(function () { return KB.shown() || 'the keyboard closed after ' + label; }, what);
  }
  T('A finger on Shift, 123 and ABC keeps the keyboard up while the keys redraw', function (t) {
    openTry(t);
    focus(t, TRY, '');
    press(t, 'Shift', 'Shift redraws its icon; the keyboard stays');
    press(t, 'Numbers and symbols', '123 redraws every key; the keyboard stays')
      .ok(function () { return KB.page() === '123' || 'page ' + KB.page(); }, 'the number page is up');
    press(t, 'Letters', 'ABC; the keyboard stays')
      .ok(function () { return KB.page() === 'abc' || 'page ' + KB.page(); }, 'the letters are back')
      .wait(600); // a click within 500 ms of a press is the touch's own echo, ignored
    key(t, 'Hide the keyboard');
    closed(t);
  });

  T('Holds: accents, deleting a word, Caps lock', function (t) {
    var X = ST.ex;
    X.begin(t);
    openTry(t);
    focus(t, TRY, '');
    keys(t, 'a');
    t.hold({ text: 'Key e', 'in': '#kbd' })
      .until(function () { return !!document.querySelector('#kbd .kb-pop'); }, 'holding e shows its accents')
      .ok(function () { return !!ST['find']({ text: 'Key é', 'in': '.kb-pop' }) && !!ST['find']({ text: 'Key ê', 'in': '.kb-pop' }); }, 'é and ê are there')
      .wait(550)
      .tap({ text: 'Key é', 'in': '.kb-pop' }, 'tap é');
    hasValue(t, TRY, 'Aé')
      .ok(function () { return !document.querySelector('#kbd .kb-pop'); }, 'the accents closed');
    focus(t, TRY, 'one two');
    t.hold({ text: 'Delete', 'in': '#kbd' })
      .until(function () { return /^one ?$/.test(value(TRY)); }, 'holding Delete deletes the word “two”', 3000)
      .wait(550)
      .hold({ text: 'Shift', 'in': '#kbd' })
      .ok(function () { return KB.shiftState() === 2; }, 'holding Shift locks the capitals')
      .wait(550);
    key(t, 'Caps lock');
    t.ok(function () { return KB.shiftState() === 0; }, 'unlocked');
    key(t, 'Hide the keyboard');
    closed(t);
    X.end(t);
  });

  T('A message stands just above the keys, and comes down with them', function (t) {
    var X = ST.ex;
    X.begin(t);
    openTry(t);
    focus(t, TRY, '');
    function gap() { // from the message down to what it stands on, in rem
      var m = document.getElementById('toast').getBoundingClientRect(), k = document.getElementById('kbd'), s = document.getElementById('silk');
      var on = k && k.offsetHeight ? k : s;
      return (on.getBoundingClientRect().top - m.bottom) / parseFloat(getComputedStyle(document.documentElement).fontSize);
    }
    t.do('a message, with the keyboard up', function () { KOS.ui.toast('A message', 20000); })
      .until(function () { return Math.abs(gap() - 1) < 0.1 || 'it stands ' + gap().toFixed(2) + ' rem above the keys'; }, 'it stands 1 rem above the keys', 3000)
      .ok(function () { return document.getElementById('toast').getBoundingClientRect().top > 0; }, 'and all of it is on the screen');
    key(t, 'Hide the keyboard');
    closed(t)
      .until(function () { return Math.abs(gap() - 1) < 0.1 || 'it stands ' + gap().toFixed(2) + ' rem above the bar'; }, 'without the keys it stands 1 rem above the bar', 3000)
      .do('put it away', function () { KOS.ui.untoast(); });
    // The next one is in its place from its first moment: it came up where the
    // last one had been and moved a quarter of a second later (2026-12-24)
    function atOnce(what) {
      t.ok(function () {
        KOS.ui.untoast();
        KOS.ui.toast('At once', 20000);
        var g = gap();
        return Math.abs(g - 1) < 0.1 || 'it came up ' + g.toFixed(2) + ' rem above ' + what;
      }, 'a new one comes up 1 rem above ' + what + ' at once');
      t.do('put it away', function () { KOS.ui.untoast(); });
    }
    focus(t, TRY, '');
    atOnce('the keys');
    key(t, 'Hide the keyboard');
    closed(t);
    atOnce('the bar');
    X.end(t);
  });

  // A finger on the date takes the focus off the title first: the calendar
  // was then measured in the room above keys on their way out (2026-12-23).
  T('A calendar opened over the keyboard has rows as tall as without it', function (t) {
    var X = ST.ex, rows = [];
    X.begin(t);
    function row() { var d = document.querySelector('#overlay .sheet td'); return d ? d.offsetHeight : 0; }
    function open(keys) {
      t.launch('calendar').tap('New event');
      if (keys) t.until(function () { return !!document.getElementById('kbd') && document.getElementById('kbd').offsetHeight > 0; }, 'the keyboard is up for the title', 4000);
      else t.do('put the keyboard away', function () { document.activeElement.blur(); KOS.keyboard.hide(); });
      t.do('tap the date, as a finger does', function () {
        if (document.activeElement) document.activeElement.blur();
        ST.layer().querySelector('.pick-f, .pick-field, [aria-label^="Date"]').click();
      })
        .until(function () { return row() > 0; }, 'the calendar', 3000)
        .do('measure a row', function () { rows.push(row()); });
      t.home();
    }
    open(true);
    open(false);
    t.ok(function () { return Math.abs(rows[0] - rows[1]) < 2 || rows[0] + ' px over the keyboard, ' + rows[1] + ' without'; }, 'the rows are equally tall');
    X.end(t);
  });

  T('Suggestions finish words, learn new ones, switch off, and are forgotten', function (t) {
    var X = ST.ex;
    X.begin(t);
    t.do('start with nothing learned', function () { KB.forget(); });
    openTry(t);
    focus(t, TRY, '');
    keys(t, 'zanzibar ');
    hasValue(t, TRY, 'Zanzibar ')
      .until(function () { return KB.learnedCount() >= 1; }, 'the word was learned')
      .kv('keyboard', 'learned', function (v) { return !!(v && v.Zanzibar); }, 9000);
    keys(t, 'za');
    t.until(function () { return sugWords()[0] === 'Zanzibar'; }, 'the learned word comes first for “za”', 3000)
      .note(function () { return 'suggestions: ' + sugWords().join(', '); });
    key(t, 'Suggestion Zanzibar');
    hasValue(t, TRY, 'Zanzibar Zanzibar ');
    keys(t, 'tom');
    t.until(function () { return sugWords().indexOf('tomorrow') >= 0; }, '“tomorrow” is offered for “tom”', 3000);
    key(t, 'Suggestion tomorrow');
    hasValue(t, TRY, 'Zanzibar Zanzibar tomorrow ')
      .tap('switch Suggestions')
      .setting('keyboard.suggest', function (v) { return v === false; });
    focus(t, TRY);
    keys(t, 'za');
    t.wait(300).ok(function () { return sugWords().length === 0; }, 'with Suggestions off the bar stays empty')
      .tap('switch Suggestions')
      .setting('keyboard.suggest', function (v) { return v === true; });
    key(t, 'Hide the keyboard');
    closed(t)
      .see('learned from what you type')
      .tap('Forget learned words')
      .see('Forget learned words?')
      .tap('Forget')
      .toast('Forgotten')
      .ok(function () { return KB.learnedCount() === 0; }, 'nothing learned now')
      .kv('keyboard', 'learned', function (v) { return !!v && Object.keys(v).length === 0; })
      .see('None yet.');
    X.end(t);
  });

  T('Capital letters and Fast key refresh switch; each key asks for a fast refresh of a small area', function (t) {
    var X = ST.ex;
    X.begin(t);
    openTry(t)
      .tap('switch Capital letters')
      .setting('keyboard.autoCaps', function (v) { return v === false; });
    focus(t, TRY, '')
      .ok(function () { return KB.shiftState() === 0; }, 'no capital at the start now');
    key(t, 'Hide the keyboard');
    t.tap('switch Capital letters')
      .setting('keyboard.autoCaps', function (v) { return v === true; })
      .do('ask for the refresh in the simulator too', function () { KB.forceFast = true; });
    X.clearDevice(t);
    focus(t, TRY, '');
    keys(t, 'q');
    X.device(t, 'a fast refresh of the key and the field', function (calls) {
      for (var i = 0; i < calls.length; i++) {
        var m = /^refresh fast (\d+),(\d+) (\d+)x(\d+)$/.exec(calls[i]);
        // smaller than the panel: only the key, the suggestions and the field
        if (m && +m[3] > 0 && +m[4] > 0 && +m[4] < 1448) return true;
      }
      return false;
    });
    key(t, 'Hide the keyboard');
    t.tap('switch Fast key refresh')
      .setting('keyboard.fast', function (v) { return v === false; });
    X.clearDevice(t);
    focus(t, TRY, '');
    keys(t, 'w');
    t.wait(700);
    X.device(t, 'nothing (Fast key refresh is off)', function (calls) {
      for (var i = 0; i < calls.length; i++) if (/^refresh fast /.test(calls[i])) return false;
      return true;
    });
    key(t, 'Hide the keyboard');
    t.tap('switch Fast key refresh')
      .setting('keyboard.fast', function (v) { return v === true; })
      .do('back to no refresh in the simulator', function () { KB.forceFast = false; });
    X.end(t);
  });

  T('Layouts and key sizes; it fits big text and large tap targets', function (t) {
    var X = ST.ex, heights = {};
    function row(label) { var k = keyEl(label); return k ? Math.round(rect(k).top) : -1; }
    // the rows sit evenly between the edges
    function even() {
      var k = kbd(), kr = rect(k), ks = k.querySelectorAll('.kb-k'), x0 = 1e9, x1 = -1;
      for (var i = 0; i < ks.length; i++) {
        if (ks[i].parentNode.className.indexOf('kb-sug') >= 0) continue;
        var r = rect(ks[i]);
        x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right);
      }
      var l = Math.round(x0 - kr.left), rr = Math.round(kr.right - x1);
      if (Math.abs(l - rr) > 1) throw new Error('margins ' + l + ' and ' + rr);
      return true;
    }
    X.begin(t);
    openTry(t);
    X.tapSeg(t, 'Layout', 'QWERTZ');
    t.setting('keyboard.layout', function (v) { return v === 'qwertz'; });
    focus(t, TRY, '');
    t.ok(function () { return row('Key z') === row('Key q') && row('Key y') > row('Key q'); }, 'QWERTZ: z on the top row, y on the bottom')
      .ok(even, 'the keys sit evenly between the edges');
    key(t, 'Hide the keyboard');
    X.tapSeg(t, 'Layout', 'AZERTY');
    t.setting('keyboard.layout', function (v) { return v === 'azerty'; });
    focus(t, TRY, '');
    t.ok(function () { return row('Key a') === row('Key z') && row('Key m') === row('Key q') && row('Key w') > row('Key q'); }, 'AZERTY: a z on top, q and m in the middle, w below')
      .ok(even, 'the keys sit evenly between the edges');
    key(t, 'Hide the keyboard');
    X.tapSeg(t, 'Layout', 'QWERTY');
    t.setting('keyboard.layout', function (v) { return v === 'qwerty'; });
    var sizes = ['Compact', 'Normal', 'Tall'];
    for (var i = 0; i < sizes.length; i++) (function (s) {
      X.tapSeg(t, 'Key size', s);
      t.setting('keyboard.size', function (v) { return v === s.toLowerCase(); });
      focus(t, TRY, '');
      t['do']('measure ' + s, function () { heights[s] = kbd().offsetHeight; });
      roomMade(t);
      key(t, 'Hide the keyboard');
    })(sizes[i]);
    t.ok(function () { return heights.Compact < heights.Normal && heights.Normal < heights.Tall; }, 'Compact < Normal < Tall')
      .note(function () { return 'heights: ' + JSON.stringify(heights); });
    X.set(t, { textScale: 1.4, bigTargets: true }, 'the biggest text and large targets, with tall keys');
    openTry(t);
    focus(t, TRY, '');
    roomMade(t)
      .ok(function () {
        var bar = kbd().querySelector('.kb-sug'), cells = bar.querySelectorAll('.kb-k'), k = keyEl('Key q');
        for (var i = 0; i < cells.length; i++) if (cells[i].offsetHeight !== bar.offsetHeight) throw new Error('a cell is ' + cells[i].offsetHeight + 'px in a ' + bar.offsetHeight + 'px bar');
        return bar.offsetHeight <= k.offsetHeight;
      }, 'the suggestion bar (every cell, empty ones too) is never taller than a key')
      .ok(even, 'the keys still sit evenly');
    // a long suggestion in a third of the bar: smaller letters, never an ellipsis
    // ("weekend" and "weekday" were cut at the largest text: seen in a picture of Find, 27 Dec 2026)
    keys(t, 'week');
    t.until(function () { var w = sugWords().join(', ').toLowerCase(); return /weekend/.test(w) && /weekday/.test(w) || w; }, '\u201cweekend\u201d and \u201cweekday\u201d are offered for \u201cweek\u201d (with a capital, at a sentence\u2019s start)', 3000)
      .ok(function () {
        var c = kbd().querySelectorAll('.kb-w'), i, r, range, w, sizes = {};
        for (i = 0; i < c.length; i++) sizes[window.getComputedStyle(c[i]).fontSize] = 1;
        if (Object.keys(sizes).length > 1) return 'the three stand in letters of ' + Object.keys(sizes).join(' and ');
        for (i = 0; i < c.length; i++) {
          if (!ST.norm(c[i].textContent)) continue;
          if (c[i].scrollWidth > c[i].clientWidth) return '\u201c' + c[i].textContent + '\u201d is ' + c[i].scrollWidth + ' wide in ' + c[i].clientWidth + ': cut';
          range = document.createRange(); range.selectNodeContents(c[i]); w = range.getBoundingClientRect(); r = rect(c[i]);
          if (Math.abs((w.left - r.left) - (r.right - w.right)) > 2) return '\u201c' + c[i].textContent + '\u201d stands ' + Math.round(w.left - r.left) + ' from the left and ' + Math.round(r.right - w.right) + ' from the right';
          if (parseFloat(window.getComputedStyle(c[i]).fontSize) < 0.6 * parseFloat(window.getComputedStyle(document.documentElement).fontSize)) return '\u201c' + c[i].textContent + '\u201d is too small to read';
        }
        return true;
      }, 'each is whole, in the middle of its cell, all three in letters of one size, and still large enough to read');
    key(t, 'Hide the keyboard');
    t['do']('the try field is empty again', function () { var f = field(TRY); if (f) f.value = ''; });
    X.end(t);
  });

  T('A dialog moves up above the keyboard; a web address gets a / key', function (t) {
    var got = null;
    t.home()
      .do('open a ui.prompt for a web address', function () {
        KOS.ui.prompt('Self-test address', { type: 'url', placeholder: 'https://example.org', ok: 'Add' }, function (v) { got = v; });
      })
      .until(function () { return KB.shown() && KB.target() && KB.target().el === field('https://example.org'); }, 'the keyboard opened on the dialog’s field')
      .ok(function () {
        var d = document.querySelector('#overlay .dialog'), k = rect(kbd());
        return rect(d).bottom <= k.top - 0.5 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16);
      }, 'the whole dialog is above the keyboard')
      .ok(function () { return KB.shiftState() === 0 && !!keyEl('Key /'); }, 'no capitals, and a / key next to Space');
    keys(t, 'a');
    key(t, 'Key /');
    key(t, 'Enter');
    t.until(function () { return got === 'a/'; }, 'Enter added it (the dialog’s own Enter)')
      .noOverlay()
      // and the dialog's own button
      .do('open it again', function () {
        got = null;
        KOS.ui.prompt('Self-test address', { type: 'url', placeholder: 'https://example.org', ok: 'Add' }, function (v) { got = v; });
      })
      .type('https://example.org', 'example.org/b')
      .tap('Add')
      .until(function () { return got === 'example.org/b'; }, 'Add added it')
      .noOverlay();
    closed(t);
  });

  T('Notes: [[ through the keys opens the picker, and the keyboard stays up for both fields', function (t) {
    var D = ST.daily, saved = null, closes = 0, off = null;
    t.step('keep the notes', function (done) { KOS.kv('notes').get('items', function (e, v) { saved = v || []; done(); }, []); });
    D.put(t, 'notes', 'items', []);
    t.launch('notes')
      .tap('$.empty .btn', 'New note')
      .until(function () { return !!document.querySelector('#view textarea'); }, 'the editor is open')
      .step('focus the note', function (done) {
        var ta = document.querySelector('#view textarea');
        ST.typed(ta);
        ta.focus();
        off = KB.onChange(function (on) { if (!on) closes++; });
        done();
      })
      .until(function () { return KB.shown() && KB.target().el === document.querySelector('#view textarea'); }, 'the keyboard opened on the note')
      .ok(function () { return !!keyEl('New line'); }, 'Enter is New line in a note');
    keys(t, 'ho');
    key(t, 'New line');
    t.ok(function () { return document.querySelector('#view textarea').value === 'Ho\n'; }, 'New line adds a line break');
    key(t, 'Delete');
    key(t, 'Space');
    key(t, 'Numbers and symbols');
    key(t, 'More symbols');
    key(t, 'Key [');
    key(t, 'Key [');
    t.until(function () { var tg = KB.target(); return tg && tg.el && tg.el.getAttribute('placeholder') === 'Search, or a new title'; }, 'the picker’s field took the keyboard')
      .ok(function () { return KB.page() === 'abc' && KB.shiftState() === 0; }, 'letters, small (a search)');
    keys(t, 'plan');
    key(t, 'Enter');
    t.until(function () { var ta = document.querySelector('#view textarea'); return ta && ta.value === 'Ho [[plan]]'; }, 'the link is in the note')
      .until(function () { return KB.shown() && KB.target().el === document.querySelector('#view textarea'); }, 'the keyboard is back on the note')
      .ok(function () { return F.caret(document.querySelector('#view textarea')).s === 11; }, 'the caret is after the link')
      .ok(function () { return closes === 0; }, 'the keyboard never closed in between (no extra E-Ink redraws)')
      .do(function () { if (off) off(); });
    key(t, 'Hide the keyboard');
    closed(t).home()
      .step('put the notes back', function (done) { KOS.kv('notes').put('items', saved, function () { done(); }); });
  });

  T('A tap elsewhere, Home or another app closes it', function (t) {
    function openFind() {
      return t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KB.shown(); }, 'the keyboard is open on Find');
    }
    openFind()
      .step('a tap on the page, away from the field', function (done) {
        var b = ST.layer().querySelector('.bar-t') || ST.layer();
        ST.mouse(b, 'mousedown'); ST.mouse(b, 'mouseup');
        done();
      });
    closed(t).home();
    openFind().home();
    closed(t);
    openFind().launch('calculator');
    closed(t).home();
  });

  T('Brackets, slashes and the @ stand as high as the digits on their keys', function (t) {
    var X = ST.ex;
    X.begin(t);
    X.openSettings(t, 'Keyboard');
    focus(t, TRY, '');
    key(t, 'Numbers and symbols');
    t.ok(function () {
      var cells = document.querySelectorAll('#kbd .kb-keys .kb-k'), said = {}, i, c;
      for (i = 0; i < cells.length; i++) said[cells[i].textContent] = parseFloat(cells[i].style.lineHeight);
      if (!said['0'] || !said['(']) return 'no digits or no bracket';
      // what hangs below the line gets a shorter line, so it stands higher
      if (!(said['('] < said['0'] && said[')'] < said['0'] && said['@'] < said['0'])) return 'not lifted: ' + said['0'] + ' ' + said['('] + ' ' + said['@'];
      if (said['-'] !== said['0'] || said[','] !== undefined && said[','] !== said['.']) return 'a dash or a comma moved';
      c = window.getComputedStyle(cells[0]);
      var font = c.fontStyle + ' ' + c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily;
      return KOS.ui.inkLift(font, '0') === 0 && KOS.ui.inkLift(font, '(') > 0 || 'inkLift of 0 or ( is wrong';
    }, 'the line of ( ) and @ is shorter than that of 0');
    key(t, 'Hide the keyboard');
    X.end(t);
  });

  T('Switched off, fields are the Kindle’s again; on, they are ours', function (t) {
    var X = ST.ex;
    X.begin(t);
    X.openSettings(t, 'Keyboard')
      .tap('switch KindleOS keyboard')
      .setting('keyboard.on', function (v) { return v === false; })
      .ok(function () { return !field(TRY); }, 'the keyboard’s settings hide')
      .home()
      .ok(function () { return document.querySelectorAll('[data-kos-kbd]').length === 0; }, 'no field is held read-only')
      .tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .wait(300)
      .ok(function () { var el = field(FIND); return !KB.shown() && !el.readOnly && !F.claimed(el); }, 'Find’s field is a normal field: the Kindle’s keyboard opens')
      .home();
    X.openSettings(t, 'Keyboard')
      .tap('switch KindleOS keyboard')
      .setting('keyboard.on', function (v) { return v === true; })
      .until(function () { return !!field(TRY); }, 'the settings are back');
    focus(t, TRY, '');
    key(t, 'Hide the keyboard');
    X.end(t);
  });
})();

/* Contrast: five steps from low to high, for paper and for ink (Settings › Appearance,
 * Quick settings; the setting `contrast`, 2 as it always was).
 *
 * The Kindle's old browser knows no CSS variables, and the greys stand in a few hundred
 * rules of os.css and the apps' own styles. They are only a handful of values, each with one
 * meaning, so a step changes them where they stand: one list says what each becomes. Step 2
 * is the styles as they are written, and costs nothing.
 *
 * What is no grey (thicker lines, bold words) is in os.css under body.c3, .c4 and .c5.
 * The same block is in ui/sdk/kos-sdk.js for the Store's apps (tools/check-css.js holds the
 * two alike).
 */
(function () {
  'use strict';

  // --- tone: the same in ui/js/tone.js and ui/sdk/kos-sdk.js
  // words: what a colour of theirs becomes at steps 1 to 5 (0: as written). On white no step is
  // under 4.5 to 1, nor on black; all are among the 16 greys the screen has.
  var WORDS = {
    '0,0,0': ['#333', 0, 0, 0, 0], // words on white
    '255,255,255': ['#ccc', 0, 0, 0, 0], // words on black
    '68,68,68': ['#666', 0, '#333', '#000', '#000'], // the quiet ones on white
    '187,187,187': ['#999', 0, '#ddd', '#fff', '#fff'], // ... and on black
    '221,221,221': ['#bbb', 0, '#eee', '#fff', '#fff'] // ... on the black tab of a light page
  };
  var LINES = { // the thin lines, by the look they are seen in
    paper: { '119,119,119': ['#aaa', 0, '#444', '#000', '#000'] },
    ink: { '119,119,119': ['#555', 0, '#aaa', '#fff', '#fff'] }
  };
  var SIDES = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
  function rgb(v) {
    var m = /^rgb\((\d+), ?(\d+), ?(\d+)\)$/.exec(v), h;
    if (m) return m[1] + ',' + m[2] + ',' + m[3];
    if (v === 'white') return '255,255,255';
    if (v === 'black') return '0,0,0';
    m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (!m) return '';
    h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    return parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4), 16);
  }
  // the greys of one sheet: [style, property, as written, its colour, a line?]
  function greys(sheet) {
    var out = [];
    function note(st, prop, table, line) {
      var v = st.getPropertyValue(prop), c = v && rgb(v);
      if (c && table[c]) out.push([st, prop, v, c, line]);
    }
    (function walk(rules) {
      for (var i = 0; rules && i < rules.length; i++) {
        var r = rules[i], st = r.style;
        if (!st) { walk(r.cssRules); continue; }
        // (the keyboard's keys are drawn in black and white, quickly: they stay as they are)
        if (/\.kb[d-]/.test(r.selectorText || '')) continue;
        note(st, 'color', WORDS);
        note(st, 'fill', { '68,68,68': 1, '187,187,187': 1 });
        for (var k = 0; k < 4; k++) note(st, SIDES[k], LINES.paper, true);
      }
    })(sheet.cssRules);
    return out;
  }
  // tone(step, dark): every sheet of the page as that step has it. Gives how many greys it set.
  function tone(step, dark) {
    var n = 0, sheets = document.styleSheets, lines = LINES[dark ? 'ink' : 'paper'];
    for (var i = 0; i < sheets.length; i++) {
      var own = sheets[i].ownerNode, key = step + (dark ? 'i' : 'p'), l;
      if (!own || own.kosTone === key || step === 2 && !own.kosGreys) continue;
      try { l = own.kosGreys = own.kosGreys || greys(sheets[i]); } catch (e) { continue; } // (a sheet of another place can't be read)
      own.kosTone = key;
      for (var j = 0; j < l.length; j++) {
        var x = l[j], to = (x[4] ? lines : WORDS)[x[3]][step - 1] || x[2];
        x[0].setProperty(x[1], to, x[0].getPropertyPriority(x[1]));
        n++;
      }
    }
    return n;
  }
  // --- end of tone

  var STEPS = ['Low', 'Normal', 'Medium', 'Strong', 'High'];
  var now = { step: 2, dark: false }, shown = []; // shown: the sliders on the screen
  function there() { shown = shown.filter(function (el) { return document.body.contains(el); }); return shown; }
  KOS.tone = {
    steps: STEPS,
    step: function () { return Math.max(1, Math.min(5, Math.round(KOS.settings.get('contrast', 2)))); },
    // the look as it is set now (shell.applyTheme)
    apply: function () {
      now = { step: KOS.tone.step(), dark: KOS.settings.get('theme') === 'ink' };
      // (changed by a word in Find, a routine or the computer while the sheet is open: it said "Normal" on)
      there().forEach(function (el) { el.put(now.step); });
      return tone(now.step, now.dark);
    },
    // the classes of the page for it: high contrast on paper keeps its old name too
    cls: function () { var s = KOS.tone.step(); return s === 5 && KOS.settings.get('theme') !== 'ink' ? 't-contrast c5' : 't-' + (KOS.settings.get('theme') || 'paper') + ' c' + s; },
    // the slider for it (Quick settings, Settings): the page is drawn anew once, when the finger lifts
    level: function () {
      var el = KOS.ui.level('Contrast', KOS.tone.step(), { min: 1, max: 5, icon: 'contrast', late: true, format: function (v) { return STEPS[v - 1]; } },
        function (v) { KOS.settings.set('contrast', v); KOS.screen.clean(); });
      there().push(el);
      return el;
    }
  };

  // The styles an app brings with it come when it is opened first.
  function late() { if (now.step !== 2) tone(now.step, now.dark); }
  var head = document.getElementsByTagName('head')[0], Watch = window.MutationObserver || window.WebKitMutationObserver;
  if (Watch) new Watch(late).observe(head, { childList: true });
  else head.addEventListener('DOMNodeInserted', function () { setTimeout(late, 0); }, false);
})();

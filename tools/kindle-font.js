// The simulator's pages as the Kindle lays them out, for the tools that
// measure pictures (page-sweep.js, key-ink.js). Two things differ on a PC:
//   - the page: the Kindle's is 1072 px wide with one picture pixel to each
//     page pixel, so lengths round there as they do on the Kindle;
//   - the font: this computer has no Amazon Ember, and Arial's letters sit at
//     another height in their line. The Kindle's own pictures (buttons, chips
//     and segments, 200 of them, 2026-12-22) have the capitals in the middle
//     of the line within 1 px. So: Arial's letters, placed in the line there.
//   - the word under a finger: the Kindle's WebKit has no caret in text that
//     can't be selected (caretRangeFromPoint gives null; holding a word in a
//     book did nothing there while the simulator passed, 2026-12-23);
//   - contains(): asked about a piece of text it says no there, also when the
//     text is inside (the same held word, 2026-12-23).
// dress(dir) puts the font into a THROWAWAY copy of the shell, never ui/.
'use strict';
const fs = require('fs'), path = require('path');
const face = (weight, file) => `@font-face { font-family: "Amazon Ember"; font-weight: ${weight}; src: local("${file}"); ascent-override: 95%; descent-override: 23.4%; line-gap-override: 0%; }`;
// its serif, Bookerly: Georgia's letters, the capitals 2.4 px below the middle
// at 38 px, as measured there
const serif = (weight, file) => face(weight, file).replace('Amazon Ember', 'Bookerly').replace('ascent-override: 95%; descent-override: 23.4%', 'ascent-override: 100%; descent-override: 18.2%');
// Bookerly's figures are even, as high as its capitals; Georgia's hang (a 3, a
// 5) or stand low (a 1), and no figure could be checked up and down in serif,
// nor a "25" over its "minutes". So: Cambria's figures among Georgia's letters.
const figures = (weight, file) => serif(weight, file).replace('src:', 'unicode-range: U+30-39; size-adjust: 104%; src:');
const CARET = '<script>(function () { var f = document.caretRangeFromPoint; if (f) document.caretRangeFromPoint = function (x, y) { var r = f.call(document, x, y), n = r && r.startContainer, e = n && (n.nodeType === 1 ? n : n.parentNode); return e && getComputedStyle(e).webkitUserSelect === "none" ? null : r; }; var c = Node.prototype.contains; Node.prototype.contains = function (n) { return !!n && n.nodeType === 1 && c.call(this, n); }; })();</script>';
exports.WIDTH = 1072;
exports.HEIGHT = 1448;
exports.dress = (dir) => {
  const f = path.join(dir, 'ui', 'index.html'), s = fs.readFileSync(f, 'utf8');
  if (path.resolve(dir) === path.resolve(__dirname, '..')) throw new Error('kindle-font: only for a copy of the shell');
const faces = face('normal', 'Arial') + face('bold', 'Arial Bold') + serif('normal', 'Georgia') + serif('bold', 'Georgia Bold') +
    // (KOS_HANGING=1 leaves Georgia's own figures: nothing may run into them either)
    (process.env.KOS_HANGING ? '' : figures('normal', 'Cambria') + figures('bold', 'Cambria Bold'));
  fs.writeFileSync(f, s.replace('</head>', '<style>' + faces + '</style>' + CARET + '</head>'));
  // a Store app's page is a page of its own: its fonts come with the SDK's styles
  // (without them a serif button measured even stood 2 px high, 2026-12-23)
  const k = path.join(dir, 'ui', 'sdk', 'kos-app.css');
  if (fs.existsSync(k)) fs.appendFileSync(k, '\n' + faces + '\n');
};
// which lines of pixel-audit.js count here: Edge keeps fractions of a pixel the
// Kindle drops, so 2-3 px is noise (the same controls measure even on the
// Kindle): 4 px up and down, 6 across for text (KOS_ACROSS=4 asks for less: a
// whole row of figures stood 2.5 px left, 25 Dec 2026)
// (the battery and Wi-Fi are flat icons: in the middle of its own box, as the ones beside it)
// (x², xʸ, x⁻¹ stand on the line of the words beside them, their sign above it: tools/key-ink.js measures those rows)
exports.misses = (l) => { if (/quick tile "(Battery|Wi-Fi)"/.test(l)) return false; if (/calculator key "[^"]*[\u207b\u00b9\u00b2\u00b3\u02b8\u02e3]"/.test(l) && !/<-.*left/.test(l)) return false; const d = (re) => { const m = re.exec(l); return m ? Math.abs(m[1] - m[2]) : 0; }; return d(/<-.*top (\d+) vs bottom (\d+)/) >= 4 || d(/<-.*left (\d+) vs right (\d+)/) >= (+process.env.KOS_ACROSS || 6) || /knob|of its text|gaps: /.test(l); };

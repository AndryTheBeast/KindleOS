// An app's own styles (the CSS an app adds from its JS file) must not reach the
// shell: every selector needs at least one class the shell's os.css doesn't
// define. Sketch's ".sk-dot" (its pen-size dots) was also the class of the
// bottom bar's notification dot: once Sketch had been opened the bar's dot was
// painted over its whole box, a tall oval on the Kindle (2026-12-22).
//   node tools/check-css.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'ui/css/os.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const shell = new Set();
css.replace(/([^{}]+)\{[^}]*\}/g, (all, sel) => { sel.split(',').filter((x) => !/t-contrast|\.c[1-5]\b/.test(x)).join().replace(/\.([a-zA-Z][\w-]*)/g, (a, c) => { shell.add(c); }); });
let bad = 0, rules = 0;
// the contrast's steps (tone): the shell's and the Store apps' are the same lines
const tone = (f) => (/  \/\/ --- tone: [\s\S]*?  \/\/ --- end of tone\n/.exec(fs.readFileSync(path.join(root, f), 'utf8').replace(/\r/g, '')) || [f])[0];
if (tone('ui/js/tone.js') !== tone('ui/sdk/kos-sdk.js')) { console.log('ui/sdk/kos-sdk.js: its part “tone” is not the same as in ui/js/tone.js: copy it over'); bad++; }
for (const dir of ['ui/js/apps', 'ui/js']) {
  for (const f of fs.readdirSync(path.join(root, dir))) {
    if (!f.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(root, dir, f), 'utf8');
    // a heading over a part of a page looks the same everywhere (five in Settings stood in plain letters, 29 Dec 2026)
    src.split('\n').forEach((l, i) => { if (/cls: '(?![^']*\bcaps\b)[^']*\bsection-title\b/.test(l)) { console.log(dir + '/' + f + ':' + (i + 1) + ': a heading (section-title) without “caps”: not in the letters of the others'); bad++; } });
    const re = /'([^'{}\n]*)\{[^'}\n]*\}/g;
    let m;
    while ((m = re.exec(src))) {
      if (/^\s*[,)+\]]/.test(m[1])) { re.lastIndex = m.index + 1; continue; } // a quote that ends a text, not one that begins a rule
      for (const sel of m[1].split(',')) {
        const classes = [];
        sel.replace(/\.([a-zA-Z][\w-]*)/g, (a, c) => { classes.push(c); });
        if (!classes.length || /^\s*@/.test(sel)) continue;
        // JavaScript between two quotes, not a selector
        if (/[=;?!|&]|\w\(/.test(sel.replace(/:(not|nth-child|nth-of-type)\([^)]*\)/g, ''))) continue;
        rules++;
        if (classes.some((c) => !shell.has(c))) continue;
        console.log(dir + '/' + f + ': "' + sel.trim() + '" uses only the shell\'s class names: it styles the shell too');
        bad++;
      }
    }
  }
}
// what the Kindle's browser (WebKit 534) doesn't know: it drops the whole line
// (Chess's list of moves had max-height: 60vh, so no height at all, 2026-12-24)
const sheets = [];
for (const d of ['ui/css', 'ui/sdk', 'store/apps']) (function walk(d) { for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { if (f.isDirectory()) walk(d + '/' + f.name); else if (/\.(css|html)$/.test(f.name)) sheets.push(d + '/' + f.name); } })(d);
for (const f of sheets) {
  fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n').forEach((l, i) => {
    const m = /\b\d*\.?\d+v(h|w|min|max)\b|\bcalc\(|\bdisplay:\s*(flex|grid|inline-flex)|\bposition:\s*sticky|\bvar\(--|\bobject-fit\b|:(is|where|has)\(/.exec(l);
    if (m) { console.log(f + ':' + (i + 1) + ': "' + m[0] + '": the Kindle\'s browser doesn\'t know it'); bad++; }
  });
}
if (bad) { console.log('App styles check failed: ' + bad); process.exit(1); }
console.log('App styles check passed (' + rules + ' selectors)');

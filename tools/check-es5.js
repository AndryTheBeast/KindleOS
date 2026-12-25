// Fails if any shipped JavaScript uses syntax newer than ES5.
// The Kindle's mesquite engine is an old WebKit; one arrow function and the
// whole OS fails to load. Usage: node tools/check-es5.js ui store/apps
var acorn = require('acorn');
var fs = require('fs');
var path = require('path');

// Runtime APIs that parse fine as ES5 but don't exist on the Kindle.
var banned = [
  [/\bPromise\b/, 'Promise'], [/(^|[^.\w])fetch\s*\(/, 'fetch()'], [/\.classList\b/, 'classList'],
  [/\bArray\.from\b/, 'Array.from'], [/\bObject\.assign\b/, 'Object.assign'],
  [/\.includes\s*\(/, '.includes()'], [/\.startsWith\s*\(/, '.startsWith()'], [/\.endsWith\s*\(/, '.endsWith()'],
  [/\.padStart\s*\(/, '.padStart()'], [/(?<!\bST)\.find\s*\(/, '.find()'], [/\.findIndex\s*\(/, '.findIndex()'],
  [/\bnew Map\b/, 'Map'], [/\bnew Set\b/, 'Set'], [/\brequestAnimationFrame\b/, 'requestAnimationFrame']
];

var bad = 0;
function walk(p) {
  var st = fs.statSync(p);
  if (st.isDirectory()) {
    fs.readdirSync(p).forEach(function (f) { if (f !== 'node_modules') walk(path.join(p, f)); });
    return;
  }
  if (!/\.js$/.test(p)) return;
  var src = fs.readFileSync(p, 'utf8');
  try {
    acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' });
  } catch (e) {
    bad++;
    console.log('✗ ' + p + ': ' + e.message);
    return;
  }
  var lines = src.split('\n');
  // only the self-test may call el.click() (its runner adds it for the
  // Kindle's WebKit, which has it on form inputs only); drive.js checks first
  var mayClick = /[\\/]selftest[\\/]/.test(p) || /[\\/]drive\.js$/.test(p);
  // pages scroll as Settings › Display & refresh › Scrolling says, without exception
  // (the user's rule, 2026-12-23)
  var mayPage = /[\\/]selftest[\\/]/.test(p);
  lines.forEach(function (line, i) {
    var code = line.replace(/\/\/.*$/, '');
    if (!mayClick && /\.click\s*\(\s*\)/.test(code)) { bad++; console.log('✗ ' + p + ':' + (i + 1) + ' uses .click() (only on form inputs on the Kindle)'); }
    if (!mayPage && /\bpaged\s*:\s*(true|1|!0)\b/.test(code)) { bad++; console.log('✗ ' + p + ':' + (i + 1) + ' forces page turning: pages follow Settings › Scrolling'); }
    banned.forEach(function (b) {
      if (b[0].test(code)) { bad++; console.log('✗ ' + p + ':' + (i + 1) + ' uses ' + b[1] + ' (not on the Kindle)'); }
    });
  });
}
process.argv.slice(2).forEach(function (p) { if (fs.existsSync(p)) walk(p); });
if (bad) { console.log(bad + ' problem(s)'); process.exit(1); }
console.log('ES5 check passed');

// Fails if any shipped JavaScript uses syntax newer than ES5.
// The Kindle's mesquite engine is an old WebKit; one arrow function and the
// whole OS fails to load. Usage: node tools/check-es5.js [ui store/apps] (without a name: these two)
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

var bad = 0, read = 0;
// A function declared inside a loop or an if: newer browsers take it, the
// Kindle's refuses the whole file in strict mode, without a word (the Pages
// suite did not run there, 2026-12-26). Write `var f = function () {…};`.
// Two functions of one name in one function (or in the file): the later one
// wins without a word, and every call of the first runs the second. (The
// companion's dayOf("03-14") ran dayOf(ms), and About did not open once a
// birthday was told: 27 Dec 2026.)
function twice(body, p) {
  var seen = {};
  (body || []).forEach(function (st) {
    if (st.type !== 'FunctionDeclaration') return;
    var name = '$' + st.id.name;
    if (seen[name]) { bad++; console.log('\u2717 ' + p + ':' + st.loc.start.line + ' declares function ' + st.id.name + ' a second time (the first is at line ' + seen[name] + ', and is never run)'); }
    else seen[name] = st.loc.start.line;
  });
}
function nested(n, p, top) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { n.forEach(function (x) { nested(x, p, top); }); return; }
  if (n.type === 'FunctionDeclaration' && !top) { bad++; console.log('✗ ' + p + ':' + n.loc.start.line + ' declares function ' + n.id.name + ' inside a block (the Kindle refuses the whole file)'); }
  // (what stands right in a function's own body, or in the file, is fine)
  if (/^Function/.test(n.type)) { twice(n.body.body, p); nested(n.body.body, p, true); return; }
  if (n.type === 'Program') twice(n.body, p);
  for (var k in n) if (k !== 'loc') nested(n[k], p, n.type === 'Program' && k === 'body');
}
function walk(p) {
  var st = fs.statSync(p);
  if (st.isDirectory()) {
    fs.readdirSync(p).forEach(function (f) { if (f !== 'node_modules') walk(path.join(p, f)); });
    return;
  }
  if (!/\.js$/.test(p)) return;
  var src = fs.readFileSync(p, 'utf8').replace(/\r/g, '');
  read++;
  try {
    nested(acorn.parse(src, { ecmaVersion: 5, sourceType: 'script', locations: true }), p, true);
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
var asked = process.argv.slice(2);
if (!asked.length) asked = ['ui', 'store/apps'].map(function (d) { return path.join(__dirname, '..', d); });
asked.forEach(function (p) { if (fs.existsSync(p)) walk(p); });
// (called without a folder it had looked at nothing and said "passed": 30 Dec 2026)
if (!read) { bad++; console.log('✗ no JavaScript in ' + asked.join(', ') + ': nothing was checked'); }
if (bad) { console.log(bad + ' problem(s)'); process.exit(1); }
console.log('ES5 check passed (' + read + ' files)');

// Is the simulator's kernel (kernel/kosd.exe) built from the sources as they are now?
//
//   node tools/fresh-kernel.js     (exit code 2 when a source is newer)
//
// Every tool that starts the simulator asks this first (require('./fresh-kernel.js')()) and
// doesn't run with an old one: its tests would pass and say nothing about the change (29 Dec
// 2026: 81 results, all of them of the kernel before it). It never builds by itself: another
// run may be using the program. A folder without the kernel's sources (a frozen copy) is let be.
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'kernel');

// what is newer than the program: the first such file, or '' (what the kernel is built from:
// its Go files and what they embed; no tests, no programs, none of cmd/'s tools)
function newer(exe, dir) {
  let built;
  try { built = fs.statSync(path.join(dir, exe)).mtimeMs; } catch (e) { return exe + ' (it isn’t there)'; }
  let found = '';
  (function look(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (found) return;
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'testdata' && p !== path.join(dir, 'cmd')) look(p); continue; }
      if (/_test\.go$|\.exe$|^\./.test(f.name)) continue;
      if (fs.statSync(p).mtimeMs > built) found = path.relative(dir, p).replace(/\\/g, '/');
    }
  })(dir);
  return found;
}

module.exports = function (exe) {
  exe = exe || 'kosd.exe';
  if (!fs.existsSync(path.join(DIR, 'go.mod'))) return;
  const f = newer(exe, DIR);
  if (!f) return;
  console.error('kernel/' + exe + ' is older than kernel/' + f + ': what runs with it says nothing about the change.\nBuild it first:  cd kernel && go build -o ' + exe + ' .');
  process.exit(2);
};
module.exports.newer = newer;
if (require.main === module) { module.exports(process.argv[2]); console.log('kernel/' + (process.argv[2] || 'kosd.exe') + ' is built from the sources as they are'); }

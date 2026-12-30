// What KindleOS's own tools left in the computer's temporary folder, removed.
//
//   node tools/temp-clean.js [hours] [--dry]     (hours: only what was not touched for so long; 3)
//
// Every tool that opens a browser gives it a folder of its own there (its profile) and removes it
// at its end. A browser that is still closing holds its files for a moment, the removal fails, and
// the folder stays: "left behind". After six days of sweeps and whole runs that was about 1,200
// folders (28 Dec 2026: the owner's temporary folder held 79 GB, a part of it these).
//
// So each such tool calls this at its start (require('./temp-clean.js')()), and what an earlier run
// left goes then. Only folders these tools make, by the beginning of their names, and only those
// nothing has touched for three hours: a run that is still going keeps its own. Nothing else in
// the temporary folder is looked at, whatever it is.
const fs = require('fs'), os = require('os'), path = require('path');

// (kindleos-ports is free-port.js's own list and looks after itself; the frozen copies of
// _lab/helpers/frozen.sh and fscene.sh lie in kos-frozen/ and are written over by the next run)
const OURS = /^(kindleos-(sim|sweep|scene|sheet|keys|storm|storeshots|readme|today|standin|gotest)-|kindleos-selftest-profile|kosbridge-(trial|icon|folder)-)/;

function clean(hours, dry) {
  const dir = os.tmpdir(), old = Date.now() - (hours === undefined ? 3 : hours) * 3600 * 1000, out = { removed: 0, kept: 0, failed: 0 };
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return out; }
  for (const n of names) {
    if (!OURS.test(n)) continue;
    const p = path.join(dir, n);
    let st;
    try { st = fs.statSync(p); } catch (e) { continue; }
    if (!st.isDirectory()) continue;
    if (st.mtimeMs > old) { out.kept++; continue; }
    if (dry) { out.removed++; continue; }
    try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 }); out.removed++; } catch (e) { out.failed++; }
  }
  return out;
}

module.exports = clean;
module.exports.OURS = OURS;

if (require.main === module) {
  const hours = process.argv.slice(2).find((a) => /^\d+(\.\d+)?$/.test(a)), dry = process.argv.includes('--dry');
  const r = clean(hours === undefined ? undefined : +hours, dry);
  console.log((dry ? 'would remove ' : 'removed ') + r.removed + ' folders of KindleOS\u2019s tools from ' + os.tmpdir() + '; ' + r.kept + ' are of a run that may still be going' + (r.failed ? '; ' + r.failed + ' are still held by a program' : ''));
}

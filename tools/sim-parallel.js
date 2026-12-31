// Self-test suites in the simulator, side by side: every group gets a
// simulator of its own (its own port and its own throwaway folder, a copy of
// ui/, store/, config/ and data/), so the project's data is never written to.
//   node tools/sim-parallel.js "Widgets,Notes" "Claude" "Settings" [--min=20]
// Each argument is one group (suites separated by commas). Suites that lean
// on each other belong in one group. A long suite can be split over several:
// "Settings 1/3" "Settings 2/3" "Settings 3/3". Coverage needs a whole run in one
// simulator: node tools/sim-selftest.js "". SIM_LOOK='{"textScale":1.4,
// "bigTargets":true,"font":"serif"}' runs them in another look (with SIM_AUDIT
// and SIM_KEEP, see sim-selftest.js, for its pictures; some tests count on
// 100% and may fail). Prints each group's result; exit
// code 1 when any test failed.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(process.env.SIM_FUNCS ? 'kosd-cover.exe' : 'kosd.exe'); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2), groups = args.filter((a) => !a.startsWith('--'));
const min = (args.find((a) => a.startsWith('--min=')) || '--min=20').slice(6);
if (!groups.length || groups.length > 6) { console.error('usage: node tools/sim-parallel.js "Suite,Suite" "Suite" [--min=20]   (1 to 6 groups)'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = require('./free-port.js');

async function run(group, n) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-sim-' + n + '-'));
  const port = await freePort(), debug = await freePort();
  for (const d of ['ui', 'store', 'config', 'data', 'apps']) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  require('./kindle-font.js').dress(dir); // letters placed in their line as on the Kindle
  if (process.env.SIM_LOOK) { // settings the whole run begins with
    const f = path.join(dir, 'config/settings.json');
    let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* none yet */ }
    fs.writeFileSync(f, JSON.stringify(Object.assign(s, JSON.parse(process.env.SIM_LOOK))));
  }
  const funcs = process.env.SIM_FUNCS; // a folder: which functions ran (tools/function-cover.js)
  if (funcs) fs.mkdirSync(path.join(funcs, 'go-' + process.pid + '-' + n), { recursive: true });
  const logFile = dir + '.log', logTo = fs.openSync(logFile, 'w'); // the kernel's own words: what went wrong or slowly in it is printed below
  const sim = spawn(path.join(ROOT, funcs ? 'kernel/kosd-cover.exe' : 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: ['ignore', logTo, logTo], env: Object.assign({}, process.env, { KOS_DROP_ADDR: '127.0.0.1:' + (await freePort()) }, funcs ? { GOCOVERDIR: path.join(funcs, 'go-' + process.pid + '-' + n) } : {}) }); // Receive's own port
  let out = '', code = 1;
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { up = await fetch('http://localhost:' + port + '/').then((r) => r.ok, () => false); if (!up) await sleep(250); }
    if (!up) throw new Error('its simulator did not start');
    code = await new Promise((res) => {
      const t = spawn(process.execPath, [path.join(__dirname, 'sim-selftest.js'), group, min], { env: Object.assign({}, process.env, { SIM_PORT: port, SIM_DEBUG_PORT: debug }, funcs ? { SIM_FUNCS: path.join(funcs, 'js-' + process.pid + '-' + n + '.json') } : {}) });
      t.stdout.on('data', (d) => { out += d; }); t.stderr.on('data', (d) => { out += d; });
      t.on('close', res);
    });
  } catch (e) { out += e.message + '\n'; } finally {
    if (funcs) await sleep(4000); // the kernel writes its counts every 3 s
    sim.kill(); await sleep(500);
    try { fs.closeSync(logTo); for (const l of fs.readFileSync(logFile, 'utf8').split('\n')) if (/slow storage|^panic|^fatal|concurrent map/.test(l)) out += '(kernel) ' + l.trim().slice(0, 200) + '\n'; } catch (e) { /* no log */ }
    // (the browser's own folder too: 300 of them had filled the disk)
    for (const d of [dir, logFile, path.join(os.tmpdir(), 'kindleos-selftest-profile' + port)]) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch (e) { out += '(left behind: ' + d + ')\n'; }
  }
  console.log('== ' + group + '\n' + out.trim());
  return code;
}
Promise.all(groups.map(run)).then((c) => process.exit(c.some(Boolean) ? 1 : 0));

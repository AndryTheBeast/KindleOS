// Is every label in the middle of its key? Opens the Calculator's keypads and
// the PIN pad in simulators of its own (throwaway folders) at every text size,
// takes a picture and measures the drawn ink of each label against its key's
// edges, in the Kindle's pixels. The page's own measuring is not trusted: only pixels.
//   node tools/key-ink.js [--all]      exit code 1 when a label is off
// A word is measured by its row: words share a baseline (cos has no tall
// letter, log has a tail), so of a word only the capital height counts, and
// the point stays on the line of the digits.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), zlib = require('zlib');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..'), ALL = process.argv.includes('--all'), DPR = 1, LIMIT = 1.6, { WIDTH, HEIGHT, dress } = require('./kindle-font.js');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = require('./free-port.js');
const { readPng } = require('./png.js');
const FACE = (n) => `KOS.shell.launch('calculator'); setTimeout(function () { document.querySelectorAll('.clc-faces button')[${n}].click(); }, 300);`;
const SCREENS = [['Basic', FACE(0)], ['Scientific', FACE(1)], ['Scientific, 2nd', FACE(1) + "setTimeout(function () { __key('2nd'); }, 700);"],
  ['A function', FACE(2) + "setTimeout(function () { document.querySelector('.empty .btn').click(); }, 700);"], ['An equation', FACE(3)],
  ['PIN pad', "KOS.shell.goHome && KOS.shell.goHome(); window.__pin = KOS.ui.pinPad({ title: 'Enter the PIN', message: '4 to 8 digits' }, function () {});"]];
const KEYS = `JSON.stringify([].slice.call(document.querySelectorAll(document.querySelector('.pin-keys') ? '.pin-keys td' : '.keys td')).filter(function (d) { return d.offsetHeight; }).map(function (d) { var r = d.getBoundingClientRect(), b = parseFloat(getComputedStyle(d).borderTopWidth); return { t: d.getAttribute('aria-label') || d.textContent, l: r.left, r: r.right, y0: r.top, y1: r.bottom, b: b, rad: parseFloat(getComputedStyle(d).borderTopLeftRadius) || 0, cls: d.className, row: d.parentNode.rowIndex, tab: d.parentNode.parentNode.parentNode.className }; }))`;

function measure(P, k) {
  const x0 = Math.round((k.l + k.b + 1) * DPR), x1 = Math.round((k.r - k.b - 1) * DPR), y0 = Math.round((k.y0 + k.b + 1) * DPR), y1 = Math.round((k.y1 - k.b - 1) * DPR);
  const fill = P.g[Math.round((k.y0 + k.y1) / 2 * DPR) * P.w + x0 + 6], side = Math.ceil((k.rad - k.b) * DPR), half = (v, a, z) => (v < a + side ? a + side - v : v > z - side ? v - z + side : 0);
  let l = 1e9, r = -1, t = 1e9, b = -1;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (Math.abs(P.g[y * P.w + x] - fill) < 110) continue;
    const cx = half(x, x0, x1), cy = half(y, y0, y1);
    if (cx && cy && Math.hypot(cx, cy) > side - 3) continue; // outside the round corners
    if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
  }
  if (r < 0) return null;
  return { dx: ((l + r + 1) / 2 / DPR) - (k.l + k.r) / 2, dy: ((t + b + 1) / 2 / DPR) - (k.y0 + k.y1) / 2, bottom: (b + 1) / DPR };
}

async function size(name, set) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-keys-')), port = await freePort(), dbg = await freePort(), lines = []; let bad = 0, n = 0;
  for (const d of ['ui', 'store', 'config', 'data', 'apps']) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  dress(dir);
  const sim = spawn(path.join(ROOT, 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: 'ignore' });
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs = null;
    for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
    const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const wait = new Map();
    ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
    const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result && r.result.result.value; };
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR, mobile: false });
    await send('Page.enable');
    const boot = async () => {
      await send('Page.navigate', { url: 'http://localhost:' + port + '/' }); await sleep(250);
      for (let i = 0; i < 100 && !(await js("document.readyState === 'complete' && !!window.KOS && !!KOS.shell && !!KOS.settings && !!document.querySelector('#silk .sk-btn')")); i++) await sleep(100);
      await sleep(400); await js("window.__key = function (s) { [].slice.call(document.querySelectorAll('.keys td')).filter(function (d) { return d.offsetHeight && (d.getAttribute('aria-label') || d.textContent) === s; })[0].click(); }; 1");
    };
    await boot(); await js(`new Promise(function (ok) { KOS.settings.set(${JSON.stringify(set)}, function () { ok(1); }); })`); await sleep(300); await boot();
    for (const [what, open] of SCREENS) {
      await js(open + '1'); await sleep(1500);
      const keys = JSON.parse(await js(KEYS)), shot = await send('Page.captureScreenshot', { format: 'png' }), f = path.join(dir, 'k.png');
      fs.writeFileSync(f, Buffer.from(shot.result.data, 'base64'));
      if (ALL) fs.copyFileSync(f, path.join(os.tmpdir(), 'keys-' + (name + '-' + what).replace(/\W+/g, '-') + '.png'));
      const P = readPng(f); let base = {};
      // the gaps: above the first row and below the last, and between all rows
      if (keys.length && what !== 'PIN pad') {
        const g = JSON.parse(await js("(function () { var d = document.querySelector('.calc-display').getBoundingClientRect(), t = [].slice.call(document.querySelectorAll('.keys td')), s = document.querySelector('#silk').getBoundingClientRect(); return JSON.stringify([t[0].getBoundingClientRect().top - d.bottom, s.top - t[t.length - 1].getBoundingClientRect().bottom]); })()"));
        const ys = keys.filter((k, i) => !i || k.y0 !== keys[i - 1].y0).map((k) => [k.y0, k.y1]), mid = ys.slice(1).map((y, i) => y[0] - ys[i][1]);
        const uneven = Math.abs(g[0] - g[1]) > 2 || Math.max(...mid) - Math.min(...mid) > 1; n++;
        if (uneven) bad++;
        if (uneven || ALL) lines.push((uneven ? 'OFF ' : 'ok  ') + what + ': ' + g[0].toFixed(1) + ' above the keys, ' + g[1].toFixed(1) + ' below, ' + Math.min(...mid).toFixed(1) + ' to ' + Math.max(...mid).toFixed(1) + ' between rows');
      }
      if (!keys.length) { lines.push(what + ': no keys'); bad++; }
      for (const k of keys) {
        const m = measure(P, k); n++;
        if (!m) { lines.push(what + ' “' + k.t + '”: nothing drawn'); bad++; continue; }
        const word = k.t.length > 1 && /[a-zA-Z]/.test(k.t), tall = !word || /^(sin|tan|ln|DEG|RAD|GRAD|2nd|nCr|nPr|mod|EE|Ans|MR|MC|Plot|Solve|Clear)$/.test(k.t), point = k.t === '.';
        const offY = tall && !point && Math.abs(m.dy) > LIMIT, offX = Math.abs(m.dx) > LIMIT;
        if (offX || offY) bad++;
        if (offX || offY || ALL) lines.push((offX || offY ? 'OFF ' : 'ok  ') + what + ' “' + k.t + '”: ' + m.dx.toFixed(1) + ' across, ' + m.dy.toFixed(1) + ' down');
      }
    }
    ws.close();
  } catch (e) { lines.push('failed: ' + e.message); bad++; } finally {
    sim.kill(); spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F']); await sleep(400);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  }
  console.log('== ' + name + ': ' + n + ' keys, ' + bad + ' off'); lines.forEach((l) => console.log('  ' + l));
  return bad;
}
(async () => {
  const r = await Promise.all([['100%', { textScale: 1, bigTargets: false }], ['100%, larger targets', { textScale: 1, bigTargets: true }], ['140%', { textScale: 1.4, bigTargets: false }], ['140%, larger targets', { textScale: 1.4, bigTargets: true }]].map((s) => size(s[0], s[1])));
  const bad = r.reduce((a, b) => a + b, 0);
  console.log(bad ? 'Keys check FAILED: ' + bad + ' off centre' : 'Keys check passed'); process.exit(bad ? 1 : 0);
})();

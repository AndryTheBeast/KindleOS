// KindleOS's own mark, everywhere it stands outside the pages, drawn from the one drawing in ui/js/icons.js ("kindleos"):
//   bridge/icon/<size>.png and bridge/window/icon.png   the computer's program
//   kernel/cmd/osmark/mark.png                          the mask that mkcover (the book in the Kindle's Library)
//                                                       and mkwordmark (the README's logo) put their colour through
// Then: cd kernel; go run ./cmd/mkcover ../ui/img/cover.png; go run ./cmd/mkwordmark ../docs
// Run it again only when the drawing changes.
//   node tools/os-icon.js
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), freePort = require('./free-port.js');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
const ROOT = path.join(__dirname, '..'), EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const m = /\n {4}kindleos: '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'ui/js/icons.js'), 'utf8'));
if (!m) { console.error('os-icon: no "kindleos" in ui/js/icons.js'); process.exit(1); }
const MARK = '<g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' + m[1] + '</g>', // (as KOS.icon draws it)
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-icon-')), dbg = await freePort();
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + tmp, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let tabs = null;
  for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const wait = new Map();
  ws.addEventListener('message', (e) => { const d = JSON.parse(e.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
  const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  async function picture(n, inner, file) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" style="display:block">' + inner + '</svg>';
    await send('Runtime.evaluate', { expression: 'document.body.style.margin = 0; document.body.innerHTML = ' + JSON.stringify(svg) });
    await sleep(80);
    const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  }
  const out = path.join(ROOT, 'bridge/icon');
  // the two smallest are set on their pixels: the same Kindle, K and bar, with 2 (of 16) and 3 (of 32) between them
  await picture(16, '<g transform="scale(1.5)"><rect width="16" height="16" rx="3" fill="#000"/><rect x="3.5" y="1.5" width="9" height="13" rx="1.5" fill="none" stroke="#fff"/>' +
    '<path fill="#fff" d="M6 4h1v5H6zM9 4h1v1H9zM8 5h1v1H8zM7 6h1v1H7zM8 7h1v1H8zM9 8h1v1H9zM7 11h2v1H7z"/></g>', path.join(out, '16.png'));
  await picture(32, '<g transform="scale(.75)"><rect width="32" height="32" rx="6.5" fill="#000"/><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="8" y="5" width="16" height="22" rx="3"/><path d="M13 10v7M19 10l-4 3.5 4 3.5M15 22h2"/></g></g>', path.join(out, '32.png'));
  for (const n of [48, 128, 256, 512]) {
    await picture(n, '<rect width="24" height="24" rx="5" fill="#000"/><g color="#fff" transform="translate(12 12) scale(.75) translate(-12 -12)">' + MARK + '</g>', path.join(out, n + '.png'));
  }
  fs.copyFileSync(path.join(out, '128.png'), path.join(ROOT, 'bridge/window/icon.png'));
  await picture(960, '<g color="#000">' + MARK + '</g>', path.join(ROOT, 'kernel/cmd/osmark/mark.png'));
  ws.close(); edge.kill(); await sleep(500);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* the browser still holds it */ }
  console.log('bridge/icon: ' + fs.readdirSync(out).join(' ') + '; kernel/cmd/osmark/mark.png'); process.exit(0);
})();

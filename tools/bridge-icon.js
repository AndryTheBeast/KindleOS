// kosbridge's icon, drawn from the OS's own book: bridge/icon/<size>.png, and
// bridge/window/icon.png. Run it again only when the drawing changes.
//   node tools/bridge-icon.js
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), freePort = require('./free-port.js');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', out = path.join(__dirname, '../bridge/icon');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kosbridge-icon-')), dbg = await freePort();
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + tmp, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let tabs = null;
  for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const wait = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
  const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 600, height: 600, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const n of [16, 32, 48, 128, 256, 512]) {
    const line = n <= 16 ? 2.4 : n <= 32 ? 2.2 : 1.9, r = n <= 16 ? 4 : 5; // small ones need a stronger line
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" style="display:block"><rect width="24" height="24" rx="' + r + '" fill="#000"/>' +
      '<g transform="translate(12 12) scale(' + (n <= 16 ? 0.85 : 0.72) + ') translate(-12 -12)" fill="none" stroke="#fff" stroke-width="' + line + '" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4 4.5h6a2 2 0 012 2v13a1.5 1.5 0 00-1.5-1.5H4z"/><path d="M20 4.5h-6a2 2 0 00-2 2v13a1.5 1.5 0 011.5-1.5H20z"/></g></svg>';
    await send('Runtime.evaluate', { expression: 'document.body.style.margin = 0; document.body.innerHTML = ' + JSON.stringify(svg) });
    await sleep(60);
    const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } });
    fs.writeFileSync(path.join(out, n + '.png'), Buffer.from(s.result.data, 'base64'));
  }
  fs.copyFileSync(path.join(out, '128.png'), path.join(__dirname, '../bridge/window/icon.png'));
  ws.close(); edge.kill(); await sleep(500);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* the browser still holds it */ }
  console.log('bridge/icon: ' + fs.readdirSync(out).join(' ')); process.exit(0);
})();

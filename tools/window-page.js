// kosbridge's window in a browser without a screen, for the tools that try it out
// (bridge-window.js, folder-e2e.js): the page, its hands and eyes, and an archive to feed it.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib');
const freePort = require('./free-port.js'), EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

function ask(port, method, where, body, head) {
  return new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: where, headers: Object.assign({ 'Content-Type': 'application/json' }, head || {}) }, (a) => {
      let s = ''; a.on('data', (d) => { s += d; }); a.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (e) { /* a page */ } done({ status: a.statusCode, body: j, text: s }); });
    });
    r.on('error', (e) => done({ status: 0, text: e.message }));
    r.end(body ? JSON.stringify(body) : undefined);
  });
}

// An archive as the program's comes: the files as they are, not packed.
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), crc = zlib.crc32(f.data) >>> 0, head = Buffer.alloc(30), cen = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc, 14); head.writeUInt32LE(f.data.length, 18); head.writeUInt32LE(f.data.length, 22); head.writeUInt16LE(name.length, 26);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(f.data.length, 20); cen.writeUInt32LE(f.data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(at, 42);
    parts.push(head, name, f.data); dir.push(cen, name);
    at += 30 + name.length + f.data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.reduce((n, b) => n + b.length, 0), 12); end.writeUInt32LE(at, 16);
  return Buffer.concat(parts.concat(dir, [end]));
}
// A page of a headless Edge, over its debugging port.
async function open(dir, errors, o) {
  const wide = o.wide, dark = o.dark;
  const dbg = await freePort();
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--disable-extensions', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let tabs = null;
  for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await new Promise((r) => setTimeout(r, 200)); } }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const wait = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(String((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text).slice(0, 300));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text.slice(0, 200)); });
  const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  const size = (h) => send('Emulation.setDeviceMetricsOverride', { width: wide, height: h, deviceScaleFactor: 2, mobile: false });
  await size(780);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  const evaluate = async (f, a) => ((await send('Runtime.evaluate', { expression: '(' + f + ')(' + JSON.stringify(a === undefined ? null : a) + ')', awaitPromise: true, returnByValue: true })).result.result || {}).value;
  return { evaluate, goto: (url) => send('Page.navigate', { url }), close: async () => { try { ws.close(); } catch (e) { /* closed */ } edge.kill(); },
    screenshot: async (file) => { await size(Math.max(780, await evaluate(() => document.documentElement.scrollHeight)));
      const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(s.result.data, 'base64')); await size(780); } };
}

// What a person does and sees in it. o: out (the pictures' folder), ok(yes, what), veil (pictures
// for everybody to see, without this computer's folders, address and name).
function hands(p, o) {
  const out = o.out, ok = o.ok;
  let n = 0;
  // (--public: pictures for everybody to see, without this computer's folders, address and name)
  const veil = () => p.evaluate((host) => { const w = document.createTreeWalker(document.body, 4); let t; while ((t = w.nextNode())) { const s = t.nodeValue.replace(/[A-Z]:\\\S*kosbridge\.exe/g, 'C:\\Users\\Ada\\AppData\\Local\\KindleOS\\kosbridge.exe').replace(/[A-Z]:\\\S*\\home\\ai/g, 'C:\\Users\\Ada\\.kindleos-bridge\\ai').replace(/(\d+\.\d+\.\d+)-dev/g, '$1').replace(/\d+\.\d+\.\d+\.\d+:\d+/g, '192.168.1.20:8018').split(host).join('study'); if (s !== t.nodeValue) t.nodeValue = s; } }, os.hostname());
  const shot = async (name) => { if (o.veil) await veil(); await new Promise((r) => setTimeout(r, 150)); await p.screenshot(path.join(out, String(++n).padStart(2, '0') + '-' + name + '.png'));
    const over = await p.evaluate(() => { const o = []; document.querySelectorAll('main *, #over *').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' || e.getBoundingClientRect().right > innerWidth + 0.5) o.push(e.className || e.tagName); }); return o; });
    if (over.length) ok(false, name + ': too wide: ' + over.slice(0, 4).join(', ')); };
  // (read as a person reads it: a space that doesn't break is a space, a hyphen that doesn't break a hyphen)
  const text = () => p.evaluate(() => document.body.innerText.replace(/\u00A0/g, ' ').replace(/\u2011/g, '-'));
  const see = async (re, what, ms) => { const end = Date.now() + (ms || 12000); let t = ''; while (Date.now() < end) { t = await text(); if (re.test(t)) return ok(true, what || String(re)); await new Promise((r) => setTimeout(r, 80)); } ok(false, (what || String(re)) + ': ' + t.replace(/\s+/g, ' ').slice(0, 300)); };
  const press = (label) => p.evaluate((l) => { const b = [...document.querySelectorAll('#over button, main button')].find((e) => (e.getAttribute('aria-label') || e.textContent).trim() === l && !e.disabled); if (!b) return false; b.click(); return true; }, label);
  // (while a change is being made the buttons wait)
  const tap = async (label) => { for (let i = 0; i < 40; i++) { if (await press(label)) return true; await new Promise((r) => setTimeout(r, 100)); } ok(false, 'nothing to tap: ' + l0(label)); };
  const l0 = (s) => '“' + s + '”';
  const on = (label) => p.evaluate((l) => { const b = document.querySelector('[role=switch][aria-label="' + l + '"]'); return b && b.getAttribute('aria-checked'); }, label);
  return { shot, text, see, press, tap, on };
}

module.exports = { ask, zip, open, hands };

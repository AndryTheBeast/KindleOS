// Drives kosbridge's own window (bridge/window.go) in a trial folder, and takes
// pictures of every state. Nothing outside the folder is touched, nothing
// starts with the computer, and only this computer can connect.
//
//   node tools/bridge-window.js OUT [--public] [--dark] [--wide=480] [--exe=dist/kosbridge-windows.exe]
//
// It is also a test: it fails when a step doesn't do what it should.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const out = path.resolve(process.argv[2] || 'bridge-window'), dark = process.argv.includes('--dark');
const wide = +((process.argv.find((a) => a.startsWith('--wide=')) || '=480').split('=')[1]);
const repo = path.join(__dirname, '..');
const freePort = require('./free-port.js'), EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const trial = fs.mkdtempSync(path.join(os.tmpdir(), 'kosbridge-trial-'));
const exe = path.join(trial, 'kosbridge-download' + (process.platform === 'win32' ? '.exe' : ''));
let bad = 0;
const ok = (yes, what) => { console.log((yes ? '✓ ' : '✗ ') + what); if (!yes) bad++; };
const read = (p) => { try { return fs.readFileSync(path.join(trial, p), 'utf8'); } catch (e) { return ''; } };
const json = (p) => { try { return JSON.parse(read(p)); } catch (e) { return {}; } };

function ask(port, method, where, body, head) {
  return new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: where, headers: Object.assign({ 'Content-Type': 'application/json' }, head || {}) }, (a) => {
      let s = ''; a.on('data', (d) => { s += d; }); a.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (e) { /* a page */ } done({ status: a.statusCode, body: j, text: s }); });
    });
    r.on('error', (e) => done({ status: 0, text: e.message }));
    r.end(body ? JSON.stringify(body) : undefined);
  });
}

// A page of a headless Edge, over its debugging port.
async function open(dir, errors) {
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

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const made = (process.argv.find((a) => a.startsWith('--exe=')) || '').slice(6);
  if (made) fs.copyFileSync(made, exe);
  else execFileSync('go', ['build', '-trimpath', '-o', exe, '.'], { cwd: path.join(repo, 'bridge'), env: Object.assign({}, process.env, { CGO_ENABLED: '0' }) });
  const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] }, model: 'opus' };
  fs.mkdirSync(path.join(trial, 'claude'), { recursive: true });
  fs.writeFileSync(path.join(trial, 'claude', 'settings.json'), JSON.stringify(mine, null, 2));
  const w = spawn(exe, ['window', '--trial', trial], { stdio: ['pipe', 'pipe', 'inherit'] });
  const url = await new Promise((done) => { let s = ''; w.stdout.on('data', (d) => { s += d; if (/\n/.test(s)) done(s.trim()); }); });
  const errors = [], p = await open(trial, errors);
  let n = 0;
  // (--public: pictures for everybody to see, without this computer's folders, address and name)
  const veil = () => p.evaluate((host) => { const w = document.createTreeWalker(document.body, 4); let t; while ((t = w.nextNode())) { const s = t.nodeValue.replace(/[A-Z]:\\\S*kosbridge\.exe/g, 'C:\\Users\\Ada\\AppData\\Local\\KindleOS\\kosbridge.exe').replace(/(\d+\.\d+\.\d+)-dev/g, '$1').replace(/\d+\.\d+\.\d+\.\d+:\d+/g, '192.168.1.20:8018').split(host).join('study'); if (s !== t.nodeValue) t.nodeValue = s; } }, os.hostname());
  const shot = async (name) => { if (process.argv.includes('--public')) await veil(); await new Promise((r) => setTimeout(r, 150)); await p.screenshot(path.join(out, String(++n).padStart(2, '0') + '-' + name + '.png'));
    const over = await p.evaluate(() => { const o = []; document.querySelectorAll('main *, #over *').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' || e.getBoundingClientRect().right > innerWidth + 0.5) o.push(e.className || e.tagName); }); return o; });
    if (over.length) ok(false, name + ': too wide: ' + over.slice(0, 4).join(', ')); };
  const text = () => p.evaluate(() => document.body.innerText);
  const see = async (re, what, ms) => { const end = Date.now() + (ms || 12000); let t = ''; while (Date.now() < end) { t = await text(); if (re.test(t)) return ok(true, what || String(re)); await new Promise((r) => setTimeout(r, 80)); } ok(false, (what || String(re)) + ': ' + t.replace(/\s+/g, ' ').slice(0, 300)); };
  const press = (label) => p.evaluate((l) => { const b = [...document.querySelectorAll('#over button, main button')].find((e) => (e.getAttribute('aria-label') || e.textContent).trim() === l && !e.disabled); if (!b) return false; b.click(); return true; }, label);
  // (while a change is being made the buttons wait)
  const tap = async (label) => { for (let i = 0; i < 40; i++) { if (await press(label)) return true; await new Promise((r) => setTimeout(r, 100)); } ok(false, 'nothing to tap: ' + l0(label)); };
  const l0 = (s) => '“' + s + '”';
  const on = (label) => p.evaluate((l) => { const b = document.querySelector('[role=switch][aria-label="' + l + '"]'); return b && b.getAttribute('aria-checked'); }, label);

  await p.goto(url);
  await see(/Connect your Kindle/, 'it opens on the set-up');
  await see(/isn’t on this computer yet/, 'without Claude Code it says so');
  await shot('first-no-claude');
  fs.writeFileSync(path.join(trial, 'claude', 'claude-stand-in.exe'), 'not a program');
  await see(/Chat, sessions and approvals/, 'and sees it by itself once it is there');
  await shot('first');
  ok(!read('home/config.json') && read('claude/settings.json') === JSON.stringify(mine, null, 2), 'nothing is written before “Set up”');
  const u = new URL(url), wp = +u.port, k = u.searchParams.get('k');
  ok((await ask(wp, 'GET', '/')).status === 403, 'its page needs the key');
  ok((await ask(wp, 'GET', '/api/state')).status === 403 && (await ask(wp, 'POST', '/api/remove', {})).status === 403, 'so does what it can do');
  ok((await ask(wp, 'GET', '/?k=' + k, null, { Host: 'kosbridge.example:' + wp })).status === 403, 'and another name for this computer is refused');
  await tap('Set up');
  await see(/Open Claude on the Kindle and type/, 'set up: it shows a code', 25000);
  await shot('code');
  let cfg = json('home/config.json'), pair = json('home/pair.json');
  const shown = await p.evaluate(() => document.querySelector('.code').textContent);
  ok(shown === pair.code && /^\d{6}$/.test(shown), 'the code on the page is the one that counts');
  ok(cfg.listen === '127.0.0.1' && /starts/.test(fs.readdirSync(trial).join()), 'the trial listens to this computer alone, and its start is a note in the trial’s folder');
  if (process.platform === 'win32') { // the shortcuts, as Windows itself reads them
    const link = (n) => execFileSync('powershell', ['-NoProfile', '-Command', "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('" + path.join(trial, n) + "'); $s.TargetPath + '|' + $s.Arguments + '|' + $s.IconLocation"], { encoding: 'utf8' }).trim();
    const prog = path.join(trial, 'home', 'bin', 'kosbridge.exe'), long = (l) => l.replace(/ANDRE~1/i, 'andre').toLowerCase();
    const a = link('starts-with-the-computer.lnk'), b = link('KindleOS bridge.lnk');
    ok(long(a) === long(prog + '|run|' + prog + ',0') && long(b) === long(prog + '||' + prog + ',0'), 'Windows reads both shortcuts' + (long(a) === long(prog + '|run|' + prog + ',0') ? '' : ': ' + a + ' ' + b));
    const pe = fs.readFileSync(prog), at = pe.readUInt32LE(0x3C);
    ok(pe.readUInt16LE(at + 92) === 2, 'and the installed program opens no black box');
  }
  let set = json('claude/settings.json');
  ok(set.model === 'opus' && set.hooks.Stop.length === 2 && JSON.stringify(set.hooks.Stop[0]) === JSON.stringify(mine.hooks.Stop[0]), 'Claude Code’s own settings are kept, ours are added');
  ok(json('claude/settings.json.kindleos-backup').model === 'opus', 'and there is a backup');
  // the Kindle
  const who = (await ask(cfg.port, 'GET', '/')).body;
  ok(who && who.name === 'KindleOS Claude bridge' && who.open === true && who.host, 'a Kindle that looks finds it, with its name');
  for (let i = 0; i < 5; i++) await ask(cfg.port, 'POST', '/pair', { code: '000000' === shown ? '111111' : '000000' });
  await see(/That code can’t be used any more/, 'five wrong codes: that one is over, and no new one comes by itself');
  await shot('shut');
  ok(!(await ask(cfg.port, 'GET', '/')).body.host, 'the computer’s name isn’t told any more');
  await tap('New code');
  await see(/Works once, for 10 min/, 'a new code');
  pair = json('home/pair.json');
  ok(pair.code && pair.code !== shown, 'another one');
  const got = await ask(cfg.port, 'POST', '/pair', { code: pair.code, device: 'Ana’s Kindle with a rather long name for one line' });
  ok(got.status === 200 && got.body.token === cfg.token, 'the Kindle gets its key');
  await see(/Connected since/, 'the window shows it');
  await shot('connected');
  await tap('Connect another Kindle');
  await see(/Open Claude on the Kindle and type/, 'one more Kindle');
  await shot('another');
  await ask(cfg.port, 'POST', '/pair', { code: json('home/pair.json').code, device: 'Kids' });
  await see(/YOUR KINDLES|Your Kindles/, 'two of them');
  await shot('two');
  // the switches
  ok(await on('Connect Claude') === 'true' && await on('Start with the computer') === 'true' && await on('Running') === 'true', 'all three are on');
  await tap('Connect Claude');
  for (let i = 0; i < 60 && (await on('Connect Claude')) !== 'false'; i++) await new Promise((r) => setTimeout(r, 100));
  set = json('claude/settings.json');
  ok(set.hooks.Stop.length === 1 && Object.keys(set.hooks).length === 1, 'Claude off: our lines are gone, the owner’s stay');
  const no = await ask(cfg.port, 'POST', '/chat', { text: 'hello' }, { 'X-Bridge-Token': cfg.token });
  ok(no.status === 409 && /switched off/.test(no.text), 'and the Kindle is told');
  await tap('Connect Claude');
  for (let i = 0; i < 60 && (await on('Connect Claude')) !== 'true'; i++) await new Promise((r) => setTimeout(r, 100));
  ok(json('claude/settings.json').hooks.Stop.length === 2 && json('home/config.json').claude_off === false, 'on again');
  await tap('Start with the computer');
  for (let i = 0; i < 60 && (await on('Start with the computer')) !== 'false'; i++) await new Promise((r) => setTimeout(r, 100));
  ok(!/starts/.test(fs.readdirSync(trial).join()), 'it doesn’t start with the computer any more');
  await tap('Running');
  await see(/kosbridge isn’t running/, 'stopped', 20000);
  await shot('stopped');
  ok((await ask(cfg.port, 'GET', '/')).status === 0, 'really');
  await tap('Start it');
  await see(/Connected since/, 'running again', 20000);
  // forget
  await tap('Disconnect all Kindles');
  await see(/You’ll need a new code/, 'it asks first');
  await shot('disconnect');
  await tap('Cancel');
  ok(json('home/config.json').devices.length === 2, 'Cancel does nothing');
  await tap('Disconnect all Kindles');
  await tap('Disconnect');
  await see(/Open Claude on the Kindle and type/, 'forgotten: a new code waits');
  ok(json('home/config.json').token !== cfg.token && (await ask(cfg.port, 'GET', '/state', null, { 'X-Bridge-Token': cfg.token })).status === 401, 'the old key opens nothing');
  // remove
  await tap('Remove kosbridge');
  await see(/Remove kosbridge\?/, 'it asks first');
  await shot('remove');
  await tap('Remove');
  await see(/Connect your Kindle/, 'as before the set-up', 20000);
  await shot('removed');
  ok(JSON.stringify(json('claude/settings.json')) === JSON.stringify(mine), 'Claude Code’s settings are as they were');
  ok(!/lnk|desktop/.test(fs.readdirSync(trial).join()) && !fs.existsSync(path.join(trial, 'home', 'config.json')) && (await ask(cfg.port, 'GET', '/')).status === 0, 'nothing runs, nothing is left');
  // its program goes away
  w.stdin.end();
  await see(/has lost its program/, 'the program ends: the page says so', 15000);
  await shot('lost');
  ok(errors.filter((e) => !/ERR_CONNECTION|Failed to load|NetworkError/.test(e)).length === 0, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await p.close();
  w.kill();
  setTimeout(() => { try { fs.rmSync(trial, { recursive: true, force: true }); } catch (e) { console.log('left behind: ' + trial); } console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0); }, 1200);
})().catch((e) => { console.log('✗ ' + e.stack); process.exit(1); });

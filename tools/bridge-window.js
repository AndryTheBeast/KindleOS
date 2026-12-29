// Drives kosbridge's own window (bridge/window.go) in a trial folder, and takes
// pictures of every state. Nothing outside the folder is touched, nothing
// starts with the computer, and only this computer can connect.
//
//   node tools/bridge-window.js [OUT] [--public] [--dark] [--wide=480] [--exe=dist/kosbridge-windows.exe]
//
// It is also a test: it fails when a step doesn't do what it should.
//
// The local AI is set up there too: first its real list is looked at (and
// nothing fetched: the trial can't fetch from outside this computer), then
// stand-in files from a little server here, with a stand-in for the program
// that runs the model (the bridge's own test program, which plays it).
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
// (OUT is the first word that isn't an option; without one the pictures go to the system's temporary
// folder. "node tools/bridge-window.js --dark" made a folder named "--dark" in the project, and no OUT
// at all one named "bridge-window" there: 27 Dec 2026)
const dark = process.argv.includes('--dark'), given = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const strange = process.argv.slice(2).filter((a) => a.startsWith('--') && !/^--(public|dark|wide=\d+|exe=.+)$/.test(a));
if (given.length > 1 || strange.length) { console.error('bridge-window: ' + (strange.length ? 'unknown option ' + strange.join(' ') : 'one folder, please: ' + given.join(' ')) + '\n  node tools/bridge-window.js [OUT] [--public] [--dark] [--wide=480] [--exe=FILE]'); process.exit(2); }
const out = path.resolve(given[0] || path.join(os.tmpdir(), 'kosbridge-window' + (dark ? '-dark' : '')));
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
// Where the stand-in files come from: this computer, slowly enough to watch, and in parts.
function serve(files, seen) {
  return new Promise((done) => {
    const s = http.createServer((q, a) => {
      const f = files[q.url.slice(1)], from = +((/bytes=(\d+)-/.exec(q.headers.range || '') || [])[1] || 0);
      seen.push({ file: q.url.slice(1), from });
      if (!f || from >= f.data.length) { a.statusCode = f ? 416 : 404; return a.end(); }
      a.writeHead(from ? 206 : 200, Object.assign({ 'Content-Length': f.data.length - from }, from ? { 'Content-Range': 'bytes ' + from + '-' + (f.data.length - 1) + '/' + f.data.length } : {}));
      let at = from;
      const more = () => { if (a.destroyed) return; const n = Math.min(f.slow ? 100 * 1024 : 4 << 20, f.data.length - at); a.write(f.data.subarray(at, at + n)); at += n; if (at >= f.data.length) a.end(); else setTimeout(more, f.slow ? 100 : 0); };
      more();
    });
    s.listen(0, '127.0.0.1', () => done(s));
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
  // the local AI's stand-ins
  const standin = path.join(trial, 'standin', 'llama-server' + (process.platform === 'win32' ? '.exe' : ''));
  fs.mkdirSync(path.dirname(standin));
  execFileSync('go', ['test', '-c', '-o', standin, '.'], { cwd: path.join(repo, 'bridge'), env: Object.assign({}, process.env, { CGO_ENABLED: '0' }) });
  const fill = (n, seed) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 255; return b; };
  const files = { 'llama.zip': { data: zip([{ name: 'build/bin/' + path.basename(standin), data: fs.readFileSync(standin) }, { name: 'build/bin/LICENSE', data: Buffer.from('MIT') }]) },
    'small.gguf': { data: fill(2000000, 1), slow: true }, 'middle.gguf': { data: fill(6000000, 2), slow: true }, 'large.gguf': { data: fill(9000000, 3), slow: true } };
  const fetched = [], web = await serve(files, fetched), from = 'http://127.0.0.1:' + web.address().port + '/';
  const sha = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
  const file = (n) => ({ name: n, url: from + n, size: files[n].data.length, sha256: sha(files[n].data) });
  const model = (id, name, tier, needs, what) => ({ id, name, tier, by: 'Nobody', licence: 'Apache-2.0', source: 'example.org/' + id, for: what, needs, file: file(id + '.gguf') });
  const list = { programs: [{ os: { win32: 'windows' }[process.platform] || process.platform, arch: { x64: 'amd64' }[process.arch] || process.arch, name: 'llama.cpp', build: 'b1', licence: 'MIT', source: 'example.org/llama', exe: path.basename(standin), file: file('llama.zip') }],
    models: [model('small', 'Stand-in Small', 'small', 1 << 20, 'Quick, short answers.'), model('middle', 'Stand-in Middle', 'middle', 1 << 21, 'Chat, translating and summing up.'), model('large', 'Stand-in Large', 'large', 512 * 2 ** 30, 'The best answers. Slower.')] };
  const listFile = path.join(trial, 'catalog.json'); // (not there yet: until it is, the real list shows)
  const env = Object.assign({}, process.env, { KOSBRIDGE_AI_CATALOG: listFile, KOSBRIDGE_AI_LOCAL: '1', KOS_STANDIN_LLAMA: 'says' });
  delete env.KOSBRIDGE_AI;
  const w = spawn(exe, ['window', '--trial', trial], { stdio: ['pipe', 'pipe', 'inherit'], env });
  const url = await new Promise((done) => { let s = ''; w.stdout.on('data', (d) => { s += d; if (/\n/.test(s)) done(s.trim()); }); });
  const errors = [], p = await open(trial, errors);
  let n = 0;
  // (--public: pictures for everybody to see, without this computer's folders, address and name)
  const veil = () => p.evaluate((host) => { const w = document.createTreeWalker(document.body, 4); let t; while ((t = w.nextNode())) { const s = t.nodeValue.replace(/[A-Z]:\\\S*kosbridge\.exe/g, 'C:\\Users\\Ada\\AppData\\Local\\KindleOS\\kosbridge.exe').replace(/[A-Z]:\\\S*\\home\\ai/g, 'C:\\Users\\Ada\\.kindleos-bridge\\ai').replace(/(\d+\.\d+\.\d+)-dev/g, '$1').replace(/\d+\.\d+\.\d+\.\d+:\d+/g, '192.168.1.20:8018').split(host).join('study'); if (s !== t.nodeValue) t.nodeValue = s; } }, os.hostname());
  const shot = async (name) => { if (process.argv.includes('--public')) await veil(); await new Promise((r) => setTimeout(r, 150)); await p.screenshot(path.join(out, String(++n).padStart(2, '0') + '-' + name + '.png'));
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
  await see(/On the Kindle, open Settings › Your computer and type/, 'set up: it shows a code', 25000);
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
  await see(/On the Kindle, open Settings › Your computer and type/, 'one more Kindle');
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
  // ------------------------------------------------ the local AI
  cfg = json('home/config.json');
  const kindle = (method, where, body) => ask(cfg.port, method, where, body, { 'X-Bridge-Token': cfg.token });
  const has = (re) => text().then((t) => re.test(t));
  const rowOf = (name) => p.evaluate((n) => { const r = [...document.querySelectorAll('.row')].find((e) => e.querySelector('b') && e.querySelector('b').textContent === n); return r ? r.innerText.replace(/\u2011/g, '-').replace(/\s+/g, ' ') : ''; }, name);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await see(/Set up the local AI\s+A private AI that runs on this computer alone: no account, and nothing leaves it\./, 'the local AI: a row that says what it is');
  let info = await kindle('GET', '/ai');
  ok(info.status === 200 && info.body.ready === false && /isn't set up yet: open kosbridge on the computer/.test(info.body.why), 'a Kindle that asks is told it isn’t set up');
  ok((await ask(cfg.port, 'GET', '/ai')).status === 401 && (await ask(cfg.port, 'POST', '/ai/ask', { text: 'hello' })).status === 401 && (await ask(cfg.port, 'GET', '/admin/ai')).status === 401, 'without the Kindle’s key nobody may ask it anything');
  await shot('ai-row');
  await tap('Set up the local AI');
  await see(/The local AI\s+It runs on this computer’s own processor/, 'its page');
  await see(/Qwen3\.5 2B[\s\S]*Gemma 4 E2B[\s\S]*Gemma 4 E4B/, 'the three real models, small to large');
  ok(((await text()).match(/Best for this computer/g) || []).length === 1, 'one of them is the one for this computer');
  ok(await has(/GB of memory, \d+ processor threads\s+[\d.]+ GB free on the disk/), 'what this computer has');
  ok(await has(/No model yet\s+Get one above/) && await has(/llama\.cpp b13368 runs the model \(27 MB, MIT, github\.com\/ggml-org\/llama\.cpp\)/), 'no model yet, and which program will run it');
  await shot('ai-list');
  await tap('Get Gemma 4 E2B');
  await see(/Get Gemma 4 E2B\?\s+3\.3 GB from huggingface\.co\/google\/gemma-4-E2B-it-qat-q4_0-gguf \(Google, Apache-2\.0\)\.\s+With it comes the program that runs it: llama\.cpp b13368, 27 MB from github\.com\/ggml-org\/llama\.cpp \(MIT\)\.\s+[\d.]+ GB are free on the disk/, 'before anything is fetched: its name, where it comes from, how big, and the program with it');
  await shot('ai-get');
  await tap('Cancel');
  await sleep(600);
  ok(!fs.existsSync(path.join(trial, 'home', 'ai')) && fetched.length === 0, 'Cancel: nothing was fetched, no file was made');
  // (a "Get it" on the real list, in a trial: refused, nothing goes out)
  const wk = { 'X-Window-Key': new URL(url).searchParams.get('k') };
  const refused = await ask(+new URL(url).port, 'POST', '/api/ai', { do: 'fetch', id: 'qwen3.5-2b' }, wk);
  for (let i = 0; i < 50 && !/this is a trial/.test(await text()); i++) await sleep(100);
  ok(refused.status === 200 && /This is a trial: it fetches nothing from outside this computer/.test(await text()) && fetched.length === 0, 'a trial fetches nothing from outside this computer, whatever is clicked');
  await ask(+new URL(url).port, 'POST', '/api/ai', { do: 'remove', id: 'all' }, wk);
  // the stand-in list
  fs.writeFileSync(listFile, JSON.stringify(list));
  await see(/Stand-in Small[\s\S]*Stand-in Middle[\s\S]*Stand-in Large/, 'now with stand-in files from this computer');
  ok(/It needs \d+ GB of memory\. This computer has \d+ GB\./.test(await rowOf('Stand-in Large')) && /Best for this computer/.test(await rowOf('Stand-in Middle')), 'a model too big for this computer says so, and the one below it is the one to take');
  await tap('Get Stand-in Middle');
  await see(/Get Stand-in Middle\?\s+6 MB from example\.org\/middle \(Nobody, Apache-2\.0\)/, 'it asks first');
  await tap('Get it');
  await see(/\d of 6 MB · \d+ [KM]B a second · under a minute/, 'it comes: how much, how fast, how long still');
  ok(await p.evaluate(() => { const b = document.querySelector('progress'); return !!b && b.value > 0 && b.value < b.max; }), 'with a bar that fills');
  await shot('ai-fetching');
  await tap('Pause Stand-in Middle');
  await see(/Paused at \d of 6 MB\. It goes on from there\./, 'Pause: what came is kept');
  const part = path.join(trial, 'home', 'ai', 'models', 'middle.gguf.part'), kept = fs.existsSync(part) ? fs.statSync(part).size : 0;
  ok(kept > 100000 && kept < 6000000, 'on the disk: ' + kept + ' bytes of it');
  await shot('ai-paused');
  await tap('Back');
  await see(/Set up the local AI\s+A private AI/, 'back on the first page');
  // (the bridge is closed and started again, as when the computer was off: it is still there)
  await tap('Running');
  await see(/kosbridge isn’t running/, 'the bridge stopped', 20000);
  ok(await has(/Set up the local AI\s+Start kosbridge to set it up\./), 'without the bridge the row says what to do');
  await tap('Start it');
  await see(/Running\s+Version/, 'and started again', 20000);
  await tap('Set up the local AI');
  await see(/Paused at \d of 6 MB/, 'the part that came is still there');
  const before = fetched.length;
  await tap('Go on with Stand-in Middle');
  await see(/Stand-in Middle[\s\S]*In use/i, 'Go on: it comes whole, is checked, and is used at once', 40000);
  const went = fetched.slice(before).find((f) => f.file === 'middle.gguf');
  ok(went && went.from === kept, 'it went on from byte ' + kept + ', not from the start' + (went ? '' : ': ' + JSON.stringify(fetched)));
  ok(fs.statSync(path.join(trial, 'home', 'ai', 'models', 'middle.gguf')).size === 6000000 && !fs.existsSync(part), 'the whole file, and no part left');
  await see(/Run by llama\.cpp b1 \(MIT, example\.org\/llama\)/, 'its program is here too', 20000);
  ok(fs.readdirSync(path.join(trial, 'home', 'ai', 'runtime')).join() === 'b1', 'unpacked, its archive gone');
  await see(/Stand-in Middle\s+Asleep\. It wakes when the Kindle asks, and holds no memory until then\./, 'it sleeps until asked');
  await shot('ai-ready');
  info = (await kindle('GET', '/ai')).body;
  ok(info.ready === true && info.model === 'Stand-in Middle' && info.state === 'asleep', 'the Kindle is told it is there');
  await tap('Try it');
  await see(/Asked to say hello, and what it can do for you\s+It is a stand-in\./, 'Try it: its answer, in the window', 30000);
  await see(/Its last answer\s+First word after [\d.]+ s/, 'and how fast it was');
  ok(await has(/Awake( · holds [\d.]+ [MG]B of memory)? · sleeps after 5 min without a question/), 'awake now, and for how long');
  await shot('ai-tried');
  // the Kindle asks, through the bridge
  const q = await kindle('POST', '/ai/ask', { system: 'Be short.', text: 'hello' });
  let got2 = { body: {} };
  for (let i = 0; i < 100 && !got2.body.done; i++) { await sleep(100); got2 = await kindle('GET', '/ai/ask?id=' + q.body.id); }
  ok(q.status === 202 && got2.body.text === 'It is a stand-in.' && got2.body.error === '', 'the Kindle’s question is answered');
  const pid = +read('home/ai/engine.pid'), alive = (n) => { try { process.kill(n, 0); return true; } catch (e) { return false; } };
  ok(pid > 0 && alive(pid), 'by a program that runs now');
  await tap('Stop it now');
  await see(/Asleep\. It wakes when the Kindle asks/, 'Stop it now');
  for (let i = 0; i < 50 && alive(pid); i++) await sleep(100);
  ok(!alive(pid) && !read('home/ai/engine.pid'), 'the program is gone, its memory free');
  await tap('The local AI, for the Kindle');
  await see(/Switched off\. A Kindle that asks is told so\./, 'switched off for the Kindle');
  const off = await kindle('POST', '/ai/ask', { text: 'hello' });
  ok(off.status === 409 && /switched off in kosbridge on the computer/.test(off.text), 'and the Kindle is told');
  await shot('ai-off');
  await tap('The local AI, for the Kindle');
  await see(/Asleep\. It wakes/, 'on again');
  // a second model, and which one is used
  await tap('Get Stand-in Small');
  await tap('Get it');
  for (let i = 0; i < 300 && !/Use/.test(await rowOf('Stand-in Small')); i++) await sleep(100);
  ok(/Use/.test(await rowOf('Stand-in Small')) && /In use/i.test(await rowOf('Stand-in Middle')), 'a second model comes; the first stays the one in use');
  await shot('ai-two');
  await tap('Use Stand-in Small');
  for (let i = 0; i < 50 && !/In use/i.test(await rowOf('Stand-in Small')); i++) await sleep(100);
  ok(/In use/i.test(await rowOf('Stand-in Small')) && !/In use/i.test(await rowOf('Stand-in Middle')), 'Use: now the other one');
  await tap('Remove Stand-in Middle');
  await see(/Remove Stand-in Middle\?\s+Its file goes from this computer: 6 MB\. You can get it again\./, 'removing one asks first');
  await tap('Remove');
  for (let i = 0; i < 50 && !/Get/.test(await rowOf('Stand-in Middle')); i++) await sleep(100);
  ok(/Get/.test(await rowOf('Stand-in Middle')) && fs.readdirSync(path.join(trial, 'home', 'ai', 'models')).sort().join() === 'small.gguf,small.gguf.ok', 'its file is gone, the other one stays');
  await tap('Back');
  await see(/The local AI\s+Stand-in Small · ready for the Kindle/, 'the first page says which one is ready');
  await shot('ai-row-ready');
  await tap('Open the local AI');
  await tap('Remove the local AI');
  await see(/Remove the local AI\?\s+Its models and its program go from this computer\. kosbridge itself stays, and so does Claude\./, 'removing all of it asks first');
  await shot('ai-remove');
  await tap('Remove');
  await see(/No model yet/, 'removed');
  ok(!fs.existsSync(path.join(trial, 'home', 'ai')) && (await kindle('GET', '/ai')).body.ready === false, 'no file of it is left, and the Kindle is told');
  ok(!(await has(/Remove the local AI/)), 'with nothing there, nothing to remove');
  await tap('Get Stand-in Small'); // (one again, for what "Remove kosbridge" says and does)
  await tap('Get it');
  await see(/Stand-in Small[\s\S]*In use/i, 'one model again', 40000);
  await tap('Back');
  await see(/Stand-in Small · ready for the Kindle/, 'back');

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
  await see(/On the Kindle, open Settings › Your computer and type/, 'forgotten: a new code waits');
  ok(json('home/config.json').token !== cfg.token && (await ask(cfg.port, 'GET', '/state', null, { 'X-Bridge-Token': cfg.token })).status === 401, 'the old key opens nothing');
  // remove
  await tap('Remove kosbridge');
  await see(/Remove kosbridge\?\s+The program, its start with the computer, its lines in Claude Code’s settings, the Kindle’s chats on this computer and the local AI with its models go\./, 'it asks first, and names the local AI too');
  await shot('remove');
  await tap('Remove');
  await see(/Connect your Kindle/, 'as before the set-up', 20000);
  await shot('removed');
  ok(JSON.stringify(json('claude/settings.json')) === JSON.stringify(mine), 'Claude Code’s settings are as they were');
  ok(!/lnk|desktop/.test(fs.readdirSync(trial).join()) && !fs.existsSync(path.join(trial, 'home', 'config.json')) && (await ask(cfg.port, 'GET', '/')).status === 0, 'nothing runs, nothing is left');
  ok(!fs.existsSync(path.join(trial, 'home', 'ai')), 'the local AI’s models went with it');
  ok(fetched.every((f) => files[f.file]), 'and all that was ever fetched came from this computer');
  // its program goes away
  w.stdin.end();
  await see(/has lost its program/, 'the program ends: the page says so', 15000);
  await shot('lost');
  ok(errors.filter((e) => !/ERR_CONNECTION|Failed to load|NetworkError/.test(e)).length === 0, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await p.close();
  w.kill();
  web.close();
  setTimeout(() => { try { fs.rmSync(trial, { recursive: true, force: true }); } catch (e) { console.log('left behind: ' + trial); } console.log((bad ? bad + ' wrong' : 'all right') + '; pictures in ' + out); process.exit(bad ? 1 : 0); }, 1200);
})().catch((e) => { console.log('✗ ' + e.stack); process.exit(1); });

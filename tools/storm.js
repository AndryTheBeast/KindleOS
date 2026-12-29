// A storm of fingers: somebody taps, swipes, holds, types and goes back as
// wildly as they can, for a minute, on several simulated Kindles at once
// (docs/BREAK-IT.md, 12). Only mouse events, as the Kindle sends them. After
// every action the page must still answer, no script may have failed, and
// nothing may be stuck: Home is Home, every dialog has a way out, the bar is
// there. At the end the page must be as light as it began.
//   node tools/storm.js [--runs=4] [--seconds=45] [--seed=N] [--app=notes]
//                       [--data=some|none|long|lots] [--set='{"k":v}'] [--out=DIR]
//   node tools/storm.js --leaks   no fingers: what each app leaves in the page every time it is opened
// The same seed gives the same fingers (what they meet can differ a little:
// answers arrive when they arrive). Everything runs in the self-test's sealed
// kernel, with its stand-ins for the outside: nothing leaves the computer and
// the project's data is never touched. Each fault: what, after which actions,
// and a picture.
'use strict';
const { spawn } = require('child_process'), { WIDTH, HEIGHT } = require('./kindle-font.js');
const fs = require('fs'), os = require('os'), path = require('path');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..'), EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', freePort = require('./free-port.js');
const opt = {}; process.argv.slice(2).forEach((a) => { const m = /^--(runs|seconds|seed|app|data|set|out)=([\s\S]+)$/.exec(a); if (a === '--leaks') { opt.leaks = true; return; } if (!m) { console.error(fs.readFileSync(__filename, 'utf8').split("'use strict'")[0]); process.exit(2); } opt[m[1]] = m[2]; });
const RUNS = +(opt.runs || 4), SECONDS = +(opt.seconds || 45), SEED = +(opt.seed || Date.now() % 100000), OUT = path.resolve(opt.out || path.join(os.tmpdir(), 'kindleos-storm'));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dice = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// in the page: what can be tapped, and whether all is well
const HELP = `(function () {
  if (window.__storm || !window.KOS) return 1;
  var W = innerWidth, H = innerHeight;
  function name(e) { return (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.tagName).replace(/\\s+/g, ' ').trim().slice(0, 28); }
  function find(doc, dx, dy, out) {
    [].forEach.call(doc.querySelectorAll('button,.btn,.btn-ic,.row,.menu-item,.chip,.widget,.app,.bar-tab,[role=button],.tap,input,textarea,a,td,.sk-btn,.sw,.sl,.wd-h,.scrim'), function (e) {
      var r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x >= doc.defaultView.innerWidth || y >= doc.defaultView.innerHeight) return;
      var t = doc.elementFromPoint(x, y); if (!t || !(e === t || e.contains(t))) return;
      out.push({ x: Math.round(x + dx), y: Math.round(y + dy), n: name(e), k: !!(e.closest && e.closest('#kbd')), b: !!(e.closest && e.closest('#silk, .dock')) });
    });
  }
  window.__storm = {
    targets: function () {
      var out = []; find(document, 0, 0, out);
      [].forEach.call(document.querySelectorAll('iframe'), function (f) { var r = f.getBoundingClientRect(); try { if (r.width > 10 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === f) find(f.contentDocument, r.left, r.top, out); } catch (e) {} });
      return out;
    },
    apps: function () { return KOS.apps.list().map(function (a) { return a.id; }).filter(function (id) { return id !== 'selftest'; }); },
    well: function (deep) {
      var bad = [], o = document.getElementById('overlay'), kb = KOS.keyboard && KOS.keyboard.shown(), v = document.getElementById('view');
      if (window.scrollX || window.scrollY || document.body.scrollTop) bad.push('the whole page has slid by ' + window.scrollX + ', ' + (window.scrollY || document.body.scrollTop));
      if (document.documentElement.scrollWidth > W + 1) bad.push('the page is wider than the screen: ' + document.documentElement.scrollWidth);
      if (!v || !v.offsetHeight || !v.children.length) bad.push('nothing is in the view');
      if (document.querySelectorAll('#kbd').length > 1) bad.push('two keyboards');
      if (kb !== (' ' + document.body.className + ' ').indexOf(' kb-on ') >= 0) bad.push('the keyboard is ' + (kb ? 'there and the page doesn’t know' : 'gone and the page doesn’t know'));
      // every dialog and sheet: a way out inside the screen
      var l = o ? o.querySelectorAll('.dialog, .sheet') : [], z = l[l.length - 1];
      if (z && getComputedStyle(z).visibility !== 'hidden') { var r = z.getBoundingClientRect(); if (r.height && (r.top < -1 || r.bottom > H + 1 || r.left < -1 || r.right > W + 1)) bad.push('a dialog goes past the screen: ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(' ') + ' “' + name(z) + '”'); }
      if (deep && window.KOS_REACH) bad = bad.concat(window.KOS_REACH());
      return bad;
    },
    home: function () { var bad = []; if (KOS.shell.current) bad.push('Home was asked for and ' + KOS.shell.current + ' is there'); if (KOS.ui.hasOverlay()) bad.push('something lies over Home: “' + name(document.getElementById('overlay')) + '”'); if (KOS.keyboard.shown()) bad.push('the keyboard is on Home'); if (!document.querySelector('#view .app, #view .home-app, #view [data-app]')) bad.push('Home has no apps'); return bad; }
  };
  return 1;
})()`;

const REACH = fs.readFileSync(path.join(ROOT, 'ui/js/selftest/00-reach.js'), 'utf8');

async function run(n) {
  const seed = SEED + n, R = dice(seed), pick = (l) => l[Math.floor(R() * l.length)], faults = [], did = [], seen = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-storm-')), port = await freePort(), dbg = await freePort();
  for (const d of ['ui', 'store']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  const sim = spawn(path.join(ROOT, 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: 'ignore', env: Object.assign({}, process.env, { KOS_DROP_ADDR: '127.0.0.1:' + (await freePort()), HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost' }) });
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  let acts = 0, light = null, heavy = null;
  try {
    let tabs = null;
    for (let i = 0; i < 100 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
    const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0, loads = 0; const wait = new Map(), errors = [];
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(m.data);
      if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); }
      if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; errors.push('a script failed: ' + String((x.exception && x.exception.description) || x.text).split('\n').slice(0, 3).join(' ').replace(/http:\/\/[^/]+\//g, '')); }
      if (d.method === 'Page.javascriptDialogOpening') { errors.push('a browser’s own dialog: ' + d.params.message); send('Page.handleJavaScriptDialog', { accept: true }); }
      if (d.method === 'Page.loadEventFired') loads++;
    });
    const send = (method, params, ms) => new Promise((r) => { const k = ++id; wait.set(k, r); setTimeout(() => { if (wait.delete(k)) r({ late: true }); }, ms || 8000); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.late ? { late: true } : r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable');
    await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*js/selftest/*'] }); // (the runner keeps every control it has seen)
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    const ready = async () => { for (let i = 0; i < 150; i++) { if (await js("document.readyState === 'complete' && !!window.KOS && !!KOS.shell && !!document.querySelector('#silk .sk-btn') && !!KOS.keyboard") === true) { await js(REACH + '; 1'); await js(HELP); return true; } await sleep(100); } return false; };
    const api = 'http://127.0.0.1:' + port, page = await (async () => { for (let i = 0; i < 60; i++) { try { return await (await fetch(api + '/')).text(); } catch (e) { await sleep(200); } } })();
    const token = (/KOS_TOKEN\s*=\s*["']([^"']+)/.exec(page) || [])[1];
    const s = await (await fetch(api + '/api/selftest/start', { method: 'POST', headers: { 'X-KOS-Token': token || '', 'Content-Type': 'application/json' }, body: '{}' })).json();
    const url = s.url || (s.port && 'http://127.0.0.1:' + s.port + '/');
    if (!url) throw new Error('no sealed kernel: ' + JSON.stringify(s).slice(0, 200));
    await send('Page.navigate', { url }); await sleep(400);
    if (!(await ready())) throw new Error('KindleOS did not start');
    const set = Object.assign({ setupDone: true, owner: 'Ada', timezone: 'Europe/Lisbon', location: { name: 'Lisbon', lat: 38.7167, lon: -9.1333 } }, opt.set ? JSON.parse(opt.set) : {});
    await js(`new Promise(function (r) { KOS.settings.set(${JSON.stringify(set)}, function () { r(1); }); })`);
    if (opt.data !== 'none') { // what the apps hold
      const D = path.join(dir, 'sweep'); fs.mkdirSync(D); require('./sweep-data.js').write(D, opt.data || 'some');
      const kv = path.join(D, 'data/kv');
      if (fs.existsSync(kv)) for (const app of fs.readdirSync(kv)) for (const f of fs.readdirSync(path.join(kv, app)).filter((x) => /\.json$/.test(x))) await js(`new Promise(function (r) { KOS.kv(${JSON.stringify(app)}).put(${JSON.stringify(f.replace(/\.json$/, ''))}, ${fs.readFileSync(path.join(kv, app, f), 'utf8') || 'null'}, function () { r(1); }); })`);
    }
    await send('Page.navigate', { url }); await sleep(400); if (!(await ready())) throw new Error('KindleOS did not start again');
    const ids = opt.app ? opt.app.split(',') : await js('__storm.apps()');
    errors.length = 0;
    const weight = async () => { await js("KOS.shell.home(); KOS.ui.closeSheets(); 1"); await js("KOS.kv && 1"); await sleep(1500); for (let i = 0; i < 3; i++) { await send('HeapProfiler.collectGarbage'); await sleep(60); } const m = {}; for (const x of ((await send('Performance.getMetrics')).result || { metrics: [] }).metrics) m[x.name] = x.value; return { mb: Math.round(m.JSHeapUsedSize / 104857.6) / 10, nodes: m.Nodes, listeners: m.JSEventListeners }; };
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const press = async (x, y, ms) => { await mouse('mousePressed', x, y); if (ms) await sleep(ms); await mouse('mouseReleased', x, y); };
    const swipe = async (a, b, c, d, steps) => { await mouse('mousePressed', a, b); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', Math.round(a + (c - a) * i / steps), Math.round(b + (d - b) * i / steps)); await sleep(12); } await mouse('mouseReleased', c, d); };
    const note = async (what) => {
      const f = path.join(OUT, 'storm-' + seed + '-' + acts + '.png'), key = what.replace(/[\d.]+/g, '#').slice(0, 110);
      if (faults.some((x) => x.key === key)) return;
      const shot = await send('Page.captureScreenshot', { format: 'png' }); if (shot.result) fs.writeFileSync(f, Buffer.from(shot.result.data, 'base64'));
      faults.push({ key, what, after: did.slice(-9), seed, at: acts, f });
    };
    if (opt.leaks) {
      const mine = ids.filter((_, i) => i % RUNS === n), TIMES = 10;
      for (const a of mine) {
        const go = async (k) => { for (let i = 0; i < k; i++) { await js(`KOS.shell.launch(${JSON.stringify(a)}); 1`); await sleep(350); await js('KOS.shell.home(); 1'); await sleep(120); } };
        await go(3); const w0 = await weight(); await go(TIMES); const w1 = await weight(), per = (k) => Math.round((w1[k] - w0[k]) / TIMES * 10) / 10;
        if (per('nodes') > 8 || per('listeners') > 2) { faults.push({ what: a + ' leaves ' + per('nodes') + ' nodes and ' + per('listeners') + ' listeners each time', after: [], seed, at: 0 }); }
      }
      ws.close(); return faults;
    }
    // the shell alone first: what a page weighs once every app has been open
    for (const a of ids) { await js(`KOS.shell.launch(${JSON.stringify(a)}); 1`); await sleep(120); }
    light = await weight();
    const end = Date.now() + SECONDS * 1000; let lost = 0;
    while (Date.now() < end) {
      acts++;
      const l0 = loads, d = R(), say = (w) => { did.push(w); if (did.length > 40) did.shift(); };
      if (opt.app && d < 0.12 || d < 0.05) { const a = pick(ids); say('open ' + a); await js(`KOS.shell.launch(${JSON.stringify(a)}); 1`); }
      else if (d < 0.62) {
        const t = await js('__storm.targets()');
        if (t && t.length) {
          const keys = t.filter((x) => x.k), deep = t.filter((x) => !x.k && !x.b), p = keys.length && R() < 0.4 ? pick(keys) : deep.length && R() < 0.93 ? pick(deep) : pick(t), twice = R() < 0.12;
          say((twice ? 'tap twice ' : 'tap ') + '“' + p.n + '”'); await press(p.x, p.y); if (twice) await press(p.x, p.y);
        }
      } else if (d < 0.70) { const x = Math.floor(R() * WIDTH), y = Math.floor(R() * HEIGHT); say('tap at ' + x + ', ' + y); await press(x, y); }
      else if (d < 0.79) { const a = [0, 0, 0, 0].map((_, i) => Math.floor(R() * (i % 2 ? HEIGHT : WIDTH))); say('swipe ' + a.join(' ')); await swipe(...a, 2 + Math.floor(R() * 8)); }
      else if (d < 0.83) { const up = R() < 0.5, k = Math.floor(R() * HEIGHT); say(up ? 'swipe up from the edge' : 'swipe in from the side'); if (up) await swipe(WIDTH / 2, HEIGHT - 3, WIDTH / 2, HEIGHT * 0.5, 6); else await swipe(2, k, WIDTH * 0.6, k, 6); }
      else if (d < 0.88) { const t = await js('__storm.targets()'), p = t && t.length && R() < 0.7 ? pick(t) : { x: Math.floor(R() * WIDTH), y: Math.floor(R() * HEIGHT), n: 'the page' }; say('hold “' + p.n + '”'); await press(p.x, p.y, 640); }
      else if (d < 0.93) { const k = 1 + Math.floor(R() * 4); say('Back ×' + k); for (let i = 0; i < k; i++) await js("(function () { var b = document.querySelector('#silk .sk-btn'); if (b) b.click(); return 1; })()"); }
      else if (d < 0.95) { const w = pick([{ scrollMode: 'pages' }, { scrollMode: 'finger' }, { textScale: 1.4, bigTargets: true }, { textScale: 1, bigTargets: false }, { theme: 'ink' }, { theme: 'paper' }, { contrast: 5 }, { contrast: 1 }, { contrast: 2 }, { font: 'serif' }, { font: 'sans' }, { oneHand: 'right' }, { oneHand: 'off' }]); say('settings ' + JSON.stringify(w)); await js(`KOS.settings.set(${JSON.stringify(w)}); 1`); }
      else if (d < 0.965) { const w = pick(["KOS.events.emit('kernel', { online: false })", "KOS.events.emit('kernel', { online: true })", "KOS.events.emit('system', { online: false, wifiOn: false, battery: 3 })", "KOS.events.emit('system', { online: true, wifiOn: true, battery: 80 })", "KOS.ui.toast('ST a message')"]); say(w); await js(w + '; 1'); }
      else {
        say('Home'); await js('KOS.shell.home(); 1'); await sleep(350);
        // (a page with something unsaved asks first, and "Leave" leads Home)
        if (await js("(function () { var d = document.querySelector('#overlay .dialog'); if (!d || !/^Leave without saving/.test(d.textContent)) return false; var b = [].filter.call(d.querySelectorAll('.btn'), function (x) { return x.textContent === 'Leave'; })[0]; if (b) b.click(); return !!b; })()")) { say('tap “Leave”'); await sleep(350); }
        for (const b of (await js('window.__storm ? __storm.home() : []')) || []) await note(b);
      }
      await sleep(R() < 0.3 ? 250 : 30); // often faster than the page follows
      if (loads !== l0 || (await js('!!window.__storm')) !== true) { // it started anew (Reload, a reset): or it is stuck
        if ((await js('1')) !== 1) { await note('the page does not answer'); lost++; await send('Page.navigate', { url }); await sleep(500); }
        if (!(await ready())) { await note('KindleOS does not come back'); lost++; await send('Page.navigate', { url }); await ready(); }
        await js("KOS.settings.set({ setupDone: true }); 1");
        if (lost > 3) break;
      }
      const at = await js("(function () { var t = document.querySelectorAll('.bar-t'), o = document.querySelectorAll('#overlay h2, #overlay .title'); return (KOS.shell.current || 'home') + ' › ' + (t.length ? t[t.length - 1].textContent : '').slice(0, 40) + (o.length ? ' › ' + o[o.length - 1].textContent.slice(0, 40) : ''); })()"); if (typeof at === 'string') seen[at.replace(/\d+/g, '#')] = (seen[at.replace(/\d+/g, '#')] || 0) + 1;
      const bad = (await js(`window.__storm ? __storm.well(${acts % 6 === 0}) : []`)) || [];
      if (bad.length) { await sleep(500); const still = (await js('window.__storm ? __storm.well(' + (acts % 6 === 0) + ') : []')) || []; for (const b of still) await note(b); }
      for (const e of errors.splice(0)) await note(e);
    }
    await js("KOS.settings.set({ textScale: 1, bigTargets: false }); 1");
    for (const a of ids) { await js(`KOS.shell.launch(${JSON.stringify(a)}); 1`); await sleep(120); }
    heavy = await weight();
    if (heavy.nodes > light.nodes * 2 + 4000) await note('the page kept ' + heavy.nodes + ' nodes, ' + light.nodes + ' before');
    if (heavy.listeners > light.listeners * 2 + 1500) await note('the page kept ' + heavy.listeners + ' listeners, ' + light.listeners + ' before');
    ws.close();
  } catch (e) { faults.push({ what: 'the run broke off: ' + e.message, after: did.slice(-9), seed, at: acts }); } finally {
    edge.kill(); sim.kill(); await sleep(700);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch (e) { console.log('(left behind: ' + dir + ')'); }
  }
  if (!opt.leaks) console.log(`seed ${seed}: ${acts} actions on ${Object.keys(seen).length} screens, ${faults.length} faults; the page ${light ? light.mb + ' MB, ' + light.nodes + ' nodes, ' + light.listeners + ' listeners' : '?'} → ${heavy ? heavy.mb + ' MB, ' + heavy.nodes + ', ' + heavy.listeners : '?'}`);
  return faults;
}
Promise.all(Array.from({ length: RUNS }, (_, i) => sleep(i * 1500).then(() => run(i)))).then((all) => {
  const seen = {}; let n = 0;
  for (const f of [].concat(...all)) { if (seen[f.key || f.what]) { seen[f.key || f.what]++; continue; } seen[f.key || f.what] = 1; n++; console.log('\n✗ ' + f.what.slice(0, 700) + '\n  seed ' + f.seed + ', action ' + f.at + ', after: ' + f.after.join('; ') + (f.f ? '\n  ' + f.f : '')); }
  console.log(n ? '\n' + n + ' kinds of faults' : '\nnothing broke');
  process.exit(n ? 1 : 0);
});

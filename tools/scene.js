// One screen or a series of them, by script, in a throwaway simulator: for
// what the page sweep can't tap its way to (a held word, an error, a full
// disk, a long name). Each scene is a picture, measured like the sweep's.
//   node tools/scene.js SCENES.js [--only=word|word] [--scale=1.4 --big] [--serif]
//                       [--theme=ink|contrast] [--set='{"k":v}'] [--out=DIR] [--plain] [--books=FILE,FILE]
// SCENES.js: module.exports = [{ name, do: 'JavaScript run in the page', wait: 'a condition', ms: 300 }, …]
// ("do" may give a promise; hold(selector or element, 'word') and tap('label')
// are there to use; fresh: true starts the page anew; click: 'selector' presses
// the last such thing with a real mouse before "do"; drag: [x, y, x2, y2] moves
// a pressed mouse after it, as a finger on the Kindle, and then: more JavaScript,
// whose answer is the one printed; after: the same, read once the wait is over,
// when the picture is taken.) --plain: no measuring.
// --all: every measured thing, not only what is off.
// --slow=20: the page's processor that many times slower, for timings.
// --books: files put into the throwaway documents folder, for the Library.
// --sample: not this PC's data but the sample things of sweep-data.js, on the
// Kindle of Ada in Lisbon: for pictures that anybody may see.
// weigh: true gives, after a real clean-up of its memory, what the page holds:
// put one before and one after a scene that does something a hundred times.
// --kept: with each weighing, what is held without being on the page, by its
// top part and how much is in it: who holds a page that was left?
// --packs: a folder with finished dictionaries (kosd dictpack), put on the Kindle.
// Prints each scene with its value, script errors and what is off centre.
'use strict';
const { spawn, execFile } = require('child_process'), { WIDTH, HEIGHT, dress, misses } = require('./kindle-font.js');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..'), EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const opt = {}, files = []; process.argv.slice(2).forEach((a) => { const m = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(a); if (m) opt[m[1]] = m[2] === undefined ? true : m[2]; else files.push(a); });
if (files.length !== 1) { console.error(fs.readFileSync(__filename, 'utf8').split("'use strict'")[0]); process.exit(2); }
const scenes = require(path.resolve(files[0])).filter((s) => !opt.only || opt.only.split('|').some((w) => s.name.indexOf(w) >= 0) || s.always);
const OUT = path.resolve(opt.out || path.join(os.tmpdir(), 'kindleos-scenes')); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = require('./free-port.js');
const sweep = fs.readFileSync(path.join(__dirname, 'page-sweep.js'), 'utf8'), HELP = new Function('return ' + sweep.slice(sweep.indexOf('const HELP = `') + 13, sweep.indexOf('return true; })()`.replace(') + 18))().replace('@reach@', () => fs.readFileSync(path.join(__dirname, '../ui/js/selftest/00-reach.js'), 'utf8'));
const collect = fs.readFileSync(path.join(__dirname, 'pixel-audit-collect.js'), 'utf8');
const USE = `(function () {
  function vis(e) { var r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; }
  // (a bar's button that gave way to ⋯ at a larger text is found in that menu)
  window.tap = function (label) { var all = document.querySelectorAll('#overlay button, #overlay .row, #overlay .menu-item, #view button, #view .row, #view .btn, #silk .sk-btn, #view .card, #view .tap[aria-label], #kbd td'), i, e; for (i = all.length - 1; i >= 0; i--) { e = all[i]; if (vis(e) && ((e.getAttribute('aria-label') || '') === label || (e.textContent || '').replace(/\\s+/g, ' ').trim().indexOf(label) === 0)) { e.click(); return true; } } var more = document.querySelector('#view .bar-r [aria-label="More"]'); if (more && vis(more) && !document.querySelector('#overlay .menu-item')) { more.click(); all = document.querySelectorAll('#overlay .menu-item'); for (i = 0; i < all.length; i++) if ((all[i].textContent || '').replace(/\\s+/g, ' ').trim().indexOf(label) === 0) { all[i].click(); return true; } KOS.ui.closeSheets(); } throw new Error('no "' + label + '"'); };
  window.place = function (el, text, nth) { if (typeof el === 'string') { var l = document.querySelectorAll(el); el = null; for (var k = 0; k < l.length; k++) if (vis(l[k])) el = l[k]; } var w = document.createTreeWalker(el, 4), n, r = document.createRange(), left = nth || 0; while ((n = w.nextNode())) { var i = -1; while ((i = n.nodeValue.indexOf(text, i + 1)) >= 0) { r.setStart(n, i); r.setEnd(n, i + text.length); var b = r.getClientRects()[0]; if (!b || !b.width || left-- > 0) continue; return { n: n.parentNode, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }; } } throw new Error('no "' + text + '"'); };
  window.fire = function (el, type, x, y) { var e = document.createEvent('MouseEvents'); e.initMouseEvent(type, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null); el.dispatchEvent(e); };
  window.hold = function (el, text, to, nth) { var p = place(el, text, nth); fire(p.n, 'mousedown', p.x, p.y); return new Promise(function (r) { setTimeout(function () { var q = to && place(el, to); if (q) fire(p.n, 'mousemove', q.x, q.y); fire(p.n, 'mouseup', q ? q.x : p.x, q ? q.y : p.y); fire(p.n, 'click', p.x, p.y); setTimeout(r, 500); }, 650); }); };
  return true; })()`;
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-scene-')), port = await freePort(), dbg = await freePort();
  for (const d of opt.sample ? ['ui', 'store'] : ['ui', 'store', 'config', 'data', 'apps']) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  const ADA = { owner: 'Ada', deviceName: 'Ada’s Kindle', store: { registry: 'file://' + path.join(dir, 'store/registry.json').replace(/\\/g, '/') }, timezone: 'Europe/Lisbon', location: { name: 'Lisbon', lat: 38.7167, lon: -9.1333 }, homeWidgetIds: ['weather', 'agenda', 'tasks'] };
  if (opt.sample) { const s = require('./sweep-data.js'); s.write(dir, 'some'); s.news(dir, 'some', 'https://harbour.example'); fs.mkdirSync(path.join(dir, 'config'), { recursive: true }); fs.writeFileSync(path.join(dir, 'config/settings.json'), JSON.stringify(Object.assign({ setupDone: true }, ADA))); }
  if (opt.packs) { fs.mkdirSync(path.join(dir, 'packs', 'dict'), { recursive: true }); fs.readdirSync(opt.packs).filter((f) => /^dict\..*\.zip$/.test(f)).forEach((f) => fs.copyFileSync(path.join(opt.packs, f), path.join(dir, 'packs', 'dict', f))); }
  if (opt.books) { const docs = path.join(dir, 'devroot/us/documents'); fs.mkdirSync(docs, { recursive: true }); opt.books.split(',').forEach((f) => fs.copyFileSync(f, path.join(docs, path.basename(f)))); }
  dress(dir);
  const sim = spawn(path.join(ROOT, 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: 'ignore', env: Object.assign({}, process.env, { KOS_WEB_LOCAL: '1' }) });
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  let bad = 0;
  try {
    let tabs = null;
    for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
    const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const wait = new Map(), errors = [];
    ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') errors.push(String((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text).split('\n').slice(0, 4).join(' ').slice(0, 400)); });
    const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); setTimeout(() => { if (wait.delete(k)) r({}); }, 20000); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); const x = r.result && r.result.exceptionDetails; if (x) errors.push(String((x.exception || {}).description || x.text).split('\n').slice(0, 4).join(' ').slice(0, 400)); return r.result && r.result.result && r.result.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    const boot = async () => {
      await send('Page.navigate', { url: 'http://localhost:' + port + '/' }); await sleep(300);
      for (let i = 0; i < 100 && !(await js("document.readyState === 'complete' && !!window.KOS && !!KOS.shell && !!document.querySelector('#silk .sk-btn')")); i++) await sleep(100);
      await sleep(300); await js(HELP); await js(USE);
    };
    await boot();
    const set = Object.assign({ setupDone: true }, opt.sample ? ADA : {}, opt.scale ? { textScale: +opt.scale } : {}, opt.big ? { bigTargets: true } : {}, opt.serif ? { font: 'serif' } : {}, opt.theme ? { theme: opt.theme } : {}, opt.set ? JSON.parse(opt.set) : {});
    // (kept before the page is loaded anew: on a busy computer a fixed wait was too short, and two looks came out plain)
    await js(`new Promise(function (ok) { var s = ${JSON.stringify(set)}, n = 1, k; function one() { if (!--n) ok(1); } for (k in s) { n++; KOS.settings.set(k, s[k], one); } one(); })`); await sleep(300); await boot();
    if (+opt.slow > 1) await send('Emulation.setCPUThrottlingRate', { rate: +opt.slow });
    errors.length = 0;
    for (const s of scenes) {
      if (s.fresh) await boot();
      if (s.click) { // a real press and release, as a finger gives them
        const at = await js("(function () { var a = document.querySelectorAll(" + JSON.stringify(s.click) + "), e = a[a.length - 1], r = e && e.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
        if (!at) console.log('✗ ' + s.name + ': nothing to click at ' + s.click);
        else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', Object.assign({ type, button: 'left', clickCount: 1 }, at));
      }
      let v = await js(s.do || '1');
      if (s.drag) {
        await sleep(s.before || 500);
        const [x0, y0, x1, y1] = s.drag, mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
        await mouse('mousePressed', x0, y0, 1);
        for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8, 1); await sleep(20); }
        await mouse('mouseReleased', x1, y1, 0);
        await sleep(500);
      }
      if (s.then) v = await js(s.then);
      for (let i = 0; s.wait && i < (s.tries || 60); i++) { if (await js(s.wait)) break; if (i === (s.tries || 60) - 1) errors.push('never: ' + s.wait); await sleep(150); }
      await sleep(s.ms || 300);
      if (s.after) v = await js(s.after); // (what the picture shows, read when it is taken: `then` is read before the wait)
      if (s.weigh) {
        await sleep(4500); // (what waits a moment has gone by then)
        await send('Performance.enable');
        for (let i = 0; i < 3; i++) { await send('HeapProfiler.collectGarbage'); await sleep(80); }
        const m = {}; for (const x of ((await send('Performance.getMetrics')).result || { metrics: [] }).metrics) m[x.name] = x.value;
        console.log(s.name + ': ' + Math.round(m.JSHeapUsedSize / 1024) + ' KB, ' + m.Nodes + ' nodes, ' + m.JSEventListeners + ' listeners');
        // --kept: what is held without being on the page, by its top part (who holds a page that was left?)
        if (opt.kept) {
          const proto = await send('Runtime.evaluate', { expression: 'HTMLElement.prototype' });
          const all = await send('Runtime.queryObjects', { prototypeObjectId: proto.result.result.objectId });
          const said = await send('Runtime.callFunctionOn', { objectId: all.result.objects.objectId, returnByValue: true, functionDeclaration: 'function () { var tops = {}, i, e, k; for (i = 0; i < this.length; i++) { e = this[i]; try { if (document.contains(e)) continue; while (e.parentNode) e = e.parentNode; } catch (x) { continue; } if (e.__seen) continue; e.__seen = 1; k = (e.nodeName || "?").toLowerCase() + (e.className && e.className.baseVal === undefined ? "." + String(e.className).replace(/ +/g, ".") : "") + " (" + (e.querySelectorAll ? e.querySelectorAll("*").length : 0) + " in it)"; tops[k] = (tops[k] || 0) + 1; } for (i = 0; i < this.length; i++) { try { delete this[i].__seen; } catch (x) {} } var out = []; for (k in tops) out.push(tops[k] + " x " + k); return out.sort().join("; "); }' });
          const why = said.result && said.result.exceptionDetails;
          console.log('    kept off the page: ' + (why ? 'not found out: ' + String((why.exception || {}).description || why.text).split('\n')[0] : said.result && said.result.result && said.result.result.value || 'nothing'));
          // (the list itself must not hold them: it would be the next weighing's finding)
          await send('Runtime.releaseObject', { objectId: all.result.objects.objectId });
          await send('Runtime.releaseObject', { objectId: proto.result.result.objectId });
        }
        continue;
      }
      if (s.hidden) { if (errors.length) { bad++; console.log(s.name + '\n  ' + errors.splice(0).join('\n  ')); } continue; }
      const shot = await send('Page.captureScreenshot', { format: 'png' }), f = path.join(OUT, s.name.replace(/[^\w-]+/g, '-'));
      fs.writeFileSync(f + '.png', Buffer.from(shot.result.data, 'base64'));
      let off = [];
      if (!opt.plain) {
        fs.writeFileSync(f + '.json', await js('(function () {' + collect + '})()'));
        const res = await new Promise((r) => execFile(process.execPath, [path.join(__dirname, 'pixel-audit.js'), f + '.png', f + '.json'].concat(opt.all ? '--all' : []), { encoding: 'utf8', timeout: 30000 }, (e, o) => r(String(o || ''))));
        off = res.split('\n').filter((l) => opt.all ? /^(OFF|ok )/.test(l) : /^OFF/.test(l) && misses(l)).concat((await js('__sw.layout()')) || []);
        fs.unlinkSync(f + '.json');
      }
      off = off.concat(errors.splice(0)); if (off.length) bad++;
      console.log((off.length ? '✗ ' : '✓ ') + s.name + (v !== undefined && v !== null && v !== 1 && v !== true ? ': ' + JSON.stringify(v).slice(0, +opt.long || 300) : '') + off.map((l) => '\n    ' + l).join(''));
    }
    ws.close();
  } finally { edge.kill(); sim.kill(); await sleep(600); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }); } catch (e) { console.log('(left behind: ' + dir + ')'); } }
  console.log((bad ? bad + ' of ' : '') + scenes.length + ' scenes' + (bad ? ' with something off' : ', nothing off') + '; pictures in ' + OUT);
  process.exit(bad ? 1 : 0);
})();

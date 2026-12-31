// Runs Self-test suites in the simulator with headless Edge (1072x1448,
// the size the Kindle's page has: SIM_SMALL=1 for the 536x724 of the preview), so a run's timing doesn't depend on a window being on screen: the
// app's browser pane, hidden, throttles its timers and long runs time out.
//   node tools/sim-selftest.js "Home,Bottom bar,Settings" [timeoutMin]
// SIM_AUDIT=DIR: every screen the tests pass through is measured too (the
// pixel audit on a picture of it, when nothing moved while it was taken).
// Prints each control found off centre once, with its picture in DIR, and what
// tools/page-sweep.js finds by looking at a page's layout (words cut, two lines
// too close, a last word alone, hard to see).
// SIM_KEEP=1 with it: a picture of every different screen stays in DIR (named by
// its page), for tools/contact-sheet.js: alarms, PINs, errors, questions, all
// that a sweep can't tap its way to.
// SIM_SLOW=6: the browser runs that many times slower and every answer of the
// kernel comes later, as on the Kindle: finds what only works because a PC is
// fast. Works with tools/sim-parallel.js too.
// The simulator must be running on :8017 (it writes to data/, config/ and
// apps/: back them up first). Prints the result, one line per failure.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
if (!process.env.SIM_PORT) require('./temp-clean.js')(); // (run alone: what an earlier run left in the temporary folder goes first; sim-parallel.js has done it for its workers)
const path = require('path');
const K = require('./kindle-font.js'), SMALL = !!process.env.SIM_SMALL, WIDTH = SMALL ? 536 : K.WIDTH, FULL = !SMALL && !process.env.SIM_FRAME, HEIGHT = SMALL ? 724 : K.HEIGHT + (FULL ? 200 : 0);
// (the self-test's own strip takes 110 px at the top, 180 in the largest look: with it KindleOS stood in
// 1072x1338, its letters 7 % smaller, and "Miles an hour" had room there which
// it hasn't on the Kindle's own page: 25 Dec 2026. SIM_FRAME=1: as on the
// Kindle while it tests itself)

const ONLY = (process.argv[2] || '').split(',').map((s) => s.trim()).filter(Boolean);
// (the list is split at its commas: a pattern with one in it arrived in halves, no run ever began and this waited out its 20 minutes, 29 Dec 2026)
for (const o of ONLY) if (o[0] === '~') { try { new RegExp(o.slice(1)); } catch (e) { console.log('no pattern: ' + o + ' (' + e.message + '). A comma ends a pattern: write . for it'); process.exit(2); } }
const LIMIT = (+process.argv[3] || 30) * 60000;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SIM = 'http://localhost:' + (process.env.SIM_PORT || 8017); // tools/sim-parallel.js gives each run its own
const PORT = +(process.env.SIM_DEBUG_PORT || 9334);
const PROFILE = path.join(require('os').tmpdir(), 'kindleos-selftest-profile' + (process.env.SIM_PORT || ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (p) => { const r = await fetch(SIM + p); return r.json(); };

// the same collector as on the Kindle, run in the tests' own frame
// (its address isn't the page's own, so the browser's debugger runs it there)
function auditor(send, frames, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const code = '(function () {' + fs.readFileSync(path.join(__dirname, 'pixel-audit-collect.js'), 'utf8') + '})()';
  const wrap = `(function () { if (!window.KOS || !KOS.ui || !KOS.ui.inkOf || !KOS.shell) return ''; var j = JSON.parse(${code}), t = document.querySelectorAll('.bar-t'); j.at = (KOS.shell.current || 'home') + ' › ' + (t.length ? t[t.length - 1].textContent : ''); return JSON.stringify(j); })()`;
  const sw = fs.readFileSync(path.join(__dirname, 'page-sweep.js'), 'utf8'), HELP = new Function('return ' + sw.slice(sw.indexOf('const HELP = `') + 13, sw.indexOf('return true; })()`.replace(') + 18))().replace('@reach@', () => fs.readFileSync(path.join(__dirname, '../ui/js/selftest/00-reach.js'), 'utf8'));
  // one picture for each screen that is different in kind: its title, what lies over it, its toast, the keyboard, what it is made of
  const KIND = `(function () { if (!window.__sw) ${HELP}; if (!window.KOS || !KOS.shell) return null;
    var t = document.getElementById('toast'), o = document.querySelector('#overlay'), made = {}, all = document.querySelectorAll('#view *, #overlay *'), i, r, c;
    for (i = 0; i < all.length; i++) { c = all[i].className; if (typeof c !== 'string' || !c || made[c]) continue; r = all[i].getBoundingClientRect(); if (r.width > 2 && r.height > 2 && r.top < innerHeight && r.bottom > 0) made[c] = 1; }
    var toast = t && t.style.display !== 'none' && t.offsetHeight ? t.textContent : '';
    return { at: (KOS.shell.current || 'home') + ' › ' + __sw.title() + (toast ? ' [' + toast.slice(0, 60) + ']' : '') + (/kb-on/.test(document.body.className) ? ' (keyboard)' : ''), made: Object.keys(made).sort().join(','), over: o ? o.children.length : 0, layout: __sw.layout() }; })()`;
  const kinds = {}, many = {}, names = {}, lay = {};
  const seen = new Set(), off = {}, tag = (process.env.SIM_PORT || '') + '-';
  let on = true, n = 0, busy = 0;
  // what the tests' frame shows now, moved to where the frame is on the page
  const look = async () => {
    const o = await send('Runtime.evaluate', { returnByValue: true, expression: "(function () { var f = document.querySelector('iframe'); if (!f) return null; var r = f.getBoundingClientRect(); return { x: r.left, y: r.top, w: innerWidth, h: innerHeight }; })()" });
    const at = o.result && o.result.result && o.result.result.value, sid = [...frames].pop();
    if (!at || !sid) return null;
    const r = await send('Runtime.evaluate', { returnByValue: true, expression: wrap }, sid);
    const v = r.result && r.result.result && r.result.result.value;
    if (!v) return null;
    const j = JSON.parse(v);
    for (const i of j.items) { i.x += at.x; i.y += at.y; if (i.ic) { i.ic.x += at.x; i.ic.y += at.y; } }
    j.w = at.w; j.h = at.h;
    return JSON.stringify(j);
  };
  const loop = (async () => {
    while (on) {
      await sleep(250);
      if (busy > 1) continue;
      const a = await look();
      if (!a || seen.has(a)) continue;
      // (twice the same picture: what the page says may be ahead of what is drawn)
      const once = await send('Page.captureScreenshot', { format: 'png' }), shot = await send('Page.captureScreenshot', { format: 'png' }), b = await look();
      if (a !== b || !shot.result || !once.result || once.result.data !== shot.result.data) continue;
      seen.add(a); n++; busy++;
      const f = path.join(dir, tag + String(n).padStart(4, '0')), at = JSON.parse(a).at;
      const kr = await send('Runtime.evaluate', { returnByValue: true, expression: KIND }, [...frames].pop()), kind = kr.result && kr.result.result && kr.result.result.value;
      let keep = false;
      if (kind) {
        for (const l of kind.layout || []) { const c = lay[l] = lay[l] || { n: 0, at: kind.at, pic: path.basename(f) + '.png' }; if (++c.n === 2) keep = true; } // (seen twice: not a page half put up)
        const plain = kind.at.replace(/\d+/g, '0'), key = plain + '|' + kind.made + '|' + kind.over;
        if (process.env.SIM_KEEP && !kinds[key] && (many[plain] = (many[plain] || 0) + 1) <= 4) { kinds[key] = 1; keep = true; }
        if (keep) names[path.basename(f) + '.png'] = kind.at;
      }
      fs.writeFileSync(f + '.png', Buffer.from(shot.result.data, 'base64')); fs.writeFileSync(f + '.json', a);
      execFile(process.execPath, [path.join(__dirname, 'pixel-audit.js'), f + '.png', f + '.json'], { encoding: 'utf8', timeout: 30000 }, (e, o) => {
        let fresh = false;
        for (const l of String(o || '').split('\n').filter((x) => /^OFF/.test(x) && K.misses(x)).map((x) => x.replace(/ at \d+,\d+ /, ' '))) { if (!off[l]) { off[l] = at + ' | ' + path.basename(f) + '.png'; fresh = true; } }
        if (!fresh) try { fs.unlinkSync(f + '.json'); if (!keep) fs.unlinkSync(f + '.png'); } catch (x) {}
        busy--;
      });
    }
  })();
  return async () => { on = false; await loop; for (let i = 0; i < 40 && busy; i++) await sleep(250); console.log(`measured ${n} screens, ${Object.keys(off).length} controls off`); for (const l of Object.keys(off)) console.log('  ' + off[l] + ' | ' + l);
    for (const l of Object.keys(lay)) if (lay[l].n > 1) console.log('  ' + lay[l].at + ' | ' + lay[l].pic + ' | ' + l);
    if (process.env.SIM_KEEP) { const apps = {}; for (const f of Object.keys(names)) { const k = names[f].split(' › ')[0]; (apps[k] = apps[k] || []).push({ where: names[f], files: [f] }); } fs.writeFileSync(path.join(dir, 'list-' + tag + '.json'), JSON.stringify({ apps })); }
  };
}

// SIM_FUNCS=FILE.json: which functions of the shell, the apps and the Store
// apps ran, and how often (tools/function-cover.js puts the runs together).
// The browser counts afresh each time it is asked: added up here, so a page
// that reloads in the middle loses nothing.
function counter(send) {
  const seen = {};
  const start = (sid) => Promise.all([send('Profiler.enable', {}, sid), send('Profiler.startPreciseCoverage', { callCount: true, detailed: false }, sid)]);
  const take = async (sids) => {
    for (const sid of sids) {
      const r = await send('Profiler.takePreciseCoverage', {}, sid);
      for (const f of (r.result && r.result.result) || []) {
        const m = /^https?:\/\/[^/]+\/(.+\.js)(\?|$)/.exec(f.url);
        if (!m) continue;
        const o = seen[m[1]] = seen[m[1]] || {};
        for (const fn of f.functions) { const g = fn.ranges[0], k = g.startOffset + '-' + g.endOffset; o[k] = (o[k] || 0) + g.count; }
      }
    }
  };
  // kept with the text of each file as it was, once: the report goes by a
  // function's own words, so runs from before and after an edit add up
  const save = async (file) => {
    const dir = path.join(path.dirname(file), 'src'); fs.mkdirSync(dir, { recursive: true });
    const out = {};
    for (const u of Object.keys(seen)) {
      if (/selftest|kindle-font|^token/.test(u)) continue;
      const text = await fetch(SIM + '/' + u).then((r) => (r.ok ? r.text() : ''), () => '');
      if (!text) { console.log('(no source for ' + u + ')'); continue; }
      const h = require('crypto').createHash('sha1').update(text).digest('hex').slice(0, 16);
      if (!fs.existsSync(path.join(dir, h))) fs.writeFileSync(path.join(dir, h), text);
      out[u] = { src: h, ran: seen[u] };
    }
    fs.writeFileSync(file, JSON.stringify(out));
  };
  return { start, take, save };
}

async function main() {
  // a run left half done (by another page) would be resumed: start clean
  await fetch(SIM + '/api/selftest/stop', { method: 'POST' }).catch(() => {});
  await fetch(SIM + '/api/kv/selftest/progress', { method: 'DELETE' }).catch(() => {});
  const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs = null;
    for (let i = 0; i < 50 && !tabs; i++) {
      try { tabs = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); } catch (e) { await sleep(200); }
    }
    const page = tabs.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0;
    const waiting = new Map(), frames = new Set();
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(m.data);
      if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
      // the tests' frame runs in a process of its own: a session of its own
      if (d.method === 'Target.attachedToTarget') {
        const sid = d.params.sessionId;
        if (d.params.targetInfo.type === 'iframe') frames.add(sid);
        // all sent at once, in this order: a target that waits for the
        // debugger need not answer the first before it hears the last
        if (count) { count.start(sid); send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sid); send('Runtime.runIfWaitingForDebugger', {}, sid); }
      }
      if (d.method === 'Target.detachedFromTarget') frames.delete(d.params.sessionId);
    });
    const send = (method, params, sessionId) => new Promise((r) => { const n = ++id; waiting.set(n, r); setTimeout(() => { if (waiting.delete(n)) r({}); }, 30000).unref(); ws.send(JSON.stringify({ id: n, method, params: params || {}, sessionId })); });
    const count = process.env.SIM_FUNCS ? counter(send) : null;
    if (count) { await count.start(); await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }); }
    const js = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      return r.result && r.result.result && r.result.result.value;
    };
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: +(process.env.SIM_DSF || 1) /* 1: the Kindle's canvas ratio (1.797 / 1.8); SIM_DSF=2 for a HiDPI desktop */, mobile: false });
    await send('Page.enable');
    const slow = +(process.env.SIM_SLOW || 0);
    if (slow > 1) {
      await send('Emulation.setCPUThrottlingRate', { rate: slow });
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', { offline: false, latency: 12 * slow, downloadThroughput: -1, uploadThroughput: -1 });
    }
    if (process.env.SIM_AUDIT) await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    await send('Page.navigate', { url: SIM + '/' });
    // until the shell is up (several browsers starting at once can take longer than a fixed wait)
    for (let i = 0; i < 120 && !(await js("document.readyState === 'complete' && !!window.KOS && !!KOS.shell && !!KOS.settings && !!document.querySelector('#silk .sk-btn')")); i++) await sleep(250);
    await sleep(2500);
    const t0 = Date.now();
    if (count) await js('window.KOS_COUNTED = true');
    // SIM_TOUR=DIR: a run somebody watches, as the lab does on the Kindle (the suite "On show",
    // ui/js/selftest/98-onshow.js): every screen it holds gets its picture in DIR, then goes on.
    const TOUR = process.env.SIM_TOUR || '';
    if (TOUR) { fs.mkdirSync(TOUR, { recursive: true }); await js('window.KOS_TOUR = true'); }
    // the tests' frame gets the Kindle's own size, whatever the strip above it takes
    if (FULL) await js(`new MutationObserver(function () { var f = document.querySelector('.stt-frame'); if (f && f.style.height !== '${K.HEIGHT}px') f.style.height = '${K.HEIGHT}px'; }).observe(document.body, { childList: true, subtree: true }); 1`);
    console.log('booted:', await js(`innerWidth + 'x' + innerHeight`), 'suites:', ONLY.join(', ') || 'all');
    await js(`KOS.shell.launch('selftest', ${JSON.stringify(ONLY.length ? { only: ONLY } : { run: true })})`);
    // begun? else ask once more
    for (let i = 0, on = null; i < 20 && !on; i++) {
      await sleep(1000);
      try { on = await get('/api/kv/selftest/progress'); on = on && (on.value || on); } catch (e) {}
      if (!on && i === 12) { console.log('(the run had not begun: asked again)'); await js(`KOS.shell.launch('selftest', ${JSON.stringify(ONLY.length ? { only: ONLY } : { run: true })})`); }
    }
    // (a sandbox may take a minute on a busy computer; three, and it is not coming)
    for (let i = 0, on = null; !on; i++) {
      try { on = await get('/api/kv/selftest/progress'); on = on && (on.value || on); if (on && !on.started) on = null; } catch (e) {}
      try { const e = await get('/api/kv/selftest/' + (ONLY.length ? 'lastPartial' : 'last')); if ((e.value || e).at > t0 - 1000) on = e; } catch (e) {}
      if (!on && Date.now() - t0 > 180000) { console.log('the run did not begin in three minutes'); process.exitCode = 2; return; }
      if (!on) await sleep(1000);
    }
    // (asked twice and both arrived: "The self-test didn't start" lay over every
    // picture of a whole run, 2026-12-24)
    for (let i = 0; i < 4; i++) {
      if (await js(`(function () { var d = [].filter.call(document.querySelectorAll('#overlay > *'), function (x) { return /self-test didn/.test(x.textContent); })[0], b = d && d.querySelector('.btn'); if (b) b.click(); return !!b; })()`)) break;
      await sleep(400);
    }
    const done = process.env.SIM_AUDIT ? auditor(send, frames, process.env.SIM_AUDIT) : null;
    let v = null, last = '';
    let shown = 0;
    while (Date.now() - t0 < LIMIT) {
      await sleep(TOUR ? 700 : count ? 2000 : 5000);
      if (TOUR) {
        const held = await js("window.KOS_SHOW ? window.KOS_SHOW.name : ''");
        if (held) {
          const shot = await send('Page.captureScreenshot', { format: 'png' });
          const file = String(++shown).padStart(2, '0') + '-' + held.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
          if (shot.result && shot.result.data) fs.writeFileSync(path.join(TOUR, file), Buffer.from(shot.result.data, 'base64'));
          console.log('  held: ' + held);
          await js('window.KOS_SHOW && window.KOS_SHOW.go()');
          continue;
        }
      }
      if (count) await count.take([undefined, ...frames]);
      try { v = await get('/api/kv/selftest/' + (ONLY.length ? 'lastPartial' : 'last')); v = v.value || v; /* a whole run is kept as last */ } catch (e) { v = null; }
      if (v && v.at > t0 - 1000) break;
      let p = null; try { p = await get('/api/kv/selftest/progress'); p = p.value || p; } catch (e) {}
      const cur = p && p.current ? p.current.suite + ' › ' + p.current.name : '';
      if (cur && cur !== last && process.env.VERBOSE) console.log('  ', cur);
      last = cur;
      v = null;
    }
    if (done) await done();
    if (count) { await count.take([undefined, ...frames]); await count.save(process.env.SIM_FUNCS); }
    if (!v) {
      console.log('timed out after', Math.round((Date.now() - t0) / 60000), 'min' + (last ? ', in: ' + last : ''));
      // (what was done by then: a run that hangs said nothing at all, 30 Dec 2026)
      let p = null; try { p = await get('/api/kv/selftest/progress'); p = p.value || p; } catch (e) {}
      const l = p && (p.results || p.tests || p.done) || [];
      // SIM_PEEK=FILE.png: how the screen stood then
      const pic = process.env.SIM_PEEK && await send('Page.captureScreenshot', { format: 'png' });
      if (pic && pic.result && pic.result.data) fs.writeFileSync(process.env.SIM_PEEK.replace(/\.png$/, (process.env.SIM_PORT || '') + '.png'), Buffer.from(pic.result.data, 'base64'));
      for (const x of Array.isArray(l) ? l : []) console.log(`  ${x.state} | ${x.name} | ${String(x.detail || '').slice(0, 300)}`);
      process.exitCode = 2; return;
    }
    const bad = v.tests.filter((x) => x.state !== 'pass');
    console.log(`${v.tests.length} tests, ${v.tests.length - bad.length} passed, ${Math.round(v.ms / 1000)} s`);
    for (const x of bad) console.log(`${x.suite} | ${x.name} | ${x.state} | ${x.at ? new Date(x.at).toTimeString().slice(0, 8) + " " : ""}${String(x.detail).slice(0, x.suite === 'Coverage' ? 9000 : 300)}`);
    // SIM_COVER=library,files: of some suites run alone, what they showed in
    // these apps and never used (Coverage itself needs a whole run)
    if (process.env.SIM_COVER && v.raw && v.raw.controls) {
      const apps = process.env.SIM_COVER.split(',');
      for (const m of v.raw.controls.missing) if (apps.includes('all') || apps.includes(m.split(' › ')[0])) console.log('not used: ' + m);
    }
    process.exitCode = bad.some((x) => x.state === 'fail') ? 1 : 0;
    ws.close();
  } finally {
    edge.kill();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

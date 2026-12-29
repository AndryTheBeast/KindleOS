// The pictures on the Store apps' pages (store/shots/<app id>/1.png…), taken in
// the simulator: a page of the Kindle's size with a font placed as the
// Kindle's, in a throwaway folder of its own, so the project's data is never
// touched. Every app is put into a state worth a picture (a game half played,
// words looked up), always the same one: the dice are fixed. What it shows
// (words, news) is made up here. The lines under the pictures are in
// store/registry.json.
//   node tools/store-shots.js [2048 chess …] [--out=DIR]
// With --measure nothing of the Store's is touched: the same screens and a few
// more are taken in one look (--scale=1.4 --big --serif --theme=ink|contrast)
// into --out, and every control in the app's frame is measured on its ink, as
// tools/page-sweep.js does for the rest of the OS (list.json is for
// tools/sweep-table.js).
//   node tools/store-shots.js --measure --out=DIR [--serif …] [2048 chess …]
'use strict';
const { spawn, spawnSync, execFile } = require('child_process'), { WIDTH, HEIGHT, dress, misses } = require('./kindle-font.js'), { readPng, gray16 } = require('./png.js');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
require('./fresh-kernel.js')(); // (not with a kernel older than its sources)
const ROOT = path.join(__dirname, '..'), args = process.argv.slice(2);
const OUT = path.resolve((args.find((a) => a.startsWith('--out=')) || '--out=' + path.join(ROOT, 'store', 'shots')).slice(6)), only = args.filter((a) => !a.startsWith('--'));
const MEASURE = args.includes('--measure'), arg = (n) => { const a = args.find((x) => x === '--' + n || x.startsWith('--' + n + '=')); return a && (a.split('=')[1] || true); };
const LOOK = Object.assign({ setupDone: true }, arg('scale') ? { textScale: +arg('scale') } : {}, arg('big') ? { bigTargets: true } : {}, arg('serif') ? { font: 'serif' } : {}, arg('theme') ? { theme: arg('theme') } : {});
if (MEASURE && !arg('out')) { console.error('--measure needs --out=DIR'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = require('./free-port.js');

// ---- in the page: K.* (ID is the app on show)
function inPage() {
  const K = window.K = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const kv = (m, k, v) => new Promise((r) => KOS.api(m, '/api/kv/' + K.id + '/' + k, v, (e, d) => r(e ? null : d)));
  K.wait = wait;
  K.get = (k) => kv('GET', k, null); K.put = (k, v) => kv(v === null ? 'DELETE' : 'PUT', k, v);
  K.win = () => document.querySelector('#view .app-frame').contentWindow;
  K.doc = () => K.win().document;
  // the app from its saved state; before: run in its page as soon as it is there
  K.open = async (id, seeds, before) => {
    K.id = id; KOS.shell.home(); await wait(300);
    for (const k in seeds || {}) await K.put(k, seeds[k]);
    KOS.shell.launch(id);
    for (let i = 0; i < 100; i++) { await wait(50); const f = document.querySelector('#view .app-frame'); if (f && f.contentWindow.KOS && f.contentDocument.readyState === 'complete') break; }
    if (before) before(K.win());
    await wait(900);
  };
  K.tap = async (sel, n) => { const e = K.doc().querySelectorAll(sel)[n || 0]; if (!e) throw new Error('no ' + sel); e.click(); await wait(350); };
  // a Companion of twelve days (a young one), and none again: the games that know it show it
  const post = (p, b) => new Promise((r) => KOS.api('POST', p, b, (e, d) => r(e ? null : d)));
  K.nopet = async () => { await post('/api/pet/do', { what: 'goodbye', sure: true }); };
  K.pet = async (days) => {
    await K.nopet();
    await post('/api/pet/clock', { reset: true, at: '12:00', feasts: false, tips: false });
    await post('/api/pet/do', { what: 'choose', kind: 'fox', name: 'Pip' });
    for (let i = 0; i < 6; i++) await post('/api/pet/do', { what: 'stroke' });
    await post('/api/pet/clock', { add: 12000 + (days === undefined ? 12 : days) * 86400000 });
    await new Promise((r) => KOS.get('/api/pet?w=984&h=804', () => r()));
  };
  K.fetch = (answers) => (w) => { w.KOS.fetch = (url, cb) => setTimeout(() => cb(null, answers(url)), 30); };
  // a hand of Solitaire played for a while: up to n sensible moves
  K.play = (G, n) => {
    const p = G.p, red = (c) => c.s === 1 || c.s === 2, tabs = [0, 1, 2, 3, 4, 5, 6].map((i) => 't' + i), last = (a) => a[a.length - 1];
    const turn = (a) => { if (last(a) && !last(a).u) last(a).u = true; };
    const up = (from) => { const c = last(p[from]); if (!c || !c.u) return false; for (let f = 0; f < 4; f++) { const t = last(p['f' + f]); if (t ? t.s === c.s && t.r === c.r - 1 : c.r === 1) { p['f' + f].push(p[from].pop()); turn(p[from]); return true; } } return false; };
    const fits = (c, to) => { const t = last(p[to]); return t ? t.u && red(t) !== red(c) && t.r === c.r + 1 : c.r === 13; };
    const one = () => {
      for (const t of tabs) { const c = last(p[t]); if (c && c.u && c.r < 3 && up(t)) return true; }
      if (last(p.waste) && last(p.waste).r < 3 && up('waste')) return true;
      for (const a of tabs) { const x = p[a].findIndex((c) => c.u); if (x < 1) continue; for (const b of tabs) if (a !== b && fits(p[a][x], b)) { p[b].push(...p[a].splice(x)); turn(p[a]); return true; } }
      const w = last(p.waste); if (w) for (const b of tabs) if (fits(w, b)) { p[b].push(p.waste.pop()); return true; }
      if (!p.stock.length) return false;
      const d = p.stock.pop(); d.u = true; p.waste.push(d); return true;
    };
    for (; n && one(); n--) G.moves++;
    return G;
  };
}

const words = {
  meander: [['verb', [['To follow a winding way, turning often, as a slow river does.', 'The path meanders through the orchard.'], ['To move or talk with no hurry and no fixed goal.', 'We meandered from shop to shop until it rained.']], ['wander', 'ramble', 'wind'], ['hurry']],
    ['noun', [['One of the bends of a winding river.', 'The village sits inside a wide meander.'], ['A walk taken for its own sake.', '']], ['bend', 'loop'], []]],
};
const answer = (w) => ({ status: 200, body: JSON.stringify([{ word: w, phonetics: [{ text: '/miˈændə/' }, { text: '/miˈændɚ/' }], origin: 'From the name of a river in Asia Minor known since ancient times for its many bends.',
  meanings: words[w].map((m) => ({ partOfSpeech: m[0], definitions: m[1].map((d) => ({ definition: d[0], example: d[1] })), synonyms: m[2], antonyms: m[3] })) }]) });
const news = [['A town turns its street lights down, and its stars up', 'For one week each autumn the lamps in the old quarter go dark at ten. What began as a way to save power has become the busiest week of the year: people come from three valleys away to lie on the football pitch and look up.|The idea came from a teacher whose class could name forty phones and four stars. “We borrowed a telescope and asked the council for one night,” she says. The council gave them seven.|This year the bakery stays open late, with red paper over its windows, and the bus runs without its inside lights. The volunteers hand out blankets, maps of the sky and one rule: no torches after ten.|By the second night most people have found the Swan without help. By the fourth they argue about it.'],
  ['Why the best tomatoes grow on the plant you forgot', 'A gardener’s case for less water, less feeding and more patience.'], ['The library that lends out its reading chairs', 'You can take one home for a month. Most come back with a cushion.'],
  ['A bridge made only of wood turns 200', 'Every plank has been replaced at least twice. Is it still the same bridge?'], ['How to sharpen a kitchen knife in ten calm minutes', 'One stone, a little water, and the trick with the paper.'],
  ['The slow return of the night train', 'Six new lines this winter, and nearly every bed is taken.'], ['What bees do when it rains', 'They stay in, tidy up, and seem to get short with each other.'],
  ['A map of every bench in the city', 'One man walked for two years so that you can sit down.'], ['Bread with four ingredients, one of them time', 'Mix it tonight, bake it tomorrow.'], ['The last typewriter repairer retires', 'He leaves behind 300 machines and one apprentice.']];
const feed = { status: 200, body: '<?xml version="1.0"?><rss version="2.0"><channel><title>The Slow Page</title>' + news.map((n, i) => '<item><title>' + n[0] + '</title><guid>s' + i + '</guid><pubDate>' + new Date(new Date().setHours(10, 30, 5) - (i * 7 + 2) * 3600e3).toUTCString() + '</pubDate><description><![CDATA[' + n[1].split('|').map((x) => '<p>' + x + '</p>').join('') + ']]></description></item>').join('') + '</channel></rss>' };

// ---- each app's pictures: a function run in the page for each
const A = {
  2048: [
    `K.open(ID, { best: 16412, game: { grid: [1024, 256, 64, 8, 512, 128, 32, 4, 16, 64, 8, 2, 2, 4, 0, 0], score: 14280, moves: 812, won: false, fresh: 13 } })`,
    `(async () => { await K.open(ID, { best: 20160, game: { grid: [1024, 1024, 16, 4, 128, 64, 8, 2, 32, 8, 4, 0, 2, 0, 0, 0], score: 18112, moves: 951, won: false, fresh: -1 } }); await K.tap('#tools td[data-t=left]'); await K.wait(900); })()`,
    `K.tap('#p-close')`,
  ],
  chess: [
    `(async () => { await K.open(ID, { side: 'w', game: { moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 a7a6 a2a4 e8g8'.split(' '), level: 3, you: 'w', shown: -1 } }); await K.wait(600); await K.tap('#board td[data-v="45"]'); })()`,
    `(async () => { await K.tap('#board td[data-v="45"]'); await K.tap('#tools td[data-t=list]'); })()`,
    `K.open(ID, { game: null })`,
  ],
  minesweeper: [
    `(async () => { await K.open(ID, { game: null, best: { easy: 74, medium12: 213 } }); await K.tap('#p-levels [data-l=medium]'); await K.tap('#board td[data-i="54"]'); await K.wait(1600);
      const S = await K.get('game'), W = S.w, H = S.h, nb = (i) => { const o = []; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const c = i % W + x, r = (i / W | 0) + y; if ((x || y) && c >= 0 && c < W && r >= 0 && r < H) o.push(r * W + c); } return o; };
      for (let i = 0; i < W * H && S.open.filter(Boolean).length < W * H * 0.62; i++) { const k = i * 37 % (W * H); if (!S.mines[k] && !S.open[k] && nb(k).some((n) => S.open[n])) { const q = [k]; while (q.length) { const c = q.pop(); if (S.open[c]) continue; S.open[c] = 1; if (!nb(c).some((n) => S.mines[n])) q.push(...nb(c)); } } }
      let left = 9; for (let i = 0; i < W * H; i++) if (S.mines[i] && left && nb(i).filter((n) => S.open[n]).length > 2) { S.flag[i] = 1; left--; }
      S.elapsed = 127; await K.open(ID, { game: S }); })()`,
    `(async () => { const S = await K.get('game'); await K.tap('#board td[data-i="' + S.mines.findIndex((m, i) => m && !S.flag[i]) + '"]'); await K.wait(500); })()`,
    `K.open(ID, { game: null })`,
  ],
  nonograms: [
    `(async () => { await K.open(ID, { game: null, best: { small: 41, medium: 236 } }); await K.tap('#p-levels [data-l=medium]'); await K.wait(3000); const S = await K.get('game');
      for (let i = 0; i < S.n * S.n; i++) if (i % S.n < S.n * 0.62 || i < S.n * 4) S.cells[i] = S.sol[i] ? 1 : 2; S.elapsed = 94; await K.open(ID, { game: S }); })()`,
    `(async () => { const S = await K.get('game'); for (let i = 0; i < S.n * S.n; i++) S.cells[i] = S.sol[i] ? 1 : 0; const k = S.cells.lastIndexOf(1); S.cells[k] = 0; S.elapsed = 171; await K.open(ID, { game: S });
      const td = K.doc().querySelector('#board td[data-i="' + k + '"]'), r = td.getBoundingClientRect(); for (const t of ['mousedown', 'mouseup']) td.dispatchEvent(new (K.win().MouseEvent)(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); await K.wait(900); })()`,
    `K.open(ID, { game: null })`,
  ],
  rss: [
    `(async () => { const f = [['The Slow Page', 'https://example.com/slow/feed.xml'], ['Garden Letters', 'https://example.org/garden.xml'], ['Science at Breakfast', 'https://example.net/science/atom.xml'], ['Trains, Mostly', 'https://example.com/trains.xml']].map((x) => ({ title: x[0], url: x[1] }));
      await K.open(ID, { feeds: f }, K.fetch(() => FEED)); await K.tap('#feedlist .ft'); await K.wait(500); await K.tap('#list .arow', 2); await K.tap('#a-back'); })()`,
    `(async () => { await K.tap('#list .arow', 0); await K.wait(300); })()`,
    `K.open(ID)`,
  ],
  solitaire: [
    `(async () => { await K.open(ID, { game: null, prefs: { draw: 1 } }); await K.wait(1500); const G = K.play(await K.get('game'), 58); await K.open(ID, { game: G }); })()`,
    `K.tap('#tools td[data-a=new]')`,
  ],
  sudoku: [
    `(async () => { await K.open(ID, { game: null, best: { easy: 312, medium: 655 } }); await K.tap('#p-levels [data-l=medium]'); await K.wait(2500); const S = await K.get('game');
      for (let i = 0; i < 81; i++) if (!S.vals[i]) { if (i % 9 < 4 || i < 18) S.vals[i] = S.sol[i]; } S.elapsed = 372; await K.open(ID, { game: S });
      const k = S.vals.findIndex((v, i) => !v && i > 36); await K.tap('#board td[data-i="' + k + '"]'); })()`,
    `(async () => { const S = await K.get('game'), can = (i, n) => { for (let j = 0; j < 81; j++) if (S.vals[j] === n && (j % 9 === i % 9 || (j / 9 | 0) === (i / 9 | 0) || ((j % 9 / 3 | 0) === (i % 9 / 3 | 0) && (j / 27 | 0) === (i / 27 | 0)))) return false; return true; };
      for (let i = 0; i < 81; i++) if (!S.vals[i]) for (let n = 1; n < 10; n++) if (can(i, n)) S.notes[i] |= 1 << n;
      S.elapsed = 491; await K.open(ID, { game: S }); await K.tap('#board td[data-i="' + S.vals.findIndex((v, i) => !v && i > 36) + '"]'); await K.tap('#tools td[data-t=pencil]'); })()`,
    `K.open(ID, { game: null })`,
  ],
  wordsearch: [
    `(async () => { await K.open(ID, { game: null, prefs: { theme: 'Space' }, best: { easy: 48, medium: 190 } }); await K.tap('#p-levels [data-l=medium]'); await K.wait(900); const S = await K.get('game'); S.words.forEach((w, i) => { if (i % 2 === 0) w.f = 1; }); S.elapsed = 83; await K.open(ID, { game: S }); })()`,
    `K.open(ID, { game: null })`,
  ],
};

// more screens to measure: what a tap on each app's own buttons opens
const MORE = {
  2048: ["K.tap('#tools td[data-t=new]')"], chess: ["K.tap('#p-levels [data-l=\"1\"]')", "K.tap('#tools td[data-t=new]')"], minesweeper: ["K.tap('#p-levels [data-l=hard]')", "K.tap('#tools td[data-t=flag]')", "K.tap('#tools td[data-t=new]')"],
  nonograms: ["(async () => { await K.tap('#p-levels [data-l=large]'); await K.wait(4000); })()", "K.tap('#tools td[data-t=cross]')", "K.tap('#tools td[data-t=new]')"], solitaire: ["K.tap('#p-close')", "K.open(ID, { game: null, prefs: { draw: 3 } })"],
  sudoku: ["(async () => { await K.tap('#p-levels [data-l=hard]'); await K.wait(4000); })()", "K.tap('#tools td[data-t=new]')"], wordsearch: ["(async () => { await K.tap('#p-levels [data-l=hard]'); await K.wait(1200); })()", "K.tap('#tools td[data-t=new]')"],
};
// and the three that know the Companion, with one: its key in 2048 and what it would do, the
// opponents with it first and a game against it with its whisper, Sudoku's pointing. The last
// step of each takes it away again, so the next app is measured as before.
const PET = {
  2048: [`(async () => { await K.pet(); await K.open(ID, { best: 16412, game: { grid: [1024, 256, 64, 8, 512, 128, 32, 4, 16, 64, 8, 2, 2, 4, 0, 0], score: 14280, moves: 812, won: false, fresh: 13 } }); await K.wait(600); })()`,
    `(async () => { await K.tap('#tools td[data-t=hint]'); await K.wait(600); })()`, `(async () => { await K.nopet(); await K.open(ID, { game: null }); })()`],
  chess: [`(async () => { await K.pet(); await K.open(ID, { game: null }); await K.wait(600); })()`, `(async () => { await K.tap('#p-levels [data-l=pet]'); await K.wait(1500); })()`,
    `(async () => { await K.tap('#tools td[data-t=hint]'); await K.wait(2500); })()`, `(async () => { await K.nopet(); await K.open(ID, { game: null }); })()`],
  sudoku: [`(async () => { await K.pet(); await K.open(ID, { game: null }); await K.tap('#p-levels [data-l=easy]'); await K.wait(2500); const S = await K.get('game');
      for (let i = 0; i < 81; i++) if (!S.vals[i] && (i % 9 < 5 || i < 27)) S.vals[i] = S.sol[i]; S.elapsed = 205; await K.open(ID, { game: S }); await K.wait(600); await K.tap('#tools td[data-t=hint]'); await K.wait(600); })()`,
    `(async () => { await K.nopet(); await K.open(ID, { game: null }); })()`],
};
if (MEASURE) for (const n of Object.keys(MORE)) A[n] = A[n].concat(MORE[n]);
if (MEASURE) for (const n of Object.keys(PET)) A[n] = A[n].concat(PET[n]);
// the collector, run in the app's frame, with the kinds of control only Store
// apps have; its boxes moved to where the frame is on the screen
const COLLECT = MEASURE && fs.readFileSync(path.join(__dirname, 'pixel-audit-collect.js'), 'utf8').replace("['other button', 'button', 'xy', 'auto']", "['tool', '.tools td, .pad td, .choice td, .tb', 'xy', 'auto'], ['square', '#board td[data-i]:not(.f), #grid td', 'xy', 'auto'], ['chess square', '#board td[data-v]', 'none', 0], ['nonogram clue', '#board td.cc, #board td.rc', 'none', 0]");
// (a Nonogram's clues stand at the board's side of their boxes, the last number next to its row or column: not in the middle, by the game's own rule)
// (and what the self-test looks for after every step: nothing out of reach, no letter cut)
const REACH = MEASURE && fs.readFileSync(path.join(ROOT, 'ui/js/selftest/00-reach.js'), 'utf8');
const inFrame = () => '(function () { var f = document.querySelector("#view .app-frame"), w = f.contentWindow, r = f.getBoundingClientRect(); w.KOS.ui = { inkOf: KOS.ui.inkOf }; ' +
  'var o = JSON.parse(w.eval(' + JSON.stringify('(function () {' + COLLECT + '})()') + ')); o.items.forEach(function (i) { i.x += r.left; i.y += r.top; if (i.ic) { i.ic.x += r.left; i.ic.y += r.top; } if (i.end) i.end += r.left; }); o.w = innerWidth; o.h = innerHeight; ' +
  // words that don't fit where they stand, and anything past the frame's edges
  'o.wide = []; w.document.querySelectorAll(".tools td, .pad td, .choice td, .btn, .bar td, .tb, .cats td, .chip, h2, .w").forEach(function (e) { var b = e.getBoundingClientRect(); if (!b.width || !e.offsetParent) return; if (e.scrollWidth > e.clientWidth + 1 || b.right > w.innerWidth + 1 || b.left < -1) o.wide.push(e.textContent.replace(/\\s+/g, " ").trim().slice(0, 30)); if (/^(TD|DIV)$/.test(e.tagName) && b.bottom > w.innerHeight + 1 && !e.closest(".sheet, .plist")) o.wide.push("below the screen: " + e.textContent.trim().slice(0, 20)); }); return JSON.stringify(o); })()';

(async () => {
  const list = { look: [arg('scale') ? Math.round(arg('scale') * 100) + '%' + (arg('big') ? ' large targets' : '') : '100%', arg('serif') ? 'serif' : '', arg('theme') || ''].filter(Boolean).join(', '), at: new Date().toISOString(), apps: {}, left: {} };
  const names = Object.keys(A).filter((n) => !only.length || only.includes(n)); let bad = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-storeshots-')), port = await freePort(), dbg = await freePort();
  for (const d of ['ui', 'store']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  fs.cpSync(path.join(ROOT, 'store', 'apps'), path.join(dir, 'apps'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'config')); fs.mkdirSync(path.join(dir, 'data'));
  dress(dir);
  const sim = spawn(path.join(ROOT, 'kernel/kosd.exe'), ['-sim', '-root', dir, '-addr', '127.0.0.1:' + port], { stdio: 'ignore' });
  const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + path.join(dir, 'edge'), '--no-first-run', '--hide-scrollbars', '--window-size=' + WIDTH + ',' + HEIGHT, 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs = null; for (let i = 0; i < 80 && !tabs; i++) { try { tabs = await (await fetch('http://127.0.0.1:' + dbg + '/json')).json(); } catch (e) { await sleep(200); } }
    const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const wait = new Map(); ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
    const send = (method, params) => new Promise((r) => { const k = ++id; wait.set(k, r); ws.send(JSON.stringify({ id: k, method, params: params || {} })); });
    const run = async (js) => { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text); return r.result.result.value; };
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false }); await send('Page.enable');
    // the same dice and the same time every time, in the shell and in the apps' frames
    await send('Page.addScriptToEvaluateOnNewDocument', { source: '(function () { var s = 20261222; Math.random = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };' +
      ' var D = Date, off = new D().setHours(10, 30, 5) - new D(); window.Date = class extends D { constructor() { if (arguments.length) super(...arguments); else super(D.now() + off); } static now() { return D.now() + off; } }; })();' });
    const base = 'http://localhost:' + port;
    await fetch(base + '/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(LOOK) }).catch(() => {});
    await send('Page.navigate', { url: base + '/' });
    for (let i = 0; i < 60; i++) { await sleep(250); if (await run('!!(window.KOS && KOS.shell && KOS.shell.launch && document.querySelector(".app"))').catch(() => false)) break; }
    if (MEASURE) {
      await run('new Promise(function (ok) { var s = ' + JSON.stringify(LOOK) + ', n = 1, k; function one() { if (!--n) ok(1); } for (k in s) { n++; KOS.settings.set(k, s[k], one); } one(); })'); await sleep(300); await send('Page.navigate', { url: base + '/' });
      for (let i = 0; i < 60; i++) { await sleep(250); if (await run('!!(window.KOS && KOS.shell && KOS.shell.launch && document.querySelector(".app"))').catch(() => false)) break; }
    }
    await run('(' + inPage + ')()');
    for (const n of names) {
      const app = 'com.andrythebeast.' + n;
      await run('window.ID = ' + JSON.stringify(app) + '; window.FEED = ' + JSON.stringify(feed) + '; window.WORD = ' + JSON.stringify(answer('meander')) + '; 1');
      for (let i = 0; i < A[n].length; i++) {
        try { await run(A[n][i]); } catch (e) { bad++; console.log(n + ' ' + (i + 1) + ': ' + e.message.split('\n')[0]); }
        await run('(function () { var t = document.getElementById("toast"); if (t) t.style.display = "none"; })()'); await sleep(250);
        if (MEASURE) {
          const shot = await send('Page.captureScreenshot', { format: 'png' }), f = path.join(OUT, n + '-' + (i + 1)); fs.mkdirSync(OUT, { recursive: true });
          fs.writeFileSync(f + '.png', Buffer.from(shot.result.data, 'base64'));
          let o; try { o = JSON.parse(await run(inFrame())); } catch (e) { bad++; console.log(n + ' ' + (i + 1) + ': not measured: ' + e.message.split('\n')[0]); continue; }
          fs.writeFileSync(f + '.json', JSON.stringify(o));
          const res = await new Promise((r) => execFile(process.execPath, [path.join(__dirname, 'pixel-audit.js'), f + '.png', f + '.json'], { encoding: 'utf8', timeout: 30000 }, (e, t) => r(String(t || '')))); fs.unlinkSync(f + '.json');
          const off = res.split('\n').filter((l) => /^OFF/.test(l) && misses(l)).concat(o.wide.map((t) => 'too wide: ' + t), await run(REACH + ';window.KOS_REACH()')); bad += off.length;
          (list.apps[app] = list.apps[app] || []).push({ where: n + ' › screen ' + (i + 1), files: [n + '-' + (i + 1) + '.png'], pics: 1, controls: o.items.length, open: off });
          console.log((off.length ? '✗ ' : '✓ ') + n + ' ' + (i + 1) + ': ' + o.items.length + ' controls' + off.map((l) => '\n    ' + l).join(''));
          continue;
        }
        const s = await send('Page.captureScreenshot', { format: 'png' }), b = gray16(readPng(Buffer.from(s.result.data, 'base64'))), f = path.join(OUT, app, i + 1 + '.png');
        fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b);
        console.log(n + ' ' + (i + 1) + ': ' + Math.round(b.length / 1024) + ' KB');
      }
    }
    if (MEASURE) fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(list));
  } catch (e) { console.error(e.message); bad++; } finally { spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F']); sim.kill(); await sleep(600); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) {} process.exit(bad ? 1 : 0); }
})();

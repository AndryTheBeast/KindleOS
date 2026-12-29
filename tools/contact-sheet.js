// The sweep's pictures side by side, to be looked at: the tool knows centring
// and gaps, not whether two screens look like the same OS.
//   node tools/contact-sheet.js DIR [--cols=4] [--rows=2] [--only=text] [--first]
// DIR is page-sweep.js's --out (run with --keep), or any folder of pictures
// (scene.js's); writes sheet-1.png, … there, four sheets at a time.
// --first: only the first picture of each screen (not its scrolled parts);
// --rest: only those parts. --skip=N: without the N that changed most (seen already).
// --not=DIR: without the screens that another run shows already.
// --changed=DIR[,DIR]: only what looks different there (or isn't there at all),
// the most changed first; --least=N points (400) is a clock's worth of change.
// --once: a screen that was reached by several ways is shown once (what differs by less than a
// letter from a picture before it is left out; the bar at the bottom, with its clock, is not compared).
// --beside: the old picture stands next to each changed one. Use it: a layout
// that fell apart was looked at and passed over without it (24 Dec 2026).
'use strict';
const { Worker } = require('worker_threads'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const opt = {}; const dir = process.argv.slice(2).filter((a) => { const m = /^--([a-z]+)(?:=(.*))?$/.exec(a); if (m) opt[m[1]] = m[2] === undefined ? true : m[2]; return !m; })[0];
if (!dir || !fs.existsSync(dir)) { console.error('usage: node tools/contact-sheet.js DIR   (a folder of pictures)'); process.exit(2); }
// (list.json from the sweep; list-….json, several side by side, from the self-test's pictures: SIM_KEEP)
const lists = fs.readdirSync(dir).filter((f) => /^list(-.*)?\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).apps);
const L = lists.length ? { apps: lists.reduce((all, one) => { for (const k of Object.keys(one)) all[k] = (all[k] || []).concat(one[k]); return all; }, {}) } : { apps: { all: fs.readdirSync(dir).filter((f) => /\.png$/.test(f) && !/^sheet-/.test(f)).map((f) => ({ where: f.replace(/\.png$/, ''), files: [f] })) } }, cols = +(opt.cols || 4), rows = +(opt.rows || 2), W = 400, H = Math.round(W * 1448 / 1072);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const pics = [], known = {};
if (opt.not) { const o = JSON.parse(fs.readFileSync(path.join(opt.not, 'list.json'), 'utf8')).apps; for (const app of Object.keys(o)) for (const r of o[app]) known[r.where] = 1; }
for (const app of Object.keys(L.apps)) for (const r of L.apps[app]) if (!known[r.where]) (r.files || []).slice(opt.rest ? 1 : 0, opt.first ? 1 : 99).forEach((f, j) => { const i = j + (opt.rest ? 1 : 0); if ((!opt.only || r.where.indexOf(opt.only) >= 0) && fs.existsSync(path.join(dir, f))) pics.push({ f, k: r.where + '|' + i, t: r.where.split(' › ').slice(-2).join(' › ') + (i ? ' (' + (i + 1) + ')' : ''), bad: (r.faults || []).length }); });
(async () => {
if (opt.changed) await changed();
if (opt.once) once();
for (const f of fs.readdirSync(dir)) if (/^sheet-\d+\./.test(f)) fs.unlinkSync(path.join(dir, f));
let n = 0; const todo = [];
for (let i = 0; i < pics.length; i += cols * rows) {
  const page = pics.slice(i, i + cols * rows), html = path.resolve(dir, 'sheet-' + (++n) + '.html'), png = path.resolve(dir, 'sheet-' + n + '.png'), high = Math.ceil(page.length / cols) * (H + 34) + 8;
  fs.writeFileSync(html, `<!DOCTYPE html><meta charset="utf-8"><style>body{margin:4px;background:#8aa;font:15px Arial;width:${cols * (W + 8)}px}div{float:left;width:${W}px;margin:2px 4px;height:${H + 30}px}img{width:${W}px;height:${H}px;display:block}b{display:block;height:26px;line-height:26px;overflow:hidden;white-space:nowrap}</style>` + page.map((p, k) => `<div><b>${i + k + 1}. ${esc(p.t.slice(-52))}${p.bad ? ' ✗' + p.bad : ''}</b><img src="${p.f}"></div>`).join(''));
  todo.push({ html, args: (profile) => ['--headless=new', '--user-data-dir=' + profile, '--hide-scrollbars', '--allow-file-access-from-files', `--window-size=${cols * (W + 8) + 8},${high}`, '--screenshot=' + png, 'file:///' + html.replace(/\\/g, '/')] });
}
  await Promise.all([0, 1, 2, 3].map(async () => {
    if (!todo.length) return;
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-sheet-'));
    for (let t; (t = todo.shift());) { await new Promise((r) => { const e = spawn(EDGE, t.args(profile), { stdio: 'ignore' }), k = setTimeout(() => e.kill(), 30000); e.on('exit', () => { clearTimeout(k); r(); }); }); fs.unlinkSync(t.html); }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* Edge still closing */ }
  }));
  console.log(pics.length + ' pictures on ' + n + ' sheets in ' + path.resolve(dir));
})();
// each screen once: its squares of 8 points, their middle grey, against those of the pictures before it
function once() {
  const kept = [], all = pics.length, list = pics.splice(0);
  for (const p of list) {
    let P; try { P = require('./png.js').readPng(path.join(dir, p.f)); } catch (e) { pics.push(p); continue; }
    const w = P.w >> 3, h = (P.h - 128) >> 3, s = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) n += P.g[(y * 8 + j) * P.w + x * 8 + i]; s[y * w + x] = n >> 6; }
    const same = kept.some((k) => { if (k.length !== s.length) return false; let n = 0; for (let i = 0; i < s.length; i++) if (Math.abs(k[i] - s[i]) > 20 && ++n > 3) return false; return true; });
    if (same && !/\u2717|\u2718|X\d/.test(p.t)) continue;
    kept.push(s); pics.push(p);
  }
  console.log(all + ' pictures, ' + pics.length + ' of them different screens');
}
// what another run showed for the same screen, the same part of it
async function changed() {
  const was = {}; opt.changed.split(',').forEach((d) => { const o = JSON.parse(fs.readFileSync(path.join(d, 'list.json'), 'utf8')).apps; for (const app of Object.keys(o)) for (const r of o[app]) (r.files || []).forEach((f, i) => { was[r.where + '|' + i] = path.join(d, f); }); });
  const both = pics.filter((p) => was[p.k]), jobs = [[], [], [], [], [], []];
  both.forEach((p, i) => jobs[i % 6].push(p));
  await Promise.all(jobs.map((l) => new Promise((done) => {
    if (!l.length) return done();
    new Worker(path.join(__dirname, 'png-diff.js'), { workerData: { pairs: l.map((p) => [path.join(dir, p.f), was[p.k]]) } }).on('message', (n) => { l.forEach((p, i) => { p.n = n[i]; }); done(); }).on('error', (e) => { console.error(String(e)); done(); });
  })));
  const all = pics.length, news = pics.filter((p) => !was[p.k]);
  const other = both.filter((p) => p.n < 0 || p.n > (+opt.least || 400)).sort((a, b) => b.n - a.n).slice(+opt.skip || 0);
  other.forEach((p) => { p.t = p.n + ' px: ' + p.t; }); news.forEach((p) => { p.t = 'NEW ' + p.t; });
  pics.length = 0;
  other.forEach((p) => { pics.push(p); if (opt.beside) pics.push({ k: p.k, t: 'before', f: path.relative(dir, was[p.k]).replace(/\\/g, '/') }); });
  pics.push.apply(pics, news);
  console.log(all + ' pictures, ' + other.length + ' changed, ' + news.length + ' new');
}

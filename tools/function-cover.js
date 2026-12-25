// Every single function, tested? Runs the whole self-test in the simulator
// with the browser's and Go's own counters on, puts the runs together and
// lists each function nothing ever ran: of the shell, the apps, the Store
// apps, the SDK and the kernel. (Standing rule 16: the list is empty, or each
// line left has its reason in tools/function-why.txt.)
//   node tools/function-cover.js run DIR [Suite …]   the runs (about 12 min; five at a time)
//   node tools/function-cover.js go DIR              the kernel's own tests (about 2 min)
//   node tools/function-cover.js report DIR [word]   what nothing ran
// Runs add up in DIR: after new tests, run only their suites again.
'use strict';
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), [what, dirArg, ...rest] = process.argv.slice(2);
if (!/^(run|go|report)$/.test(what || '') || !dirArg) { console.error(fs.readFileSync(__filename, 'utf8').split("'use strict'")[0]); process.exit(2); }
const DIR = path.resolve(dirArg), GO = fs.existsSync('C:/Program Files/Go/bin/go.exe') ? 'C:/Program Files/Go/bin/go.exe' : 'go';
fs.mkdirSync(DIR, { recursive: true });
const go = (args, o) => { const r = spawnSync(GO, args, Object.assign({ cwd: path.join(ROOT, 'kernel'), encoding: 'utf8', maxBuffer: 1 << 28 }, o)); if (r.status) throw new Error('go ' + args[0] + ': ' + r.stderr); return r.stdout; };

function suites() { // name -> how many tests
  const out = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'ui/js/selftest')).filter((x) => /^\d\d-.+\.js$/.test(x) && !/^0/.test(x))) {
    const src = fs.readFileSync(path.join(ROOT, 'ui/js/selftest', f), 'utf8');
    if (/function T\(suite,/.test(src)) { // tests of several suites in one file: each names its own
      for (const m of src.matchAll(/^\s*T\('([^']+)', '/gm)) out[m[1]] = (out[m[1]] || 0) + 1;
      continue;
    }
    const own = /ST\.test\(S,/.test(src) && /\bS = '([^']+)'/.exec(src);
    if (own) { out[own[1]] = (out[own[1]] || 0) + (src.match(/^\s*T\(/gm) || []).length; continue; }
    const names = [...new Set([...src.matchAll(/ST\.test\('([^']+)'/g)].map((m) => m[1]))];
    const n = (src.match(/^\s*(T|ST\.test)\(/gm) || []).length;
    names.forEach((s) => { out[s] = Math.max(1, Math.round(n / names.length)) + (out[s] || 0); });
  }
  delete out.Coverage;
  return out;
}

async function run() {
  go(['build', '-cover', '-covermode=atomic', '-tags', 'kcover', '-o', 'kosd-cover.exe', '.']);
  // about ten tests a group, a long suite in parts; the longest groups first
  const all = suites(), groups = [];
  let cur = [], n = 0;
  for (const s of Object.keys(all).filter((x) => !rest.length || rest.includes(x))) {
    if (all[s] > 12) { const k = Math.ceil(all[s] / (/^Odd/.test(s) ? 5 : 9)); for (let i = 1; i <= k; i++) groups.unshift(s + ' ' + i + '/' + k); continue; }
    if (n + all[s] > 11 && cur.length) { groups.push(cur.join(',')); cur = []; n = 0; }
    cur.push(s); n += all[s];
  }
  if (cur.length) groups.push(cur.join(','));
  console.log(groups.length + ' groups');
  const next = async () => {
    for (let g; (g = groups.shift());) for (let turn = 0, again = true; again && turn < 2; turn++) again = await new Promise((res) => {
      const t = spawn(process.execPath, [path.join(__dirname, 'sim-parallel.js'), g, '--min=5'], { env: Object.assign({}, process.env, { SIM_FUNCS: DIR }) });
      let out = ''; t.stdout.on('data', (d) => { out += d; }); t.stderr.on('data', (d) => { out += d; });
      t.on('close', () => { console.log(out.split('\n').filter((l) => !/^booted|asked again/.test(l)).join('\n').trim()); res(/timed out/.test(out)); });
    });
  };
  await Promise.all([0, 1, 2, 3, 4].map((i) => new Promise((r) => setTimeout(r, i * 3000)).then(next)));
}

function report() {
  const why = []; // "file | name | reason", or "file | name ~ words of its code | reason"
  const wf = path.join(__dirname, 'function-why.txt');
  if (fs.existsSync(wf)) for (const l of fs.readFileSync(wf, 'utf8').split(/\r?\n/)) { const m = l.split(' | '); if (m.length > 2 && l[0] !== '#') why.push({ k: m[0] + ' | ' + m[1].split(' ~ ')[0], has: m[1].split(' ~ ')[1] || '', text: m.slice(2).join(' | ') }); }
  const word = (rest[0] || '').replace(/^--.*/, ''), used = {}, missing = [], reasons = [];
  // by a function's own words: runs from before and after an edit add up, and
  // an edited function counts as new
  const srcs = {}, text = (h) => srcs[h] || (srcs[h] = fs.readFileSync(path.join(DIR, 'src', h), 'utf8'));
  for (const f of fs.readdirSync(DIR).filter((x) => /^js-.*\.json$/.test(x)).map((x) => [fs.statSync(path.join(DIR, x)).mtimeMs, x]).sort((a, b) => a[0] - b[0]).map((x) => x[1])) {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    for (const u of Object.keys(j)) {
      const o = used[u] = used[u] || { by: {}, all: {} }, src = text(j[u].src);
      if (o.src !== j[u].src) { o.src = j[u].src; o.all = {}; } // the newest version's list of functions
      for (const k of Object.keys(j[u].ran)) { const [a, b] = k.split('-').map(Number), t = src.slice(a, b); o.all[k] = 1; o.by[t] = (o.by[t] || 0) + j[u].ran[k]; }
    }
  }
  let ran = 0, total = 0;
  const say = (file, name, line, code) => { const k = file + ' | ' + name; const w = why.find((x) => x.k === k && code.includes(x.has)); if (w) reasons.push(k + ' | ' + w.text); else if (!word || k.includes(word)) missing.push(file + ':' + line + ' | ' + name + ' | ' + code); };
  for (const u of Object.keys(used).sort()) {
    const o = used[u], src = text(o.src), off = [];
    const rel = /^(js|sdk|css)\//.test(u) ? 'ui/' + u : 'store/apps/' + u.replace(/^(apps|store-apps|userapps)\//, '');
    for (const k of Object.keys(o.all)) { const [a, b] = k.split('-').map(Number); if (a === 0 && b >= src.length - 2) continue; total++; if (o.by[src.slice(a, b)]) ran++; else off.push([a, b]); }
    off.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    let end = -1;
    for (const [a, b] of off) {
      if (a < end) continue; // inside one that never ran
      end = b;
      const code = src.slice(a, b), line = src.slice(0, a).split('\n').length, before = src.slice(Math.max(0, a - 60), a).split('\n').pop().trim();
      const name = (/^function\s+([\w$]+)/.exec(code) || /([\w$.\]]+)\s*[=:]\s*$/.exec(before) || [0, '(' + (before + code).replace(/\s+/g, ' ').slice(0, 70) + ')'])[1];
      say(rel, name, line, (before + ' ' + code).replace(/\s+/g, ' ').slice(0, 150));
    }
  }
  console.log(`pages: ${ran} of ${total} functions ran`);
  // the kernel: the simulator's runs and the Go tests together, by name
  const kern = {};
  const same = {}; // runs of one build are read together (a call takes a second)
  for (const x of fs.readdirSync(DIR).filter((d) => /^go/.test(d) && fs.readdirSync(path.join(DIR, d)).some((f) => /^covcounters/.test(f)))) {
    const metas = fs.readdirSync(path.join(DIR, x)).filter((f) => /^covmeta/.test(f)).sort().join();
    if (metas) (same[metas] = same[metas] || []).push(path.join(DIR, x));
  }
  const read = (dirs) => {
    let table = '';
    try { table = go(['tool', 'covdata', 'func', '-i=' + dirs.join(',')]); } catch (e) {
      if (dirs.length > 1) return dirs.forEach((d) => read([d]));
      return console.log('(' + path.basename(dirs[0]) + ' can’t be read: a run that was cut short)');
    }
    for (const l of table.split('\n')) { const m = /([\w.-]+\.go):\d+:\s+(\S+)\s+([\d.]+)%/.exec(l); if (m) { const k = m[1] + ' | ' + m[2].replace(/^.*\./, ''); kern[k] = Math.max(kern[k] || 0, +m[3]); } }
  };
  for (const k of Object.keys(same)) for (let i = 0; i < same[k].length; i += 40) read(same[k].slice(i, i + 40));
  if (Object.keys(kern).length) {
    let zero = 0, n = 0;
    for (const f of fs.readdirSync(path.join(ROOT, 'kernel')).filter((x) => /\.go$/.test(x) && !/_test\.go$|cover_dump/.test(x))) {
      const lines = fs.readFileSync(path.join(ROOT, 'kernel', f), 'utf8').split('\n');
      if (/^\/\/go:build/.test(lines[0]) && !/windows/.test(lines[0]) && !(f + ' | ' in kern)) { if (!Object.keys(kern).some((k) => k.startsWith(f + ' | '))) { console.log('(kernel/' + f + ' is only in the Kindle’s own build)'); continue; } }
      lines.forEach((l, i) => {
        const m = /^func\s+(?:\([^)]*\)\s*)?([\w]+)/.exec(l);
        if (!m) return;
        n++;
        if (!kern[f + ' | ' + m[1]]) { zero++; say('kernel/' + f, m[1], i + 1, l.trim().slice(0, 130)); }
      });
    }
    console.log(`kernel: ${n - zero} of ${n} functions ran`);
  }
  console.log(missing.join('\n'));
  console.log(`\n${missing.length} functions nothing ran${reasons.length ? ', and ' + reasons.length + ' with a reason' : ''}`);
  if (process.argv.includes('--reasons')) console.log(reasons.join('\n'));
  process.exitCode = missing.length ? 1 : 0;
}

if (what === 'run') run().catch((e) => { console.error(e.message); process.exit(1); });
else if (what === 'go') { // in three parts side by side; what fails is named, and the counts are kept all the same
  const d = path.join(DIR, 'gotests'), exe = path.join(DIR, 'k.test.exe'); fs.mkdirSync(d, { recursive: true });
  go(['test', '-c', '-cover', '-covermode=atomic', '-o', exe, '.']);
  let bad = 0; Promise.all(['A-H', 'I-R', 'S-Z'].map((p) => new Promise((ok) => {
    const c = spawn(exe, ['-test.run', '^Test[' + p + ']', '-test.gocoverdir=' + d], { cwd: path.join(ROOT, 'kernel'), env: Object.assign({}, process.env, { GOCOVERDIR: d }) }), out = [];
    c.stdout.on('data', (b) => out.push(b)); c.stderr.on('data', (b) => out.push(b));
    c.on('close', (code) => { const t = Buffer.concat(out).toString(); if (code) bad++; console.log(p + ': ' + (code ? 'failed\n' + t.split('\n').filter((l) => /^\s*(--- FAIL|panic|\S+_test\.go:\d+:)/.test(l)).slice(0, 20).join('\n') : 'all pass')); ok(); });
  }))).then(() => process.exit(bad ? 1 : 0)); } else report();

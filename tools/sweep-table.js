// docs/SWEEP.md from the sweep's own lists: what page-sweep.js saw (list.json
// of each run), so a screen without a line was not checked.
//   node tools/sweep-table.js add DIR…     takes the runs' lists into _lab/sweep/runs/
//   node tools/sweep-table.js write        writes docs/SWEEP.md
// _lab/sweep/notes.json holds what a machine can't know, by screen or app:
//   {"cards › Add a card": {"fault": "…", "mended": "…", "kindle": "seen 24 Dec"}}
//   and "_missing": ["what no run reaches, in words", …],
//   "_right": [["part of a fault's text", "why it is right as it is"], …]
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), HERE = path.join(ROOT, '_lab/sweep'), RUNS = path.join(HERE, 'runs');
const read = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return or; } };
const clean = (s) => String(s).replace(/(Name & device)[A-Z][A-Za-z]*/, '$1').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
fs.mkdirSync(RUNS, { recursive: true });
const [what, ...dirs] = process.argv.slice(2);
if (what === 'add') {
  for (const d of dirs) {
    const l = read(path.join(d, 'list.json')); if (!l) { console.error('no list.json in ' + d); process.exitCode = 1; continue; }
    // one file for each app in each look: a later run takes the place of an earlier one
    for (const app of Object.keys(l.apps)) fs.writeFileSync(path.join(RUNS, (app + ' ' + l.look).replace(/[^\w]+/g, '-') + '.json'), JSON.stringify({ app, look: l.look, at: l.at, left: (l.left || {})[app] || 0, screens: l.apps[app].map((s) => ({ where: s.where, pics: s.pics, controls: s.controls, faults: s.faults })) }));
    console.log(l.look + ': ' + Object.keys(l.apps).length + ' apps');
  }
} else if (what === 'write') {
  // (an entry that was only a text excused every fault with its first letter in it: 52 were hidden, 26 Dec 2026)
  for (const x of read(path.join(HERE, 'notes.json'), {})._right || []) if (!Array.isArray(x) || x.length !== 2 || String(x[0]).length < 2 || String(x[1]).length < 5) { console.error('notes.json, _right: not ["part of the fault", "why it is right"]: ' + JSON.stringify(x)); process.exit(1); }
  const runs = fs.readdirSync(RUNS).map((f) => read(path.join(RUNS, f))).filter(Boolean), notes = read(path.join(HERE, 'notes.json'), {}), apps = {}, looks = [];
  for (const r of runs) {
    if (looks.indexOf(r.look) < 0) looks.push(r.look);
    const a = apps[r.app] = apps[r.app] || { rows: {}, left: 0, at: '' }; a.left = Math.max(a.left, r.left); if (r.at > a.at) a.at = r.at;
    for (const s of r.screens) { const row = a.rows[s.where] = a.rows[s.where] || { looks: [], pics: 0, controls: 0, open: [], right: [] }; row.looks.push(r.look); row.pics += s.pics; row.controls += s.controls; for (const f of s.faults) { const ok = (notes._right || []).find((x) => f.indexOf(x[0]) >= 0); if (ok) { if (row.right.indexOf(ok[1]) < 0) row.right.push(ok[1]); } else if (row.open.indexOf(f) < 0) row.open.push(f); } }
  }
  looks.sort((a, b) => a.length - b.length); const letter = (l) => String.fromCharCode(65 + looks.indexOf(l));
  let n = 0, pics = 0, controls = 0, open = 0; const body = [];
  for (const app of Object.keys(apps).sort()) {
    const a = apps[app], rows = Object.keys(a.rows).sort(), note = notes[app] || {};
    body.push('', '## ' + app, '', 'Last swept ' + a.at.slice(0, 16).replace('T', ' ') + ' (UTC).' + (a.left ? ' ' + a.left + ' more taps were left out (the limit of taps for one app).' : '') + (note.fault ? ' ' + note.fault : ''), '', '| Screen | Looks | Pictures | Controls measured | Fault | Mended | On the Kindle |', '|---|---|---|---|---|---|---|');
    for (const w of rows) { const r = a.rows[w], m = notes[w] || {}; n++; pics += r.pics; controls += r.controls; open += r.open.length; body.push('| ' + clean(w).slice(0, 110) + ' | ' + r.looks.map(letter).sort().join('') + ' | ' + r.pics + ' | ' + r.controls + ' | ' + clean([m.fault, r.open.map((f) => 'OPEN: ' + f).join('; '), r.right.map((f) => 'measured off, but right: ' + f).join('; ')].filter(Boolean).join('; ')).slice(0, 300) + ' | ' + clean(m.mended || '') + ' | ' + clean(m.kindle || '') + ' |'); }
  }
  const missing = notes._missing || [];
  fs.writeFileSync(path.join(ROOT, 'docs/SWEEP.md'), ['# The sweep', '', 'Every screen of KindleOS that the machine could reach, looked at and measured on its drawn ink (item 64). Made by `node tools/sweep-table.js write` from the runs of `tools/page-sweep.js`; a screen without a line here was **not** checked.', '',
    n + ' screens, ' + pics + ' pictures, ' + controls + ' controls measured, ' + open + ' faults open.', '', '**Looks:** ' + looks.map((l) => letter(l) + ' = ' + l).join('; ') + '.', '', '**On the Kindle** is empty where a screen was seen in the simulator only.', '', '## Not checked', ''].concat(missing.length ? missing.map((m) => '- ' + m) : ['(nothing noted)'], body, '').join('\n'));
  console.log(n + ' screens of ' + Object.keys(apps).length + ' apps, ' + pics + ' pictures, ' + controls + ' controls, ' + open + ' open faults → docs/SWEEP.md');
} else { console.error('usage: node tools/sweep-table.js add DIR… | write'); process.exit(2); }

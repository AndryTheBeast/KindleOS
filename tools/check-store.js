#!/usr/bin/env node
/* Store check: every app in store/registry.json and store/apps/ has a
 * pictogram of its own from the OS icon set (ui/js/icons.js): the name
 * exists, no two apps share one, and none uses the Store's fallback (the
 * jigsaw piece, drawn for an unknown name). The catalog and each app's
 * manifest must agree on icon, version, name, kind and category.
 * (The owner, 2026-12-22: "the apps in the store should have unique UI
 * consistent icons".) And each app has a full page (item 56): at least two
 * pictures of the Kindle's size (store/shots/, tools/store-shots.js), each
 * with a line that fits under it, features, what it can do, a description and
 * a changelog; no picture is left over.  node tools/check-store.js
 */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'ui/js/icons.js'), 'utf8');
const names = {};
const body = src.slice(src.indexOf('var I = {'), src.indexOf('};', src.indexOf('var I = {')));
body.replace(/^\s*(?:'([^']+)'|([A-Za-z0-9_]+))\s*:\s*'/gm, (m, a, b) => { names[a || b] = true; return m; });
const reg = JSON.parse(fs.readFileSync(path.join(root, 'store/registry.json'), 'utf8'));
const bad = [], used = {};
const FALLBACK = 'puzzle';
for (const app of reg.apps || []) {
  if (app.kind === 'wikipack') continue;
  const id = app.id;
  if (!app.icon) bad.push(id + ': no icon');
  else if (!names[app.icon]) bad.push(id + ': icon "' + app.icon + '" is not in ui/js/icons.js');
  else if (app.icon === FALLBACK) bad.push(id + ': "' + FALLBACK + '" is the fallback, not an icon of its own');
  else if (used[app.icon]) bad.push(id + ': shares the icon "' + app.icon + '" with ' + used[app.icon]);
  else used[app.icon] = id;
  const mf = path.join(root, 'store/apps', id, 'manifest.json');
  if (!fs.existsSync(mf)) { bad.push(id + ': no store/apps/' + id + '/manifest.json'); continue; }
  const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  for (const k of ['icon', 'version', 'name', 'kind', 'category']) if (m[k] !== app[k]) bad.push(id + ': ' + k + ' is "' + m[k] + '" in the manifest and "' + app[k] + '" in the catalog');
  if (app.changelog && app.changelog[0] && app.changelog[0].version !== app.version) bad.push(id + ': the newest changelog entry is ' + app.changelog[0].version + ', the version ' + app.version);
}
const shots = {};
for (const app of reg.apps || []) {
  if (app.kind === 'wikipack') continue;
  const id = app.id, s = app.screenshots || [];
  if (s.length < 2) bad.push(id + ': ' + s.length + ' pictures, want 2 or more');
  for (const x of s) {
    shots[x.file] = true;
    const f = path.join(root, 'store', x.file || '');
    if (!/^shots\/[A-Za-z0-9_.\-]+\/\d+\.png$/.test(x.file || '') || !fs.existsSync(f)) { bad.push(id + ': no picture ' + x.file); continue; }
    const b = fs.readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    if (w !== 1072 || h !== 1448) bad.push(x.file + ' is ' + w + ' × ' + h + ', want 1072 × 1448');
    if (b.length > 100 << 10) bad.push(x.file + ' is ' + (b.length >> 10) + ' KB, want 100 or less');
    if (!x.caption || x.caption.length > 32) bad.push(x.file + ': its line has ' + (x.caption || '').length + ' letters, want 1 to 32');
  }
  if ((app.features || []).length < 3) bad.push(id + ': fewer than 3 features');
  if ((app.functions || []).length < 3) bad.push(id + ': fewer than 3 things it can do');
  for (const f of app.functions || []) if (!f.title || !f.text) bad.push(id + ': something it can do has no title or no text');
  for (const t of [...(app.features || []), app.description, ...(app.functions || []).map((f) => f.text)]) if (/ $|^ |  |--|\u2014/.test(t || ' ')) bad.push(id + ': odd spaces or dashes in “' + t + '”');
  if (!(app.changelog || []).length) bad.push(id + ': no changelog');
}
if (fs.existsSync(path.join(root, 'store/shots'))) for (const d of fs.readdirSync(path.join(root, 'store/shots'))) for (const f of fs.readdirSync(path.join(root, 'store/shots', d))) if (!shots['shots/' + d + '/' + f]) bad.push('store/shots/' + d + '/' + f + ': on no page');
for (const d of fs.readdirSync(path.join(root, 'store/apps'))) if (!(reg.apps || []).some((a) => a.id === d)) bad.push(d + ': in store/apps but not in the catalog');
/* the built-in apps too: no two share a pictogram */
const builtin = {};
for (const f of fs.readdirSync(path.join(root, 'ui/js/apps'))) {
  const s = fs.readFileSync(path.join(root, 'ui/js/apps', f), 'utf8');
  const m = /id:\s*'([a-z0-9]+)',\s*name:\s*'[^']*',\s*icon:\s*'([^']+)'/.exec(s);
  if (!m) continue;
  if (!names[m[2]]) bad.push(m[1] + ' (built in): icon "' + m[2] + '" is not in ui/js/icons.js');
  if (builtin[m[2]]) bad.push(m[1] + ' (built in): shares the icon "' + m[2] + '" with ' + builtin[m[2]]);
  else if (used[m[2]]) bad.push(m[1] + ' (built in): shares the icon "' + m[2] + '" with ' + used[m[2]]);
  builtin[m[2]] = m[1];
}
if (bad.length) { console.error(bad.join('\n')); console.error('Store check FAILED (' + bad.length + ')'); process.exit(1); }
console.log('Store check passed (' + Object.keys(used).length + ' Store apps, ' + Object.keys(builtin).length + ' built-in apps, ' + Object.keys(names).length + ' icons)');

#!/usr/bin/env node
/* The manual on the Kindle: cuts docs/MANUAL.md into the pages the shell
 * shows (ui/manual/<page>.md, index.json): one per chapter, and one per
 * built-in app, named by the app's id (Settings › Manage apps › How it works).
 * What the shell's Markdown can't draw is written another way: a table's rows
 * become a list, a link its text, a paragraph one line. Run it after changing the manual.
 *   node tools/manual-pages.js [--check]   (--check: only say whether they are up to date)
 */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), dir = path.join(root, 'ui', 'manual');
const src = fs.readFileSync(path.join(root, 'docs/MANUAL.md'), 'utf8').replace(/\r\n/g, '\n');
const SKIP = { Contents: true }, APPS = 'The built-in apps';

const ids = {}; // app name → id, from the apps themselves
for (const f of fs.readdirSync(path.join(root, 'ui/js/apps'))) {
  const m = /KOS\.apps\.register\(\{\s*id:\s*'([a-z0-9]+)',\s*name:\s*'([^']*)'/.exec(fs.readFileSync(path.join(root, 'ui/js/apps', f), 'utf8'));
  if (m) ids[m[2]] = m[1];
}
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// (the manual writes "isn't" as a keyboard does; the Kindle's pages have the sign its other words have)
// the cells of a row as sentences: a cell that ends one already gets no second full stop, an empty one says nothing
const sentences = (l) => l.filter(Boolean).reduce((a, b) => a + (/[.!?…]$/.test(a) ? ' ' : '. ') + b, '').replace(/^\. /, '');
const signs = (t) => t.split('`').map((x, i) => i % 2 ? x : x.replace(/(\w)'(?=\w)/g, '$1\u2019')).join('`');

function plain(text) {
  const out = []; let code = false, head = null, group = '';
  const last = () => out[out.length - 1] || '';
  for (let l of text.split('\n')) {
    if (/^\s*```/.test(l)) { code = !code; out.push('```'); continue; }
    if (code) { out.push(l.replace(/^ {3}/, '')); continue; }
    l = l.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+$/, '');
    if (/^\|/.test(l)) {
      const c = l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|'));
      if (!head) { head = c; group = ''; if (last()) out.push(''); continue; }
      if (/^[-: |]+$/.test(l)) continue;
      const bold = (x) => /^\*\*|^`/.test(x) || !x ? x : '**' + x + '**';
      if (c.length === 2) out.push('- ' + bold(c[0]) + ': ' + c[1]);
      else if (head[0] === 'Group') { if (c[0] && c[0] !== group) { group = c[0]; if (last()) out.push(''); out.push('### ' + group, ''); } out.push('- ' + bold(c[1]) + ': ' + c.slice(2).join('; ')); }
      else { // a mark after the row (<!--only warm-->, ui/js/manual.js) stays the line's last
        const mark = /^<!--only \w+-->$/.test(c[c.length - 1]) ? ' ' + c.pop() : '';
        out.push('- ' + bold(c[0]) + ': ' + sentences(c.slice(1)) + mark);
      }
      continue;
    }
    if (head) { head = null; if (l) out.push(''); }
    // a line that goes on from the one before belongs to it
    if (l && last() && !/^\s*([-*+]|\d+[.)])\s|^#|^>|^-{3,}$/.test(l) && !/^#|^```|^-{3,}$/.test(last())) { out[out.length - 1] += ' ' + l.trim(); continue; }
    if (/^-{3,}$/.test(l)) continue; // the lines between chapters
    out.push(l.replace(/^#{3,}/, '###'));
  }
  code = false;
  for (let i = 0; i < out.length; i++) { if (out[i] === '```') code = !code; else if (!code) out[i] = signs(out[i]); }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const files = {}, index = [];
const cut = (text, mark) => text.split(new RegExp('^' + mark + ' ', 'm')).slice(1).map((s) => ({ title: s.slice(0, s.indexOf('\n')).trim(), text: s.slice(s.indexOf('\n') + 1) }));
for (const ch of cut(src, '##')) {
  if (SKIP[ch.title]) continue;
  if (ch.title !== APPS) { const p = slug(ch.title); files[p + '.md'] = plain(ch.text); index.push({ page: p, title: signs(ch.title) }); continue; }
  for (const a of cut(ch.text, '###')) {
    const id = ids[a.title];
    if (id === 'settings') continue; // its chapter is its own
    files[(id || slug(a.title)) + '.md'] = plain(a.text); index.push({ page: id || slug(a.title), title: signs(a.title), app: !!id });
  }
}
// Settings the app: its chapter
const set = index.find((x) => x.title === 'Settings'); if (set) set.app = true;
files['index.json'] = JSON.stringify(index, null, 1) + '\n';

const bad = [];
for (const n in ids) if (ids[n] !== 'welcome' && !index.some((x) => x.page === ids[n])) bad.push(n + ' has no part in docs/MANUAL.md › ' + APPS);
if (new Set(index.map((x) => x.page)).size !== index.length) bad.push('two pages with one name');
for (const f in files) if (/\]\(|^\|/m.test(files[f])) bad.push(f + ': a link or a table is left');
const have = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
if (process.argv.includes('--check')) {
  for (const f in files) if (!have.includes(f) || fs.readFileSync(path.join(dir, f), 'utf8') !== files[f]) bad.push('ui/manual/' + f + ' is not what docs/MANUAL.md says now: run node tools/manual-pages.js');
  for (const f of have) if (!files[f]) bad.push('ui/manual/' + f + ': no such chapter');
} else if (!bad.length) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of have) if (!files[f] && /\.(md|json)$/.test(f)) fs.unlinkSync(path.join(dir, f));
  for (const f in files) fs.writeFileSync(path.join(dir, f), files[f]);
}
if (bad.length) { console.error(bad.join('\n')); console.error('Manual pages FAILED (' + bad.length + ')'); process.exit(1); }
console.log('Manual pages: ' + index.length + ' (' + index.filter((x) => x.app).length + ' of them apps), ' + Math.round(Object.values(files).reduce((n, s) => n + Buffer.byteLength(s), 0) / 1024) + ' KB');

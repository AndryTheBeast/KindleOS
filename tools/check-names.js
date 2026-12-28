#!/usr/bin/env node
/* The names the manual writes in bold must be on a page: docs/MANUAL.md said
 * "Full refresh after" long after the setting was called "Clean the screen
 * after" (found 24 December 2026).
 *
 *   node tools/check-names.js      lists the bold names no page has; exit 1
 *
 * A name is looked for in the shell's, the SDK's and the Store apps' scripts
 * and in KUAL's menu. KNOWN holds what is bold for another reason. */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
// headings within a page, words of the glossary and of the computer's side,
// signs that are pictures on the page, and lines that the page puts together
const KNOWN = `status: early release|kindle 11th generation|5.17.1.0.3|jailbroken|action buttons|wi-fi and battery|bell button
more than one word|in a text field|move the caret|long texts|a finger that slips|all ▾|the date and a greeting|your apps|how you see them|on the notifications page
quiet hours until 07:00|claude draws one|⋯ more|editing a task|the list’s name|÷ × − +|‹ ›|the reading page|n more from this day|it runs no scripts
menu · 12 links|part 2 ›|to follow a site|in an article|on a recipe|start a 25-minute timer|to make a deck|to connect home assistant
while the kindleos repository is private|gemini settings|to start it|to leave it|to set it up|forgot the pin?|recently deleted · n|to restore a backup
windows|private networks|macos|linux|what \`install\` changes|draw a background|approve (away mode)|plain http|away from home|"kindleos tasks.md"
what stays on the kindle|what goes on the network|protecting the kindle itself|first place to look|jailbreak|kernel (kosd)|rtc wake|⋯ (more)|+ 1 min`.split(/[|\n]/);
function files(dir, out) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, out); else if (/\.(js|json|html)$/.test(f.name)) out.push(p);
  }
  return out;
}
const norm = (s) => s.replace(/\\u00a0|\u00a0/gi, ' ').replace(/\\u2011|\u2011/g, '-').replace(/\\u2019|\\'|'/gi, '’').replace(/\s+/g, ' ').trim().toLowerCase();
const pages = norm(['ui/js', 'ui/sdk', 'store/apps', 'device/extensions', 'bridge/window'].reduce((l, d) => files(path.join(root, d), l), []).map((f) => fs.readFileSync(f, 'utf8')).join('\n'));
const bad = [];
fs.readFileSync(path.join(root, 'docs/MANUAL.md'), 'utf8').split('\n').forEach((line, i) => {
  // (a question of the FAQ is a line of its own, all bold)
  if (/^\*\*[^*]+[?.]\*\*\s*$/.test(line)) return;
  for (const m of line.matchAll(/\*\*(.+?)\*\*/g)) for (const part of m[1].split(/\s*(?:→|›|\/|,)\s*/)) {
    const q = norm(part).replace(/^[ .:;…]+|[ .:;…]+$/g, '');
    if (q.length < 3 || pages.includes(q) || KNOWN.includes(norm(m[1]).replace(/^[ .:;…]+|[ .:;…]+$/g, '')) || KNOWN.includes(q)) continue;
    if (/^\d+\.\d+\.\d+$/.test(q) && fs.existsSync(path.join(root, 'docs/releases', q + '.md'))) continue; // the released version the manual describes
    bad.push('docs/MANUAL.md:' + (i + 1) + ': **' + part.trim() + '** is on no page');
  }
});
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
console.log('The manual’s names are the pages’ names');

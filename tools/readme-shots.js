// Takes the README's screenshots (docs/screenshots) with scene.js: throwaway
// simulators with sample data, never this PC's.
//   node tools/readme-shots.js docs/screenshots [--packs=DIR]
// --packs: finished dictionaries (kosd dictpack), for the Dictionary's page.
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), OUT = args.find((a) => !/^--/.test(a)), more = args.filter((a) => /^--packs=/.test(a));
if (!OUT) { console.error('node tools/readme-shots.js FOLDER [--packs=DIR]'); process.exit(2); }

const open = (app, o, ms) => ({ name: app, do: "KOS.shell.launch('" + app + "'" + (o ? ', ' + JSON.stringify(o) : '') + ');', ms: ms || 1800 });
const as = (name, s) => Object.assign({}, s, { name });
const FIND = "KOS.shell.openFind(); setTimeout(function () { var f = document.querySelector('#view input'); f.value = 'kindle'; var e = document.createEvent('Event'); e.initEvent('input', true, true); f.dispatchEvent(e); }, 400)";
const SHOTS = [
  { name: 'home', do: 'KOS.shell.home()', ms: 3500 }, open('today', null, 3000), open('notes'), open('todo'), open('calendar'), { name: 'quick-settings', do: 'KOS.shell.home(); KOS.shell.quickSettings()', ms: 2500 },
  { name: 'find', do: 'KOS.ui.closeSheets(); ' + FIND, ms: 2500 }, open('library', null, 3000), open('news'), as('dictionary', open('dict', { word: 'house', lang: 'en' })), as('calculator', open('calculator')), open('store', null, 3000),
  open('wall', null, 3000), open('journal'), as('flashcards', open('cards')), as('cooking', open('cook')), open('wallet'), open('clock'), open('weather', null, 3000), open('habits'), open('claude'), open('settings'), as('lock-screen', open('settings', { section: 'lockscreen' }, 4000)),
];
// what the sample data has for the tests and no visitor needs to see
const TIDY = { name: 'tidy', hidden: true, do: `Promise.all([['notes', 'items', 'title'], ['cards', 'decks', 'cards']].map(function (x) { return new Promise(function (r) { KOS.kv(x[0]).get(x[1], function (e, l) { KOS.kv(x[0]).put(x[1], (l || []).filter(function (o) { return o[x[2]] && o[x[2]].length; }), r); }); }); })).then(function () { return 1; })`, ms: 300 };
const INK = ['home', 'today', 'notes', 'calendar', 'wall', 'quick-settings', 'flashcards', 'settings'];

fs.mkdirSync(OUT, { recursive: true });
const run = (list, look) => new Promise((done) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-readme-')), f = path.join(dir, 'scenes.js');
  fs.writeFileSync(f, 'module.exports = ' + JSON.stringify([TIDY].concat(list)));
  const p = spawn(process.execPath, [path.join(__dirname, 'scene.js'), f, '--sample', '--plain', '--out=' + path.join(dir, 'out')].concat(look, more), { stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.on('data', (d) => process.stdout.write(String(d).split('\n').filter((l) => /^(✗|    )/.test(l)).map((l) => l + '\n').join('')));
  p.on('exit', () => {
    for (const s of list) { const a = path.join(dir, 'out', s.name + '.png'); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(OUT, s.name + (look.length ? '-ink' : '') + '.png')); else console.log('no picture: ' + s.name); }
    fs.rmSync(dir, { recursive: true, force: true }); done();
  });
});
const half = Math.ceil(SHOTS.length / 2);
Promise.all([run(SHOTS.slice(0, half), []), run(SHOTS.slice(half), []), run(SHOTS.filter((s) => INK.indexOf(s.name) >= 0), ['--theme=ink'])]).then(() => console.log('pictures in ' + OUT));

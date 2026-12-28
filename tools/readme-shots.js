// Takes the README's screenshots (docs/screenshots) with scene.js: throwaway
// simulators with sample data, never this PC's.
//   node tools/readme-shots.js docs/screenshots [--packs=DIR] [--only=NAME,NAME]
// --packs: finished dictionaries (kosd dictpack), for the Dictionary's page.
'use strict';
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
require('./temp-clean.js')(); // what an earlier run left in the computer's temporary folder goes first
const args = process.argv.slice(2), OUT = args.find((a) => !/^--/.test(a)), more = args.filter((a) => /^--packs=/.test(a));
const ONLY = (args.find((a) => /^--only=/.test(a)) || '').slice(7).split(',').filter(Boolean);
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
// what the newest pages show, played as in their scenes: nothing leaves this computer
const A = require('./scenes/ask.js'), B = require('./scenes/backgrounds.js'), U = require('./scenes/update.js'), P = require('./scenes/pages.js');
const from = (l, n, o) => Object.assign({}, l.find((s) => s.name === n), { hidden: true }, o);
const said = (t) => 'window.__answer=' + JSON.stringify(t) + ';window.__slow=100;';
const DRAWN = { name: 'drawn', hidden: true, do: "KOS.settings.set('ask.lang','pt');" + said('Nela ardia uma luz, e os barcos voltaram a casa antes de escurecer.') + '1', ms: 300 };
const NEW = [
  [from(A, 'nobody set up', { do: from(A, 'nobody set up').do.replace('created:1,updated:1', 'created:Date.now(),updated:Date.now()') }), from(A, 'word'), DRAWN, from(A, 'sentence'), { name: 'translate', do: "tap('Translate');1", ms: 1500 },
    { name: 'asked', hidden: true, do: from(A, 'ask').do.replace(/window\.__answer='(?:[^'\\]|\\.)*';/, said('The boats sailed back quickly, **before night came**. The light in the lantern showed them where the harbour was.\n\n“Ran home” is an old way to say it of ships: they went fast, with the wind behind them.')), ms: 900 },
    { name: 'ask', do: "tap('Explain simply');1", ms: 1600 }],
  [from(B, 'lock screen'), from(B, 'backgrounds, none yet'), { name: 'backgrounds', do: "tap('Draw a scene');1", ms: 3200 },
    from(U, 'none'), { name: 'update', do: from(U, 'found').do.replace(/"notes":\[.*?\]/, () => '"notes":' + JSON.stringify(notes())), ms: 900 }],
  [from(P, 'first page', { name: 'reader', hidden: false, ms: 9000 } /* (the hint at the first book has gone by then) */)],
];
function notes() { return /## [\d.]+\n\n((?:- .*\n)+)/.exec(fs.readFileSync(path.join(__dirname, '../CHANGELOG.md'), 'utf8').replace(/\r/g, ''))[1].trim().split('\n').map((l) => l.slice(2)); }
// a book in PDF, printed by the browser itself: the beginning of Walden (Thoreau, 1854)
function book(dir) {
  const f = path.join(dir, 'walden.html'), pdf = path.join(dir, 'Walden.pdf');
  fs.writeFileSync(f, `<!doctype html><meta charset="utf-8"><title>Walden</title><style>@page { size: 6in 8.1in; margin: 0.55in 0.6in; } body { font: 12.4pt/1.52 Georgia, serif; margin: 0; } h1 { font-size: 21pt; text-align: center; margin: 0 0 2pt; } h2 { font: italic 12pt Georgia, serif; text-align: center; margin: 0 0 12pt; } p { margin: 0; text-align: justify; text-indent: 1.4em; } p.a { text-indent: 0; } p.a::first-letter { font-size: 41pt; float: left; line-height: 0.82; padding: 3pt 5pt 0 0; } svg { display: block; margin: 0 auto 12pt; }</style>
<svg width="300" height="104" viewBox="0 0 300 104"><rect width="300" height="104" fill="#ececec"/><circle cx="218" cy="30" r="13" fill="#fff"/><path d="M0 70 L52 34 L88 58 L132 24 L190 66 L236 44 L300 72 V104 H0Z" fill="#b5b5b5"/><path d="M0 84 Q80 74 150 82 T300 80 V104 H0Z" fill="#6f6f6f"/><g fill="#2b2b2b"><path d="M30 92 l9 -34 l9 34z"/><path d="M46 96 l11 -42 l11 42z"/><path d="M70 94 l7 -26 l7 26z"/><path d="M246 94 l9 -36 l9 36z"/><path d="M262 98 l11 -44 l11 44z"/></g><path d="M0 95 H300 V104 H0Z" fill="#2b2b2b"/></svg>
<h1>Where I Lived, and What I Lived For</h1><h2>Walden, by Henry David Thoreau</h2>
<p class="a">I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived. I did not wish to live what was not life, living is so dear; nor did I wish to practise resignation, unless it was quite necessary.</p>
<p>I wanted to live deep and suck out all the marrow of life, to live so sturdily and Spartan-like as to put to rout all that was not life, to cut a broad swath and shave close, to drive life into a corner, and reduce it to its lowest terms.</p>
<p>Our life is frittered away by detail. An honest man has hardly need to count more than his ten fingers, or in extreme cases he may add his ten toes, and lump the rest. Simplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand; instead of a million count half a dozen, and keep your accounts on your thumb-nail.</p>
<p>Time is but the stream I go a-fishing in. I drink at it; but while I drink I see the sandy bottom and detect how shallow it is. Its thin current slides away, but eternity remains.</p>`);
  execFileSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--user-data-dir=' + path.join(dir, 'edge'), '--no-pdf-header-footer', '--print-to-pdf=' + pdf, 'file:///' + f.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 40000 });
  return pdf;
}
const INK = ['home', 'today', 'notes', 'calendar', 'wall', 'quick-settings', 'flashcards', 'settings'];

fs.mkdirSync(OUT, { recursive: true });
const run = (list, look) => new Promise((done) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kindleos-readme-')), f = path.join(dir, 'scenes.js');
  fs.writeFileSync(f, 'module.exports = ' + JSON.stringify([TIDY].concat(list)));
  const books = list.some((s) => s.name === 'reader') ? ['--books=' + book(dir)] : [];
  const p = spawn(process.execPath, [path.join(__dirname, 'scene.js'), f, '--sample', '--plain', '--out=' + path.join(dir, 'out')].concat(look, more, books), { stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.on('data', (d) => process.stdout.write(String(d).split('\n').filter((l) => /^(✗|    )/.test(l)).map((l) => l + '\n').join('')));
  p.on('exit', () => {
    for (const s of list.filter((x) => !x.hidden)) { const a = path.join(dir, 'out', s.name + '.png'); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(OUT, s.name + (look.length ? '-ink' : '') + '.png')); else console.log('no picture: ' + s.name); }
    fs.rmSync(dir, { recursive: true, force: true }); done();
  });
});
const want = (s) => !ONLY.length || ONLY.indexOf(s.name) >= 0, old = SHOTS.filter(want), half = Math.ceil(old.length / 2);
Promise.all([old.slice(0, half), old.slice(half)].concat(NEW.filter((l) => l.some((s) => !s.hidden && want(s)))).filter((l) => l.length).map((l) => run(l, []))
  .concat(ONLY.length ? [] : [run(SHOTS.filter((s) => INK.indexOf(s.name) >= 0), ['--theme=ink'])])).then(() => console.log('pictures in ' + OUT));

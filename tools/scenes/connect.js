// Your computer (js/pc.js): the page that connects it, in Claude, in Local AI and over the page
// that asked; a computer that sleeps; Settings › Your computer in each state. Made up: nothing is
// asked on the network. node tools/scene.js tools/scenes/connect.js [--scale=1.4 --big] --out=DIR
var NOW = 'Date.now()';
const STUB = "if (!window.__pc) { (function (g, p) { KOS.get = function (u, cb, o) { if (/^.api.computer(\\?|$)/.test(u)) return void setTimeout(function () { cb(null, JSON.parse(JSON.stringify(window.__pc))); }, 30); " +
  "if (u === '/api/claude/status') return void cb(null, { paired: window.__pc.paired, bridge: 'http://192.168.1.20:8018' }); " +
  "if (/^.api.ai(\\?|$)/.test(u)) return void cb(null, { computer: window.__ai, week: { asked: {} }, waiting: 0 }); " +
  "if (u === '/api/ask') return g.call(KOS, u, function (e, d) { if (d) d.ways = []; cb(e, d); }, o); " +
  "if (u === '/api/mdsync') return void cb(null, { on: false, at: 0, folder: '', notes: 0, tasks: 0, paired: window.__pc.paired }); " +
  "return g.apply(KOS, arguments); }; KOS.post = function (u, b, cb) { if (u === '/api/claude/find') return; if (u === '/api/computer/check') return void setTimeout(function () { cb(null, JSON.parse(JSON.stringify(window.__check || window.__pc))); }, 300); return p.apply(KOS, arguments); }; })(KOS.get, KOS.post); }";
const pcIs = (o) => STUB + 'window.__pc = ' + JSON.stringify(o) + '; window.__ai = ' + JSON.stringify(o.paired ? { paired: true, ready: true, model: 'Qwen 3.5 2B', state: 'asleep' } : { paired: false }) + ';';
const NONE = { paired: false, address: '' };
const HERE = { paired: true, address: '192.168.1.20:8018', host: 'study', version: '0.3.0', state: 'here', ms: 12, seen: 1798300000000, since: 1797300000000, claude: { on: true, there: true }, folder: 'Notes' };
const st = (looking, found) => "KOS.events.emit('bridges', " + JSON.stringify({ looking, found }) + ');';
const pc = (n, host, o) => ({ address: '192.168.1.' + n + ':8018', host, open: !!o, version: '0.3.0' });
const end = "(function () { var a = document.querySelectorAll('#view .body'), b = a[a.length - 1]; if (b) b.scrollTop = 99999; })();";
const home = 'KOS.shell.home(true);';
const settings = (o) => home + pcIs(o) + "KOS.shell.launch('settings', { section: 'computer', only: true });";
const need = "KOS.shell.launch('notes'); setTimeout(function () { KOS.computer.need({ what: 'Send to the computer', head: 'Send it to your computer', icon: 'upload', line: 'kosbridge, a small program there, adds the highlight to a file for its book, in the Markdown folder you choose.' }, function () {}); }, 500);";
module.exports = [
  { name: 'claude, looking', do: pcIs(NONE) + "KOS.shell.launch('claude');", ms: 900 },
  { name: 'claude, looking, the end', do: end },
  { name: 'claude, found', do: st(false, [pc(20, 'study', true)]) },
  { name: 'claude, none', do: st(false, []) },
  { name: 'claude, none, the end', do: end },
  { name: 'claude, many', do: st(false, [pc(20, 'study', true), pc(9, ''), pc(12, 'the-computer-with-the-longest-name-in-the-house-upstairs')]) },
  { name: 'claude, typed', do: "KOS.drive.click(KOS.drive.find({ text: 'Type the address', anywhere: true }));" },
  { name: 'over a page, found', do: home + pcIs(NONE) + need + "setTimeout(function () { " + st(false, [pc(20, 'study', true)]) + " }, 1100);", ms: 1700 },
  { name: 'forgot this kindle', do: home + pcIs(Object.assign({}, HERE, { state: 'forgot' })) + need, ms: 1200 },
  { name: 'asleep', do: home + pcIs(Object.assign({}, HERE, { state: 'away' })) + need, ms: 1200 },
  { name: 'something else answers', do: home + pcIs(Object.assign({}, HERE, { state: 'strange' })) + need, ms: 1200 },
  { name: 'local ai, no computer', do: home + pcIs(NONE) + "KOS.kv('computer').del('convos'); KOS.shell.launch('computer');", ms: 900 },
  { name: 'settings, connected', do: settings(HERE), ms: 900 },
  { name: 'settings, connected, the end', do: end },
  { name: 'settings, the line tested', do: "document.querySelector('#view .body').scrollTop = 0; tap('Test the line');", ms: 700 },
  { name: 'settings, no answer', do: settings(Object.assign({}, HERE, { state: 'away', claude: { on: false, there: true }, folder: '' })) + "setTimeout(function () { tap('Test the line'); }, 600);", ms: 1500 },
  { name: 'settings, forgot', do: settings(Object.assign({}, HERE, { state: 'forgot', claude: null, version: '' })), ms: 900 },
  { name: 'settings, a long name', do: settings(Object.assign({}, HERE, { host: 'the-computer-with-the-longest-name-in-the-house-upstairs', version: '', claude: { on: true, there: false }, folder: 'All my notes of the last twenty years' })), ms: 900 },
  { name: 'settings, another computer', do: "tap('Connect another computer'); setTimeout(function () { " + st(false, [pc(20, 'study', true), pc(12, 'attic')]) + end + " }, 700);", ms: 1300 },
  { name: 'settings, another one: the one connected now', do: settings(HERE) + "setTimeout(function () { tap('Connect another computer'); setTimeout(function () { " + st(false, [pc(20, ''), pc(12, '')]) + " }, 500); }, 700);", ms: 2000 },
  { name: 'settings, another one, the end', do: end },
  { name: 'settings, none', do: settings(NONE), ms: 900 },
  { name: 'settings, none, the end', do: end },
  { name: 'settings, the list', do: home + pcIs(HERE) + "KOS.shell.launch('settings'); setTimeout(function () { var a = document.querySelectorAll('#view .r-title'), i; for (i = 0; i < a.length; i++) if (a[i].textContent === 'Your computer') a[i].scrollIntoView(false); }, 500);", ms: 1100 },
  { name: 'the markdown folder', do: home + pcIs(NONE) + "KOS.shell.launch('settings', { section: 'mdsync', only: true });", ms: 900 },
  { name: 'ask, nobody', do: home + "KOS.ask.look(); setTimeout(function () { KOS.ask.open('A light burned in it, and the boats ran home before dark.', 'The harbour, chapter 3'); }, 400);", ms: 1100 },
  { name: 'the assistants', do: home + pcIs(HERE) + "KOS.shell.launch('settings', { section: 'ai', only: true });", ms: 1100 },
  // the keyboard is up and the list above its field grows, then shrinks: the text cursor and the field stay together
  { name: 'typing, the list grows', do: home + pcIs(NONE) + "KOS.shell.launch('claude'); setTimeout(function () { " + st(true, []) + " var f = document.querySelector('#view input[placeholder=\"123456\"]'); f.focus(); setTimeout(function () { " +
    st(false, [pc(20, 'study', true), pc(9, ''), pc(12, 'attic')]) + " }, 700); }, 700);", ms: 2300 },
  { name: 'typing, the list shrinks', do: st(true, []), ms: 700 },
];
module.exports.made = { pcIs, NONE, HERE }; // (for connect-memory.js)

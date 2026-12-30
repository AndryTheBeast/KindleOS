// Your folder and Your files (js/yours.js), made up: nothing is asked of a computer, nothing is moved.
// node tools/scene.js tools/scenes/folder.js [--scale=1.4 --big] [--theme=ink] --out=DIR
const STUB = "if (!window.__yo) { (function (g, p) { window.__yo = true; KOS.get = function (u, cb, o) { var m = u === '/api/folder' ? window.__fold : u === '/api/user' ? window.__mine : null; if (m) return void setTimeout(function () { cb(null, JSON.parse(JSON.stringify(m))); }, 30); " +
  "if (/^.api.computer(\\?|$)/.test(u)) return void setTimeout(function () { cb(null, { paired: window.__fold.paired, address: '192.168.1.20:8018', host: 'study', version: '0.4.0', state: 'here', ms: 9, seen: 1798300000000, since: 1797300000000, claude: { on: true, there: true }, folder: 'Notes' }); }, 30); " +
  "return g.apply(KOS, arguments); }; KOS.post = function (u, b, cb) { if (/^.api.(folder|user)/.test(u)) return void (cb && cb(null, { ok: true, files: 12, moved: 12, stayed: 0 })); return p.apply(KOS, arguments); }; })(KOS.get, KOS.post); }";
const at = (day, h, m) => +new Date(2026, 11, day, h, m);
const LAST = [['Books/The Grey Water.epub', 30, 9, 12], ['Books/Row of books/A good one with a rather long name that needs two lines.epub', 30, 9, 11], ['Documents/Bills/Water.pdf', 29, 21, 3], ['Pictures/Hills.png', 29, 21, 2], ['Calendars/Harbour.ics', 27, 8, 30], ['Books/Harbour tales.epub', 27, 8, 29], ['Documents/Letter.epub', 27, 8, 28]]
  .map((x, i) => ({ i: 'f' + i, p: 'kindleos/user/' + x[0], s: 400000, m: 1, h: 'x', at: at(x[1], x[2], x[3]) }));
const BASE = { paired: true, on: true, off: false, old: false, folder: 'My Kindle', state: '', now: null, waiting: 0, trouble: 0, asks: 0, full: 0, last: LAST, files: 34, error: '', at: at(30, 9, 12) };
const F = (names) => ['Books', 'Documents', 'Articles', 'Pictures', 'Screenshots', 'Sketches', 'Notes', 'Calendars', 'Music'].map((n) => ({ name: n, path: 'kindleos/user/' + n, files: names[n] ? names[n][0] : 0, bytes: names[n] ? names[n][1] : 0 }));
const MINE = { root: 'kindleos/user', folders: F({ Books: [21, 48e6], Documents: [6, 9e6], Articles: [3, 240000], Pictures: [1, 58000], Screenshots: [8, 900000], Notes: [1, 900], Calendars: [1, 3000] }).concat([{ name: 'Row of my own with a long name', path: 'kindleos/user/Row', files: 2, bytes: 80000 }]), older: [], left: 0, away: 'KindleOS files', boot: false };
const OLDER = [{ name: 'Screenshots', path: 'documents/screenshots', files: 14, bytes: 1e6 }, { name: 'Articles', path: 'documents/Articles', files: 1, bytes: 1e5 }];
const home = 'KOS.shell.home(true);';
const set = (f, m) => home + STUB + 'window.__fold = ' + JSON.stringify(Object.assign({}, BASE, f)) + '; window.__mine = ' + JSON.stringify(Object.assign({}, MINE, m)) + ';';
const folder = (f) => set(f, {}) + "KOS.shell.launch('settings', { section: 'folder', only: true });";
const files = (m) => set({}, m) + "KOS.shell.launch('settings', { section: 'files', only: true });";
const end = "(function () { var a = document.querySelectorAll('#view .body'), b = a[a.length - 1]; if (b) b.scrollTop = 99999; })();";
const NOW = { name: 'Books/The Winter Book.epub', done: 13e6, size: 30e6, n: 3, of: 12, up: false };
module.exports = [
  { name: 'folder', do: folder({}), ms: 900 },
  { name: 'folder, the end', do: end },
  { name: 'folder, all of them', do: "tap('Show all 7');" + end },
  { name: 'folder, coming and much to say', do: folder({ state: 'coming', now: NOW, waiting: 4, trouble: 2, asks: 1, full: 120e6 }), ms: 900 },
  { name: 'folder, one goes there', do: folder({ state: 'going', now: { name: 'Notes/Idea.md', done: 0, size: 900, n: 1, of: 1, up: true } }), ms: 900 },
  { name: 'folder, away', do: folder({ error: 'Your computer didn’t answer. Is it awake, with kosbridge open?' }), ms: 900 },
  { name: 'folder, nothing yet', do: folder({ last: [], files: 0 }), ms: 900 },
  { name: 'folder, off', do: folder({}) + "KOS.settings.apply({ pcfolder: { off: true } });", ms: 900 },
  { name: 'folder, off there', do: "KOS.settings.apply({ pcfolder: { off: false } });" + folder({ on: false }), ms: 900 },
  { name: 'folder, none chosen', do: folder({ on: false, folder: '', last: [], files: 0 }), ms: 900 },
  { name: 'folder, none chosen, the end', do: end },
  { name: 'folder, older kosbridge', do: folder({ on: false, folder: '', old: true, last: [], files: 0 }), ms: 900 },
  { name: 'folder, no computer', do: folder({ paired: false, on: false, folder: '', last: [], files: 0 }), ms: 900 },
  { name: 'files', do: files({}), ms: 900 },
  { name: 'files, the end', do: end },
  { name: 'files, nothing yet', do: files({ folders: F({}) }), ms: 900 },
  { name: 'files, older ones', do: files({ older: OLDER }) + 'setTimeout(function () { ' + end + ' }, 600);', ms: 1100 },
  { name: 'files, bring them?', do: "tap('Bring them here');", ms: 500 },
  { name: 'files, some wait outside', do: files({ folders: F({}), left: 43 }), ms: 900 },
  { name: 'leaving', do: files({ boot: true }) + "setTimeout(function () { tap('Before you remove KindleOS'); }, 600);", ms: 1300 },
  { name: 'leaving, the end', do: end },
  { name: 'leaving, they are out', do: files({ folders: F({}), left: 43 }) + "setTimeout(function () { tap('Before you remove KindleOS'); }, 600);", ms: 1300 },
  { name: 'your computer', do: set({}, {}) + "KOS.shell.launch('settings', { section: 'computer', only: true });", ms: 1100 },
  { name: 'top bar', do: home + "KOS.events.emit('folder', " + JSON.stringify(Object.assign({}, BASE, { state: 'coming', now: NOW })) + ");", ms: 5200 },
  { name: 'top bar, over', do: "KOS.events.emit('folder', " + JSON.stringify(BASE) + ");", ms: 600 },
];

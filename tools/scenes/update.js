// Settings > About > Update KindleOS, from made-up statuses: nothing is asked
// or fetched. node tools/scene.js tools/scenes/update.js [--scale=1.4 --big] …
const open = "KOS.api = (function (a) { return function (m, p) { if (p.indexOf('/api/update') !== 0) return a.apply(this, arguments); }; })(KOS.api); KOS.get = (function (g) { return function (p) { if (p !== '/api/update') return g.apply(this, arguments); }; })(KOS.get); KOS.shell.launch('settings', { section: 'update', only: true });";
const st = (o) => 'KOS.update.take(' + JSON.stringify(Object.assign({ version: '0.1.0', build: '04bce91fbb3ff06a', test: false, can: true, look: true, looked: 1766700000000, found: null, state: '', done: 0, total: 0, error: '', last: null, prev: null }, o)) + ');';
const found = { version: '0.2.0', date: '2026-12-26', size: 9748480, at: 1766700000000, notes: ['KindleOS updates itself over the Wi-Fi: it looks once a day and installs only when you say so', 'The reader opens Kindle books without a lock (MOBI, AZW3), comics and PDF', 'Mark a whole sentence, then translate it or ask Claude or Gemini about it', 'The Kindle finds your computer by itself: type the code and Claude is there'] };
const page = "document.querySelector('.page') && /Update KindleOS/.test(document.querySelector('#view').textContent)";
module.exports = [
  { name: 'none', do: open + st({}), wait: page },
  { name: 'never', do: st({ looked: 0 }) },
  { name: 'byhand', do: st({ can: false, looked: 0, version: '0.2.0-dev', test: true }) },
  { name: 'failed', do: st({ error: 'The update isn’t signed by KindleOS’s maker, so nothing was installed.' }) },
  { name: 'found', do: st({ found: found }) },
  { name: 'found-back', do: st({ found: found, error: 'Not enough room: the update needs 58 MB and 12 MB are free.', prev: { version: '0.0.9', build: 'x', at: 1766600000000, loses: false, newer: false } }) },
  { name: 'asking', do: st({ found: found, state: 'fetching' }) },
  { name: 'loading', do: st({ found: found, state: 'fetching', done: 3355443, total: 9748480 }) },
  { name: 'checking', do: st({ found: found, state: 'unpacking' }) },
  { name: 'ready', do: "KOS.shell.halfDone = function () { return true; };" + st({ found: found, state: 'ready' }) },
  { name: 'covered', do: st({ found: found, state: 'swapping' }) },
  { name: 'back', do: st({ prev: { version: '0.1.0', build: 'x', at: 1766600000000, loses: true, newer: false }, version: '0.2.0' }) },
  { name: 'back-ask', do: "tap('Go back to KindleOS')" },
  { name: 'back-ask-off', do: "tap('Cancel')" },
  { name: 'told', do: st({ version: '0.2.0', last: { ok: true, kind: 'update', from: '0.1.0', to: '0.2.0', at: 5, notes: found.notes, seen: false } }), ms: 500 },
  { name: 'told-off', do: "tap('OK')" },
  { name: 'taken-back', do: st({ last: { ok: false, kind: 'update', from: '0.1.0', to: '0.2.0', at: 6, why: 'its pages didn’t come up', seen: false } }), ms: 500 },
  { name: 'taken-back-off', do: "tap('OK')" },
  { name: 'about', do: st({ found: found }) + "KOS.shell.launch('settings', { section: 'about', only: true });", ms: 900 },
];

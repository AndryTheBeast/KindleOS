// Claude > Connect, from made-up searches: nothing is asked on the network.
// node tools/scene.js tools/scenes/connect.js [--scale=1.4 --big] --out=DIR
const open = "KOS.get = (function (g) { return function (p, cb) { if (p === '/api/claude/status') return cb(null, { paired: false, bridge: '192.168.1.20:8018' }); return g.apply(this, arguments); }; })(KOS.get); KOS.post = (function (g) { return function (p) { if (p === '/api/claude/find') return; return g.apply(this, arguments); }; })(KOS.post); KOS.shell.launch('claude');";
const st = (looking, found) => "KOS.events.emit('bridges', " + JSON.stringify({ looking, found }) + ');';
const pc = (n, host, o) => ({ address: '192.168.1.' + n + ':8018', host, open: !!o, version: '0.2.0' });
const page = "/Claude runs on your computer/.test(document.querySelector('#view').textContent)";
const end = "(function () { var b = document.querySelector('#view .page-body') || document.querySelector('#view .body'); if (b) b.scrollTop = 99999; })();";
module.exports = [
  { name: 'looking', do: open, wait: page },
  { name: 'found', do: st(false, [pc(20, 'study', true)]) },
  { name: 'found-end', do: end },
  { name: 'none', do: st(false, []) },
  { name: 'many', do: st(false, [pc(20, 'study', true), pc(9, ''), pc(12, 'the-computer-with-the-longest-name-in-the-house-upstairs')]) },
  { name: 'typed', do: "KOS.drive.click(KOS.drive.find({ text: 'Type the address', anywhere: true }));" },
];

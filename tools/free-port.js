// A free port on this computer for a throwaway simulator or browser, a random
// one: what the system hands out (listen on 0) came back a second later for the
// next tool started beside it, and that one then photographed the first one's
// screen, in the first one's look (23 Dec).
// Nobody listens on it yet when it is handed out, so it is also written down:
// two of a sweep's four workers once drew the same number, drove one and the
// same browser, and Highlights' second picture was the Library (24 Dec).
const net = require('net'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const DIR = path.join(os.tmpdir(), 'kindleos-ports'), KEEP = 3 * 3600 * 1000;
function mine(p) {
  const f = path.join(DIR, String(p));
  try { if (Date.now() - fs.statSync(f).mtimeMs > KEEP) fs.unlinkSync(f); } catch (e) { /* nobody's */ }
  try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return true; } catch (e) { return false; }
}
module.exports = async () => {
  fs.mkdirSync(DIR, { recursive: true });
  for (;;) {
    const p = crypto.randomInt(20000, 48000);
    if (mine(p) && await new Promise((res) => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(p, '127.0.0.1', () => s.close(() => res(true))); })) return p;
  }
};

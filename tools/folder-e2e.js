// The computer's folder from end to end: kosbridge's real window and bridge in a trial folder, the
// simulator's kernel as the Kindle, and made-up files that go there and come back.
//
//   node tools/folder-e2e.js [OUT] [--dark] [--wide=480] [--exe=PATH]
//
// Nothing outside the trial's folders is touched. It is a test: it fails when a step doesn't do
// what it should. (The rules by themselves: bridge/prep and bridge/folder_test.go. The Kindle's
// pages for it: ui/js/selftest/48-folder.js.)
'use strict';
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
require('./temp-clean.js')(); require('./fresh-kernel.js')();
const freePort = require('./free-port.js'), { ask, zip, open, hands } = require('./window-page.js');
const dark = process.argv.includes('--dark'), given = process.argv.slice(2).filter((a) => !a.startsWith('--')), repo = path.join(__dirname, '..');
const wide = +((process.argv.find((a) => a.startsWith('--wide=')) || '=480').split('=')[1]);
const made = (process.argv.find((a) => a.startsWith('--exe=')) || '').slice(6);
const trial = fs.mkdtempSync(path.join(os.tmpdir(), 'kosbridge-folder-')), sim = path.join(trial, 'sim'), us = path.join(sim, 'devroot', 'us'), my = path.join(trial, 'My Kindle');
const out = path.resolve(given[0] || path.join(os.tmpdir(), 'kosbridge-trial-folder-pictures'));
let bad = 0; const t0 = Date.now();
const ok = (yes, what) => { if (typeof yes === 'string') { what += ': ' + yes; yes = false; } console.log((yes ? '✓ ' : '✗ ') + what + (process.env.TIMES ? ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)' : '')); if (!yes) bad++; return yes; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms) => { const end = Date.now() + (ms || 15000); let v; while (Date.now() < end) { v = await f(); if (v === true) return ok(true, what); await sleep(120); } return ok(false, what + ': ' + JSON.stringify(v) + (await dump())); };
let dump = async () => '';

// ------------------------------------------------ made-up files
const WORDS = 'the lamp stood on the table and the wind went round the house as it did every night when the boats came in from the grey water with their nets half full and nobody spoke of the winter that was near although all of them had seen the birds go over'.split(' ');
const story = (seed, n) => { let s = ''; for (let i = 0; i < n; i++) { const w = []; for (let k = 0; k < 14; k++) w.push(WORDS[(seed * 7 + i * 13 + k * (1 + (seed + i) % 3)) % WORDS.length]); s += w[0][0].toUpperCase() + w.join(' ').slice(1) + ' ' + 'ab'.repeat(1 + (seed + i) % 4) + '. '; } return s.trim(); };
const epub = (title, author, parts, extra) => zip([{ name: 'mimetype', data: Buffer.from('application/epub+zip') }, { name: 'META-INF/container.xml', data: Buffer.from('<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>') },
  { name: 'c.opf', data: Buffer.from('<package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + title + '</dc:title><dc:creator>' + author + '</dc:creator><dc:language>en</dc:language></metadata><manifest>' + parts.map((x, i) => '<item id="i' + i + '" href="p' + i + '.xhtml" media-type="application/xhtml+xml"/>').join('') + '</manifest><spine>' + parts.map((x, i) => '<itemref idref="i' + i + '"/>').join('') + '</spine></package>') }]
  .concat(parts.map((x, i) => ({ name: 'p' + i + '.xhtml', data: Buffer.from('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>' + x + '</body></html>') })), extra || []));
// as a bad conversion of a PDF leaves a book: a page's number and the book's name in the middle of sentences
const badBook = () => { let s = '', page = 11; for (let c = 1; c <= 5; c++) { s += '<h2>Chapter ' + c + '</h2>'; for (let k = 0; k < 7; k++) { const w = story(c * 20 + k, 14).split(' '); let i = w.length >> 1; while (/\.$/.test(w[i - 1]) || /^[A-Z]/.test(w[i])) i++; s += '<p>' + w.slice(0, i).join(' ') + '</p><p>' + page++ + '</p><p>THE GREY WATER</p><p>' + w.slice(i).join(' ') + '</p>'; } } return s; };
const docx = (paras) => zip([{ name: '[Content_Types].xml', data: Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>') }, { name: 'word/document.xml', data: Buffer.from('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paras.map((x) => '<w:p><w:r><w:t>' + x + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>') }]);
const pdf = () => { const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>', '<</Length 44>>stream\nBT /F 18 Tf 40 300 Td (A made-up letter) Tj ET\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']; let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const n = s.length; s += (i + 1) + ' 0 obj' + o + 'endobj\n'; return n; }), x = s.length; s += 'xref\n0 6\n0000000000 65535 f \n' + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF'; return Buffer.from(s, 'latin1'); };
const png = (w, h, f) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y), i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; } const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + d.length)) >>> 0, 8 + d.length); return b; }; const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const hills = png(1600, 1100, (x, y) => { const ridge = (k) => 420 + k * 170 + 90 * Math.sin(x / (170 + 60 * k) + k * 2) + 40 * Math.sin(x / 61 + k); if ((x - 1180) ** 2 + (y - 230) ** 2 < 9000) return [250, 236, 180]; for (let k = 3; k >= 0; k--) if (y > ridge(k)) return [150 - k * 38, 160 - k * 34, 150 - k * 22]; return [120 + y / 6, 170 + y / 9, 225]; });
const ics = (name) => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:' + name + '\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:The boats come in\r\nDTSTART:20270103T100000Z\r\nDTEND:20270103T110000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';

(async () => {
  fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(trial, 'claude'), { recursive: true });
  const exe = path.join(trial, 'kosbridge-download' + (process.platform === 'win32' ? '.exe' : ''));
  if (made) fs.copyFileSync(made, exe); else execFileSync('go', ['build', '-trimpath', '-o', exe, '.'], { cwd: path.join(repo, 'bridge'), env: Object.assign({}, process.env, { CGO_ENABLED: '0' }) });
  const env = Object.assign({}, process.env, { KOSBRIDGE_FOLDER_PACE: '700' }); delete env.KOSBRIDGE_AI;
  const w = spawn(exe, ['window', '--trial', trial], { stdio: ['pipe', 'pipe', 'inherit'], env });
  const url = await new Promise((done) => { let s = ''; w.stdout.on('data', (d) => { s += d; if (/\n/.test(s)) done(s.trim()); }); });
  const errors = [], p = await open(trial, errors, { wide, dark });
  const { shot, text, see, tap, on } = hands(p, { out, ok });
  // the Kindle
  fs.mkdirSync(sim, { recursive: true }); fs.cpSync(path.join(repo, 'ui'), path.join(sim, 'ui'), { recursive: true });
  fs.mkdirSync(path.join(sim, 'config'), { recursive: true }); fs.writeFileSync(path.join(sim, 'config/settings.json'), JSON.stringify({ setupDone: true, deviceName: 'Ada’s Kindle' }));
  const kport = await freePort(); let kosd = null;
  const plug = async (extra) => { kosd = spawn(path.join(repo, 'kernel/kosd.exe'), ['-sim', '-root', sim, '-addr', '127.0.0.1:' + kport], { stdio: 'ignore', env: Object.assign({}, process.env, { KOS_OFFLINE: '1', KOS_DROP_ADDR: '127.0.0.1:' + (await freePort()) }, extra) }); for (let i = 0; i < 80; i++) { if ((await ask(kport, 'GET', '/api/folder')).status === 200) return; await sleep(150); } ok(false, 'the simulator didn’t start'); };
  const k = async (method, where, body) => (await ask(kport, method, where, body)).body, sync = () => k('POST', '/api/folder/now', {});
  const kset = (key, value) => k('POST', '/api/settings', { [key]: value });
  const there = (rel) => fs.existsSync(path.join(us, rel)), put = (rel, data) => { const f = path.join(my, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); }, inFolder = (rel) => { try { return fs.readFileSync(path.join(my, rel)).toString(); } catch (e) { return null; } };
  dump = async () => { const f = (await ask(cfg.port, 'GET', '/admin/folder', null, { 'X-Bridge-Token': cfg.token })).body; return !f || !f.list ? '' : '\n   ' + f.list.map((r) => r.group + ' ' + r.dir + '/' + r.name + ': ' + r.text).concat(f.log.slice(0, 8).map((l) => '> ' + l.text)).join('\n   '); };
  const choose = (label, value) => p.evaluate((a) => { const e = document.querySelector('select[aria-label="' + a[0] + '"]'); if (!e) return false; e.focus(); e.value = a[1]; e.dispatchEvent(new Event('change')); return true; }, [label, value]);
  let cfg = null;
  await plug();
  await p.goto(url);
  await see(/A folder for the Kindle\s+Books, pictures, documents and calendars you put into it go to the Kindle/, 'the set-up says that there can be a folder');
  await tap('Set up');
  await see(/On the Kindle, open Settings › Your computer and type/, 'set up', 25000);
  cfg = JSON.parse(fs.readFileSync(path.join(trial, 'home/config.json'))); const pair = JSON.parse(fs.readFileSync(path.join(trial, 'home/pair.json')));
  ok((await ask(kport, 'POST', '/api/claude/pair', { address: '127.0.0.1:' + cfg.port, code: pair.code })).status === 200, 'the Kindle is paired');
  await sync(); await sleep(700);
  let v = await k('GET', '/api/folder');
  ok(v.paired === true && v.on === false && v.error === '', 'before there is a folder the Kindle knows of none, and that is no error');

  // ---------------------------------------------- choosing it
  await tap('Set up the folder');
  await see(/A folder for the Kindle[\s\S]*Books are put right[\s\S]*Your files in it are never changed/, 'its page says what it does'); await shot('none');
  ok(!fs.existsSync(my), 'nothing is made before a folder is chosen');
  await tap('Choose another folder');
  await see(/Choose a folder[\s\S]*In it/i, 'folders to choose from'); await shot('choose');
  await p.evaluate(() => { document.querySelector('input').value = 'Somewhere'; return true; }); await tap('Make the folder');
  await see(/Somewhere[\s\S]*No folders in it/, 'one is made, and looked into');
  await tap('Back'); await tap('Make “My Kindle”');
  await see(/Your folder for the Kindle[\s\S]*In step with the Kindle/, 'the usual one is made');
  ok(['Books', 'Pictures', 'Documents', 'Calendars'].every((d) => fs.existsSync(path.join(my, d))) && !fs.existsSync(path.join(my, 'Music')), 'with a folder for each kind that is sent');
  await shot('empty');

  // ---------------------------------------------- a file of each kind
  put('Books/The Grey Water.epub', epub('The Grey Water', 'A. Nobody', [badBook()]));
  put('Books/Series/A good one.epub', epub('A good one', 'B. Somebody', [1, 2, 3, 4].map((c) => '<h2>Chapter ' + c + '</h2>' + [1, 2, 3, 4, 5, 6].map((n) => '<p>' + story(c * 9 + n, 9) + '</p>').join(''))));
  put('Books/Harbour tales.txt', 'Chapter 1\n\n' + story(3, 20) + '\n\nChapter 2\n\n' + story(5, 20) + '\n');
  put('Documents/Letter.docx', docx(['Dear Ada,', story(8, 6), 'Yours, B.'])); put('Documents/Bills/Water.pdf', pdf());
  put('Pictures/Hills.png', hills); put('Calendars/Harbour.ics', ics('Harbour')); put('Music/song.mp3', 'ID3'); put('Documents/table.xlsx', 'PK');
  put('Books/Locked.epub', epub('Locked', 'The Shop', ['x'], [{ name: 'META-INF/encryption.xml', data: Buffer.from('<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><CipherData><CipherReference URI="p0.xhtml"/></CipherData></EncryptedData></encryption>') }]));
  await see(/It carries the shop’s lock/, 'the locked book is told of'); await shot('first');
  await sync();
  const want = ['Books/The Grey Water.epub', 'Books/Series/A good one.epub', 'Books/Harbour tales.epub', 'Documents/Letter.epub', 'Documents/Bills/Water.pdf', 'Pictures/Hills.png', 'Calendars/Harbour.ics'].map((x) => 'kindleos/user/' + x);
  await until(async () => { const l = want.filter((x) => !there(x)); return l.length ? l : true; }, 'each went to its place on the Kindle', 40000);
  await see(/On the Kindle \(7\)/i, 'and the window says so');
  ok(!there('kindleos/user/Books/Locked.epub') && !there('kindleos/user/Music/song.mp3'), 'the locked one and the music stay');
  ok(fs.readFileSync(path.join(us, want[1])).equals(fs.readFileSync(path.join(my, 'Books/Series/A good one.epub'))), 'the well-made book went as it is, byte for byte');
  await shot('there');
  for (const f of want.slice(0, 5)) { const b = await ask(kport, 'GET', '/api/book?path=' + encodeURIComponent(f)); ok(b.status === 200, 'it opens there: ' + path.basename(f) + (b.status === 200 ? '' : ' ' + b.text)); }
  const grey = (await k('GET', '/api/book?path=' + encodeURIComponent(want[0]))), partText = (await ask(kport, 'GET', '/api/book/part?n=1&path=' + encodeURIComponent(want[0]))).text;
  ok(grey.title === 'The Grey Water' && grey.toc.length === 5 && partText.length > 500 && !/THE GREY WATER/.test(partText) || JSON.stringify([grey.title, grey.toc, partText.slice(0, 300)]), 'its pages’ heads and numbers are gone, its five chapters are there');
  ok((await k('GET', '/api/calendar/feeds')).feeds ? JSON.stringify(await k('GET', '/api/calendar/feeds')).includes('Harbour') : JSON.stringify(await k('GET', '/api/calendar/feeds')).includes('Harbour'), 'the calendar shows among the Kindle’s calendars');
  await sync(); await sleep(1500);
  ok((await k('GET', '/api/folder')).files === 7, 'the Kindle knows of seven files');

  // ---------------------------------------------- one file's page
  await tap('About The Grey Water.epub');
  await see(/What was put right[\s\S]*35 page numbers taken out of the text[\s\S]*35 page headings/i, 'what was put right in the book'); await shot('book');
  await tap('Send the original instead'); await see(/Make it ready again/, 'the original instead'); await sync();
  await until(() => fs.readFileSync(path.join(us, want[0])).equals(fs.readFileSync(path.join(my, 'Books/The Grey Water.epub'))) || 'another', 'the original is there now');
  await tap('Make it ready again'); await see(/Send the original instead/, 'and ready again');
  await tap('Back'); await tap('About Hills.png');
  await until(() => p.evaluate(() => [...document.querySelectorAll('canvas')].filter((c) => c.width > 300).length === 2), 'a picture as it is and as it goes'); await shot('picture');
  await tap('Back');

  // ---------------------------------------------- a book that is open; a reading place that is kept
  await sync(); await sleep(1200);
  await k('POST', '/api/book/reading', { path: want[2] }); const tales = fs.readFileSync(path.join(us, want[2]));
  await k('POST', '/api/kv/library/places', { [want[2]]: { p: 0, o: 33 } });
  put('Books/Harbour tales.txt', 'Chapter 1\n\n' + story(4, 20) + '\n\nChapter 2\n\n' + story(6, 20) + '\n\nChapter 3\n\nThe end.\n');
  await sleep(1500); await sync();
  await see(/It lies open on the Kindle: the new one comes when it is closed/, 'a book that is open waits', 20000);
  fs.renameSync(path.join(my, 'Books/Series'), path.join(my, 'Books/Row of books'));
  await sync();
  await until(() => there('kindleos/user/Books/Row of books/A good one.epub') && !there(want[1]), 'a renamed folder is renamed there', 25000);

  // ---------------------------------------------- doubled, changed there, deleted here
  fs.copyFileSync(path.join(my, 'Documents/Bills/Water.pdf'), path.join(my, 'Documents/Water again.pdf'));
  await see(/The same as Documents\/Bills\/Water\.pdf: it goes only once/, 'a double goes once', 20000);
  fs.unlinkSync(path.join(my, 'Pictures/Hills.png'));
  await see(/1 file was deleted here\. Delete it on the Kindle too\?/, 'deleted here: it asks', 20000); await shot('question');
  ok(there(want[5]), 'and nothing went meanwhile');
  await sync(); await until(async () => (await k('GET', '/api/folder')).asks === 1 || (await k('GET', '/api/folder')).asks, 'the Kindle says that a question waits');
  await tap('Delete them on the Kindle'); await sync();
  await until(() => !there(want[5]), 'Delete: it is gone there');
  ok((await k('GET', '/api/fs/trash')).files === 1, 'into the Kindle’s trash');

  // ---------------------------------------------- places
  fs.mkdirSync(path.join(us, 'documents/Papers'), { recursive: true }); await sync(); await sleep(1500);
  await tap('How it works'); await see(/Where things go, and how[\s\S]*Where they go on the Kindle[\s\S]*How they are made ready/i, 'the page of the rules');
  ok(await choose('Where documents go', 'documents/Papers'), 'documents get another place'); await sync();
  await until(() => there('documents/Papers/Bills/Water.pdf') && there('documents/Papers/Letter.epub') && !there(want[4]), 'they are moved there', 25000);
  await see(/documents › Papers/, 'and the page says it'); await shot('places'); await tap('Back');

  // ---------------------------------------------- from the Kindle
  const mine = (rel, s) => { const f = path.join(us, 'kindleos/user', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  mine('Notes/Idea.md', '# An idea'); mine('Sketches/Boat.png', png(60, 40, () => [0, 0, 0])); await sync();
  await until(() => inFolder('From the Kindle/Notes/Idea.md') === '# An idea' && fs.existsSync(path.join(my, 'From the Kindle/Sketches/Boat.png')), 'what is made on the Kindle comes here', 25000);
  await until(() => p.evaluate(() => /Idea\.md came from the Kindle|Boat\.png came from the Kindle/.test(document.body.innerText)), 'and the window tells of it');

  // ---------------------------------------------- a pulled plug, a bridge that stops
  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), require('crypto').randomBytes(30 << 20)]);
  put('Documents/Big.pdf', big); await sleep(2500);
  const coming = path.join(us, 'kindleos/user/.coming'), part = () => { try { return Math.max(0, ...fs.readdirSync(coming).map((f) => fs.statSync(path.join(coming, f)).size)); } catch (e) { return 0; } };
  await k('POST', '/api/book/reading', { path: want[2] }); // (a book is open: it takes a rest after each piece)
  await sync(); for (let i = 0; i < 300 && part() < 3 << 20; i++) await sleep(20);
  await see(/Big\.pdf[\s\S]{0,30}On its way/, 'it is on its way'); await shot('coming');
  kosd.kill(); await sleep(400); const had = part();
  ok(had >= 3 << 20 && had < big.length && !there('documents/Papers/Big.pdf'), 'the plug is pulled at ' + (had >> 20) + ' of 30 MB: no half file has a name');
  await plug(); await k('POST', '/api/book/reading', { path: want[2] }); await sync(); // (the page tells a kernel that began anew)
  await until(() => there('documents/Papers/Big.pdf') && fs.readFileSync(path.join(us, 'documents/Papers/Big.pdf')).equals(big), 'it goes on, and is whole', 40000);
  await sync(); await sleep(1500);
  ok(fs.readFileSync(path.join(us, want[2])).equals(tales), 'the open book is still the old one');
  await k('POST', '/api/book/reading', { path: '' });
  await until(() => !fs.readFileSync(path.join(us, want[2])).equals(tales), 'closed: it is the new one now', 6000);
  ok((await k('GET', '/api/book?path=' + encodeURIComponent(want[2]))).toc.length === 3, 'with its third chapter');
  ok((await k('GET', '/api/kv/library/places'))[want[2]].o === 33 || JSON.stringify(await k('GET', '/api/kv/library/places')), 'and its reading place is where it was');
  await tap('Back'); await tap('Running'); await see(/kosbridge isn’t running/, 'the bridge stops', 20000);
  await sync(); await until(async () => { const x = await k('GET', '/api/folder'); return /computer/.test(x.error) || x.error; }, 'the Kindle says that the computer is away');
  put('Documents/Later.pdf', Buffer.concat([pdf(), Buffer.from('%later')]));
  await tap('Start it'); await see(/Your folder for the Kindle/, 'and starts', 20000); await sleep(3500); await sync();
  await until(() => there('documents/Papers/Later.pdf'), 'what was put in meanwhile goes', 25000);
  await tap('Open the folder’s page');

  // ---------------------------------------------- a full Kindle; a folder that is gone
  if ((await ask(kport, 'POST', '/api/sim/storage', { freeMB: 40 })).status === 200) {
    put('Documents/More.pdf', Buffer.concat([pdf(), Buffer.from('%more')])); await sleep(1500); await sync();
    await see(/The Kindle is full: [\d.]+ [MK]B are missing/, 'a full Kindle is told of', 20000); await shot('full');
    await k('POST', '/api/sim/storage', { freeMB: 9000 }); await sync(); await sleep(500); await sync();
    await until(() => there('documents/Papers/More.pdf'), 'with room again it goes', 25000);
  } else ok(false, 'the simulator can’t play a full Kindle');
  const files = () => { const l = []; (function w2(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) w2(path.join(d, e.name)); else l.push(path.relative(us, path.join(d, e.name))); })(us); return l.filter((f) => !/\.coming/.test(f)).sort().join('\n'); };
  const before = files(); fs.renameSync(my, my + ' away');
  await see(/The folder isn’t there\s+Is it on a stick/, 'the folder is gone', 20000); await shot('gone'); await sync(); await sleep(1500);
  ok(files() === before, 'nothing changes on the Kindle'); fs.renameSync(my + ' away', my);
  await see(/In step with the Kindle[\s\S]*On the Kindle \(\d+\)/i, 'and it is back', 20000);
  for (const [label, want2] of [['Put books right', 'clean'], ['Ask the local AI', 'ai'], ['Fill the screen', 'fill'], ['Turn wide pictures', 'turn'], ['Pictures for E-Ink', 'picsRaw'], ['What you make there', 'up'], ['Its backups', 'backups']]) {
    if (want2 === 'clean') await tap('How it works');
    const now = await on(label); await tap(label); for (let i = 0; i < 40 && (await on(label)) === now; i++) await sleep(60);
    const other = await on(label); if (label !== 'Pictures for E-Ink' && label !== 'Put books right') { await tap(label); for (let i = 0; i < 40 && (await on(label)) !== now; i++) await sleep(60); }
    if (other === now) ok(false, 'the switch “' + label + '” does nothing');
    if (label === 'Pictures for E-Ink') { ok(!(await text()).includes('Fill the screen'), 'without E-Ink pictures there is nothing to choose about them'); }
    if (label === 'Put books right' || label === 'Pictures for E-Ink') { await tap(label); for (let i = 0; i < 40 && (await on(label)) !== now; i++) await sleep(60); }
  }
  ok(await choose('Pictures lighter or darker', '1') && await choose('A file you delete here', 'keep'), 'the choices'); await sleep(900);
  { const c = JSON.parse(fs.readFileSync(path.join(trial, 'home/folder.json'))); ok(c.pics.tone === 1 && c.gone === 'keep' && c.clean && c.ai && c.up && c.backups && !c.picsRaw && !c.pics.fill && !c.pics.turn, 'and every switch is as it was, the choices kept'); }
  await tap('Back');

  // ---------------------------------------------- dropped, switched off, stopped
  const dropped = await p.evaluate(() => { try { const d = new DataTransfer(); d.items.add(new File(['%PDF-1.4 dropped'], 'Dropped.pdf')); d.items.add(new File(['x'], '.hidden')); document.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); return 'dropped ' + d.files.length; } catch (e) { return e.message; } }); if (dropped !== 'dropped 2') ok(false, 'dropping: ' + dropped);
  await see(/1 file couldn’t be taken\s+\.hidden: a file of that name isn’t taken/, 'files dropped on the window'); await shot('dropped'); await tap('OK');
  ok(inFolder('Documents/Dropped.pdf') === '%PDF-1.4 dropped', 'they are in the folder');
  await tap('The folder'); await see(/Switched off\s+Nothing goes or comes/, 'switched off'); await sync(); await sleep(900);
  ok((await k('GET', '/api/folder')).on === false, 'the Kindle knows'); await tap('The folder'); await see(/In step with the Kindle/, 'and on');
  const log = await text(); ok(!log.includes('undefined') && !log.includes('NaN') && !log.includes('null'), 'no word on the page is a mistake'); await shot('all');
  const now = files(); await tap('Stop using a folder'); await see(/All files stay where they are/, 'stopping asks'); await tap('Stop'); await see(/A folder for the Kindle/, 'stopped');
  await sync(); await sleep(1200); ok(files() === now && inFolder('Documents/Dropped.pdf') !== null, 'and every file stayed, here and there');
  ok(errors.filter((e) => !/ERR_CONNECTION|Failed to load|NetworkError/.test(e)).length === 0, 'no errors in the page' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));

  await tap('Remove kosbridge'); await tap('Remove'); await see(/Connect your Kindle/, 'kosbridge is removed', 20000);
  ok(inFolder('Documents/Dropped.pdf') !== null && !fs.existsSync(path.join(trial, 'home/prepared')), 'the folder stays, what was made of it goes');
  const over = new Promise((r) => kosd.on('close', r)); kosd.kill(); await over; w.stdin.end(); await sleep(500); await p.close(); w.kill();
  setTimeout(() => { try { fs.rmSync(trial, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { console.log('left behind: ' + trial); } console.log((bad ? bad + ' wrong' : 'all right') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s; pictures in ' + out); process.exit(bad ? 1 : 0); }, 1200);
})().catch((e) => { console.log('✗ ' + e.stack); process.exit(1); });

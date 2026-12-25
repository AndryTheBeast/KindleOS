// A small web site with one of everything the Browser draws: folded menus,
// titles, lists, a table, a quote, code, pictures of every size, a form with
// every kind of field, a long page, a file and pages that show nothing.
//   require('./web-pages.js')() → { url, close }        (used by page-sweep.js)
// The simulator refuses addresses of this computer unless it runs with
// KOS_WEB_LOCAL=1.
'use strict';
const http = require('http'), { gray16 } = require('./png.js');
const shade = (w, h) => gray16({ w, h, g: Uint8Array.from({ length: w * h }, (_, i) => 90 + Math.round(120 * (i % w + Math.floor(i / w)) / (w + h))) });
const para = (n, s) => Array.from({ length: n }, (_, i) => `<p>${s} ${i + 1}. The harbour was quiet, and the old captain counted the steps to the bridge and back again, as on <a href="/story">the night of the storm</a>.</p>`).join('');
const PAGES = {
  '/': ['Harbour Gazette', `<nav><ul><li><a href="/story">Story</a></li><li><a href="/long">Long</a></li><li><a href="/form">Sign in</a></li><li><a href="/none">Program</a></li></ul></nav>
<h1>Harbour Gazette</h1><p>Read <a href="/story">the storm story</a>, or <a href="/story#end">its end</a>. Go <a href="#foot">down</a>.</p>
<img src="/300x200.png" width="300" height="200" alt="The harbour"><p class="cap">The harbour in the morning.</p>
<h2>Boats in today</h2><table><tr><th>Boat</th><th>In</th><th>Out</th></tr><tr><td>Aurora</td><td>6:10</td><td>18:00</td></tr><tr><td><a href="/story">Bright Star</a></td><td>7:45</td><td>stays</td></tr></table>
<h3>What to bring</h3><ul><li>A coat</li><li>Bread, and <a href="/long">the long list</a><ul><li>rye</li><li>white</li></ul></li></ul><ol><li>Go down the steps</li><li>Wait for the bell</li></ol>
<blockquote><p>The sea gives back what it is given.</p></blockquote><pre>tide  06:12  1.4 m
tide  12:40  4.9 m</pre><hr><form action="/form"><input name="q" placeholder="Search the Gazette"><button>Search</button></form><h2 id="foot">The foot</h2>${para(5, 'Last')}
<footer><a href="/a">About</a> <a href="/b">Contact</a> <a href="/c">Privacy</a> <a href="/d">Terms</a></footer>`],
  '/story': ['The storm - Harbour Gazette', `<nav><a href="/">Home</a> <a href="/long">Long</a> <a href="/form">In</a> <a href="/none">X</a></nav><article><h1>The storm</h1><p><img src="/1200x500.png" alt="A wide picture"></p>${para(9, 'Story')}<h2 id="end">The end</h2>${para(5, 'End')}</article>`],
  '/form': ['Sign in', `<h1>Sign in</h1><form method="post" action="/story"><label>Name</label><input name="who" value="Ada" aria-label="Name"><label>Password</label><input type="password" name="pw" placeholder="Password"><select name="lang" aria-label="Language"><option value="en">English</option><option value="it">Italiano</option></select>
<p><input type="checkbox" name="keep" value="yes" checked aria-label="Keep me signed in"> Keep me signed in</p><p><input type="radio" name="day" value="sat" checked aria-label="Saturday"> Saturday <input type="radio" name="day" value="sun" aria-label="Sunday"> Sunday</p><textarea name="note" placeholder="A note"></textarea><input type="submit" value="Sign in"> <input type="submit" name="b" value="Cancel"></form>`],
  '/long': ['A page long enough for more than one part, with a long title too', `<h1>The long page</h1>${para(700, 'Line')}`],
  '/none': ['A program', '<div id="app"></div>']
};
module.exports = () => new Promise((done) => {
  const s = http.createServer((q, r) => {
    const at = q.url.split('?')[0], pic = /^\/(\d+)x(\d+)\.png$/.exec(at), p = PAGES[at];
    if (pic) { r.setHeader('Content-Type', 'image/png'); return r.end(shade(+pic[1], +pic[2])); }
    if (at === '/maps.zip') { r.setHeader('Content-Type', 'application/zip'); return r.end(Buffer.alloc(3000)); }
    r.statusCode = p ? 200 : 404; r.setHeader('Content-Type', 'text/html; charset=utf-8');
    r.end(`<!DOCTYPE html><title>${p ? p[0] : 'Not here'}</title><body>${p ? p[1] : '<h1>Not here</h1><p>The Gazette has no such page.</p>'}</body>`);
  });
  s.listen(0, '127.0.0.1', () => done({ url: 'http://127.0.0.1:' + s.address().port, close: () => s.close() }));
});

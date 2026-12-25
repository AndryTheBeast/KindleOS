/* Settings › Markdown folder: notes and tasks with a folder of Markdown files
 * on the computer, through kosbridge. The self-test's sandbox kernel is never
 * paired with kosbridge, so this checks the page, the switch (a setting) and
 * what Sync now says without a bridge. The merging (both sides, conflicts,
 * deletions, the tasks file) is TestMarkdownSync in the kernel; a real folder
 * through the stand-in kosbridge is checked by hand in the round's check.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily;
  ST.alike('settings', /^switch .+$/, 'a switch');

  ST.test('Markdown folder', 'The page, the switch, Sync now without kosbridge; Find', function (t) {
    var st = null;
    t.api('GET', '/api/mdsync', null, function (d) { st = d; return (d.on === false && typeof d.paired === 'boolean') || JSON.stringify(d); })
      .launch('settings')
      .tap('Markdown folder')
      .until(function () { return D.bar() === 'Markdown folder'; }, 'the page')
      .see('Keep your notes and tasks in step with a folder of Markdown files on your computer')
      .see('KindleOS Tasks.md')
      .see('kosbridge sync path/to/your/vault')
      .see('Nothing is deleted on the computer')
      .until(function () { return ST.textIn().indexOf(st && st.paired ? 'Not synced yet' : 'Not paired with kosbridge') >= 0 || 'no pairing line'; }, 'it says whether kosbridge is paired')
      .tap('Sync now')
      .toast(/^(Pair with kosbridge first|Can’t reach kosbridge|no folder to sync|Synced: )/)
      .tap('switch Sync')
      .setting('mdsync.on', function (v) { return v === true; })
      .tap('switch Sync')
      .setting('mdsync.on', function (v) { return v === false; })
      .api('POST', '/api/mdsync/now', {}, function (d, s) { return s === 502 || s === 200 || 'now: ' + s; })
      .back()
      .until(function () { return D.bar() === 'Settings' || /^Settings/.test(D.bar()); }, 'Settings')
      .see('Markdown folder');
  });
})();

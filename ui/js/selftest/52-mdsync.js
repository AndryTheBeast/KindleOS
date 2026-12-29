/* Settings › Markdown folder: notes and tasks with a folder of Markdown files
 * on the computer, through kosbridge: the page with no computer connected.
 * Connecting one from there, Sync now and the switch with a computer are in
 * 63-yourpc.js (the stand-in kosbridge has a folder). The merging (both sides, conflicts,
 * deletions, the tasks file) is TestMarkdownSync in the kernel; a real folder
 * through the stand-in kosbridge is checked by hand in the round's check.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily;
  ST.alike('settings', /^switch .+$/, 'a switch');

  ST.test('Markdown folder', 'The page without a computer, what Sync now needs, off', function (t) {
    t.api('POST', '/api/claude/unpair', {}, function (d) { return d.ok === true; })
      .api('GET', '/api/mdsync', null, function (d) { return (d.on === false && d.paired === false) || JSON.stringify(d); })
      .launch('settings')
      .tap('Markdown folder')
      .until(function () { return D.bar() === 'Markdown folder'; }, 'the page')
      .see('Keep your notes and tasks in step with a folder of Markdown files on your computer')
      .see('KindleOS Tasks.md')
      .see('kosbridge sync path/to/your/vault')
      .see('Nothing is deleted on the computer')
      .see('No computer connected')
      .tap('No computer connected').see('Pairing code', 9000).tap('Back')
      .until(function () { return D.bar() === 'Markdown folder' || D.bar(); }, 'the page again')
      .api('POST', '/api/mdsync/now', {}, function (d, s) { return s === 502 && /Settings › Your computer/.test(d.error) || s + ' ' + JSON.stringify(d); })
      .back()
      .until(function () { return D.bar() === 'Settings' || /^Settings/.test(D.bar()); }, 'Settings')
      .see('Markdown folder');
  });
})();

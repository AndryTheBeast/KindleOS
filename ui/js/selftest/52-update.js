/* Settings › About › Update KindleOS (ui/js/update.js, kernel/update.go) on the
 * sandbox's stand-in for the releases: one that is newer, none, a wrong
 * signature, no answer; the download with Stop, waiting for a half-written page,
 * the still page, what is said afterwards (once), Go back and the daily look.
 * The sandbox replaces no files: that is TestSwap… in the kernel, and the lab's
 * install on the Kindle, which uses the same script.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.ex) return;
  var X = ST.ex, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Update', name, fn, o); };
  function lines(el) { return ST.norm((el || ST.layer()).textContent); }
  function put(t, args) { return t.kernel('update', args || {}, function () { return true; }); }
  function open(t) { return t.launch('settings', { section: 'update', only: true }).until(function () { return X.title() === 'Update KindleOS'; }, 'the page', 9000); }
  function status(t, f) { return t.api('GET', '/api/update', null, f); }
  function idle(d) { return d.state === '' || d.state; }
  function clean(t) { return put(t, {}).until(function () { return !KOS.readers.covered; }, 'nothing covers the page', 20000); }
  // (the note that comes after an update waits for a free screen)
  function away(t, words) {
    return t.until(function () { return KOS.ui.hasOverlay() && lines().indexOf(words) >= 0 || lines(); }, 'it says how it went', 20000)
      .tap('OK').noOverlay().until(function () { var l = KOS.update.status().last; return !!l && l.seen === true; }, 'marked as read');
  }

  T('Looks, tells what is new, downloads, updates and says so once', function (t) {
    clean(t);
    open(t).see('Not looked yet').see('This Kindle has KindleOS')
      .tap('Look now')
      .until(function () { return lines().indexOf('KindleOS 9.9.9') >= 0; }, 'the new version', 15000)
      .see('What’s new').see('KindleOS updates itself over the Wi-Fi').see(/26\sDecember.*400 KB|26\sDecember.*0\.4 MB/)
      .see('a backup is made first');
    status(t, function (d) { return d.found && d.found.version === '9.9.9' && d.can === true || JSON.stringify(d); });
    // it is in the notifications, and Find leads here
    t.until(function () { return KOS.notify.items().some(function (n) { return n.id === 'update:9.9.9'; }); }, 'a notification', 15000);
    t.tap('Update now')
      .until(function () { return KOS.readers.who === 'update'; }, 'the still page', 20000)
      .ok(function () { return /starts again by itself/.test(document.querySelector('.covered-page').textContent); }, 'it says what happens');
    away(t, 'KindleOS 9.9.9');
    status(t, function (d) { return d.last.ok && d.last.to === '9.9.9' && d.last.seen && !d.found || JSON.stringify(d); });
    t.api('GET', '/api/backups', null, function (d) { return d.backups.some(function (b) { return b.kind === 'update'; }) || 'no backup was made'; });
    t.wait(600).ok(function () { return !KOS.ui.hasOverlay(); }, 'said once').see('KindleOS is up to date');
    clean(t);
  }, { timeout: 120000 });

  T('Stop while it downloads; a page half written holds it up; Start twice', function (t) {
    clean(t); put(t, { net: 'slow' });
    open(t).tap('Look now').until(function () { return !!ST.find('Update now'); }, 'it is there', 15000)
      .tap('Update now').see('Downloading').see('Nothing has changed yet')
      .until(function () { return /\d.* of 0\.4 MB/.test(lines()) || lines(); }, 'how far it is', 15000)
      .api('POST', '/api/update/start', {}, function (d, s) { return s === 409 || s; })
      .api('POST', '/api/update/back', {}, function (d, s) { return s === 409 || s; })
      .tap('Stop')
      .until(function () { return ST.find('Update now') && !ST.find('Stop') ? true : JSON.stringify(KOS.update.status()).replace(/"notes":\[[^\]]*\]/, '') + ' ' + ST.norm(ST.layer().textContent).slice(0, 300); }, 'as before', 9000);
    status(t, function (d) { return idle(d) && d.error === '' && !d.last || JSON.stringify(d); });
    // an answer that is late (the Kindle's own page has seen it) changes nothing
    t.ok(function () {
      var now = KOS.update.status(), late = U.extend(U.extend({}, now), { n: now.n - 1, state: 'fetching', total: 5 });
      KOS.update.take(late);
      return KOS.update.status() === now && !!ST.find('Update now') && !ST.find('Stop');
    }, 'a late answer is old news');
    t.api('POST', '/api/update/look', {}, function (d, s) { return s === 200 || s; }).until(function () { return KOS.update.status().state !== 'looking'; }, 'it has looked', 9000);
    t.api('POST', '/api/update/stop', {}, function (d, s) { return s === 409 || s; })
      .api('POST', '/api/update/go', {}, function (d, s) { return s === 409 || s; });
    // half written: it waits, and begins when the page is left
    put(t, {});
    var old;
    t['do']('a page is half filled in', function () { old = KOS.shell.halfDone; KOS.shell.halfDone = function () { return true; }; })
      .api('POST', '/api/update/start', {}, function (d, s) { return s === 200 || s; });
    t.until(function () { return KOS.update.status().state === 'ready' || KOS.update.status().state; }, 'it waits', 20000)
      .wait(2500).ok(function () { return KOS.update.status().state === 'ready' && !KOS.readers.covered; }, 'still waiting').see('page with something unsaved')
      ['do']('the page is saved', function () { KOS.shell.halfDone = old; })
      .until(function () { return KOS.readers.who === 'update'; }, 'then it begins', 9000);
    away(t, 'KindleOS 9.9.9');
    clean(t);
  }, { timeout: 120000 });

  T('No release, no answer, a wrong signature: said plainly, nothing done', function (t) {
    clean(t); put(t, { net: 'none' });
    open(t).tap('Look now').see('no release to download yet').tap('OK').noOverlay().see('The last time');
    put(t, { net: 'down' });
    t.tap('Look now').see(/503|answer/).tap('OK').noOverlay();
    put(t, { net: 'unsigned' });
    t.tap('Look now').see('isn’t signed by KindleOS’s maker').tap('OK').noOverlay();
    status(t, function (d) { return !d.found && !d.last && idle(d) || JSON.stringify(d); });
    clean(t);
  });

  T('Taken back: why; Go back to the version before; the daily look', function (t) {
    clean(t); t.home(); put(t, { last: 'failed' });
    t.until(function () { return KOS.ui.hasOverlay(); }, 'it says so by itself', 15000).see('The update was taken back').see('its pages didn’t come up').see('Nothing of yours is lost');
    away(t, 'taken back');
    put(t, { prev: '0.0.9' });
    open(t).tap(/^Go back to KindleOS 0\.0\.9/).see('Your notes, settings and apps stay').tap('Cancel').noOverlay()
      .tap(/^Go back to KindleOS 0\.0\.9/).tap('Go back')
      .until(function () { return KOS.readers.who === 'update'; }, 'the still page', 20000);
    away(t, 'KindleOS 0.0.9 is back');
    t.tap('switch Look every day').setting('update.look', function (v) { return v === false; })
      .tap('switch Look every day').setting('update.look', function (v) { return v === true; });
    // About leads here, and says when there is a new one
    t.launch('settings', { section: 'about', only: true }).until(function () { return X.title() === 'About'; }, 'About').tap('Update KindleOS').until(function () { return X.title() === 'Update KindleOS'; }, 'the page');
    clean(t);
  }, { timeout: 120000 });
})();

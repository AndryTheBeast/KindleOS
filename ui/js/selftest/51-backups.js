/* Backups: Settings › Backup & restore and the kernel's /api/backups*:
 * back up now, the list, restore (it reloads), delete, the daily backup, and
 * copying backups off the Kindle to the stand-in WebDAV folder and GitHub,
 * with every mistake a person can make on the way. Uses ST.ex (50-settings.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.ex) return;
  var X = ST.ex, S = KOS.settings, seek = X.seek;
  var T = function (name, fn, o) { ST.test('Backups', name, fn, o); };
  var DAV_PH = 'https://cloud.example.com/remote.php/dav/files/me/Kindle';

  // a backup's row is named by its date and time: one control
  ST.alike('settings', /^[A-Z][a-z]{2} # [A-Z][a-z]{2}( #)?, #:#( [AP]M)?$/, 'a backup');

  function backups(cb) { KOS.get('/api/backups', function (e, d) { cb(e ? [] : (d && d.backups) || []); }); }
  // the rows of the Backups list (the last boxed list on the page)
  function rows() {
    var ls = ST.layer().querySelectorAll('.list.boxed');
    var l = ls.length > 1 ? ls[ls.length - 1] : null;
    return l ? l.querySelectorAll('.row') : [];
  }
  function openBackups(t) {
    return X.openSettings(t, 'Backup & restore');
  }
  // what the stand-ins were asked, from this kind
  function fixtures(t, what, check) {
    return t.kernel('fixtures-log', {}, function (r) {
      var l = (r && r.data) || [];
      return check(l) ? true : what + ' (log: ' + JSON.stringify(l.slice(-5)).slice(0, 300) + ')';
    });
  }
  function count(l, kind, method, re) {
    var n = 0;
    for (var i = 0; i < l.length; i++) if (l[i].kind === kind && l[i].method === method && re.test(String(l[i].path))) n++;
    return n;
  }
  // the copy page's status line
  function status() {
    var ps = ST.layer().querySelectorAll('p.small.muted');
    for (var i = 0; i < ps.length; i++) if (/^(Copying…|Last |Nothing copied yet\.|the |add |GitHub|couldn)/.test(ST.norm(ps[i].textContent))) return ST.norm(ps[i].textContent);
    return '';
  }
  function copyNow(t, want, toast) {
    t.tap(/Copy the newest backup now$/)
      .until(function () { return want.test(status()); }, 'the status says ' + want, 10000);
    if (toast) t.toast(toast);
    return t;
  }
  // the note under a secret field
  function secretNote(ph) {
    var f = X.field(ph), box = f;
    while (box && box.parentNode && !(box.style && box.style.marginBottom === '1rem')) box = box.parentNode;
    var n = box && box.querySelector('.small.muted');
    return n ? ST.norm(n.textContent) : '';
  }
  function forgetBtn(ph) {
    var f = X.field(ph), box = f;
    while (box && box.parentNode && !(box.style && box.style.marginBottom === '1rem')) box = box.parentNode;
    var bs = box ? box.getElementsByTagName('button') : [];
    return bs.length ? bs[bs.length - 1] : null;
  }

  T('Back up now, the list and the daily backup switch', function (t) {
    var before = 0, info = null;
    X.begin(t);
    // start from none, to see the empty list
    t.step('remove the backups there are', function (done) {
      backups(function (l) {
        var n = l.length;
        if (!n) return done();
        for (var i = 0; i < l.length; i++) {
          KOS.api('DELETE', '/api/backups/' + encodeURIComponent(l[i].name), null, function () { if (--n === 0) done(); });
        }
      });
    });
    openBackups(t)
      .see('No backups yet')
      .tap(/Back up now$/)
      .toast(/^Backed up \d+ items$/)
      .until(function () { return rows().length === 1; }, 'the backup is listed')
      .step('the kernel lists it', function (done) {
        backups(function (l) {
          info = l[0];
          if (l.length !== 1 || info.kind !== 'manual' || !/^kindleos-\d{4}-\d\d-\d\d-\d{6}-manual\.json$/.test(info.name)) return done('listed: ' + JSON.stringify(l));
          if (!(info.items > 0 && info.apps > 0 && info.size > 0)) return done('an empty backup: ' + JSON.stringify(info));
          done();
        });
      })
      .ok(function () {
        var sub = ST.norm(rows()[0].querySelector('.r-sub').textContent);
        return sub.indexOf('Manual · ' + info.items + ' items · ') === 0;
      }, 'the row says Manual, how many items and the size')
      .ok(function () { return ST.textIn(rows()[0]).indexOf(KOS.time.clock(new Date(info.created + KOS.time.offsetMs))) > -1; }, 'the row has the time it was made, in KindleOS’s time zone')
      .do('count', function () { before = rows().length; })
      // backups are named by the second they are made in: a second one in the
      // same second would replace the first (reported as a kernel bug)
      .wait(1100)
      .tap(/Back up now$/)
      .until(function () { return rows().length === before + 1; }, 'a second backup is listed, newest first')
      // the daily backup
      .tap('switch Back up every day')
      .setting('autoBackup', function (v) { return v === false; })
      .back()
      .ok(function () { return X.rowEnd('Backup & restore') === 'Off'; }, 'the list says Off')
      .tap('Backup & restore')
      .ok(function () { return !X.swOn('Back up every day'); }, 'still off when opened again')
      .tap('switch Back up every day')
      .setting('autoBackup', function (v) { return v === true; })
      .back()
      .ok(function () { return X.rowEnd('Backup & restore') === 'Daily'; }, 'the list says Daily');
    X.end(t);
  });

  T('Delete a backup (asks first)', function (t) {
    var made = null, n = 0;
    t.api('POST', '/api/backups', {}, function (d) { made = d; return !!(d && d.name); });
    openBackups(t)
      .until(function () { n = rows().length; return n > 0; }, 'backups are listed');
    X.tapEl(t, 'open the newest backup', function () { return rows()[0]; })
      .see('Restore this backup')
      .tap('Delete')
      .see('Delete this backup?')
      .tap('Cancel')
      .noOverlay()
      .api('GET', '/api/backups', null, function (d) { return d.backups[0].name === made.name || 'it was deleted on Cancel'; });
    X.tapEl(t, 'open it again', function () { return rows()[0]; })
      .tap('$.scrim')
      .noOverlay();
    X.tapEl(t, 'and again', function () { return rows()[0]; })
      .tap('Delete')
      .tap({ text: 'Delete', 'in': '#overlay' })
      .toast('Deleted')
      .until(function () { return rows().length === n - 1; }, 'the list has one fewer')
      .api('GET', '/api/backups', null, function (d) {
        for (var i = 0; i < d.backups.length; i++) if (d.backups[i].name === made.name) return 'still there';
        return true;
      });
  });

  T('Restore a backup: the data and settings go back, after a backup of now', function (t) {
    X.begin(t);
    t.api('PUT', '/api/kv/stbackup/probe', { v: 1 }, function () { return true; });
    openBackups(t)
      .tap(/Back up now$/)
      .toast(/^Backed up/)
      .api('PUT', '/api/kv/stbackup/probe', { v: 2 }, function () { return true; });
    X.set(t, { owner: 'Changed after the backup' });
    X.tapEl(t, 'open the newest backup', function () { return rows()[0]; })
      .tap('Restore this backup')
      .see(/Settings and the data of \d+ apps go back to/)
      .see('What you have now is backed up first')
      .tap('Cancel')
      .noOverlay()
      .kv('stbackup', 'probe', function (v) { return !!(v && v.v === 2); });
    X.tapEl(t, 'open it again', function () { return rows()[0]; })
      .tap('Restore this backup')
      .tap('Restore')
      .toast('Restored')
      .wait(8000)
      .do('it didn’t reload', function () { return false; });
  }, { reloads: true, after: function (t) {
    t.kv('stbackup', 'probe', function (v) { return !!(v && v.v === 1) || 'the data wasn’t restored'; })
      .setting('owner', function (v) { return v === X.orig('owner'); })
      .ok(function () { return S.get('owner') === X.orig('owner'); }, 'the shell has the restored settings')
      .api('GET', '/api/backups', null, function (d) { return d.backups[0].kind === 'before-restore' || 'no backup of before: ' + d.backups[0].kind; });
    openBackups(t)
      .until(function () { return rows().length && /^Before a restore · /.test(ST.norm(rows()[0].querySelector('.r-sub').textContent)); }, 'the backup of before is listed first')
      .api('DELETE', '/api/kv/stbackup/probe', null, function () { return true; });
    X.end(t);
  } });

  T('Backup errors: a backup gone meanwhile, bad names and methods', function (t) {
    var made = null;
    t.api('POST', '/api/backups', {}, function (d) { made = d; return !!(d && d.name); });
    openBackups(t);
    X.tapEl(t, 'open the newest backup', function () { return rows()[0]; })
      .see('Restore this backup')
      .step('the file goes away meanwhile', function (done) { KOS.api('DELETE', '/api/backups/' + encodeURIComponent(made.name), null, function (e) { done(e ? e.message : null); }); })
      .tap('Restore this backup')
      .tap('Restore')
      .see('Restore failed')
      .tap('OK')
      .noOverlay()
      .ok(function () { return KOS.shell.current === 'settings'; }, 'nothing reloaded')
      .api('POST', '/api/backups/restore', { name: '../config/settings.json' }, function (d, st, err) { return st === 400 && /invalid backup name/.test(err.message) || st + ' ' + (err && err.message); })
      .api('POST', '/api/backups/restore', { name: 'kindleos-missing.json' }, function (d, st) { return st === 400 || 'answered ' + st; })
      .api('GET', '/api/backups/restore', null, function (d, st) { return st === 405 || 'answered ' + st; })
      .api('DELETE', '/api/backups/.hidden.json', null, function (d, st) { return st === 400 || 'answered ' + st; })
      .api('GET', '/api/backups/' + 'kindleos-x.json', null, function (d, st) { return st === 405 || 'answered ' + st; })
      .api('PUT', '/api/backups', {}, function (d, st) { return st === 405 || 'answered ' + st; })
      .api('PUT', '/api/backups/push', {}, function (d, st) { return st === 405 || 'answered ' + st; });
  });

  T('Copy off the Kindle to WebDAV: wrong address, wrong password, then copied', function (t) {
    var url = ST.fixtures + '/dav/kindle';
    X.begin(t);
    X.set(t, { backupPush: { target: 'off', url: '', user: '', repo: '', auto: true } });
    t.api('DELETE', '/api/secrets/backup-webdav-password', null, function () { return true; })
      .api('POST', '/api/backups', {}, function (d) { return !!(d && d.name); });
    openBackups(t)
      .until(function () { return X.rowSub('Copy off the Kindle') === 'Off'; }, 'copying is off')
      .tap('Copy off the Kindle')
      .until(function () { return X.title() === 'Copy off the Kindle'; }, 'the copy page opens')
      .ok(function () { return !X.heading('When') || !X.shown(X.heading('When')); }, 'nothing more to set while it is off')
      .ok(function () { return !X.shown(X.field(DAV_PH)); }, 'no WebDAV fields while it is off')
      .tap('WebDAV')
      .setting('backupPush.target', function (v) { return v === 'webdav'; })
      .until(function () { return X.shown(X.field(DAV_PH)) && X.shown(X.heading('WebDAV folder')) && X.shown(X.heading('When')); }, 'the WebDAV fields show')
      .ok(function () { return !X.shown(X.field('you/kindle-backups')); }, 'no GitHub fields')
      .ok(function () { return secretNote('An app password is best') === 'Not saved yet.' && !X.shown(forgetBtn('An app password is best')); }, 'no password yet')
      // an address that isn't http(s)
      .type(DAV_PH, 'ftp://example.com/kindle', { blur: true })
      .setting('backupPush.url', function (v) { return v === 'ftp://example.com/kindle'; });
    copyNow(t, /^Last try failed \(.+\): the WebDAV address must start with https:\/\/$/, 'Not copied')
      .type(DAV_PH, '  ' + url + '  ', { blur: true })
      .setting('backupPush.url', function (v) { return v === url; })
      .type('$input[placeholder=""]', 'selftest', { blur: true })
      .setting('backupPush.user', function (v) { return v === 'selftest'; })
      // no password, then a wrong one
      ;
    copyNow(t, /the server refused the user or password$/, 'Not copied')
      // the Kindle doesn't answer when it is to be kept: what was typed stays, and leaving the field again keeps it
      ['do']('the next one is not saved', function () {
        var api = KOS.api;
        KOS.api = function (method, path, body, cb) { // (for once: it takes itself away)
          if (method !== 'PUT' || path !== '/api/secrets/backup-webdav-password') return api.apply(KOS, arguments);
          KOS.api = api;
          setTimeout(function () { cb(new Error('no answer')); }, 200);
        };
      })
      .type('An app password is best', 'wrong-password', { blur: true })
      .toast('Couldn’t save it')
      .ok(function () { return X.field('An app password is best').value === 'wrong-password' || 'the field: ' + X.field('An app password is best').value.length + ' letters'; }, 'what was typed is still there')
      .type('An app password is best', 'wrong-password', { blur: true })
      .toast('Saved')
      .until(function () { return secretNote('An app password is best') === 'Saved on this Kindle. Type a new one to replace it.'; }, 'it says the password is saved, with no hint')
      .ok(function () { return X.field('An app password is best').value === '' && X.field('An app password is best').type === 'password'; }, 'the field is emptied, and hides what is typed')
      .api('GET', '/api/secrets/backup-webdav-password', null, function (d) { return d.set === true && JSON.stringify(d).indexOf('wrong-password') < 0 || JSON.stringify(d); });
    copyNow(t, /the server refused the user or password$/, 'Not copied')
      // forget it, then the right one
      .tap('Forget it')
      .toast('Forgotten')
      .until(function () { return secretNote('An app password is best') === 'Not saved yet.' && !X.shown(forgetBtn('An app password is best')); }, 'the password is forgotten')
      .api('GET', '/api/secrets/backup-webdav-password', null, function (d) { return d.set === false || 'still set'; })
      .type('An app password is best', 'selftest-pass', { blur: true })
      .toast('Saved');
    copyNow(t, /^Last copied .+ to http:\/\/127\.0\.0\.1:\d+\/dav\/kindle$/, 'Copied');
    fixtures(t, 'the backup was PUT in the folder', function (l) { return count(l, 'webdav', 'PUT', /^\/dav\/kindle\/kindleos-.+\.json$/) >= 1; })
      .api('GET', '/api/backups/push', null, function (st) { return st.target === 'webdav' && st.lastOk > 0 && !st.lastError && /^kindleos-/.test(st.lastName) || JSON.stringify(st); })
      .api('GET', '/api/settings', null, function (all) { var raw = JSON.stringify(all); return raw.indexOf('selftest-pass') < 0 && raw.indexOf('wrong-password') < 0 || 'a password is in the settings'; })
      // automatic copies
      .tap('switch Copy each new backup')
      .setting('backupPush.auto', function (v) { return v === false; })
      .tap('switch Copy each new backup')
      .setting('backupPush.auto', function (v) { return v === true; })
      .back()
      .until(function () { return /^WebDAV · copied /.test(X.rowSub('Copy off the Kindle') || ''); }, 'Backup & restore says it was copied')
      .tap('Copy off the Kindle')
      .ok(function () { return X.segOn('Where', 'WebDAV') && X.field(DAV_PH).value === url && X.field('').value === 'selftest'; }, 'the page shows what is saved')
      .until(function () { return /^Last copied /.test(status()); }, 'and the last copy')
      .tap('Off')
      .setting('backupPush.target', function (v) { return v === 'off'; })
      .until(function () { return !X.shown(X.field(DAV_PH)) && !X.shown(X.heading('When')); }, 'everything hides again')
      .back()
      .until(function () { return X.rowSub('Copy off the Kindle') === 'Off'; }, 'the row says Off')
      .api('DELETE', '/api/secrets/backup-webdav-password', null, function () { return true; });
    X.end(t);
  }, { timeout: 180000 });

  T('Copy off the Kindle to GitHub: only a private repository, with a good token', function (t) {
    X.begin(t);
    X.set(t, { backupPush: { target: 'off', url: '', user: '', repo: '', auto: true } });
    t.api('DELETE', '/api/secrets/backup-github-token', null, function () { return true; })
      .api('POST', '/api/backups', {}, function (d) { return !!(d && d.name); });
    openBackups(t)
      .tap('Copy off the Kindle')
      .tap('GitHub')
      .setting('backupPush.target', function (v) { return v === 'github'; })
      .until(function () { return X.shown(X.field('you/kindle-backups')) && X.shown(X.heading('Private GitHub repository')); }, 'the GitHub fields show')
      .ok(function () { return !X.shown(X.field(DAV_PH)); }, 'no WebDAV fields')
      .see('Public repositories are refused')
      .type('you/kindle-backups', 'not a repository', { blur: true });
    copyNow(t, /the repository must look like owner\/name$/, 'Not copied')
      .type('you/kindle-backups', 'kindle/backups', { blur: true })
      .setting('backupPush.repo', function (v) { return v === 'kindle/backups'; });
    copyNow(t, /add a GitHub token first$/, 'Not copied')
      .type('github_pat_…', 'not-the-right-token', { blur: true })
      .toast('Saved')
      .until(function () { return secretNote('github_pat_…') === 'Saved on this Kindle (not-…oken). Type a new one to replace it.'; }, 'it shows the token by its first and last letters only');
    copyNow(t, /GitHub refused the token$/, 'Not copied')
      .type('github_pat_…', 'selftest-github-token', { blur: true })
      .until(function () { return secretNote('github_pat_…') === 'Saved on this Kindle (self…oken). Type a new one to replace it.'; }, 'the new token replaced it')
      .ok(function () { return ST.textIn().indexOf('selftest-github-token') < 0; }, 'the token itself is nowhere on the page');
    copyNow(t, /^Last copied .+ to github\.com\/kindle\/backups › kindleos\/backup\.json$/, 'Copied');
    // a second copy updates the same file (GitHub needs the file's current version)
    copyNow(t, /^Last copied /, 'Copied');
    fixtures(t, 'GitHub got the file twice', function (l) { return count(l, 'github', 'PUT', /^\/repos\/kindle\/backups\/contents\/kindleos\/backup\.json$/) >= 2; })
      // a public repository is refused, one that isn't there too
      .type('you/kindle-backups', 'kindle/public', { blur: true });
    copyNow(t, /the repository is public: backups only go to a private one$/, 'Not copied')
      .type('you/kindle-backups', 'kindle/nothing-here', { blur: true });
    copyNow(t, /GitHub can’t find the repository, or the token can’t see it$|GitHub can't find the repository, or the token can't see it$/, 'Not copied')
      .back()
      .until(function () { return X.rowSub('Copy off the Kindle') === 'GitHub · last try failed'; }, 'Backup & restore says the last try failed')
      .api('GET', '/api/settings', null, function (all) { return JSON.stringify(all).indexOf('selftest-github-token') < 0 || 'the token is in the settings'; })
      .tap('Copy off the Kindle')
      .tap('Forget it')
      .toast('Forgotten')
      .api('GET', '/api/secrets/backup-github-token', null, function (d) { return d.set === false || 'still set'; });
    X.end(t);
  }, { timeout: 180000 });
})();

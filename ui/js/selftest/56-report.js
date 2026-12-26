/* Support (ui/js/report.js, kernel/report.go): a bug, an idea and a feature
 * written, looked at and sent (the self-test's kernel writes them into a file:
 * nothing goes out), half written ones kept, one that waits taken back, a build
 * that can't send, the notice after a crash, and that nothing of the owner's is
 * in a report.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, S = KOS.settings, K = ST.kit;
  var T = function (name, fn, o) { ST.test('Support', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  function L() { return ST.layer(); }
  function box() { var b = L().querySelector('.rp-b'); return b ? b.textContent : ''; }
  function has(w) { return function () { return box().indexOf(w) >= 0 || box().slice(0, 300); }; }
  function hasnt(w) { return function () { return box().indexOf(w) < 0 || w + ' is in it'; }; }
  function row(title) { var a = L().querySelectorAll('.row'); for (var i = 0; i < a.length; i++) if (ST.norm(a[i].querySelector('.r-title').textContent) === title) return a[i]; return null; }
  function sub(title) { var r = row(title), s = r && r.querySelector('.r-sub'); return s ? ST.norm(s.textContent) : null; }

  T('A problem: refused half empty, seen word for word, sent; nothing of the owner’s in it', function (t) {
    t.launch('clock').launch('settings', { section: 'support' }).see('Report a problem')
      .tap('Report a problem')
      .ok(function () { return ST.norm(row('Where').querySelector('.r-end').textContent) === 'Clock'; }, 'where: the app before Settings')
      .tap('See what will be sent').toast('Give it a title first')
      .type('e.g. The alarm rings twice', 'ST The alarm rings twice')
      .tap('See what will be sent').toast('Say a little more about it first')
      .type('What happened', 'It rang, and rang.')
      .type('What to do to see it', 'Set one for 07:00')
      .tap('Sometimes')
      .tap('Where').tap({ text: 'Notes', 'in': '#overlay' })
      .ok(function () { return ST.norm(row('Where').querySelector('.r-end').textContent) === 'Notes'; }, 'where: chosen')
      .tap('See what will be sent')
      .until(function () { return !!box(); }, 'what will be sent')
      .see('[Bug] ST The alarm rings twice')
      .ok(has('It rang, and rang.'), 'its words').ok(has('Set one for 07:00'), 'how to see it').ok(has('How often: Sometimes'), 'how often')
      .ok(has('Where: Notes'), 'where').ok(has('Closed by itself in the last 30 days'), 'its crashes').ok(has('KindleOS’s last messages'), 'its messages')
      .ok(function () { return box().indexOf('KindleOS ' + KOS.version) >= 0 || box(); }, 'the version')
      .ok(function () { return hasnt(S.get('owner') || '\u0001')(); }, 'not the owner’s name')
      .ok(function () { return hasnt(S.get('location.name') || '\u0001')(); }, 'nor the place')
      // Change goes back to the form, with everything in it
      .tap('Change').until(function () { return !!row('Where'); }, 'the form again')
      .tap('switch When KindleOS closed by itself').tap('switch KindleOS’s last messages')
      .tap('See what will be sent').until(function () { return !!box(); }, 'again')
      .ok(hasnt('last messages'), 'no messages now').ok(hasnt('Closed by itself'), 'nor crashes')
      .tap('Send')
      .until(function () { return sub('[Bug] ST The alarm rings twice') && /report \d+$/.test(sub('[Bug] ST The alarm rings twice')) || 'it says ' + sub('[Bug] ST The alarm rings twice'); }, 'sent, with its number', 8000)
      .ok(function () { return sub('Report a problem') === 'Something that doesn’t work as it should' || sub('Report a problem'); }, 'nothing half written is left')
      .api('GET', '/api/report', null, function (d) { return d.sim === true && d.waiting.length === 0 && d.sent.length >= 1 && !d.sent[0].body || JSON.stringify(d).slice(0, 300); });
  });

  T('An idea is kept half written; a feature; one that waits is taken back, changed or left', function (t) {
    var real = KOS.get, r = { id: 'w1', kind: 'feature', title: '[Feature] ST A crossword', body: 'With hints.\n', at: Date.now(), error: '' }, sent = [], post = KOS.post;
    t.launch('settings', { section: 'support' }).tap('Send an idea')
      .ok(function () { return !row('KindleOS’s last messages') && !L().querySelector('.seg'); }, 'an idea asks for no messages and no “how often”')
      .type('Your idea', 'ST Two columns').back()
      .until(function () { return sub('Send an idea') === 'Half written, without a title yet' || sub('Send an idea'); }, 'kept')
      .tap('Send an idea').type('e.g. Tasks in two columns', 'ST Columns').back()
      .until(function () { return sub('Send an idea') === 'Half written: “ST Columns”' || sub('Send an idea'); }, 'with its title')
      .tap('Send an idea').ok(function () { return L().querySelector('textarea').value === 'ST Two columns'; }, 'its words are there')
      .type('e.g. Tasks in two columns', '').type('Your idea', '').back()
      .until(function () { return sub('Send an idea') === 'How something could be better' || sub('Send an idea'); }, 'emptied: nothing is kept');
    t['do']('one that waits', function () {
      KOS.get = function (p, cb) { if (p === '/api/report') return cb(null, { can: true, why: '', next: 0, waiting: r ? [r] : [], sent: [] }); return real.apply(KOS, arguments); };
      KOS.post = function (p, b, cb) {
        if (p !== '/api/report/take') return post.apply(KOS, arguments);
        sent.push(b.id); r = null; cb(null, { kind: 'feature', title: 'ST A crossword', what: 'With hints.', steps: '', often: '', part: 'Store', crashes: false, log: false });
      };
    }).launch('settings', { section: 'support' })
      .ok(function () { return sub('[Feature] ST A crossword') === 'On its way' || sub('[Feature] ST A crossword'); }, 'on its way')
      ['do']('GitHub said no', function () { r.error = 'GitHub takes no more reports for the moment'; }).launch('settings', { section: 'support' })
      .ok(function () { return sub('[Feature] ST A crossword') === 'GitHub takes no more reports for the moment' || sub('[Feature] ST A crossword'); }, 'why it waits')
      .tap('[Feature] ST A crossword').see('With hints.').tap('Take it back').toast('It wasn’t sent')
      .until(function () { return !!row('Where') && L().querySelector('textarea').value === 'With hints.'; }, 'the form, with its words')
      .ok(function () { return sent.join() === 'w1' || sent.join(); }, 'taken back once')
      .type('e.g. A crossword app', '').type('What it should do', '')
      ['do']('the real answers again', function () { KOS.get = real; KOS.post = post; });
    t.launch('settings', { section: 'support' }).tap('Ask for a feature').type('e.g. A crossword app', 'ST Crossword').type('What it should do', 'Clues').tap('See what will be sent')
      .until(function () { return !!box(); }, 'what will be sent').tap('Send')
      .until(function () { return !!row('[Feature] ST Crossword'); }, 'sent', 8000);
  });

  T('A build without the key says so and shows the address; a crash is offered, and can be switched off', function (t) {
    var real = KOS.get;
    K.save(t, [], ['reports']);
    t['do']('a build without a key', function () {
      KOS.get = function (p, cb) { if (p === '/api/report') return cb(null, { can: false, why: 'This copy of KindleOS was built without the key that sends reports.', next: 0, waiting: [], sent: [] }); return real.apply(KOS, arguments); };
    }).launch('settings', { section: 'support' }).see('built without the key')
      .ok(function () { return !row('Report a problem'); }, 'nothing to fill in for nothing')
      .tap('Show the QR code').see('Everybody can read what is written there').back()
      ['do']('nobody answers', function () { KOS.get = function (p, cb) { if (p === '/api/report') return cb(new Error('no answer')); return real.apply(KOS, arguments); }; })
      .launch('settings', { section: 'support' }).see('KindleOS didn’t answer')
      ['do']('the real answers again', function () { KOS.get = real; })
      .launch('settings', { section: 'support' })
      .tap('switch Offer to report it').setting('reports.offer', function (v) { return v === false; })
      .tap('switch Offer to report it').setting('reports.offer', function (v) { return v === true; })
      // the notice after a crash leads to the form
      .launch('settings', { section: 'report', kind: 'bug', crash: true }).see('What happened').see('How often').back();
    K.restore(t);
    t.home();
  });
})();

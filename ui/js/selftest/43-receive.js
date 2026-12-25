/* Receive: receiving starts with an address, a PIN and a QR code; a phone
 * (the kernel check drop-phone plays it against this sandbox) sends a note,
 * books, a text, a web article and links; what it sent shows in Receive,
 * opens from there, and is in the Library and Notes. Leaving stops it; so
 * does a stop from elsewhere (Start again); without Wi-Fi it offers to turn
 * it on. Uses ST.mf (40-library.js).
 */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var MF = ST.mf, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Receive', name, fn, o); };

  ST.alike('receive', /^(?!(Back|Try again|Turn on Wi.Fi|Start again|Previous page|Next page|OK|Cancel|field .*|hold .*|\(no label.*)$)/, 'something received');

  function rowStarting(re) {
    var rows = MF.titles();
    for (var i = 0; i < rows.length; i++) if (re.test(rows[i])) return rows[i];
    return null;
  }
  function tapRow(t, re, what) {
    return MF.tapLater(t, function () { return rowStarting(re) || String(re); }, what || 'tap ' + re);
  }
  function backTo(t, id) {
    return t.back().until(function () { return KOS.shell.current === id; }, 'back in ' + id);
  }

  T('Receiving starts: the address, the PIN and a QR code that carries both; leaving stops it', function (t) {
    var s = null;
    t.launch('receive')
      .see('On your phone')
      .api('GET', '/api/drop', null, function (d) { s = d; return d && d.on && /^\d{6}$/.test(d.pin) && d.qr && d.qr.size > 20 ? true : JSON.stringify(d).slice(0, 160); })
      .ok(function () { return ST.layer().querySelector('.rc-pin').textContent === s.pin.slice(0, 3) + ' ' + s.pin.slice(3); }, 'the PIN, in two groups of three')
      .ok(function () { return ST.layer().querySelector('.rc-url').textContent === s.url.replace(/^http:\/\//, '') && /\/drop$/.test(s.url); }, 'the address of the phone page')
      .ok(function () { var p = ST.layer().querySelector('svg.rc-qr path'); return p && p.getAttribute('d') === s.qr.path; }, 'the QR code the kernel made (for the address and the PIN)')
      .ok(function () { return new RegExp('Waiting for your phone · open until ' + KOS.time.clock(new Date(s.until)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(ST.textIn()); }, 'waiting, and until when')
      .see('Nothing yet').see('Books go to the Library, notes to Notes')
      .see('Receiving stops when you leave this screen, after 15 minutes without use, or after 5 wrong PINs.')
      .tap('Back')
      .until(function () { return !KOS.shell.current; }, 'Home')
      .api('GET', '/api/drop', null, function (d) { return d && d.on === false && !d.pin ? true : 'still receiving'; })
      // a new PIN each time
      .launch('receive')
      .see('On your phone')
      .api('GET', '/api/drop', null, function (d) { return d.on && d.pin && d.pin !== s.pin && ST.layer().querySelector('.rc-pin').textContent.replace(' ', '') === d.pin ? true : 'the same PIN again'; });
  });


  T('Something received of each kind opens where it belongs (a calendar opens the Calendar)', function (t) {
    // A calendar can only come from an https address (webcal), which the
    // sandbox can't serve; the screen is given one as the kernel sends it.
    var cal = { kind: 'calendar', name: 'Self-test Calendar', info: 'Subscribed · 3 upcoming events', at: Date.now() };
    t.launch('receive')
      .see('On your phone')
      .api('GET', '/api/drop', null, function (d) {
        d.items = [cal].concat(d.items);
        KOS.events.emit('drop', d);
        return true;
      })
      .see('Self-test Calendar')
      .ok(function () { return MF.rowSub('Self-test Calendar').indexOf('Subscribed · 3 upcoming events') === 0; }, 'what was subscribed');
    tapRow(t, /^Self-test Calendar$/);
    t.until(function () { return KOS.shell.current === 'calendar'; }, 'the Calendar opens');
    backTo(t, 'receive');
  });

  T('Stopped from elsewhere: it says so; Start again gives a new PIN', function (t) {
    var pin = null;
    t.launch('receive')
      .see('On your phone')
      .api('GET', '/api/drop', null, function (d) { pin = d.pin; return !!pin; })
      .api('POST', '/api/drop/stop', {}, function (d) { return d && d.on === false; })
      .see('Receiving stopped').see('Start again to send from your phone.')
      .tap('Start again')
      .see('On your phone')
      .api('GET', '/api/drop', null, function (d) { return d.on && d.pin && d.pin !== pin ? true : 'the same PIN again'; });
  });

  T('Without Wi-Fi: it says so, turns Wi-Fi on and starts', function (t) {
    t.api('POST', '/api/system/wifi', { on: false })
      .launch('receive')
      .see('Not on Wi-Fi').see('Your phone reaches the Kindle over Wi-Fi.');
    MF.markToasts(t);
    t.tap(/^Turn on Wi.Fi$/);
    MF.toast(t, /^Turning on Wi.Fi…$/);
    t.see('On your phone', 20000)
      .kernel('device-log', {}, function (r) { var d = r.data || []; return d.lastIndexOf('wifi false') >= 0 && d.lastIndexOf('wifi true') > d.lastIndexOf('wifi false') ? true : JSON.stringify(d.slice(-12)); })
      .api('GET', '/api/system', null, function (d) { return d && d.online === true; });
  }, { timeout: 60000 });

  T('Errors: KindleOS not answering, a port that can’t open: Try again', function (t) {
    t['do']('the start fails', function () { MF.fail('POST', /^\/api\/drop\/start$/); })
      .launch('receive')
      .see('Can’t start receiving').see('KindleOS didn’t answer. Try again in a moment.')
      .tap('Try again')
      .see('On your phone')
      .back()
      ['do']('the port is taken', function () { MF.answer('POST', /^\/api\/drop\/start$/, { items: [], error: 'Couldn’t open 127.0.0.1:8019: the address is in use' }); })
      .launch('receive')
      .see('Can’t start receiving').see('Couldn’t open 127.0.0.1:8019: the address is in use')
      .tap('Try again')
      .see('On your phone');
  });

  // Last in this suite: the coverage counts the phone listener's routes on
  // the listener that ran last.
  T('A phone sends a note, books, a text and links: they show up and open', function (t) {
    var got = null;
    MF.dropNotes(t, function (n) { return n.tags && n.tags.indexOf('from phone') >= 0; });
    t.launch('receive')
      .see('Nothing yet')
      .kernel('drop-phone', {}, function (r) { return r.state === 'pass' ? true : r.state + ': ' + r.detail; })
      .api('GET', '/api/drop', null, function (d) { got = d; return d && d.on && d.items.length >= 5 && d.phones >= 1 ? true : JSON.stringify(d).slice(0, 200); })
      .until(function () {
        var rows = MF.titles();
        return rows.length === got.items.length && rows[rows.length - 1] === 'Self-test drop note' &&
          !!rowStarting(/^Self-test Upload( \(\d+\))?\.epub$/) && !!rowStarting(/^Self-test Upload( \(\d+\))?\.txt$/) &&
          !!rowStarting(/^Self-test Article$/) && !!rowStarting(/^book( \(\d+\))?\.epub$/);
      }, 'everything the phone sent is listed, newest first')
      .see(/A phone is connected · open until/)
      .ok(function () { return /^5 words · \d/.test(MF.rowSub('Self-test drop note')); }, 'the note: its words and time')
      .ok(function () { return /^\d+ min read · \S.* · \d/.test(MF.rowSub('Self-test Article')); }, 'the article: reading time and site')
      .ok(function () { return /^\d+ B · \d/.test(MF.rowSub(rowStarting(/^Self-test Upload( \(\d+\))?\.txt$/))); }, 'a file: its size');
    // the note opens Notes, where it was saved
    tapRow(t, /^Self-test drop note$/);
    t.until(function () { return KOS.shell.current === 'notes'; }, 'Notes opens')
      .see('Self-test drop note')
      .kv('notes', 'items', function (v) {
        for (var i = 0; v && i < v.length; i++) if (v[i].title === 'Self-test drop note' && v[i].body === 'Self-test drop note\nline two' && v[i].tags.join() === 'from phone') return true;
        return 'no note from the phone';
      });
    backTo(t, 'receive');
    // a book opens in our own reader, from the Library
    MF.markToasts(t);
    tapRow(t, /^Self-test Upload( \(\d+\))?\.epub$/);
    t.until(function () { return KOS.shell.current === 'library'; }, 'the Library opens');
    t.until(function () { return /^Self-test Upload/.test(MF.title()) && !!ST.layer().querySelector('.rd-view'); }, 'in the book reader')
      .back();
    backTo(t, 'receive');
    tapRow(t, /^book( \(\d+\))?\.epub$/);
    t.until(function () { return /^book/.test(MF.title()) && !!ST.layer().querySelector('.rd-view'); }, 'in the book reader')
      .back();
    backTo(t, 'receive');
    // a text and an article open in the text reader
    tapRow(t, /^Self-test Upload( \(\d+\))?\.txt$/);
    t.until(function () { return /^Self-test Upload( \(\d+\))? 100%$/.test(MF.title()); }, 'the text reader')
      .see('A text sent from the phone.')
      .back();
    backTo(t, 'receive');
    tapRow(t, /^Self-test Article$/);
    t.until(function () { return /^Self-test Article \d+%$/.test(MF.title()); }, 'the article in the text reader')
      .ok(function () { var h = ST.layer().querySelector('.lib-reader h1.lib-atitle'); return h && h.textContent === 'Self-test Article'; }, 'its title as a heading')
      .ok(function () { var m = ST.layer().querySelector('.lib-reader .lib-ameta span'); return m && /^127\.0\.0\.1:\d+\/article\.html$/.test(m.textContent); }, 'where it came from')
      .ok(function () { return ST.layer().querySelectorAll('.lib-reader p').length >= 3 && !/Cookie settings|Subscribe/.test(ST.textIn()); }, 'the article without the page around it')
      .back();
    // stopped from elsewhere, what came is still listed, and opens
    backTo(t, 'receive')
      .api('POST', '/api/drop/stop', {}, function (d) { return d && d.on === false && d.items.length === got.items.length; })
      .see('Receiving stopped')
      .until(function () { return MF.titles().length === got.items.length && !!rowStarting(/^Self-test Article$/); }, 'the list stays while stopped');
    tapRow(t, /^Self-test drop note$/);
    t.until(function () { return KOS.shell.current === 'notes'; }, 'and opens');
    backTo(t, 'receive')
      .kv('library', 'lastBook', function (v) { return v && v.title === 'Self-test Article' ? true : JSON.stringify(v); })
      // in the Library too
      .launch('library')
      .see('Self-test Article')
      .ok(function () { return !!rowStarting(/^Self-test Upload( \(\d+\))?$/) && !!rowStarting(/^Self-test Download$/); }, 'the books are in the Library, by their own titles')
      // the calendar link: a webcal address is https, which the sandbox's stand-in can't speak
      .api('GET', '/api/calendar/feeds', null, function (d) {
        var cal = null;
        U.each(got.items, function (it) { if (it.kind === 'calendar') cal = it; });
        if (!cal) return true;
        var found = false;
        U.each(d || [], function (f) { if (f.name === cal.name) found = true; });
        return found ? true : 'the calendar from the phone is not subscribed';
      });
    // what the phone sent is cleaned away again
    t.step('remove what the phone sent', function (done) {
      var left = 0;
      U.each(got.items, function (it) {
        if (!it.path) return;
        left++;
        KOS.post('/api/fs/delete', { path: it.path }, function () { if (--left === 0) done(); });
      });
      if (!left) done();
    });
    MF.dropNotes(t, function (n) { return n.tags && n.tags.indexOf('from phone') >= 0; });
  }, { timeout: 180000 });
})();

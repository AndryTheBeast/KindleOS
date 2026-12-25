/* Beam: a note sent to another KindleOS through its Receive. Here the
 * Kindle beams to itself: its own Receive is opened through the kernel, and
 * the note goes out through the Beam page (address, PIN), signs in like a
 * phone and comes back as a new note "from Kindle". Also: a wrong PIN, an
 * address off the home network, the menu entries in Flashcards and Cooking,
 * and the last address kept. Decks, recipes and books: TestBeamToAnotherKindle.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Beam', name, fn, o); };

  T('A note beamed through Receive: a wrong PIN, an address off the home network, then sent', function (t) {
    var rx = null;
    D.put(t, 'notes', 'items', [{ id: 'st-b1', title: 'ST Packing list', body: '- passport\n- charger', pinned: false, tags: [], created: 1, updated: 1 }]);
    D.put(t, 'beam', 'last', '');
    D.put(t, 'cook', 'recipes', [{ id: 'st-br1', title: 'ST Soup', serves: 2, ingredients: ['leeks', 'water'], steps: ['Chop.', 'Boil.'], added: 1 }]);
    t.api('POST', '/api/drop/start', {}, function (d) { rx = d; return (d.on && !!d.url && !!d.pin) || JSON.stringify(d); })
      .launch('notes', { id: 'st-b1' })
      .until(function () { return /^Note/.test(D.bar()) && !!pick('Write'); }, 'the note')
      .tap('More')
      .tap('Beam to another Kindle')
      .until(function () { return D.bar() === 'Beam ST Packing list'; }, 'the Beam page')
      .see('On that Kindle, open Receive: it shows an address and a PIN.')
      .see('Beam never sends anything to the internet')
      .tap('Beam it')
      .toast('Type the address the other Kindle shows')
      .type('192.168.1.20:8017', '8.8.8.8')
      .type('6-digit PIN', '123456')
      .tap('Beam it')
      .see('Beam only sends to a Kindle on your home network')
      .tap('OK');
    t.step('the address of Receive, a wrong PIN', function (done) {
      var f = pick('$input[placeholder="192.168.1.20:8017"]');
      f.value = rx.url;
      ST.typed(f);
      var p = pick('$input[placeholder="6-digit PIN"]');
      p.value = rx.pin === '000000' ? '111111' : '000000';
      ST.typed(p);
      done();
    })
      .tap('Beam it')
      .see('That’s not the PIN on the Kindle.')
      .tap('OK')
      .step('the right PIN', function (done) { var p = pick('$input[placeholder="6-digit PIN"]'); p.value = rx.pin; ST.typed(p); done(); })
      .tap('Beam it')
      .toast(/^Sent to /)
      .until(function () { return D.bar() !== 'Beam ST Packing list'; }, 'back on the note')
      .kv('notes', 'items', function (v) {
        var got = (v || []).filter(function (n) { return n.title === 'ST Packing list' && n.tags && n.tags[0] === 'from Kindle'; });
        return (got.length === 1 && got[0].body === 'ST Packing list\n\n- passport\n- charger') || JSON.stringify(v).slice(0, 300);
      })
      .kv('beam', 'last', function (v) { return v === rx.url || 'kept: ' + v; })
      .api('GET', '/api/drop', null, function (d) { return (d.items || []).some(function (i) { return i.kind === 'note' && i.name === 'ST Packing list'; }) || JSON.stringify(d.items); })
      .step('a recipe, whole', function (done) {
        KOS.post('/api/beam', { address: rx.url, pin: rx.pin, kind: 'recipe', id: 'st-br1' }, function (err) {
          if (err) return done('beam: ' + err.message);
          KOS.get('/api/kv/cook/recipes', function (e, v) {
            var got = (v || []).filter(function (r) { return r.title === 'ST Soup' && r.id !== 'st-br1'; });
            done(got.length === 1 && got[0].serves === 2 && got[0].steps.length === 2 ? null : 'there: ' + JSON.stringify(v).slice(0, 300));
          });
        });
      })
      .api('POST', '/api/drop/stop', {}, function (d) { return d.on === false; })
      .api('POST', '/api/beam', { address: '192.168.1.20', pin: '1', kind: 'sketch', id: 'x' }, function (d, s) { return s === 400 || 'a sketch: ' + s; });
    D.put(t, 'notes', 'items', []);
    D.put(t, 'cook', 'recipes', []);
    D.put(t, 'beam', 'last', '');
  });

  T('Known Kindles: remembered on a beam with the PIN, then one tap and no PIN; Settings forgets it on both', function (t) {
    var peer = null;
    function theirs(what, test, why) {
      return function (done) {
        ST.ask('kernel', { id: 'peer', args: { 'do': what } }, function (res) {
          var ok = res && res.state === 'pass' && test(res.data || []);
          done(ok === true ? null : why + ': ' + JSON.stringify(res && res.data).slice(0, 300));
        });
      };
    }
    D.put(t, 'notes', 'items', [{ id: 'st-k1', title: 'ST Shopping', body: 'ST Shopping\n\n- tea', pinned: false, tags: [], created: 1, updated: 1 }]);
    D.put(t, 'beam', 'last', '');
    D.put(t, 'beam', 'remember', true);
    D.put(t, 'peers', 'list', []);
    t.kernel('peer', { 'do': 'start' }, function (r) { peer = r.data || {}; return !!(peer.addr && peer.pin) || JSON.stringify(r); })
      .launch('settings', { section: 'kindles', only: true })
      .until(function () { return D.bar() === 'Known Kindles'; }, 'Settings › Known Kindles')
      .see('No known Kindles')
      .launch('notes', { id: 'st-k1' })
      .until(function () { return /^Note/.test(D.bar()) && !!pick('Write'); }, 'the note')
      .tap('More')
      .tap('Beam to another Kindle')
      .until(function () { return D.bar() === 'Beam ST Shopping'; }, 'the Beam page')
      .see('Remember this Kindle')
      // the switch is kept (off, then on again for the pairing below)
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === false || 'kept: ' + v; })
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === true || 'kept: ' + v; })
      .ok(function () { return !/Known Kindles/.test(document.getElementById('view').textContent) || 'a list of known Kindles, with none known'; }, 'no Known Kindles heading yet')
      .step('its address and PIN', function (done) {
        var f = pick('$input[placeholder="192.168.1.20:8017"]'), p = pick('$input[placeholder="6-digit PIN"]');
        f.value = peer.addr; ST.typed(f);
        p.value = peer.pin; ST.typed(p);
        done();
      })
      .tap('Beam it')
      .toast('Sent to Kitchen Kindle')
      .until(function () { return D.bar() !== 'Beam ST Shopping'; }, 'back on the note')
      .api('GET', '/api/peers', null, function (d) { return (d.list.length === 1 && d.list[0].name === 'Kitchen Kindle' && !('key' in d.list[0])) || JSON.stringify(d); })
      .step('it knows this Kindle too', theirs('known', function (l) { return l.length === 1; }, 'its known Kindles'))
      .step('it has the note once', theirs('notes', function (l) { return l.length === 1 && l[0].title === 'ST Shopping'; }, 'its notes'))
      .tap('More')
      .tap('Beam to another Kindle')
      .until(function () { return D.bar() === 'Beam ST Shopping' && !!pick('Kitchen Kindle'); }, 'the Beam page, with the known Kindle')
      .see('Known Kindles')
      .see('Send with one tap, no PIN')
      .see('Another Kindle')
      .tap('Kitchen Kindle')
      .toast('Sent to Kitchen Kindle')
      .until(function () { return D.bar() !== 'Beam ST Shopping'; }, 'back on the note again')
      .step('it has the note twice, with no PIN typed', theirs('notes', function (l) { return l.length === 2; }, 'its notes'))
      .launch('settings', { section: 'kindles', only: true })
      .until(function () { return D.bar() === 'Known Kindles' && !!pick('Kitchen Kindle'); }, 'Settings › Known Kindles, with it')
      .see('These Kindles send to this one, and this one to them, with one tap and no PIN.')
      .tap('Kitchen Kindle')
      .see('Forget Kitchen Kindle?')
      .tap('Forget')
      .toast('Forgot Kitchen Kindle')
      .see('No known Kindles')
      .step('it forgot this Kindle too', theirs('known', function (l) { return l.length === 0; }, 'its known Kindles'))
      .api('POST', '/api/beam', { to: '00000000000000000000000000000000', kind: 'note', id: 'st-k1' }, function (d, s) { return (s === 400 && /isn’t known/.test(d.error)) || s + ' ' + JSON.stringify(d); })
      .kernel('peer', { 'do': 'close' });
    D.put(t, 'notes', 'items', []);
    D.put(t, 'beam', 'last', '');
    D.put(t, 'peers', 'list', []);
  });

  T('Beam in Flashcards and Cooking; the last address is filled in', function (t) {
    D.put(t, 'beam', 'last', '192.168.1.44:8017');
    D.put(t, 'cards', 'decks', [{ id: 'st-bd', name: 'ST Capitals', cards: [{ id: 'c1', front: 'France', back: 'Paris' }], created: 1 }]);
    D.put(t, 'cook', 'recipes', [{ id: 'st-br', title: 'ST Pancakes', ingredients: ['100 g flour'], steps: ['Mix.'], added: 1 }]);
    t.launch('cards', { id: 'st-bd', only: true })
      .until(function () { return /^ST Capitals/.test(D.bar()); }, 'the deck')
      .tap('More')
      .tap('Beam to another Kindle')
      .until(function () { return D.bar() === 'Beam ST Capitals'; }, 'Beam, for the deck')
      .see('Send this deck to another Kindle')
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === false || 'kept: ' + v; })
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === true || 'kept: ' + v; })
      .ok(function () { return pick('$input[placeholder="192.168.1.20:8017"]').value === '192.168.1.44:8017' || 'not filled in'; }, 'the last address')
      .type('192.168.1.20:8017', '192.168.1.45:8017')
      .type('6-digit PIN', '')
      .tap('Beam it')
      .toast('Type the PIN the other Kindle shows')
      .tap('Back')
      .until(function () { return /^ST Capitals/.test(D.bar()); }, 'Back: the deck again')
      .launch('cook', { id: 'st-br', only: true })
      .until(function () { return /^ST Pancakes/.test(D.bar()); }, 'the recipe')
      .tap('Beam to another Kindle')
      .until(function () { return D.bar() === 'Beam ST Pancakes'; }, 'Beam, for the recipe')
      .see('Send this recipe to another Kindle')
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === false || 'kept: ' + v; })
      .tap('switch Remember this Kindle')
      .kv('beam', 'remember', function (v) { return v === true || 'kept: ' + v; })
      .type('192.168.1.20:8017', '')
      .type('6-digit PIN', '123456')
      .tap('Beam it')
      .toast('Type the address the other Kindle shows')
      .tap('Back')
      .until(function () { return /^ST Pancakes/.test(D.bar()); }, 'Back: the recipe again');
    D.put(t, 'cards', 'decks', []);
    D.put(t, 'cook', 'recipes', []);
    D.put(t, 'beam', 'last', '');
  });
})();

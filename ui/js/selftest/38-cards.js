/* Flashcards: the empty page; a deck made card by card (a question and an
 * answer needed, the page stays open for the next); a pasted deck (and one
 * with no cards); a review (the answer hidden until asked, the grades with
 * when each brings the card back, the kernel keeps the progress, All done);
 * the new cards a day; edit and delete a card; rename, paste more, delete a
 * deck, Recently deleted, put back; Find; the Kids profile (reviews with its
 * own progress, can't change a deck); the kernel's routes.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, pick = ST.pick, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Flashcards', name, fn, o); };
  var PIN = '2468';
  ST.alike('cards', /^ST .+$/, 'a deck or a card');
  ST.alike('cards', /^an item in .+$/, 'a deck');
  // (the runner writes digits as #)
  ST.alike('cards', /^[#\d]+ (new )?cards?.*$/, 'a count');
  ST.alike('cards', /^Again/, 'Again');
  ST.alike('cards', /^Good/, 'Good');
  ST.alike('cards', /^Easy/, 'Easy');
  ST.alike('cards', /^Review ?[#\d]+ cards?/, 'Review');
  // the card under review: its eyebrow (New, or Coming back, with the deck in a
  // review of all of them), the question, then the hint or the answer
  ST.alike('cards', /^(New|Coming back)( · .+?)?ST Q#/, 'the card');

  function deck(id, name, n) {
    var cards = [];
    for (var i = 1; i <= n; i++) cards.push({ id: id + '-' + i, front: 'ST Q' + i, back: 'ST A' + i });
    return { id: id, name: name, cards: cards, created: Date.now() };
  }
  function front() { var e = ST.layer().querySelector('.fc-front'); return e ? ST.norm(e.textContent) : null; }
  function sizeOf(q) { return parseFloat(getComputedStyle(ST.layer().querySelector(q)).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize); }
  function back() { var e = ST.layer().querySelector('.fc-back'); return e ? ST.norm(e.textContent) : null; }
  // the Review card: its eyebrow and its title ("3 cards") read apart
  function reviewCard(title) {
    var a = ST.layer().querySelectorAll('.card.action');
    for (var i = 0; i < a.length; i++) {
      var c = a[i].querySelector('.caps'), t2 = a[i].querySelector('h2');
      if (c && t2 && ST.norm(c.textContent) === 'Review' && ST.norm(t2.textContent) === title) return a[i];
    }
    return null;
  }
  function tapReview(t, title) { return ST.sa.tapEl(t, 'Review ' + title, function () { return reviewCard(title); }); }
  function fresh(t) {
    D.put(t, 'cards', 'state', {});
    return D.put(t, 'cards', 'kidsState', {});
  }
  function newPerDay(t, n) {
    return t['do']('new cards a day: ' + n, function () { KOS.settings.set('cards.newPerDay', n); }).wait(300);
  }

  T('No decks; one made card by card; one pasted; a paste with no cards', function (t) {
    D.put(t, 'cards', 'decks', []);
    fresh(t);
    t.launch('cards')
      .see('No decks yet')
      .see('send a CSV of questions and answers with Receive')
      .tap('$.empty .btn', 'tap the empty page’s New deck')
      .tap('Make one card by card')
      .type('Name', 'ST Spanish')
      .tap('Make deck')
      .until(function () { return /^New card ST Spanish/.test(D.bar()); }, 'a new card, straight away')
      .tap('Add card')
      .toast('Write the question')
      .type('Question', 'ST la casa')
      .tap('Add card')
      .toast('Write the answer')
      .type('Answer', 'ST the house')
      .tap('Add card')
      .toast('Card added. Add the next one, or go back.')
      .ok(function () { return D.barIs('New card ST Spanish · 1 card') && ST.layer().querySelector('textarea').value === ''; }, 'the page stays, empty, counting')
      .type('Question', 'ST el perro')
      .type('Answer', 'ST the dog')
      .tap('Add card')
      .kv('cards', 'decks', function (v) { var d = v && v[0]; return d && d.name === 'ST Spanish' && d.cards.length === 2 && d.cards[1].back === 'ST the dog'; })
      .back()
      .until(function () { return D.bar() === 'ST Spanish 2 cards'; }, 'the deck: 2 cards')
      .see('ST la casa')
      .see('ST the house')
      .back()
      .until(function () { return D.bar() === 'Flashcards 1 deck'; }, 'the list counts it')
      .tap('New deck')
      .tap('Make one card by card')
      .tap('Cancel')
      .ok(function () { return D.bar() === 'Flashcards 1 deck'; }, 'Cancel: nothing made')
      .tap('New deck')
      .tap('Paste a list of cards')
      .tap('Make deck')
      .toast('Give the deck a name')
      .type('e.g. Spanish verbs', 'ST Capitals')
      .tap('Make deck')
      .toast('Paste or type some cards')
      .type('Cards', 'just words')
      .tap('Make deck')
      .see('No deck made')
      .see('No cards found')
      .tap('OK')
      .type('Cards', 'France; Paris\nItaly; Rome\n"Spain, the country"; Madrid', { replace: true })
      .tap('Make deck')
      .toast('Deck made: 3 cards')
      .until(function () { return D.bar() === 'ST Capitals 3 cards'; }, 'the new deck opens')
      .see('Spain, the country')
      .kv('cards', 'decks', function (v) { return v && v[0].name === 'ST Capitals' && v[0].cards[2].back === 'Madrid'; })
      // a card opens its editor; Add a card opens an empty one; Back leaves both
      .tap('France')
      .until(function () { return /^Edit card ST Capitals/.test(D.bar()) && ST.layer().querySelector('textarea').value === 'France'; }, 'the card to edit')
      .tap('Back')
      .until(function () { return D.bar() === 'ST Capitals 3 cards'; }, 'back on the deck')
      .tap('Add a card')
      .until(function () { return /^New card ST Capitals/.test(D.bar()); }, 'a new card for the deck')
      .tap('Back')
      .until(function () { return D.bar() === 'ST Capitals 3 cards'; }, 'back on the deck again');
  });

  T('A deck opened from elsewhere counts what is due', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 3)]);
    fresh(t);
    newPerDay(t, 10);
    t.launch('cards', { id: 'st-d1', only: true })
      .ok(function () { return ST.layer().textContent.indexOf('All caught up') < 0; }, 'not “All caught up” before it is known')
      .until(function () { return !!reviewCard('3 cards'); }, 'Review: 3 cards');
  });

  T('A review: the answer when asked, the grades say when it comes back, progress kept, All done', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 3)]);
    fresh(t);
    newPerDay(t, 10);
    t.launch('cards')
      .until(function () { return !!reviewCard('3 cards'); }, 'Review: 3 cards')
      .see('3 new · about 1 minute')
      .see('3 cards · 3 new');
    tapReview(t, '3 cards')
      .until(function () { return D.bar() === 'Review 1 of 3' && front() === 'ST Q1'; }, 'the first question')
      .ok(function () { return !back() && pick('Show the answer') && !pick('Good'); }, 'no answer yet, no grades')
      .see('Think of the answer, then tap.')
      .ok(function () { return sizeOf('.fc-front') >= 2.3 || sizeOf('.fc-front') + 'rem'; }, 'a short card is set large')
      .tap('Show the answer')
      .ok(function () { return Math.abs(sizeOf('.fc-front') - sizeOf('.fc-back')) < 0.01; }, 'both sides alike')
      .until(function () { return back() === 'ST A1'; }, 'the answer')
      .ok(function () { return !pick('Show the answer') && !!pick({ text: /^Again ?Tomorrow$/ }) && !!pick({ text: /^Good ?4 days$/ }) && !!pick({ text: /^Easy ?6 days$/ }); }, 'Again tomorrow, Good in 4 days, Easy in 6')
      .until(function () {
        var out = [];
        U.each(document.querySelectorAll('.fc-grades .btn'), function (b) { if (b.offsetWidth) out.push(ST.twoLines(b)); });
        return out.length === 3 && out.every(function (x) { return x === true; }) || out.join('; ');
      }, 'the grades’ two lines in the middle of their buttons')
      .tap({ text: /^Good/ })
      .until(function () { return D.bar() === 'Review 2 of 3' && front() === 'ST Q2' && !back(); }, 'the next, its answer hidden')
      .tap('$.fc-card', 'tap the card')
      .until(function () { return back() === 'ST A2'; }, 'a tap on the card shows the answer too')
      .tap({ text: /^Again/ })
      .tap('Show the answer')
      .tap({ text: /^Easy/ })
      .see('All done')
      .see('You reviewed 3 cards. More come back tomorrow.')
      .api('GET', '/api/cards', null, function (d) {
        var c = d.decks['st-d1'];
        return c && c.learned === 3 && c.due === 0 && c.fresh === 0 || JSON.stringify(d);
      })
      .api('GET', '/api/cards/review', null, function (d) { return d.cards.length === 0 && d.reviewed === 3 || JSON.stringify(d); })
      .tap('Back to Flashcards')
      .see('All caught up')
      .tap('ST Numbers')
      .see('You’ve seen every card');
  });

  T('New cards a day: the stepper; the review takes no more than that', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 8), deck('st-d2', 'ST Words', 4)]);
    fresh(t);
    newPerDay(t, 10);
    t.launch('cards')
      .see('10 new cards a day')
      .until(function () { return !!reviewCard('10 cards'); }, '10 across the two decks');
    ST.sa.tapEl(t, 'Less on new cards a day', function () { var s = ST.layer().querySelectorAll('.stepper'); return s.length ? s[s.length - 1].querySelector('[aria-label="Less"]') : null; })
      .setting('cards.newPerDay', function (v) { return v === 9 || 'newPerDay ' + v; })
      .until(function () { return !!reviewCard('9 cards'); }, 'the review follows: 9')
      .tap('ST Words')
      .until(function () { return !!reviewCard('4 cards'); }, 'one deck: its 4');
    tapReview(t, '4 cards')
      .until(function () { return front() === 'ST Q1' && D.bar() === 'Review 1 of 4'; }, 'that deck only');
    newPerDay(t, 10);
  });

  T('Edit and delete a card; rename, paste more, delete a deck, put back; Find', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 2)]);
    fresh(t);
    t.launch('cards')
      .tap('ST Numbers')
      .tap('ST Q2')
      .until(function () { return D.bar() === 'Edit card ST Numbers'; }, 'the card to edit')
      .type('Answer', 'ST Two', { replace: true })
      .tap('Save')
      .see('ST Two')
      .kv('cards', 'decks', function (v) { return v[0].cards[1].id === 'st-d1-2' && v[0].cards[1].back === 'ST Two'; })
      .tap('ST Q1')
      .tap('Delete')
      .see('The card and its progress will be deleted.')
      .tap('$#overlay .btn.danger', 'confirm Delete')
      .toast('Card deleted')
      .until(function () { return D.bar() === 'ST Numbers 1 card'; }, 'one card left')
      .tap('More')
      .tap('Rename')
      .type('$#overlay input', 'ST Digits', { replace: true })
      .tap('Rename')
      .until(function () { return D.bar() === 'ST Digits 1 card'; }, 'renamed')
      .tap('More')
      .tap('Paste more cards')
      .type('Cards', 'ST Q2, ST Two\nST Q3, ST Three')
      .tap('Add cards')
      .toast('1 card added')
      .until(function () { return D.bar() === 'ST Digits 2 cards'; }, 'the repeat left out')
      .tap('More')
      .tap('Delete deck')
      .see('“ST Digits” and its 2 cards will be deleted. You can put it back from Recently deleted for 30 days.')
      .tap('$#overlay .btn.danger', 'confirm Delete')
      .until(function () { return D.bar() === 'Flashcards'; }, 'no decks left')
      .tap('Recently deleted')
      .until(function () { return D.barIs('Recently deleted Decks'); }, 'Recently deleted, for Flashcards');
    ST.sa.tapEl(t, '⋯ on the deck', function () {
      var rows = ST.layer().querySelectorAll('.row');
      for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].querySelector('.r-title').textContent) === 'ST Digits') return rows[i].querySelector('.btn-ic');
      return null;
    })
      .tap('Put back')
      .toast('Put back in Flashcards')
      .back()
      .until(function () { return D.titles().indexOf('ST Digits') > -1; }, 'it is back')
      .home()
      .tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'st three')
      .see('Flashcards')
      .tap('ST Q3')
      .until(function () { return D.bar() === 'ST Digits 2 cards'; }, 'the deck alone')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'back in Find', 4000)
      .home();
  });

  T('The Kids profile: reviews with its own progress; can’t change a deck', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 2)]);
    fresh(t);
    t.api('POST', '/api/kids/pin', { pin: PIN }, function (d, st) { return st === 200 || 'pin: ' + st; })
      .api('POST', '/api/kids/start', { apps: ['cards'] }, function (d, st) { return st === 200 || 'start: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: true, apps: ['cards'] } }); })
      .launch('cards')
      .until(function () { return !!reviewCard('2 cards'); }, 'the review')
      .ok(function () { return !pick('New deck') && !ST.layer().querySelector('.stepper') && !pick('Recently deleted'); }, 'no New deck, no stepper, no Recently deleted')
      .tap('ST Numbers')
      .ok(function () { return !pick('Add a card') && !pick('More'); }, 'no Add or More on the deck')
      .ok(function () {
        var rows = ST.layer().querySelectorAll('.row'), card = null;
        for (var i = 0; i < rows.length; i++) if (ST.norm((rows[i].querySelector('.r-title') || {}).textContent || '') === 'ST Q1') card = rows[i];
        return !!card && !U.hasClass(card, 'tap') && D.bar() === 'ST Numbers 2 cards';
      }, 'a card can’t be opened for editing');
    tapReview(t, '2 cards')
      .tap('Show the answer')
      .tap({ text: /^Good/ })
      .until(function () { return front() === 'ST Q2'; }, 'graded')
      .kv('cards', 'kidsState', function (v) { return v && v['st-d1/st-d1-1'] && v['st-d1/st-d1-1'].reps === 1; })
      .kv('cards', 'state', function (v) { return v && !v['st-d1/st-d1-1']; })
      .api('PUT', '/api/kv/cards/decks', [], function (d, st) { return st === 403 || 'decks changed in Kids: ' + st; })
      .api('POST', '/api/cards/import', { name: 'x', text: 'a,b' }, function (d, st) { return st === 403 || 'import in Kids: ' + st; })
      .api('POST', '/api/kids/leave', { pin: PIN }, function (d, st) { return st === 200 || 'leave: ' + st; })
      ['do']('take it in', function () { KOS.settings.apply({ kids: { on: false } }); })
      .home();
  });

  T('The kernel: summary, queue, grades, import, tidy', function (t) {
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 2)]);
    fresh(t);
    t.api('GET', '/api/cards', null, function (d) { return d.total === 2 && d.fresh === 2 && d.decks['st-d1'].total === 2 || JSON.stringify(d); })
      .api('GET', '/api/cards/review?deck=st-d1', null, function (d) { return d.cards.length === 2 && d.cards[0].next.good === 4 || JSON.stringify(d); })
      .api('POST', '/api/cards/review', { deck: 'st-d1', id: 'st-d1-1', grade: 'nope' }, function (d, st) { return st === 400 || 'a wrong grade: ' + st; })
      .api('POST', '/api/cards/review', { deck: 'st-d1', id: 'gone', grade: 'good' }, function (d, st) { return st === 400 || 'an unknown card: ' + st; })
      .api('POST', '/api/cards/review', { deck: 'st-d1', id: 'st-d1-1', grade: 'good' }, function (d) { return d.reps === 1 && d.ivl === 4 || JSON.stringify(d); })
      .api('POST', '/api/cards/import', { name: 'ST Pasted', text: 'a\tb\nc\td' }, function (d) { return d.cards === 2 && d.name === 'ST Pasted' || JSON.stringify(d); })
      .api('POST', '/api/cards/import', { deck: 'st-d1', text: 'ST Q1,ST A1' }, function (d, st) { return st === 400 || 'nothing new: ' + st; });
    D.put(t, 'cards', 'decks', [deck('st-d1', 'ST Numbers', 1)]);
    t.api('POST', '/api/cards/tidy', {}, function (d) { return d.ok || JSON.stringify(d); })
      .kv('cards', 'state', function (v) { return v && v['st-d1/st-d1-1'] && Object.keys(v).length === 1; });
  });
})();

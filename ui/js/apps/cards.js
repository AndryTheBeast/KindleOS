/*
 * Flashcards — decks of questions and answers, reviewed a few at a time with
 * the same spaced repetition as Highlights (kernel/flashcards.go): Again
 * brings a card back tomorrow, Good in a few days, Easy later still.
 *
 * A deck is made here (card by card, or pasted: a card per line, the
 * question and the answer with a comma, a semicolon or a tab between them),
 * or sent from the phone through Receive as a CSV file.
 *
 * The Kids profile can review the decks, with its own progress, and can't
 * change them (the kernel refuses: kidsBlocked).
 *
 * kv cards:
 *   decks      [{ id, name, cards: [{ id, front, back }], created, updated }]
 *   state      { "deckID/cardID": progress }  (the kernel's)
 * Setting cards.newPerDay: new cards a day across the decks (10).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function inDays(n) {
    if (n <= 1) return 'Tomorrow';
    if (n < 30) return n + ' days';
    var m = Math.round(n / 30);
    return m >= 12 ? 'A year' : plural(m, 'month');
  }
  // about 10 seconds a card
  function minutes(n) { var m = Math.max(1, Math.round(n / 6)); return 'about ' + plural(m, 'minute'); }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function oneLine(s) { return String(s || '').replace(/\s+/g, ' '); }
  function kids() { return KOS.kids && KOS.kids.on(); }

  KOS.find.register(function (term, add) {
    U.each(KOS.kv('cards').peek('decks', []) || [], function (d) {
      if (d.name.toLowerCase().indexOf(term) > -1) {
        add({ group: 'Flashcards', icon: 'cards', title: d.name, sub: plural((d.cards || []).length, 'card'), app: 'cards', params: { id: d.id, only: true } });
        return;
      }
      for (var i = 0; i < (d.cards || []).length; i++) {
        var c = d.cards[i];
        if ((c.front + ' ' + c.back).toLowerCase().indexOf(term) > -1) {
          add({ group: 'Flashcards', icon: 'cards', title: oneLine(c.front), sub: d.name, app: 'cards', params: { id: d.id, only: true } });
          return; // one hit per deck
        }
      }
    });
  });

  function injectCss() {
    if (document.getElementById('fc-css')) return;
    var css =
      '.fc-card{padding-top:0.6rem}' +
      '.fc-front,.fc-back{font-size:1.5rem;line-height:1.4;word-wrap:break-word;white-space:pre-wrap}' +
      '.fc-mid .fc-front,.fc-mid .fc-back{font-size:1.9rem;line-height:1.3}.fc-big .fc-front,.fc-big .fc-back{font-size:2.4rem;line-height:1.25}' +
      '.fc-back{margin-top:1.1rem;padding-top:1.1rem;border-top:1px dotted #777}' +
      '.fc-front{margin-top:0.6rem}' +
      '.fc-hint{margin-top:1.1rem}' +
      '.foot .fc-grades{padding:0 0.7rem}' +
      '.fc-grades .btn{padding:0.33rem 0.2rem 0.37rem;line-height:1.2}' +
      'body.a-big .fc-grades .btn{padding:0.63rem 0.2rem 0.67rem}' +
      'body.f-serif .fc-grades .btn{padding:0.28rem 0.2rem 0.42rem}' +
      'body.a-big.f-serif .fc-grades .btn{padding:0.58rem 0.2rem 0.72rem}' +
      '.fc-grades .btn b,.fc-grades .btn span{display:block}' +
      '.fc-grades .btn span{font-size:0.72rem;font-weight:normal}' +
      '.foot .fc-show{padding:0 0.7rem}.fc-show .btn{margin-top:0}' +
      '.fc-list .row .r-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
    var s = document.createElement('style');
    s.id = 'fc-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'cards', name: 'Flashcards', icon: 'cards', category: 'productivity',
    description: 'Learn anything with spaced review',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var decks = db.peek('decks', []) || [];
      var sum = null, touched = false;
      function save(cb) { touched = true; db.put('decks', decks, cb); }
      function byId(id) { for (var i = 0; i < decks.length; i++) if (decks[i].id === id) return decks[i]; return null; }
      function counts(id) { return (sum && sum.decks && sum.decks[id]) || { due: 0, fresh: 0, learned: 0, total: 0 }; }
      function deckLine(d) {
        var c = counts(d.id), parts = [plural((d.cards || []).length, 'card')];
        if (c.due) parts.push(c.due + ' due');
        if (c.fresh) parts.push(c.fresh + ' new');
        return parts.join('  ·  ');
      }
      function reviewLine(c) {
        var parts = [];
        if (c.due) parts.push(c.due + ' due');
        if (c.fresh) parts.push(c.fresh + ' new');
        parts.push(minutes(c.due + c.fresh));
        return parts.join('  ·  ');
      }
      // what is due isn't known yet: never “All caught up” until it is
      function counting() { return ui.action({ eyebrow: 'Review', title: 'Counting…', sub: 'What is due today' }); }
      function load(cb) {
        KOS.get('/api/cards', function (err, s) {
          sum = !err && s || sum || {};
          if (cb) cb();
        });
      }

      var p = ui.page({ title: 'Flashcards', actions: kids() ? [] : [{ icon: 'plus', label: 'New deck', onclick: addMenu }] });

      function addMenu() {
        ui.menu('New deck', [
          { icon: 'edit', label: 'Make one card by card', onclick: function () { newDeck(); } },
          { icon: 'list', label: 'Paste a list of cards', onclick: function () { paste(null); } }
        ]);
      }
      function newDeck() {
        ui.prompt('New deck', { message: 'A name for the deck, such as Spanish verbs or Capitals.', placeholder: 'Name', ok: 'Make deck' }, function (name) {
          name = trim(name);
          if (!name) return;
          var d = { id: U.uid(), name: name, cards: [], created: Date.now() };
          decks.unshift(d);
          save(function () { load(function () { render(); deckPage(d); editCard(d, null); }); });
        });
      }

      function render() {
        var b = ui.clear(p.body);
        p.setTitle('Flashcards', decks.length ? plural(decks.length, 'deck') : '');
        if (!decks.length) {
          b.appendChild(kids() ?
            ui.empty('cards', 'No decks yet', 'Ask a grown-up to add a deck of cards.') :
            ui.empty('cards', 'No decks yet', 'Make a deck card by card, or paste a list. From your phone, send a CSV of questions and answers with Receive.',
              { icon: 'plus', label: 'New deck', onclick: addMenu }));
          if (!kids()) KOS.bin.foot('cards', b);
          return p.refreshPager();
        }
        var all = sum || { due: 0, fresh: 0, reviewed: 0 };
        var n = all.due + all.fresh;
        if (!sum) {
          b.appendChild(counting());
        } else if (n) {
          b.appendChild(ui.action({ eyebrow: 'Review', title: plural(n, 'card'), sub: reviewLine(all), onclick: function () { review(''); } }));
        } else {
          b.appendChild(ui.action({ eyebrow: 'Review', icon: 'check', title: 'All caught up', sub: all.total ? 'More come back tomorrow' : 'Add cards to a deck to start' }));
        }
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Decks' }));
        var l = h('div', { cls: 'list' });
        U.each(decks, function (d) {
          l.appendChild(ui.row({ icon: 'cards', title: d.name, sub: deckLine(d), chevron: true, onclick: function () { deckPage(d); } }));
        });
        b.appendChild(l);
        if (!kids()) {
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Each day' }));
          b.appendChild(ui.stepper(KOS.settings.get('cards.newPerDay', 10), { min: 1, max: 50, format: function (v) { return plural(v, 'new card') + ' a\u00A0day'; } }, function (v) {
            KOS.settings.set('cards.newPerDay', v, function () { load(render); });
          }));
        }
        b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'New cards join the review a few a day, across all the decks. Each comes back less often: Again brings it back tomorrow, Good in a few days, Easy later still.' + (kids() ? '' : ' The Kids profile reviews with its own progress.') }));
        if (!kids()) KOS.bin.foot('cards', b);
        p.refreshPager();
      }

      // ---------------------------------------------------------- one deck

      function deckPage(d) {
        var dp = ui.page({ title: d.name, whole: true, subtitle: plural(d.cards.length, 'card'), actions: kids() ? [] : [
          { icon: 'plus', label: 'Add a card', onclick: function () { editCard(d, null); } },
          { icon: 'more', label: 'More', onclick: function () {
            ui.menu(d.name, [
              { icon: 'list', label: 'Paste more cards', onclick: function () { paste(d); } },
              d.cards.length && { icon: 'send', label: 'Beam to another Kindle', onclick: function () { KOS.beam(ctx, 'deck', d.id, d.name); } },
              { icon: 'edit', label: 'Rename', onclick: function () {
                ui.prompt('Rename deck', { value: d.name, ok: 'Rename' }, function (name) {
                  name = trim(name);
                  if (!name || name === d.name) return;
                  d.name = name;
                  d.updated = Date.now();
                  save();
                  paint();
                });
              } },
              { icon: 'trash', label: 'Delete deck', onclick: function () {
                ui.confirm('Delete deck?', '“' + d.name + '” and its ' + plural(d.cards.length, 'card') + ' will be deleted. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
                  KOS.bin.put('cards', d, d.name);
                  decks = decks.filter(function (x) { return x.id !== d.id; });
                  save(function () { load(render); });
                  ctx.back();
                }, true);
              } }
            ]);
          } }
        ] });
        function paint() {
          var n = byId(d.id);
          if (!n) return;
          d = n;
          dp.setTitle(d.name, plural(d.cards.length, 'card'));
          var top = dp.scroller.scrollTop, b = ui.clear(dp.body);
          var c = counts(d.id);
          if (!d.cards.length) {
            b.appendChild(kids() ? ui.empty('cards', 'No cards yet', 'This deck is empty.') :
              ui.empty('cards', 'No cards yet', 'Add cards one by one, or paste a list: a card per line, the question and the answer with a comma between them.',
                { icon: 'plus', label: 'Add a card', onclick: function () { editCard(d, null); } }));
            return dp.refreshPager();
          }
          if (!sum) {
            b.appendChild(counting());
          } else if (c.due + c.fresh) {
            b.appendChild(ui.action({ eyebrow: 'Review', title: plural(c.due + c.fresh, 'card'), sub: reviewLine(c), onclick: function () { review(d.id); } }));
          } else {
            b.appendChild(ui.action({ eyebrow: 'Review', icon: 'check', title: 'All caught up', sub: c.learned === c.total ? 'You’ve seen every card' : 'More come back tomorrow' }));
          }
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Cards' }));
          ui.longList(dp, b, d.cards.length, function (i) {
            var cd = d.cards[i];
            return ui.row({ title: oneLine(cd.front), sub: oneLine(cd.back), onclick: kids() ? null : function () { editCard(d, cd); } });
          }, { cls: 'list fc-list', top: top });
          dp.refreshPager();
        }
        dp.onShow = function () { if (!byId(d.id)) return ctx.back(); load(paint); };
        dp.repaint = paint;
        ctx.show(dp);
        paint();
        if (!sum) load(paint);
      }

      // ---------------------------------------------------------- a card

      function editCard(d, cd) {
        var isNew = !cd;
        var ep = ui.page({ title: isNew ? 'New card' : 'Edit card', subtitle: d.name, name: true, actions: [
          !isNew && { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete card?', 'The card and its progress will be deleted.', 'Delete', function () {
              d.cards = d.cards.filter(function (x) { return x.id !== cd.id; });
              d.updated = Date.now();
              save(function () { KOS.post('/api/cards/tidy', {}); });
              ui.toast('Card deleted');
              ctx.back();
            }, true);
          } }
        ] });
        var front = h('textarea', { cls: 'input', rows: 3, placeholder: 'The question, such as “la casa”' });
        var back = h('textarea', { cls: 'input', rows: 3, placeholder: 'The answer, such as “the house”' });
        front.setAttribute('aria-label', 'Question');
        back.setAttribute('aria-label', 'Answer');
        front.value = cd ? cd.front : '';
        back.value = cd ? cd.back : '';
        ep.body.appendChild(ui.field('Question', front));
        ep.body.appendChild(ui.field('Answer', back));
        ep.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: isNew ? 'Add card' : 'Save', onclick: function () {
          var f = trim(front.value), bk = trim(back.value);
          if (!f) return ui.need(front, 'Write the question');
          if (!bk) return ui.need(back, 'Write the answer');
          if (isNew) {
            d.cards.push({ id: U.uid(), front: f, back: bk });
            d.updated = Date.now();
            save();
            // ready for the next one
            front.value = '';
            back.value = '';
            front.fit(); back.fit();
            ui.toast('Card added. Add the next one, or go back.');
            ep.setTitle('New card', d.name + '  ·  ' + plural(d.cards.length, 'card'));
            front.focus();
            return;
          }
          cd.front = f;
          cd.back = bk;
          d.updated = Date.now();
          save();
          ctx.back();
        } }));
        if (isNew) ep.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'The page stays open after each card, so you can add several in a row.' }));
        ctx.show(ep.form());
      }

      // ---------------------------------------------------------- paste

      function paste(d) {
        var pp = ui.page({ title: d ? 'Paste more cards' : 'Paste a deck', subtitle: d ? d.name : '', name: true });
        var name = null, busy = false;
        if (!d) {
          name = ui.input('', 'e.g. Spanish verbs');
          pp.body.appendChild(ui.field('Name', name));
        }
        var text = h('textarea', { cls: 'input', rows: 9, placeholder: 'la casa, the house\nel perro, the dog' });
        text.setAttribute('aria-label', 'Cards');
        pp.body.appendChild(ui.field('Cards', text));
        pp.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'A card per line: the question, then the answer, with a comma, a semicolon or a tab between them. Put quotes around a side that has a comma in it. A sheet from Excel or Numbers pastes as it is.' }));
        pp.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.1rem', text: d ? 'Add cards' : 'Make deck', onclick: function () {
          var nm = name ? trim(name.value) : '';
          if (name && !nm) return ui.need(name, 'Give the deck a name');
          if (!trim(text.value)) return ui.need(text, 'Paste or type some cards');
          if (busy) return; // tapped twice made two decks of it
          busy = true;
          KOS.post('/api/cards/import', d ? { deck: d.id, text: text.value } : { name: nm, text: text.value }, function (err, r) {
            busy = false;
            if (err) return ui.alert(d ? 'No cards added' : 'No deck made', err.message);
            db.get('decks', function (e2, v) {
              decks = v || decks;
              load(function () {
                render();
                ctx.back();
                if (d) {
                  ui.toast(plural(r.added, 'card') + ' added');
                } else {
                  ui.toast('Deck made: ' + plural(r.cards, 'card'));
                  var it = byId(r.id);
                  if (it) deckPage(it);
                }
              });
            }, []);
          });
        } }));
        ctx.show(pp.form());
      }

      // ---------------------------------------------------------- review

      function review(deckID) {
        var cards = [], i = 0, done = 0, busy = false, shown = false;
        var buttons = {};
        function gradeBtn(g, label, primary) {
          var b = h('button', { cls: 'btn' + (primary ? ' primary' : ''), onclick: function () { grade(g); } }, [h('b', { text: label }), h('span')]);
          buttons[g] = b;
          return b;
        }
        var grades = h('div', { cls: 'btn-row fc-grades' }, [gradeBtn('again', 'Again'), gradeBtn('good', 'Good', true), gradeBtn('easy', 'Easy')]);
        var showBtn = h('div', { cls: 'fc-show' }, h('button', { cls: 'btn primary block', text: 'Show the answer', onclick: function () { reveal(); } }));
        var rp = ui.page({ title: 'Review', footer: [showBtn, grades] });

        // a word or two is set large; both sides alike, so nothing jumps when
        // the answer comes
        function size(c) {
          var n = Math.max(c.front.length, c.back.length), w = 0;
          U.each((c.front + ' ' + c.back).split(/\s+/), function (x) { w = Math.max(w, x.length); });
          return n <= 30 && w <= 12 ? ' fc-big' : n <= 90 && w <= 16 ? ' fc-mid' : '';
        }
        function paint() {
          var b = ui.clear(rp.body);
          var c = cards[i];
          if (!c) return finish();
          rp.setTitle('Review', (i + 1) + ' of ' + cards.length);
          var card = h('div', { cls: 'fc-card' + size(c), onclick: function () { if (!shown) reveal(); } }, [
            h('div', { cls: 'caps', text: (c.due ? 'Coming back' : 'New') + (deckID ? '' : '  ·  ' + c.name) }),
            h('div', { cls: 'fc-front', text: c.front })
          ]);
          if (shown) card.appendChild(h('div', { cls: 'fc-back', text: c.back }));
          else card.appendChild(h('div', { cls: 'small muted fc-hint', text: 'Think of the answer, then tap.' }));
          b.appendChild(ui.words(card, { page: rp, from: c.name }));
          U.each(['again', 'good', 'easy'], function (g) { buttons[g].lastChild.textContent = inDays((c.next && c.next[g]) || 1); });
          showBtn.style.display = shown ? 'none' : '';
          grades.style.display = shown ? '' : 'none';
          if (shown) U.each(['again', 'good', 'easy'], function (g) { ui.centreWords(buttons[g]); });
          rp.foot.style.visibility = '';
          rp.refreshPager();
          KOS.screen.changed(1);
        }
        function reveal() { shown = true; paint(); }
        function finish() {
          rp.setTitle('Review');
          rp.foot.style.visibility = 'hidden';
          rp.body.appendChild(ui.empty('check', done ? 'All done' : 'Nothing to review',
            done ? 'You reviewed ' + plural(done, 'card') + '. More come back tomorrow.' : 'Everything is up to date. More come back tomorrow.',
            { label: 'Back to Flashcards', onclick: function () { ctx.back(); } }));
          rp.refreshPager();
        }
        function grade(g) {
          var c = cards[i];
          if (!c || busy) return;
          busy = true;
          KOS.post('/api/cards/review', { deck: c.deck, id: c.id, grade: g }, function (err) {
            busy = false;
            if (err) return ui.toast('Couldn’t save that');
            done++;
            i++;
            shown = false;
            paint();
          });
        }
        rp.foot.style.visibility = 'hidden';
        ctx.show(rp);
        KOS.get('/api/cards/review' + (deckID ? '?deck=' + encodeURIComponent(deckID) : ''), function (err, q) {
          if (err || !q) {
            ui.clear(rp.body);
            rp.body.appendChild(ui.empty('cards', 'Can’t load the cards', 'KindleOS didn’t answer. Try again in a moment.'));
            return rp.refreshPager();
          }
          cards = q.cards || [];
          paint();
        });
      }

      // ---------------------------------------------------------- staying fresh

      function onChanged(d) {
        if (!d || d.app !== 'cards') return;
        decks = db.peek('decks', []) || [];
        load(render);
      }
      KOS.events.on('kvChanged', onChanged);
      p.onClose = function () { KOS.events.off('kvChanged', onChanged); };
      p.onShow = function () {
        KOS.bin.merge(decks, db.peek('decks', []));
        load(render);
      };

      render();
      var want = ctx.params && ctx.params.id, found = want ? byId(want) : null;
      if (!(found && ctx.params.only)) ctx.show(p);
      if (found) deckPage(found);
      else if (want) ui.toast('That deck was deleted');
      load(render);
      db.get('decks', function (err, v) { if (!touched && v && JSON.stringify(v) !== JSON.stringify(decks)) { decks = v; load(render); } }, []);
    }
  });
})(window.KOS);

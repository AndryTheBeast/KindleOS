/*
 * Highlights — the passages you highlighted, in books read in KindleOS
 * (reader.js) and in the Kindle's reader, brought
 * back a few a day with spaced repetition, and a highlight of the day (also
 * on the lockscreen, Home and Today).
 *
 * The kernel reads documents/My Clippings.txt and keeps the schedule
 * (kernel/highlights.go): GET /api/highlights (summary), /list?book=,
 * /review (today's cards, each with the days every grade would give),
 * POST /review {id, grade} and /hide {id, hidden}.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // ------------------------------------------------------------ shared

  var CACHE = 'kos.hlCache', FIND = 'kos.hlFind2';
  try { localStorage.removeItem('kos.hlFind'); } catch (e) { /* the copy of before each had its day */ }
  function cached() {
    try { return JSON.parse(localStorage.getItem(CACHE)); } catch (e) { return null; }
  }
  function fetchSummary(cb) {
    KOS.get('/api/highlights', function (err, s) {
      if (!err && s) { try { localStorage.setItem(CACHE, JSON.stringify(s)); } catch (e) { /* full */ } }
      cb(err, s || cached());
    });
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function toReview(s) { return s ? (s.due || 0) + (s.fresh || 0) : 0; }
  function attribution(c) { return c.book + (c.author ? '  ·  ' + c.author : ''); }
  // about 20 seconds a card
  function minutes(n) { var m = Math.max(1, Math.round(n / 3)); return 'about ' + plural(m, 'minute'); }
  function inDays(n) {
    if (n <= 1) return 'Tomorrow';
    if (n < 30) return n + ' days';
    var m = Math.round(n / 30);
    return m >= 12 ? 'A year' : plural(m, 'month');
  }
  function reviewLine(s) {
    var parts = [];
    if (s.due) parts.push(s.due + ' due');
    if (s.fresh) parts.push(s.fresh + ' new');
    parts.push(minutes(toReview(s)));
    return parts.join('  ·  ');
  }
  KOS.highlightsUtil = { cached: cached, fetch: fetchSummary, toReview: toReview, attribution: attribution, reviewLine: reviewLine };

  // Find searches a compact copy of every highlight, kept in localStorage and
  // refreshed when the app opens or Find first asks.
  var findList = null, findBusy = false, findAt = 0;
  try { findList = JSON.parse(localStorage.getItem(FIND)); } catch (e) { findList = null; }
  function loadFind(force) {
    if (findBusy || (findList && !force)) return;
    findBusy = true;
    KOS.get('/api/highlights/list', function (err, list) {
      findBusy = false;
      findAt = Date.now();
      if (err || !list) return;
      // (d: when it was marked, for a question that names a day: petask.js)
      findList = list.map(function (c) { return { b: c.book, t: c.text.slice(0, 400), n: c.note || '', d: c.added || 0 }; });
      try { localStorage.setItem(FIND, JSON.stringify(findList)); } catch (e) { /* full */ }
      if (KOS.find.refresh) KOS.find.refresh();
    });
  }
  function findRow(c, term) {
    var i = c.t.toLowerCase().indexOf(term);
    return { group: 'Highlights', icon: 'highlight', title: c.b,
      sub: (i > 20 ? '…' : '') + c.t.substr(Math.max(0, i - 20), 80).replace(/\s+/g, ' '),
      app: 'highlights', params: { book: c.b } };
  }
  KOS.find.register(function (term, add) {
    if (!findList) { loadFind(); return; }
    U.each(findList, function (c) {
      if ((c.t + ' ' + c.n + ' ' + c.b).toLowerCase().indexOf(term) < 0) return;
      add(findRow(c, term));
    });
  });
  // the copy itself (null while it is fetched: Find is told when it is in), and one of it as a row
  // (read again when it is a minute old: what was marked in a book today is asked for today)
  KOS.highlightsUtil.found = function () { if (!findList || Date.now() - findAt > 60000) loadFind(true); return findList; };
  KOS.highlightsUtil.findRow = findRow;
  // (for the self-test: the copy is read anew)
  KOS.highlightsUtil.forgetFound = function () { findList = null; findAt = 0; try { localStorage.removeItem(FIND); } catch (e) { /* none kept */ } };

  function injectCss() {
    if (document.getElementById('hl-css')) return;
    var css =
      '.hl-text{font-family:"Bookerly","Caecilia",Georgia,serif;font-size:1.1rem;line-height:1.5;word-wrap:break-word}' +
      '.hl-by{margin-top:0.5rem}' +
      '.hl-item{padding:0.85rem 0;border-bottom:1px dotted #777}' +
      '.hl-item:active{background:#000;color:#fff}' +
      '.hl-meta{margin-top:0.4rem}' +
      '.hl-note{margin-top:0.5rem;padding-left:0.7rem;border-left:2px solid #000;font-size:0.95rem}' +
      '.hl-item.off .hl-text{color:#767676}' +
      '.hl-big{font-size:1.35rem;line-height:1.5}' +
      '.hl-rv{padding-top:0.6rem}' +
      '.hl-rv .hl-by{margin-top:1rem}' +
      '.foot .hl-grades{padding:0 0.7rem}' +
      // (as Flashcards' .fc-grades: both lines in the middle by their ink)
      '.hl-grades .btn{padding:0.33rem 0.2rem 0.37rem;line-height:1.2}' +
      'body.a-big .hl-grades .btn{padding:0.63rem 0.2rem 0.67rem}' +
      'body.f-serif .hl-grades .btn{padding:0.28rem 0.2rem 0.42rem}' +
      'body.a-big.f-serif .hl-grades .btn{padding:0.58rem 0.2rem 0.72rem}' +
      '.hl-grades .btn b,.hl-grades .btn span{display:block}' +
      '.hl-grades .btn span{font-size:0.72rem;font-weight:normal}' +
      'body.t-ink .hl-note{border-left-color:#fff}' +
      'body.t-ink .hl-item:active{background:#fff;color:#000}';
    var s = document.createElement('style');
    s.id = 'hl-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  // ------------------------------------------------------------ app

  KOS.apps.register({
    id: 'highlights', name: 'Highlights', icon: 'highlight', category: 'productivity',
    description: 'Review your Kindle highlights',
    open: function (ctx) {
      injectCss();
      loadFind(true);
      var sum = cached();

      var p = ui.page({ title: 'Highlights', actions: [{ icon: 'refresh', label: 'Refresh', onclick: function () { load(); } }] });
      p.onShow = function () { load(); }; // back from a review or a book

      function section(title) { p.body.appendChild(h('div', { cls: 'caps section-title', text: title })); }

      function paint(s) {
        ui.clear(p.body);
        if (!s) {
          p.setTitle('Highlights');
          p.body.appendChild(ui.empty('highlight', 'Can’t read your highlights', 'KindleOS didn’t answer. Try again in a moment.'));
          return p.refreshPager();
        }
        sum = s;
        var shown = s.total - s.hidden;
        p.setTitle('Highlights', s.total ? plural(s.total, 'highlight') + '  ·  ' + plural(s.books.length, 'book') : '');
        if (!s.total) {
          p.body.appendChild(ui.empty('highlight', 'No highlights yet',
            'In a book, hold a word, stretch the mark over the passage, then tap Highlight. What you highlight in the Kindle’s reader shows up here too.'));
          return p.refreshPager();
        }

        var n = toReview(s);
        if (n) {
          p.body.appendChild(ui.action({ eyebrow: 'Review', title: plural(n, 'highlight'), sub: reviewLine(s),
            onclick: function () { reviewPage(); } }));
        } else {
          p.body.appendChild(ui.action({ eyebrow: 'Review', icon: 'check', title: 'All caught up',
            sub: s.reviewed ? 'You reviewed ' + plural(s.reviewed, 'highlight') + ' today' : shown ? 'More come back tomorrow' : 'Every highlight is hidden from review' }));
        }

        if (s.daily) {
          section('Highlight of the day');
          var d = s.daily;
          p.body.appendChild(h('div', { cls: 'card tap', onclick: function () { bookPage(d.book, d.id); } }, [
            ui.words(h('div', { cls: 'hl-text', text: KOS.util.quote(d.text) }), { from: from(d) }),
            h('div', { cls: 'small muted hl-by', text: attribution(d) })
          ]));
        }

        section('Books');
        var l = h('div', { cls: 'list' });
        U.each(s.books, function (b) {
          l.appendChild(ui.row({ icon: 'book', title: b.book, sub: (b.author ? b.author + '  ·  ' : '') + plural(b.count, 'highlight'), chevron: true,
            onclick: function () { bookPage(b.book); } }));
        });
        p.body.appendChild(l);

        var src = s.sample ? 'Simulator: sample highlights, as they’d come from My Clippings.txt.' :
          'From the books you read in KindleOS' + (s.found ? ', and from the Kindle’s reader (My Clippings.txt' + (s.updated ? ', changed ' + ago(s.updated) : '') + ')' : '') + '.';
        p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem',
          text: 'Up to ' + plural(KOS.settings.get('highlights.newPerDay', 5), 'new highlight') + ' join the review each day. Each comes back less often: Again brings it back tomorrow, Good in a few days, Easy later still. ' + src }));
        p.refreshPager();
      }
      var busy = false;
      function load() { if (!busy) { busy = true; fetchSummary(function (err, s) { busy = false; paint(s); }); } }

      function ago(ms) {
        var d = KOS.time.of(ms), now = KOS.time.now();
        if (U.ymd(d) === U.ymd(now)) return 'today at ' + KOS.time.clock(d);
        return 'on ' + KOS.time.dateShort(d);
      }
      function dateOf(ms) { return ms ? KOS.time.dateShort(KOS.time.of(ms)) : ''; }

      // ---------------------------------------------------------- one book

      function bookPage(book, focusId) {
        var bp = ui.page({ title: book, whole: true });
        var list = [];
        function paintBook() {
          ui.clear(bp.body);
          if (!list.length) {
            bp.body.appendChild(ui.empty('highlight', 'No highlights', 'This book has no highlights any more.'));
            return bp.refreshPager();
          }
          bp.setTitle(book, plural(list.length, 'highlight'));
          var target = null;
          U.each(list, function (c) {
            var meta = [c.loc, dateOf(c.added), c.hidden ? 'Hidden from review' : c.due ? 'Next ' + KOS.time.dateShort(U.parseYmd(c.due)) : ''];
            var item = h('div', { cls: 'hl-item' + (c.hidden ? ' off' : ''), onclick: function () { itemMenu(c); } }, [
              h('div', { cls: 'hl-text', text: c.kind === 'note' ? c.text : KOS.util.quote(c.text) }),
              c.note ? h('div', { cls: 'hl-note', text: c.note }) : null,
              h('div', { cls: 'small muted hl-meta', text: meta.filter(function (x) { return x; }).join('  ·  ') })
            ]);
            if (c.id === focusId) target = item;
            bp.body.appendChild(item);
          });
          if (!bp.held) bp.held = ui.words(bp.body, { page: bp, from: function () { return list[0] ? from(list[0]) : book; } });
          // opened from the highlight of the day or Find: start at it
          if (target) bp.scroller.scrollTop = Math.max(0, target.offsetTop - 8);
          bp.refreshPager();
        }
        function loadBook() {
          KOS.get('/api/highlights/list?book=' + encodeURIComponent(book), function (err, l) {
            if (err && list.length) return ui.toast('Couldn’t load the highlights');
            if (err) {
              ui.clear(bp.body).appendChild(ui.empty('highlight', 'Couldn’t load the highlights', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: loadBook }));
              return bp.refreshPager();
            }
            list = l || [];
            paintBook();
          });
        }
        function itemMenu(c) {
          ui.menu(c.kind === 'note' ? 'Note' : 'Highlight', [
            inBook(c),
            { icon: 'notes', label: 'Copy to Notes', onclick: function () { copyToNotes(c); } },
            beamItem(c),
            computerItem(c),
            c.hidden ?
              { icon: 'undo', label: 'Bring back to review', onclick: function () { hide(c, false); } } :
              { icon: 'close', label: 'Hide from review', onclick: function () { hide(c, true); } }
          ]);
        }
        function hide(c, on) {
          KOS.post('/api/highlights/hide', { id: c.id, hidden: on }, function (err) {
            if (err) return ui.toast('Couldn’t change it');
            c.hidden = on;
            ui.toast(on ? 'Hidden from review' : 'Back in the review');
            paintBook();
          });
        }
        loadBook();
        ctx.show(bp);
      }

      // one made in KindleOS's reader knows its place
      function inBook(c) {
        return c.path && { icon: 'book', label: 'Open in the book', onclick: function () { KOS.shell.launch('library', { open: { path: c.path, title: c.book, at: c.at }, only: true }, { stack: true }); } };
      }

      // to another Kindle (Beam: it lands as a note), or to the computer,
      // added to Highlights/<book>.md in the Markdown folder (kosbridge;
      // kernel/highlights_send.go). Neither in the Kids profile. No computer
      // yet: it is connected first, and the highlight then sent (js/pc.js).
      function beamItem(c) {
        return KOS.beam.can() && { icon: 'send', label: 'Beam to another Kindle', onclick: function () { KOS.beam(ctx, 'highlight', c.id, c.book); } };
      }
      function computerItem(c) {
        if (!KOS.beam.can()) return null;
        return { icon: 'upload', label: 'Send to the computer', onclick: function () {
          KOS.computer.need({ what: 'Sending a highlight', head: 'Send it to your computer', icon: 'upload', line: 'kosbridge, a small program there, adds the highlight to a file for its book, in the Markdown folder you choose.' }, function () {
            ui.toast('Sending…');
            KOS.post('/api/highlights/send', { id: c.id }, function (err, r) {
              if (err) return ui.alert('Not sent', err.message);
              ui.toast((r.made ? 'Sent: a new file, ' : 'Sent: added to ') + r.path);
            });
          });
        } };
      }

      function from(c) { return attribution(c).replace('  ·  ', ', '); } // for a note
      function copyToNotes(c) {
        var db = KOS.kv('notes');
        db.get('items', function (err, items) {
          items = items || [];
          var body = (c.kind === 'note' ? c.text : KOS.util.quote(c.text)) + '\n\n— ' + from(c) +
            (c.loc ? ', ' + c.loc.toLowerCase() : '') + (c.note ? '\n\n' + c.note : '');
          items.unshift({ id: U.uid(), title: c.book, body: body, pinned: false, tags: ['highlight'], created: Date.now(), updated: Date.now() });
          db.put('items', items);
          ui.toast('Copied to Notes');
        }, []);
      }

      // ---------------------------------------------------------- review

      function reviewPage() {
        var cards = [], i = 0, done = 0, busy = false;
        var buttons = {};
        function gradeBtn(g, label, primary) {
          var b = h('button', { cls: 'btn' + (primary ? ' primary' : ''), onclick: function () { grade(g); } }, [h('b', { text: label }), h('span')]);
          buttons[g] = b;
          return b;
        }
        var grades = h('div', { cls: 'btn-row hl-grades' }, [gradeBtn('again', 'Again'), gradeBtn('good', 'Good', true), gradeBtn('easy', 'Easy')]);
        var rp = ui.page({
          title: 'Review',
          actions: [{ icon: 'more', label: 'More', onclick: function () {
            if (!cards[i]) return;
            ui.menu('Highlight', [
              inBook(cards[i]),
              { icon: 'notes', label: 'Copy to Notes', onclick: function () { copyToNotes(cards[i]); } },
              beamItem(cards[i]),
              computerItem(cards[i]),
              { icon: 'close', label: 'Hide from review', onclick: function () { hideCurrent(); } }
            ]);
          } }],
          footer: [grades]
        });

        function show() {
          ui.clear(rp.body);
          var c = cards[i];
          if (!c) return finish();
          rp.setTitle('Review', (i + 1) + ' of ' + cards.length);
          rp.body.appendChild(ui.words(h('div', { cls: 'hl-rv' }, [
            h('div', { cls: 'caps', text: c.due ? 'Coming back' : 'New' }),
            h('div', { cls: 'hl-text hl-big', style: 'margin-top:0.6rem', text: c.kind === 'note' ? c.text : KOS.util.quote(c.text) }),
            c.note ? h('div', { cls: 'hl-note', text: c.note }) : null,
            h('div', { cls: 'small muted hl-by', text: attribution(c) + (c.loc ? '  ·  ' + c.loc : '') })
          ]), { page: rp, from: from(c) }));
          U.each(['again', 'good', 'easy'], function (g) {
            buttons[g].lastChild.textContent = inDays((c.next && c.next[g]) || 1);
            ui.centreWords(buttons[g]);
          });
          rp.foot.style.visibility = '';
          rp.refreshPager();
        }
        function finish() {
          rp.setTitle('Review');
          rp.foot.style.visibility = 'hidden';
          rp.setActions([]);
          rp.body.appendChild(ui.empty('check', done ? 'All done' : 'Nothing to review',
            done ? 'You reviewed ' + plural(done, 'highlight') + '. More come back tomorrow.' : 'Everything is up to date. More come back tomorrow.',
            { label: 'Back to Highlights', onclick: function () { ctx.back(); } }));
          rp.refreshPager();
        }
        function grade(g) {
          var c = cards[i];
          if (!c || busy) return;
          busy = true;
          KOS.post('/api/highlights/review', { id: c.id, grade: g }, function (err) {
            busy = false;
            if (err) return ui.toast('Couldn’t save that');
            done++;
            i++;
            show();
          });
        }
        function hideCurrent() {
          var c = cards[i];
          if (!c || busy) return;
          busy = true;
          KOS.post('/api/highlights/hide', { id: c.id, hidden: true }, function (err) {
            busy = false;
            if (err) return ui.toast('Couldn’t hide it');
            ui.toast('Hidden from review');
            cards.splice(i, 1);
            show();
          });
        }
        rp.foot.style.visibility = 'hidden';
        KOS.get('/api/highlights/review', function (err, q) {
          if (err) {
            rp.body.appendChild(ui.empty('highlight', 'Can’t load the review', 'KindleOS didn’t answer. Try again in a moment.'));
            return rp.refreshPager();
          }
          cards = (q && q.cards) || [];
          show();
        });
        ctx.show(rp);
      }

      paint(sum);
      load();
      ctx.show(p);
      if (ctx.params && ctx.params.review) reviewPage();
      else if (ctx.params && ctx.params.book) bookPage(ctx.params.book);
    }
  });
})(window.KOS);

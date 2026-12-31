/*
 * Journal — one entry per day, a mood, and a gentle daily writing prompt.
 * Entries save themselves as you type.
 * ctx.params: { date: 'YYYY-MM-DD' } opens that day's entry; with only: true
 * (Find) without today's page under it.
 *
 * kv journal/entries = { 'YYYY-MM-DD': { text, mood: 1..5, updated } }
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var MOODS = ['Awful', 'Bad', 'Okay', 'Good', 'Great'];

  var PROMPTS = [
    'What made you smile today, even briefly?',
    'Describe a small thing you noticed that most people would miss.',
    'What is something you are looking forward to this week?',
    'Write about a conversation that stayed with you.',
    'What did you learn today, and from whom?',
    'Which part of your day felt the most like you?',
    'What would you tell yourself from one year ago?',
    'Name three things you are grateful for and why.',
    'What is a worry you can set down tonight?',
    'Describe the place you are sitting right now in detail.',
    'What habit are you quietly proud of?',
    'If today had a title, what would it be?',
    'Who deserves a thank-you note from you, and what would it say?',
    'What drained your energy today, and what restored it?',
    'Write about a book, song or film that is on your mind.',
    'What is one decision you are glad you made recently?',
    'Describe a moment today when time seemed to slow down.',
    'What would make tomorrow a little better than today?',
    'What are you avoiding, and what is the smallest first step?',
    'Write about someone who made your day easier.',
    'What does rest look like for you right now?',
    'Recall a favourite meal and who you shared it with.',
    'Which question keeps returning to you lately?',
    'What is something you changed your mind about?',
    'Describe the weather outside and how it matches your mood.',
    'What did you do today purely for fun?',
    'Write a short letter to your future self.',
    'What boundary would you like to keep more firmly?',
    'Which small win from this week deserves celebrating?',
    'What would you do with a completely free afternoon?'
  ];

  function injectCss() {
    if (document.getElementById('jr-css')) return;
    var css =
      '.jr-date{font-size:1.4rem;font-weight:bold;line-height:1.15}' +
      '.jr-prompt,.jr-note{display:table;width:100%}.jr-note{margin-top:0}' +
      '.jr-prompt>div,.jr-note>div{display:table-cell;vertical-align:top}' +
      '.jr-prompt .jr-q,.jr-note .jr-q{width:2.4rem}' +
      '.jr-prompt .ic,.jr-note .ic{width:1.5rem;height:1.5rem}.jr-note .caps{margin-bottom:0.3rem}' +
      '.jr-prompt .jr-pt{font-style:italic;font-size:1rem}' +
      '.jr-text{height:22rem;font-family:"Bookerly","Caecilia",Georgia,serif;font-size:1.15rem;line-height:1.5}' +
      'body.big-text .jr-text{height:12rem}' + // (it grows with what is written; 22 rem of the largest text were a page and more of nothing)
      '.jr-status{height:1.2rem;text-align:right;margin:0.35rem 0}.jr-status.none{height:0;margin:0.8rem 0 0}' + // (with nothing to say it leaves the gap of two boxes, not an empty line)
      '.jr-moods .seg>button{font-size:0.8rem;padding:0.6rem 0.1rem}' +
      '.jr-otd .caps{margin-bottom:0.2rem}' +
      '.jr-otd .jr-ex{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
    var s = document.createElement('style');
    s.id = 'jr-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function dayOfYear(d) {
    var start = new Date(d.getFullYear(), 0, 1);
    var cur = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((cur - start) / 86400000);
  }
  function promptFor(ymd) {
    var d = U.parseYmd(ymd);
    return PROMPTS[(dayOfYear(d) + d.getFullYear()) % PROMPTS.length];
  }
  KOS.journalUtil = { promptFor: promptFor, moods: MOODS };

  function longDate(ymd) {
    var d = U.parseYmd(ymd);
    return KOS.time.dateLong(d, 'other');
  }
  function firstLine(text) {
    var t = String(text || '').replace(/^\s+/, '');
    var i = t.indexOf('\n');
    return (i > -1 ? t.slice(0, i) : t).slice(0, 120);
  }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }

  KOS.apps.register({
    id: 'journal', name: 'Journal', icon: 'journal', category: 'productivity',
    description: 'A daily journal with moods and prompts',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var entries = db.peek('entries', {});
      if (!entries || typeof entries !== 'object' || entries instanceof Array) entries = {};

      var busy = false; // set once the user interacts; stops the late kernel refresh from redrawing
      function persist() { db.put('entries', entries); }
      function count() { var n = 0; for (var k in entries) if (entries.hasOwnProperty(k)) n++; return n; }
      function many(n) { return n ? n + (n === 1 ? ' entry' : ' entries') : ''; }

      // ------------------------------------------------------------ entry page

      // isToday: the app's main page (title "Journal", history action).
      function entryPage(date, isToday) {
        var e = entries[date] || { text: '', mood: 0 };
        var mood = e.mood || 0;
        var pending = false;

        var p = ui.page({
          title: isToday ? 'Journal' : KOS.time.dateShort(U.parseYmd(date)),
          subtitle: isToday ? many(count()) : String(U.parseYmd(date).getFullYear()),
          actions: isToday ? [
            { icon: 'list', label: 'History', onclick: historyPage }
          ] : [
            { icon: 'trash', label: 'Delete entry', onclick: function () {
              if (!entries[date]) return ctx.back();
              ui.confirm('Delete entry?', 'Your entry for ' + longDate(date) + '. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
                pending = false;
                var gone = entries[date], first = firstLine(gone.text);
                KOS.bin.put('journal', { id: date, e: gone }, KOS.time.dateShort(U.parseYmd(date)) + (first ? '  ·  ' + first : ''));
                delete entries[date];
                persist();
                ctx.back();
              }, true);
            } }
          ]
        });
        var b = p.body;
        b.appendChild(h('div', { cls: 'caps', text: isToday ? 'Today' : 'Entry' }));
        b.appendChild(h('div', { cls: 'jr-date', text: longDate(date) }));

        b.appendChild(h('div', { cls: 'caps section-title', text: 'How was the day?' }));
        var moodOpts = [];
        U.each(MOODS, function (m, i) { moodOpts.push({ value: i + 1, label: m }); });
        b.appendChild(h('div', { cls: 'jr-moods' }, ui.seg(moodOpts, mood, function (v) {
          busy = true;
          mood = v;
          saveNow();
        })));

        // today's question may be the pet's (KOS.pet; its switch: Settings › Companion, on as it comes)
        var qIc = h('div', { cls: 'jr-q' }), qText = h('div', { cls: 'jr-pt' }), qWho = null;
        b.appendChild(h('div', { cls: 'card soft jr-prompt', style: 'margin-top:1rem' }, [qIc, qText]));
        function question() {
          var asker = isToday ? KOS.pet.here('journal') : null, who = asker ? asker.name : '';
          if (who === qWho) return;
          qWho = who;
          qIc.innerHTML = KOS.icon(asker ? 'pet' : 'quote');
          qText.textContent = asker ? KOS.pet.words.asks(asker, promptFor(date)) : promptFor(date);
        }
        if (isToday) KOS.pet.watch(qText, question); else question();

        var ta = h('textarea', { cls: 'input jr-text', placeholder: (KOS.settings.get('textScale', 1) || 1) >= 1.2 ? 'Write what you like…' : 'Write as much or as little as you like…' });
        ta.value = e.text || '';
        b.appendChild(ui.grows(ta));
        var status = h('div', { cls: 'jr-status small faint' });
        b.appendChild(status);
        function said(s) { ui.line(status, s); (s ? U.removeClass : U.addClass)(status, 'none'); }
        said(e.updated ? 'Saved ' + savedLabel(e.updated) : '');

        // A note the pet left on this day (kernel/petlife.go): after a hard one, when a book ended, about a
        // line that was marked. It stands beside what was written, and is never a part of it.
        var noteBox = h('div', { cls: 'level' });
        b.appendChild(noteBox);
        if (KOS.pet.around() && KOS.settings.get('pet.notes', true) !== false && !KOS.kids.on()) KOS.get('/api/pet/note?day=' + date, function (err, r) {
          if (err || !r || !r.note || !document.body.contains(noteBox) || noteBox.firstChild) return;
          var card = h('div', { cls: 'card tap jr-note', role: 'button', 'data-kind': 'its note', onclick: function () {
            ui.confirm('Throw the note away?', 'It is the only one of that day, and ' + r.name + ' writes no other for it.', 'Throw it away', function () {
              KOS.post('/api/pet/note', { day: date }, function (e2) {
                if (e2) return ui.alert('Still there', ui.said(e2.message));
                ui.clear(noteBox);
                p.refreshPager();
              });
            }, true);
          } }, [h('div', { cls: 'jr-q', html: KOS.icon('pet') }), h('div', { cls: 'jr-pt' }, [h('div', { cls: 'caps', text: 'A note from ' + r.name }), h('div', { text: r.note })])]);
          noteBox.appendChild(card);
          p.refreshPager();
        });

        function savedLabel(ms) {
          // in KindleOS's time zone, like KOS.time.now()
          var d = new Date(ms + KOS.time.offsetMs);
          return U.ymd(d) === U.ymd(KOS.time.now()) ? 'at ' + KOS.time.clock(d) : 'on ' + KOS.time.dateShort(d);
        }

        function saveNow() {
          pending = false;
          var text = ta.value;
          if (!trim(text) && !mood) {
            if (entries[date]) { delete entries[date]; persist(); }
            said('');
          } else {
            entries[date] = { text: text, mood: mood, updated: Date.now() };
            persist();
            var s = 'Saved ' + savedLabel(entries[date].updated);
            said(s);
          }
          if (isToday) p.setTitle('Journal', many(count()));
        }
        var saveSoon = U.debounce(function () { if (pending) saveNow(); }, 1500);
        function onType() {
          busy = true;
          if (!pending) { pending = true; said('Editing…'); }
          saveSoon();
        }
        ta.addEventListener('input', onType, false);
        ta.addEventListener('keyup', onType, false);

        // On this day: same date in earlier years
        if (isToday) {
          var md = date.slice(4), yr = +date.slice(0, 4), found = [];
          for (var k in entries) {
            if (entries.hasOwnProperty(k) && k.slice(4) === md && +k.slice(0, 4) < yr) found.push(k);
          }
          found.sort().reverse();
          if (found.length) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'On this day' }));
            U.each(found.slice(0, 3), function (k) {
              var ago = yr - +k.slice(0, 4);
              var en = entries[k];
              b.appendChild(h('div', { cls: 'card tap jr-otd', onclick: function () { busy = true; ctx.show(entryPage(k, false)); } }, [
                h('div', { cls: 'caps', text: (ago === 1 ? '1 year ago' : ago + ' years ago') + (en.mood ? '  ·  ' + MOODS[en.mood - 1] : '') }),
                h('div', { cls: 'jr-ex', text: firstLine(en.text) || '(mood only)' })
              ]));
            });
          }
        }

        // Midnight: today's page is the new day's. Words being written stay with
        // the evening they began in.
        function onDay() {
          if (!ctx.front(p)) return; // (onShow sees to it)
          if (document.activeElement === ta && trim(ta.value)) return;
          ctx.replace(entryPage(U.ymd(KOS.time.now()), true));
        }
        if (isToday) KOS.events.on('day', onDay);
        p.onClose = function () { KOS.events.off('day', onDay); if (pending) saveNow(); };
        p.onShow = function () {
          if (!isToday) return;
          if (date !== U.ymd(KOS.time.now())) return ctx.replace(entryPage(U.ymd(KOS.time.now()), true)); // it is another day by now
          // Today's entry may have been edited or deleted from History: redraw if so.
          var cur = entries[date] || { text: '', mood: 0 };
          if ((cur.text || '') !== ta.value || (cur.mood || 0) !== mood) return ctx.replace(entryPage(date, true));
          p.setTitle('Journal', many(count()));
        };
        return p;
      }

      // ------------------------------------------------------------ history

      function historyPage() {
        busy = true;
        var hp = ui.page({ title: 'History' });
        function render() {
          var top = hp.scroller.scrollTop, b = ui.clear(hp.body);
          var keys = [];
          for (var k in entries) if (entries.hasOwnProperty(k)) keys.push(k);
          keys.sort().reverse();
          hp.setTitle('History', many(keys.length));
          if (!keys.length) {
            b.appendChild(ui.empty('journal', 'No entries yet', 'Write a few lines today: they show up here.'));
            KOS.bin.foot('journal', b);
            return hp.refreshPager();
          }
          ui.longList(hp, b, keys.length, function (i) {
            var k = keys[i], d = U.parseYmd(k), en = entries[k];
            return ui.row({
              title: KOS.time.DAYS[d.getDay()] + ' ' + d.getDate(),
              sub: firstLine(en.text) || 'No text',
              end: en.mood ? MOODS[en.mood - 1] : '',
              chevron: true,
              onclick: function () { ctx.show(entryPage(k, false)); }
            });
          }, { top: top, head: function (i) { var d = U.parseYmd(keys[i]); return KOS.time.MONTHS[d.getMonth()] + ' ' + d.getFullYear(); } });
          KOS.bin.foot('journal', b);
          hp.refreshPager();
        }
        // (an entry may have been put back from Recently deleted)
        hp.onShow = function () {
          var v = db.peek('entries', null);
          if (v && typeof v === 'object' && !(v instanceof Array)) entries = v;
          render();
        };
        render();
        ctx.show(hp);
      }

      var todayYmd = U.ymd(KOS.time.now());
      // { date } opens that day's entry over today's page; with only: true
      // (Find) that day alone, so Back returns to where you came from
      var want = ctx.params && ctx.params.date;
      var past = !!want && want !== todayYmd && /^\d{4}-\d{2}-\d{2}$/.test(want) && U.ymd(U.parseYmd(want)) === want && want < todayYmd;
      if (!(past && ctx.params.only)) ctx.show(entryPage(todayYmd, true));
      if (past) {
        busy = true;   // the kernel refresh below must not replace it
        ctx.show(entryPage(want, false));
      }
      // Pick up changes saved on another device / by the kernel.
      db.get('entries', function (err, v) {
        if (busy) return;
        if (v && typeof v === 'object' && !(v instanceof Array) && JSON.stringify(v) !== JSON.stringify(entries)) {
          entries = v;
          ctx.replace(entryPage(U.ymd(KOS.time.now()), true));
        }
      }, {});
    }
  });
})(window.KOS);

/*
 * Habits — daily check-ins with streaks, a week strip and a month heatmap.
 * Today's progress shows on the Home widget (storage: kv habits/items).
 *
 * habit: { id, name, icon, target: days per week (1..7), log: {'YYYY-MM-DD': true}, created,
 *          auto?: 'reading'|'journal'|'focus'|'cards', off?: {'YYYY-MM-DD': true} }
 *
 * A habit with auto ticks itself: the kernel ticks the days its source shows
 * you did it (kernel/habits_auto.go). A day unticked by hand goes into off,
 * so it isn't ticked again.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var ICON_CHOICES = ['habit', 'book', 'heart', 'drop', 'sun', 'moon', 'focus', 'journal', 'star',
    'flag', 'timer', 'user', 'brain', 'sparkle', 'notes', 'check', 'globe', 'game'];
  // what each icon is called (its button's label)
  var ICON_NAMES = { habit: 'Habit', book: 'Book', heart: 'Heart', drop: 'Water', sun: 'Sun', moon: 'Moon', focus: 'Focus',
    journal: 'Journal', star: 'Star', flag: 'Flag', timer: 'Timer', user: 'Person', brain: 'Brain', sparkle: 'Sparkle',
    notes: 'Notes', check: 'Check', globe: 'Globe', game: 'Game' };
  var INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];   // Sunday first, as Date.getDay()

  function injectCss() {
    if (document.getElementById('hb-css')) return;
    var css =
      '.hb-row{display:table;width:100%;table-layout:fixed;border-bottom:1px dotted #777}' +
      '.hb-row>div{display:table-cell;vertical-align:middle;padding:0.75rem 0}' +
      '.hb-row .hb-ic{width:2.8rem;padding-left:0.2rem;line-height:0}' + // (the picture alone sets its height, as a row's)
      '.hb-row .hb-ic .ic{width:1.5rem;height:1.5rem;vertical-align:top}' +
      '.hb-row .hb-main{overflow:hidden}' +
      '.hb-row .hb-name{font-weight:bold;font-size:1.15rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.hb-row .hb-sub{font-size:0.8rem;color:#444;margin-top:0.1rem}' +
      '.hb-row .hb-end{width:4.2rem;text-align:right}' +
      '.hb-row:active{background:#ddd}' +
      '.hb-big{width:3.2rem;height:3.2rem;line-height:2.95rem;border-radius:50%}' +
      '.hb-big .ic{width:1.9rem;height:1.9rem}' +
      '.hb-week{font-size:0;margin-top:0.35rem;white-space:nowrap}' +
      '.hb-week i{display:inline-block;width:0.95rem;height:0.95rem;border:2px solid #000;border-radius:0.2rem;margin-right:0.3rem}' +
      '.hb-week i.on{background:#000}' +
      '.hb-week i.fut{border-color:#aaa}' +
      '.hb-week i.today{border-width:3px}' +
      '.hb-map{width:100%;border-collapse:separate;border-spacing:0.3rem;table-layout:fixed}' +
      '.hb-map th{font-size:0.72rem;color:#444;font-weight:bold;padding-bottom:0.2rem}' +
      '.hb-map td{height:2.9rem;border:2px solid #000;border-radius:0.55rem;text-align:center;font-size:0.8rem;font-weight:bold;vertical-align:middle}' +
      '.hb-map td.on{background:#000;color:#fff}' +
      '.hb-map td.fut{border-color:#ddd;color:#767676}' + /* #767676: the dimmed text grey, 4.5:1 on paper and ink */
      '.hb-map td.out{border:0}' +
      '.hb-map td.today{border-width:3px}' +
      '.hb-month{display:table;width:100%;margin:1.2rem 0 0.4rem}' +
      '.hb-month>div{display:table-cell;vertical-align:middle}' +
      '.hb-icons{font-size:0;margin-right:-2%}' + // three rows of six
      '.hb-icons span{display:inline-block;width:14.6667%;height:3rem;line-height:2.75rem;text-align:center;border:2px solid #aaa;border-radius:0.55rem;margin:0 2% 0.6rem 0;font-size:1rem;position:relative}' +
      '.hb-icons .ic{position:absolute;left:0;right:0;top:0;bottom:0;margin:auto}' + // (on a line of text they stood 3.5 px low in the serif)
      '.hb-icons span.on{border-color:#000;background:#000;color:#fff}' +
      'body.t-ink .hb-row{border-bottom-color:#777}' +
      'body.t-ink .hb-row .hb-sub,body.t-ink .hb-map th{color:#bbb}' +
      'body.t-ink .hb-week i,body.t-ink .hb-map td{border-color:#fff}' +
      'body.t-ink .hb-week i.on,body.t-ink .hb-map td.on,body.t-ink .hb-icons span.on{background:#fff;color:#000}' +
      'body.t-ink .hb-week i.fut,body.t-ink .hb-map td.fut{border-color:#444}' +
      'body.t-ink .hb-map td.fut{color:#767676}' +
      'body.t-ink .hb-icons span.on{border-color:#fff}' +
      'body.t-ink .hb-row:active{background:#444}';
    var s = document.createElement('style');
    s.id = 'hb-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function today() { return U.ymd(KOS.time.now()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function todayDate() { var n = KOS.time.now(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  // Weeks start on the day set in Settings (Monday or Sunday), as in Calendar.
  function firstDay() { return (+KOS.settings.get('weekStart', 1) || 0) % 7; }
  // the column of d in a week (0 = the first day of the week)
  function col(d) { return (d.getDay() - firstDay() + 7) % 7; }
  // the first day of the week containing d
  function weekStart(d) { return addDays(d, -col(d)); }
  // the day initials, from the first day of the week
  function dayInitials() {
    var out = [], f = firstDay();
    for (var i = 0; i < 7; i++) out.push(INITIALS[(f + i) % 7]);
    return out;
  }

  // Current streak: consecutive done days ending today (or yesterday, if
  // today is not checked yet — the streak is still alive until midnight).
  function currentStreak(hb) {
    var log = hb.log || {}, d = todayDate(), n = 0;
    if (!log[U.ymd(d)]) d = addDays(d, -1);
    while (log[U.ymd(d)]) { n++; d = addDays(d, -1); }
    return n;
  }
  function bestStreak(hb) {
    var keys = [];
    for (var k in hb.log) if (hb.log.hasOwnProperty(k) && hb.log[k]) keys.push(k);
    keys.sort();
    var best = 0, run = 0, prev = null;
    U.each(keys, function (k) {
      var d = U.parseYmd(k);
      run = prev && U.ymd(addDays(prev, 1)) === k ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }
  function weekCount(hb) {
    var s = weekStart(todayDate()), n = 0;
    for (var i = 0; i < 7; i++) if (hb.log && hb.log[U.ymd(addDays(s, i))]) n++;
    return n;
  }
  function totalDone(hb) {
    var n = 0;
    for (var k in hb.log) if (hb.log.hasOwnProperty(k) && hb.log[k]) n++;
    return n;
  }
  // Completion: done days ÷ days the habit was due (target/7 of the days since it was created).
  function completion(hb) {
    var start = new Date((hb.created || Date.now()) + KOS.time.offsetMs);   // in KindleOS's time zone
    start = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    var days = Math.max(1, Math.round((todayDate() - start) / 86400000) + 1);
    var due = Math.max(1, days * (hb.target || 7) / 7);
    return Math.min(100, Math.round(totalDone(hb) / due * 100));
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  // what ticks a habit by itself
  var AUTO = [{ value: '', label: 'No, I tick it' }, { value: 'reading', label: 'Reading', said: 'your reading' },
    { value: 'journal', label: 'Journal', said: 'a journal entry' }, { value: 'focus', label: 'Focus', said: 'a focus session' },
    { value: 'cards', label: 'Flashcards', said: 'a Flashcards review' }];
  function autoOf(v) { for (var i = 0; i < AUTO.length; i++) if (AUTO[i].value === (v || '')) return AUTO[i]; return AUTO[0]; }
  // Ticks or unticks a day by hand. A habit that ticks itself remembers a
  // day unticked by hand, so it isn't ticked again.
  function setDay(hb, k, on) {
    hb.log = hb.log || {};
    if (on) {
      hb.log[k] = true;
      if (hb.off) delete hb.off[k];
    } else {
      delete hb.log[k];
      if (hb.auto) { hb.off = hb.off || {}; hb.off[k] = true; }
    }
  }
  // asks the kernel to tick the habits that tick themselves (it writes them
  // into kv habits/items, which comes back as kvChanged)
  function autoTick() { if (KOS.post) KOS.post('/api/habits/auto', {}); }
  // The toast after a check-in by hand (today, or a past day k), with Undo:
  // that day goes back as it was (a self-ticking habit's "unticked by hand"
  // mark too), then redraw(items) with the list as saved.
  function ticked(before, after, hb, on, redraw, k) {
    var undo = KOS.util.undoList(before, after), day = '';
    if (k && k !== KOS.util.ymd(KOS.time.now())) {
      var d = KOS.util.parseYmd(k);
      day = ' for ' + d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3);
    }
    KOS.ui.toast((on ? 'Checked in' : 'Check-in removed') + day, { action: 'Undo', onaction: function () {
      var db = KOS.kv('habits'), items = undo(db.peek('items', []) || []);
      db.put('items', items);
      if (redraw) redraw(items);
    } });
  }
  KOS.habitsUtil = { currentStreak: currentStreak, bestStreak: bestStreak, weekCount: weekCount, setDay: setDay, autoOf: autoOf, autoTick: autoTick, ticked: ticked };

  KOS.apps.register({
    id: 'habits', name: 'Habits', icon: 'habit', category: 'productivity',
    description: 'Build routines with daily check-ins',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var items = db.peek('items', []);
      var dirty = false;

      var p = ui.page({
        title: 'Habits',
        actions: [{ icon: 'plus', label: 'New habit', onclick: function () { editHabit(null); } }]
      });

      var touched = false; // local edits since opening win over the kernel copy
      function save() { touched = true; db.put('items', items); }
      function byId(id) { for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i]; return null; }
      // after an Undo: the saved list goes into the same objects (rows and an
      // open habit's page hold them), and the list is drawn again in place
      function again(back) {
        var m = {};
        U.each(back, function (x) { m[x.id] = x; });
        if (back.length !== items.length) items = back;
        else U.each(items, function (x) {
          var y = m[x.id], k;
          if (!y) return;
          for (k in x) if (x.hasOwnProperty(k)) delete x[k];
          U.extend(x, y);
        });
        var at = p.scroller.scrollTop;
        render();
        p.scroller.scrollTop = at;
      }

      function updateTitle() {
        var t = today(), done = 0;
        U.each(items, function (hb) { if (hb.log && hb.log[t]) done++; });
        p.setTitle('Habits', KOS.time.dateShort() + (items.length ? '  ·  ' + done + ' of ' + items.length + ' done' : ''));
      }

      function subText(hb) {
        var s = currentStreak(hb);
        return (s ? s + '-day streak' : 'No streak yet') + '  ·  ' + weekCount(hb) + '/' + (hb.target || 7) + ' this week' +
          (hb.auto ? '  ·  ticks itself' : '');
      }

      // ------------------------------------------------------------ today list

      function render() {
        dirty = false;
        var b = ui.clear(p.body);
        updateTitle();
        if (!items.length) {
          b.appendChild(ui.empty('habit', 'No habits yet', 'Add something you want to do regularly: reading, a walk, water. Check it off each day to build a streak.',
            { icon: 'plus', label: 'New habit', onclick: function () { editHabit(null); } }));
          KOS.bin.foot('habits', b);
          return p.refreshPager();
        }
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Today' }));
        var ul = h('div', { cls: 'list' });
        U.each(items, function (hb) { ul.appendChild(habitRow(hb)); });
        b.appendChild(ul);
        b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1rem', text: 'Tap the circle to check off today. Tap a habit for its history.' }));
        petEl = h('div', { cls: 'small muted hb-pet' });
        b.appendChild(petEl);
        KOS.pet.watch(petEl, petLine);
        KOS.bin.foot('habits', b);
        p.refreshPager();
      }
      // The pet does them with you (KOS.pet): how many of today's, in one line.
      var petEl; // (set by render, which may run before this line does)
      function petLine() {
        if (!petEl) return;
        var g = KOS.pet.here('habits'), t = today(), done = 0;
        U.each(items, function (hb) { if (hb.log && hb.log[t]) done++; });
        var text = g ? KOS.pet.words.habits(g, done, items.length) : '';
        if (petEl.textContent !== text) petEl.textContent = text;
        petEl.style.display = text ? '' : 'none';
      }

      function weekStrip(hb) {
        var el = h('div', { cls: 'hb-week' });
        var s = weekStart(todayDate()), t = today(), names = dayInitials();
        var cells = [];
        for (var i = 0; i < 7; i++) {
          var k = U.ymd(addDays(s, i));
          var c = h('i', { cls: (hb.log && hb.log[k] ? 'on' : '') + (k > t ? ' fut' : '') + (k === t ? ' today' : ''), title: names[i] });
          cells.push(c);
          el.appendChild(c);
        }
        el.todayCell = cells[col(todayDate())];
        return el;
      }

      function habitRow(hb) {
        var t = today();
        var check = h('span', { cls: 'check round hb-big' + (hb.log && hb.log[t] ? ' on' : ''), html: KOS.icon('check'), role: 'checkbox' });
        var sub = h('div', { cls: 'hb-sub' });
        ui.line(sub, subText(hb));
        var week = weekStrip(hb);
        var row = h('div', { cls: 'hb-row' }, [
          h('div', { cls: 'hb-ic', html: KOS.icon(hb.icon || 'habit') }),
          h('div', { cls: 'hb-main' }, [h('div', { cls: 'hb-name', text: hb.name }), sub, week]),
          h('div', { cls: 'hb-end' }, check)
        ]);
        ui.tap(row, function () { detail(hb); });
        ui.tap(check, function (e) {
          e.stopPropagation();
          var k = today(), before = U.clone(items);
          var on = !(hb.log && hb.log[k]);
          setDay(hb, k, on);
          save();
          ticked(before, items, hb, on, again);
          // Update only this row's pieces: the cheapest E-Ink redraw.
          U.toggleClass(check, 'on', on);
          if (week.todayCell) U.toggleClass(week.todayCell, 'on', on);
          ui.line(sub, subText(hb));
          updateTitle();
          petLine();
        });
        return row;
      }

      // ------------------------------------------------------------ detail

      function detail(hb) {
        var month = todayDate();
        month = new Date(month.getFullYear(), month.getMonth(), 1);
        var dp = ui.page({
          title: hb.name, subtitle: 'Goal: ' + plural(hb.target || 7, 'day') + ' a week',
          actions: [
            { icon: 'edit', label: 'Edit', onclick: function () { editHabit(hb); } },
            { icon: 'trash', label: 'Delete', onclick: function () { removeHabit(hb); } }
          ]
        });
        var stats = h('div');
        var monthHead = h('div', { cls: 'bold big center' });
        var mapBox = h('div');

        function renderStats() {
          ui.clear(stats);
          function stat(label, value) {
            return h('div', null, [h('div', { cls: 'card stat' }, [h('b', { text: value }), h('div', { cls: 'caps', text: label })])]); // .cols gutter sits on the wrapper
          }
          stats.appendChild(h('div', { cls: 'cols' }, [
            stat('Streak', String(currentStreak(hb))),
            stat('Best streak', String(bestStreak(hb))),
            stat('Completion', completion(hb) + '%')
          ]));
          stats.appendChild(h('div', { cls: 'small muted center', style: 'margin-top:0.8rem', text: plural(totalDone(hb), 'day') + ' done in total  ·  ' + weekCount(hb) + ' of ' + (hb.target || 7) + ' this week' }));
        }

        function renderMap() {
          ui.clear(mapBox);
          monthHead.textContent = KOS.time.MONTHS[month.getMonth()] + ' ' + month.getFullYear();
          var t = today();
          var tbl = h('table', { cls: 'hb-map' });
          var head = h('tr');
          U.each(dayInitials(), function (d) { head.appendChild(h('th', { text: d })); });
          var tb = h('tbody', null, head);
          var first = col(month);
          var days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
          var tr = h('tr');
          for (var i = 0; i < first; i++) tr.appendChild(h('td', { cls: 'out' }));
          for (var d = 1; d <= days; d++) {
            tr.appendChild(dayCell(U.ymd(new Date(month.getFullYear(), month.getMonth(), d)), d, t));
            if ((first + d) % 7 === 0) { tb.appendChild(tr); tr = h('tr'); }
          }
          if (tr.firstChild) {
            while (tr.childNodes.length < 7) tr.appendChild(h('td', { cls: 'out' }));
            tb.appendChild(tr);
          }
          tbl.appendChild(tb);
          mapBox.appendChild(tbl);
          dp.refreshPager();
        }

        // Past days can be toggled to fill in a forgotten check-in.
        function dayCell(k, d, t) {
          var on = !!(hb.log && hb.log[k]);
          var cell = h('td', { cls: (on ? 'on' : '') + (k > t ? ' fut' : '') + (k === t ? ' today' : ''), text: String(d) });
          if (k <= t) ui.tap(cell, function () {
            var before = U.clone(items);
            on = !(hb.log && hb.log[k]);
            setDay(hb, k, on);
            U.toggleClass(cell, 'on', on);
            save();
            ticked(before, items, hb, on, function (back) { again(back); renderStats(); renderMap(); }, k);
            dirty = true;
            renderStats();
          });
          return cell;
        }

        dp.body.appendChild(stats);
        dp.body.appendChild(h('div', { cls: 'hb-month' }, [
          h('div', { style: 'width:3rem' }, h('button', { cls: 'btn-ic', html: KOS.icon('back'), 'aria-label': 'Previous month', onclick: function () {
            month = new Date(month.getFullYear(), month.getMonth() - 1, 1); renderMap();
          } })),
          h('div', null, monthHead),
          h('div', { style: 'width:3rem;text-align:right' }, h('button', { cls: 'btn-ic', html: KOS.icon('forward'), 'aria-label': 'Next month', onclick: function () {
            month = new Date(month.getFullYear(), month.getMonth() + 1, 1); renderMap();
          } }))
        ]));
        dp.body.appendChild(mapBox);
        dp.body.appendChild(h('div', { cls: 'small muted center', style: 'margin-top:0.6rem', text: 'Tap a past day to fill in or undo a check-in.' }));
        dp.onShow = function () {
          dp.setTitle(hb.name, 'Goal: ' + plural(hb.target || 7, 'day') + ' a week');
          renderStats();
          renderMap();
        };
        function onDay() { renderStats(); renderMap(); }
        KOS.events.on('day', onDay);
        dp.onClose = function () { KOS.events.off('day', onDay); };
        renderStats();
        renderMap();
        ctx.show(dp);
      }

      function removeHabit(hb) {
        ui.confirm('Delete habit?', '“' + hb.name + '” and its history will be deleted. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
          KOS.bin.put('habits', hb, hb.name);
          items = items.filter(function (x) { return x.id !== hb.id; });
          save();
          dirty = true;
          ctx.back();
        }, true);
      }

      // ------------------------------------------------------------ edit

      function editHabit(hb) {
        var isNew = !hb;
        var draft = hb ? { name: hb.name, icon: hb.icon || 'habit', target: hb.target || 7, auto: hb.auto || '' } : { name: '', icon: 'habit', target: 7, auto: '' };
        var ep = ui.page({ title: isNew ? 'New habit' : 'Edit habit', actions: [
          !isNew && { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete habit?', '“' + hb.name + '” and its history will be deleted. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
              KOS.bin.put('habits', hb, hb.name);
              items = items.filter(function (x) { return x.id !== hb.id; });
              save();
              dirty = true;
              ctx.back(); // edit page
              ctx.back(); // detail page
            }, true);
          } }
        ] });
        var name = ui.input(draft.name, 'e.g. Read 20 pages');
        ep.body.appendChild(ui.field('Habit', name));

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Icon' }));
        var icons = h('div', { cls: 'hb-icons' });
        var iconEls = [];
        U.each(ICON_CHOICES, function (ic) {
          var el = h('span', { cls: draft.icon === ic ? 'on' : '', html: KOS.icon(ic), 'aria-label': ICON_NAMES[ic] || ic, role: 'button', onclick: function () {
            U.each(iconEls, function (x) { if (x !== el && x.className) x.className = ''; });
            el.className = 'on';
            draft.icon = ic;
          } });
          iconEls.push(el);
          icons.appendChild(el);
        });
        ep.body.appendChild(icons);

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Weekly goal' }));
        ep.body.appendChild(ui.stepper(draft.target, {
          min: 1, max: 7, step: 1,
          format: function (v) { return v === 7 ? 'Every day' : plural(v, 'day') + ' a week'; }
        }, function (v) { draft.target = v; }));

        ep.body.appendChild(h('div', { cls: 'caps section-title', text: 'Ticks itself' }));
        var autoList = h('div', { cls: 'list boxed' });
        function paintAuto() {
          ui.clear(autoList);
          autoList.appendChild(ui.row({ icon: draft.auto ? 'repeat' : 'check', title: draft.auto ? 'From ' + autoOf(draft.auto).said : 'No, I tick it', chevron: true, onclick: function () {
            ui.menu('Ticks itself', AUTO.map(function (a) {
              return { icon: a.value === draft.auto ? 'check' : null, label: a.label, onclick: function () { draft.auto = a.value; paintAuto(); } };
            }));
          } }));
        }
        paintAuto();
        ep.body.appendChild(autoList);
        ep.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'A habit can tick itself on the days you read a book, write in the journal, finish a focus session or review flashcards. You can still tick a day by hand.' }));

        ep.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: isNew ? 'Add habit' : 'Save', onclick: function () {
          draft.name = name.value.replace(/^\s+|\s+$/g, '');
          if (!draft.name) return ui.need(name, 'Give the habit a name');
          if (isNew) {
            var nh = { id: U.uid(), name: draft.name, icon: draft.icon, target: draft.target, log: {}, created: Date.now() };
            if (draft.auto) nh.auto = draft.auto;
            items.push(nh);
          } else {
            var it = byId(hb.id);
            if (it) {
              it.name = draft.name; it.icon = draft.icon; it.target = draft.target;
              if (draft.auto) it.auto = draft.auto; else { delete it.auto; delete it.off; }
            }
          }
          save();
          dirty = true;
          ctx.back();
        } }));
        ctx.show(ep.form());
        if (isNew) setTimeout(function () { try { name.focus(); } catch (e) {} }, 100);
      }

      // back from Recently deleted: a habit may have come back
      p.onShow = function () {
        if (KOS.bin.merge(items, db.peek('items', [])) || KOS.bin.stale('habits', p.body)) dirty = true;
        if (dirty) render(); else updateTitle();
      };
      // the kernel ticked a habit that ticks itself: its copy is the latest
      // (it reads ours first), so take it
      function onChanged(d) {
        if (!d || d.app !== 'habits' || d.key !== 'items') return;
        items = db.peek('items', []) || [];
        if (KOS.shell.current === 'habits') render(); else dirty = true;
      }
      KOS.events.on('kvChanged', onChanged);
      KOS.events.on('day', render); // midnight: nothing is ticked yet
      p.onClose = function () { KOS.events.off('kvChanged', onChanged); KOS.events.off('day', render); };
      render();
      ctx.show(p);
      db.get('items', function (err, v) { if (!touched && v && JSON.stringify(v) !== JSON.stringify(items)) { items = v; render(); } }, []);
      autoTick();
    }
  });
})(window.KOS);

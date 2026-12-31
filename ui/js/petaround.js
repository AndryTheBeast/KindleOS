/*
 * The pet around the OS (item 75, part 4): what the rest of KindleOS knows of
 * it, and the words it has outside its room.
 *
 * The kernel gives a glance (kernel/petaround.go, GET /api/pet/glance): how it
 * is, in a word and in a sentence, and when that changes by itself. A glance
 * is no visit: nobody is greeted and no leaves come of it. The last one is
 * kept here, so Home, Today and the apps draw at once from what is known, and
 * draw again only when it says something else.
 *
 * It is polite: one line where it has something to do with what you do, never
 * a dialog of its own, never over a page. Each place has its switch (Settings
 * › Companion), and Quiet keeps it to its room. Nothing of it is shown when
 * the Companion asks for the PIN, is hidden, or is not in the Kids profile.
 *
 *   KOS.pet.around(place)   may it say a word there? 'home' | 'today' | 'focus'
 *                           | 'habits' | 'journal' | 'weather' | 'find' | 'reader'
 *                           | 'foot' (under a book's page: only with 'reader')
 *   KOS.pet.peek()          the last glance, or null (none, or not known yet)
 *   KOS.pet.here(place)     the pet when it has hatched and may speak there
 *   KOS.pet.watch(el, fn)   fn(pet or null) at once, and again whenever it
 *                           says something else, as long as el is on the page
 *   KOS.pet.ask(cb)         ask the kernel now
 *   KOS.pet.wears(kind)     who lives here now, for its icon (icons.js, KOS.face)
 *   KOS.pet.changed()       it was looked after: what is kept is old
 *   KOS.pet.words           the lines it has in Focus, Habits, the Journal,
 *                           Weather and under a book's page
 *   KOS.pet.read(report)    the reader says what was read with it
 *   KOS.pet.keepWord(w, meaning, from)   a word that was looked up in a book
 *   KOS.pet.round(page, o)  a round of questions on a page (a chapter's, its words')
 *   KOS.pet.sorry(err, title, again, icon)   what stands on a page of its that didn't come
 *   KOS.pet.pal()           its pill in the bar at the top (live.js): {name, word, asleep, wish}, or null
 *   KOS.pet.overEdge(box)   Home's widgets: it looks over the lower edge of one of them now and then
 *   KOS.pet.names(text)     who is named most in a chapter; KOS.pet.mind(path, name, end, cb): what it makes of them
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, S = KOS.settings, ui = KOS.ui, h = ui.h;
  // where it speaks unless told otherwise (kernel/storage.go has the same): everywhere, each place
  // with its switch. The Journal's question and its seat under a book's page were off until wanted;
  // the owner, asked where it may speak first: “it can speak everywhere” (28 Dec 2026).
  // (Under a page only where it reads along; Find's page is its own, "Ask <name>": shell.js, petask.js)
  var PLACES = { home: true, today: true, focus: true, habits: true, journal: true, weather: true, find: true, reader: true, foot: true };
  var FRESH = 20000, OLD = 5 * 60000, MOST = 6 * 3600000;

  var last = null, known = false, askedAt = 0, dueAt = 0, busy = false, eyes = [], waiting = [], seeing = null;
  // (it changed while a glance was on its way: that glance is of before. Home
  // kept the old name for up to a minute, and whoever asked was told the old
  // one. It is asked once more instead: 27 Dec 2026.)
  var stale = false;

  // Is the Companion there for whoever holds the Kindle now?
  function open() {
    var a = KOS.apps.get('pet');
    return !!a && !a.hidden && KOS.kids.allows('pet') && !KOS.appLock.locked('pet');
  }
  function around(place) {
    if (!open() || S.get('pet.quiet', false)) return false;
    if (place === 'foot' && S.get('pet.reader', PLACES.reader) === false) return false;
    return !place || !(place in PLACES) || S.get('pet.' + place, PLACES[place]) !== false;
  }
  // its icon is the animal's own (icons.js); nobody's where it is not to be seen, and as it was while it isn't known
  function wear() { if (!open()) KOS.face.wear(''); else if (known) KOS.face.wear(last ? last.egg ? 'egg' : last.kind : ''); }
  function here(place) { return last && !last.egg && around(place) ? last : null; }

  function says(g) {
    var how = [open(), JSON.stringify(S.get('pet', null))];
    return (g ? [g.name, g.kind, g.age, g.mood, g.wish, g.word, g.line, g.together, g.asleep, g.egg, g.news || '', g.asks || '', g.hiding ? 'h' : ''].join('|') : known ? '-' : '?') + '/' + how.join('|');
  }
  // Is anybody watching who is on the screen? (whose page lies under another one is kept, and hears of it when that is back)
  function look() {
    var on = false;
    eyes = eyes.filter(function (e) { return document.body.contains(e.el) || KOS.shell.holds(e.el) || (!e.seen && Date.now() - e.born < 60000); });
    U.each(eyes, function (e) { if (document.body.contains(e.el)) on = e.seen = true; });
    return on;
  }
  function tell() {
    var s = says(last);
    inBar();
    U.each(eyes.slice(), function (e) {
      if (e.last === s || e.seen && !document.body.contains(e.el)) return; // nothing to draw again, or not now
      e.last = s;
      try { e.fn(last); } catch (x) {}
    });
  }
  function ask(cb) {
    if (cb) waiting.push(cb);
    if (busy) return;
    busy = true;
    stale = false;
    askedAt = Date.now();
    KOS.get('/api/pet/glance', function (err, r) {
      busy = false;
      if (stale) return ask();
      var l = waiting;
      waiting = [];
      if (!err && r && typeof r === 'object') {
        last = r.pet && typeof r.pet === 'object' ? r.pet : null;
        known = true;
        dueAt = last && last.next > 0 ? Date.now() + Math.min(last.next, MOST) : 0;
        wear();
        inBar();
      }
      U.each(l, function (fn) { try { fn(last); } catch (x) {} });
      if (look()) tell();
    });
  }
  function age() { var a = Date.now() - askedAt; return a < 0 ? OLD : a; }
  function due() { return !known || (dueAt && Date.now() >= dueAt) || age() >= OLD; }
  function tick() {
    if (!look()) { // (nobody watches: once, for its icon; and for its pill in the top bar when that changes by itself)
      if (open() && (!known || (S.get('live.companion', true) !== false && !S.get('pet.quiet', false) && dueAt && Date.now() >= dueAt))) ask();
      inBar();
      return;
    }
    if (open() && due()) ask();
    else tell(); // (a switch was turned meanwhile)
  }

  // ---------------------------------------------------------------- words

  function focus(g, st) {
    var n = g.name;
    if (g.asleep) return n + ' is asleep beside you.';
    if (st.mode !== 'work') return st.running ? n + ' has a break with you.' : n + ' is ready for a break too.';
    if (st.running) return n + ' is working beside you.';
    return st.begun ? n + ' waits beside you.' : n + ' will work beside you.';
  }
  function proud(g) { return g.asleep ? g.name + ' will be proud when it wakes.' : g.name + ' is proud of you.'; }

  function habits(g, done, all) {
    var n = g.name;
    if (!all) return '';
    if (!done) return n + (all === 1 ? ' does it with you.' : ' does them with you.');
    if (done >= all) return n + (all === 1 ? ' did it with you today.' : ' did all ' + all + ' with you today.');
    return n + ' did ' + done + ' of ' + all + ' with you today.';
  }

  function asks(g, question) { return g.name + ' asks: ' + question; }

  // What it makes of today's weather: {icon, text}. f: the forecast for this
  // hour (KOS.forecast.at), in your units.
  function weather(g, f) {
    var n = g.name, d = (f.daily || [])[0] || null, F = f.units === 'imperial';
    var rain = d && typeof d.rain === 'number' ? Math.round(d.rain) : 0, wet = f.icon === 'rain' || f.icon === 'drizzle';
    function line(icon, text) { return { icon: icon, text: text }; }
    if (g.asleep) return line('pet', n + ' is asleep, whatever the weather.');
    if (f.icon === 'storm') return line('pet', 'Thunder: ' + n + ' stays in with a book.');
    if (f.icon === 'snow') return line('pet', 'Snow! ' + n + ' wants to see its garden.');
    if (wet || rain >= 50) return line('umbrella', n + ' has its umbrella out' + (rain ? ': ' + rain + '% rain today.' : '.'));
    if (rain >= 30) return line('umbrella', n + ' would take an umbrella: ' + rain + '% rain today.');
    if (f.icon === 'fog') return line('pet', 'Fog: ' + n + ' can’t see the end of its garden.');
    if (d && d.max >= (F ? 86 : 30)) return line('pet', 'A hot one, ' + U.deg(d.max) + ': ' + n + ' keeps to the shade.');
    if (d && d.min <= (F ? 32 : 0)) return line('pet', 'Down to ' + U.deg(d.min) + ': ' + n + ' keeps warm inside.');
    if (f.icon === 'sun') return line('pet', f.isDay === false ? 'A clear night: ' + n + ' looks at the stars.' : 'A clear day: ' + n + ' is out in its garden.');
    return line('umbrella', 'No umbrella today, says ' + n + '.');
  }

  // Its word under the page at a chapter's end (n: which chapter; end: the book's last page).
  // (short: for a narrow line under the page: large text, a long name, the
  // time left beside it. A word of its own is never cut: reader.js tries the
  // long one, then the short, then leaves the chapter's name.)
  function chapter(g, n, end, short) {
    var name = g.name, k = (n > 0 ? n : 0) % 4;
    if (g.asleep) return name + (short ? ' is asleep.' : ' fell asleep a while ago.');
    if (end) return short ? 'The end.' : 'The end. ' + name + ' closes the book with you.';
    if (short) return [name + ' liked this one.', 'One more, says ' + name + '.', name + ' turns the page.', 'A chapter read.'][k];
    return ['End of the chapter. ' + name + ' liked this one.', 'A chapter done. One more, says ' + name + '.',
      'End of the chapter: ' + name + ' turns the page with you.', name + ' marks the chapter as read.'][k];
  }

  // What was read goes to whoever has a pet that is out of its egg: also in
  // Quiet and with its app locked, for it lives on whether it is seen or not.
  function read(report, cb) {
    function send(g) {
      if (!g || g.egg) return cb && cb(null);
      KOS.post('/api/pet/read', report, function (err, r) { if (cb) cb(err ? null : r); });
    }
    if (known) send(last); else ask(send);
  }
  // A word looked up in a book, with what it means: kept where it reads along.
  function keepWord(w, meaning, from) {
    if (!here('reader') || !w || !meaning) return;
    KOS.post('/api/pet/words', { add: { w: w, g: meaning, from: from || '' } }, function () {});
  }

  // A round of questions on a page of its own (about a chapter, in the reader;
  // about the words looked up, in its room): one at a time. After an answer
  // the right one is marked, and a wrong one gets no more than "Not this time".
  // o: { title, asks: [{ ask, text, choices, right, where }], whereLabel,
  //      where(a), done(right, of, answers, say), again(), leave(), leaveLabel }
  function round(c, o) {
    var asks = o.asks, n = 0, right = 0, answers = [];
    function btn(label, fn, cls) { return h('button', { cls: 'btn' + (cls ? ' ' + cls : ''), text: label, onclick: fn }); }
    function ask() {
      var a = asks[n], answered = false, rows = [];
      ui.clear(c.body);
      c.setTitle(o.title, (n + 1) + ' of ' + asks.length);
      c.scroller.scrollTop = 0;
      c.body.appendChild(h('div', { cls: 'pq-ask', text: a.ask }));
      if (a.text) c.body.appendChild(h('div', { cls: 'pq-text', text: a.text }));
      var box = h('div', { cls: 'list boxed pq-list' }), said = h('div', { cls: 'small muted pq-said', text: '\u00a0' });
      function on() { n++; if (n < asks.length) ask(); else done(); KOS.screen.changed(0.5); }
      var label = n + 1 < asks.length ? 'Next' : 'See how it went';
      var btns = a.where && o.where ? h('div', { cls: 'btn-row pq-btns' }, [btn(o.whereLabel || 'Show me', function () { o.where(a); }), btn(label, on, 'primary')])
        : h('div', { cls: 'pq-btns' }, btn(label, on, 'primary block'));
      btns.style.visibility = 'hidden';
      U.each(a.choices, function (ch, i) {
        var mark = h('span', { cls: 'pq-mark' });
        var r = ui.row({ title: ch, titleWrap: true, end: mark, endCls: 'chev', onclick: function () {
          if (answered) return;
          answered = true;
          answers[n] = i === a.right;
          if (i === a.right) right++;
          U.each(rows, function (x, k) {
            U.removeClass(x.row, 'tap');
            if (k === a.right) { x.mark.innerHTML = KOS.icon('check'); x.row.setAttribute('data-is', 'right'); }
            else if (k === i) { x.mark.innerHTML = KOS.icon('close'); x.row.setAttribute('data-is', 'not'); }
          });
          said.textContent = i === a.right ? 'Right.' : 'Not this time.';
          btns.style.visibility = '';
          c.refreshPager();
          // More than fits the screen (large text, long answers): what was said
          // and the way on come onto it. They stood two pages further down, and
          // nothing on the screen said that there was more (140 % with larger
          // targets, 27 Dec 2026).
          setTimeout(function () {
            var low = c.scroller.getBoundingClientRect().bottom, chip = c.el && c.el.querySelector('.pager');
            if (chip && chip.offsetHeight) low = Math.min(low, chip.getBoundingClientRect().top);
            if (btns.getBoundingClientRect().bottom > low + 1 && c.pager && c.pager.last) c.pager.last();
          }, 0);
          KOS.screen.changed(0.3);
        } });
        r.setAttribute('data-kind', 'an answer');
        rows.push({ row: r, mark: mark });
        box.appendChild(r);
      });
      c.body.appendChild(box);
      c.body.appendChild(said);
      c.body.appendChild(btns);
      c.refreshPager();
    }
    function done() {
      ui.clear(c.body);
      c.setTitle(o.title);
      c.scroller.scrollTop = 0;
      var box = ui.empty('pet', right + ' of ' + asks.length, '\u00a0');
      U.addClass(box, 'pq-done');
      c.body.appendChild(box);
      c.body.appendChild(h('div', { cls: 'btn-row pq-btns' }, [btn('Another round', o.again), btn(o.leaveLabel || 'Done', o.leave, 'primary')]));
      c.refreshPager();
      o.done(right, asks.length, answers, function (text) { ui.line(box.lastChild, text || '\u00a0'); c.refreshPager(); });
    }
    ask();
  }

  // ------------------------------------------------- its pill in the top bar
  // Its face, and in the fewest words what it wants or has to say; its name when it wants nothing.
  // (live.js puts it into the bar and finds the room.) Not while it is out, or hides in an app.
  var WISH = { food: 'Hungry', sleep: 'Tired', wash: 'A wash', play: 'A game', cuddle: 'A cuddle' };
  function pal() {
    if (!last || last.egg || last.hiding || last.word === 'Out visiting' || !around()) return null;
    var wish = last.asleep ? '' : WISH[last.wish] || '';
    return { name: last.name, kind: last.kind, asleep: !!last.asleep, wish: wish ? last.wish : '', word: last.asleep ? last.name : wish || (last.asks ? 'A question' : last.news ? 'News' : last.name) };
  }
  var inBarWas = '';
  function inBar() {
    var p = pal(), says = p ? [p.kind, p.name, p.word, p.asleep].join('|') : '';
    if (says === inBarWas) return;
    inBarWas = says;
    if (KOS.live && KOS.live.soon) KOS.live.soon();
  }

  // ------------------------------------------------- over a widget's edge
  // It wanders: for twenty minutes in every hour or so its head looks over the lower edge of one of
  // Home's widgets, where there is room beside the words. It comes and goes with the minute that is
  // drawn anyway, or when Home is opened.
  var heads = {}; // kind + age → its head, as the kernel drew it
  function slotNow() {
    var d = KOS.time.now(), n = d.getDate() * 72 + d.getHours() * 3 + Math.floor(d.getMinutes() / 20);
    return n % 3 === 1 ? -1 : n; // (one time in three it is elsewhere)
  }
  function overEdge(box, at) {
    if (!box || !document.body.contains(box)) return;
    var g = here('home'), slot = at === undefined ? slotNow() : at, old = box.querySelector('.w-peek');
    if (!g || g.asleep || g.hiding || g.word === 'Out visiting' || S.get('pet.peek', true) === false || slot < 0 || U.hasClass(box, 'wlist')) { if (old) old.parentNode.removeChild(old); return; }
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16, w = Math.round(1.9 * rem), key = g.kind + '|' + g.age + '|' + w;
    var head = heads[key];
    if (head === undefined) {
      heads = {}; // (one at a time: it grows, and the text has another size)
      heads[key] = null;
      KOS.get('/api/pet/peek?w=' + Math.round(w * ui.panelRatio()), function (err, r) {
        if (err || !r || !r.picture) { delete heads[key]; return; }
        heads[key] = r.picture;
        overEdge(box, at);
      });
      return;
    }
    if (!head) return;
    // where it can: beside the words of a widget that is not its own
    var l = box.querySelectorAll('.widget'), can = [], i;
    for (i = 0; i < l.length; i++) {
      if (U.hasClass(l[i], 'add') || l[i].getAttribute('data-widget') === 'pet') continue;
      var b = l[i].getBoundingClientRect(), right = b.right - 0.7 * rem, top = b.bottom - 2 - 1.75 * rem, free = b.width > 0;
      U.each(l[i].querySelectorAll('.w-sub, .w-value'), function (t) {
        var r = document.createRange();
        r.selectNodeContents(t);
        U.each(r.getClientRects(), function (q) { if (q.width > 0 && q.bottom > top && q.right > right - w - 0.3 * rem) free = false; });
      });
      if (free) can.push(l[i]);
    }
    if (!can.length) { if (old) old.parentNode.removeChild(old); return; }
    var on = can[slot % can.length], ob = on.getBoundingClientRect(), pb = box.getBoundingClientRect();
    var mark = on.getAttribute('data-widget') + '|' + key;
    if (old && old.getAttribute('data-on') === mark) return;
    if (old) old.parentNode.removeChild(old);
    var el = h('span', { cls: 'w-peek', role: 'img', 'data-on': mark, 'aria-label': g.name + ' looks over the edge', html: head }), svg = el.firstChild;
    svg.style.width = w + 'px';
    svg.style.height = Math.round(+svg.getAttribute('height') / ui.panelRatio()) + 'px';
    el.style.left = Math.round(ob.right - 0.7 * rem - w - pb.left) + 'px';
    el.style.bottom = Math.round(pb.bottom - ob.bottom + 2) + 'px'; // (on the edge's inner side)
    box.appendChild(el);
  }

  // ------------------------------------------------- the names in a book
  // Who is named most in a chapter: a word with a capital in the middle of a sentence, five times at
  // the least. Only of what has been read, and at a chapter's end, so nothing is given away.
  var NONAME = /^(Mr|Mrs|Miss|Ms|Sir|Lady|Lord|God|Dr|The|And|But|You|Your|His|Her|She|They|That|This|What|When|Where|Who|Why|How|There|Then|Yes|Not|Now|Well|For|From|With|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Chapter|English|French|German|American|Italian|Spanish|Christmas|Captain|Doctor|Professor|King|Queen|Prince|Princess|Father|Mother|Aunt|Uncle)$/;
  function names(text) {
    var re = /[a-z,;][ \u00a0]([A-Z][a-z\u00e0-\u00ff]{2,14})(?=[ ,.;:!?\u2019'])/g, n = {}, m, best = '', k = 0;
    text = String(text || '').slice(0, 200000);
    while ((m = re.exec(text)) && k++ < 20000) {
      var w = m[1];
      if (NONAME.test(w)) continue;
      n['$' + w] = (n['$' + w] || 0) + 1;
      if (!best || n['$' + w] > n['$' + best]) best = w;
    }
    return best && n['$' + best] >= 5 ? best : '';
  }
  function mind(path, name, end, cb) {
    KOS.post('/api/pet/minds', { path: path, name: name, end: !!end }, function (err, r) { cb(!err && r && r.text ? String(r.text) : ''); });
  }

  // In how many places it shows itself, for its About and Settings: "Quiet",
  // "Nowhere", "1 place", "5 places".
  function summary() {
    var n = 0, k, ids = S.get('homeWidgetIds', null);
    if (S.get('pet.quiet', false)) return 'Quiet';
    for (k in PLACES) if (PLACES.hasOwnProperty(k) && k !== 'home' && k !== 'foot' && S.get('pet.' + k, PLACES[k]) !== false) n++;
    if (S.get('homeWidgets', true) !== false && ids && ids.indexOf && ids.indexOf('pet') >= 0) n++;
    if (S.get('lockscreen.enabled', true) && S.get('lockscreen.widget', 'quote') === 'pet') n++;
    return n ? n + (n === 1 ? ' place' : ' places') : 'Nowhere';
  }

  // ------------------------------------------------- in a friend's garden
  // One that said goodbye is kept for 30 days (kernel/petaway.go). Two pages
  // call it back or let it stay, in the same words: the Companion's first
  // page and Settings › Recently deleted.
  var gone = 0, goneName = '';
  var garden = {
    // (how many wait there and the first one's name, as last heard: for Settings' own line)
    count: function () { return gone; },
    name: function () { return goneName; },
    // cb(err, list, all): the list, and how many days one is kept
    list: function (cb, w) {
      KOS.get('/api/pet/away' + (w ? '?w=' + w : ''), function (err, d) {
        var l = !err && d && d.list instanceof Array ? d.list : [];
        if (!err) { gone = l.length; goneName = l.length ? String(l[0].name || '') : ''; }
        if (cb) cb(err, l, !err && d && d.days > 0 ? d.days : 30);
      });
    },
    // since when, as Recently deleted says it of a note (by the kernel's own count of its days)
    ago: function (o, all) { var d = (all || 30) - o.days; return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; },
    left: function (o) { return o.days === 1 ? 'last day' : o.days + ' days left'; },
    // done(err, view): its room as it is now
    back: function (o, done, more) {
      var body = { what: 'callback', who: o.id }, k;
      for (k in more || {}) if (more.hasOwnProperty(k)) body[k] = more[k];
      KOS.post('/api/pet/do', body, function (err, v) {
        if (err || !v) {
          err = err || new Error('No answer');
          ui.alert(o.name + ' is not back', ui.said(err.message));
          if (done) done(err);
          return;
        }
        ui.toast(o.name + ' is home again.');
        garden.list();
        KOS.pet.changed();
        if (done) done(null, v);
      });
    },
    // done(err, {list}) after a yes: what this Kindle kept of it is gone then
    stay: function (o, done) {
      ui.confirm('Let ' + o.name + ' stay there?', o.name + ' stays in its friend\u2019s garden for good. What this Kindle kept of it (its diary, its things, what it knows about you) is deleted now, and can\u2019t be brought back.', 'Let it stay', function () {
        KOS.post('/api/pet/away', { forget: o.id }, function (err, d) {
          if (err) {
            ui.alert('Still there', ui.said(err.message));
            if (done) done(err);
            return;
          }
          gone = d && d.list instanceof Array ? d.list.length : 0;
          goneName = gone ? String(d.list[0].name || '') : '';
          ui.toast(o.name + ' stays where it is.');
          if (done) done(null, d || {});
        });
      }, true);
    }
  };

  KOS.pet = {
    garden: garden,
    places: PLACES,
    summary: summary,
    around: around,
    open: open,
    peek: function () { return last; },
    // a page of its that didn't come: said, with Try again; and where nobody lives here yet, the way to somebody
    sorry: function (err, title, again, icon) {
      var said = err && err.message || 'Something went wrong.';
      if (/^There is no companion/.test(said)) return ui.empty('pet', 'Nobody lives here yet', 'Ten animals are waiting to be chosen. The one you take comes in an egg.', { icon: 'pet', label: 'Choose a companion', onclick: function () { KOS.shell.launch('pet'); } });
      return ui.empty(icon || 'pet', title, ui.said(said), { icon: 'refresh', label: 'Try again', onclick: again });
    },
    known: function () { return known; },
    // its room says who lives there now (kind, 'egg' or ''): the icon is right before the next glance
    wears: function (kind) { if (open()) KOS.face.wear(kind); },
    here: here,
    ask: ask,
    changed: function () { askedAt = 0; dueAt = 0; if (busy) stale = true; if (look() && open()) ask(); },
    watch: function (el, fn) {
      // (who is on the page already is seen at once, and whoever has left is
      // let go now: a book opened and closed thirty times in a minute was
      // kept thirty times, each with its page, until the next look)
      var e = { el: el, fn: fn, seen: document.body.contains(el), born: Date.now() };
      e.last = says(last);
      look();
      eyes.push(e);
      // (most ask while their page is still being put up, and it stands there a moment later: seen then, it
      // goes with the page. Left within its first minute it was kept for that minute: Weather opened and
      // closed twenty times was there twenty times, 30 Dec 2026)
      if (!e.seen && !seeing) seeing = setTimeout(function () { seeing = null; look(); }, 150);
      fn(last);
      if (open() && (due() || age() >= FRESH)) ask();
    },
    // how many are watched (at: as of then; who was never on a page is let go after a minute)
    watching: function (at) {
      var now = at || Date.now();
      return eyes.filter(function (e) { return document.body.contains(e.el) || (!e.seen && now - e.born < 60000); }).length;
    },
    // (how many are held this moment, gone or not: for the self-test)
    kept: function () { return eyes.length; },
    words: { focus: focus, proud: proud, habits: habits, asks: asks, weather: weather, chapter: chapter },
    pal: pal,
    overEdge: overEdge,
    names: names,
    mind: mind,
    read: read,
    keepWord: keepWord,
    round: round
  };
  KOS.time.everyMinute(tick);
  KOS.events.on('shown', tick); // (another page is on the screen: it may have been covered since)
  // a switch of its own was turned, its app locked or a child's profile entered: who watches hears of it at once
  // (both ways a setting changes: announced by the kernel, and taken in here; the App lock's
  // PIN is known a moment after its list, and only the second of the two comes then)
  function turned(p) { if (p && (p.pet || p.appLock || p.kids)) setTimeout(function () { wear(); inBar(); if (look()) tell(); }, 0); }
  KOS.events.on('settings', turned);
  S.onChange(turned);

  // ---------------------------------------------------------- Home's widget

  // How it is, and one tap to its room. (A widget of a locked app says only
  // "Locked", and the Kids profile has no widgets: Home sees to both.)
  KOS.widgets.register({
    id: 'pet', apps: ['pet'], name: 'Companion', icon: 'pet', description: 'How your pet is, one tap to its room',
    open: function () { KOS.shell.launch('pet'); },
    render: function (box) {
      var fill = KOS.widgets.fill;
      KOS.pet.watch(box, function (g) {
        if (S.get('pet.quiet', false)) return fill(box, 'pet', g ? g.name : 'Companion', 'Quiet', ['Keeps to its room', 'In its room'], g ? [g.name + ' keeps to its room', g.name] : null);
        if (!g) return KOS.pet.known() ? fill(box, 'pet', 'Companion', 'No pet yet', ['Tap to choose one', 'Choose one']) : fill(box, 'pet', 'Companion', '\u2014', 'Looking\u2026');
        fill(box, 'pet', g.name, g.word, [g.together, g.egg ? 'Not yet' : 'Day ' + (g.days + 1)], [g.name + ' \u00B7 ' + g.together, g.name]);
      });
    }
  });
})(window.KOS);

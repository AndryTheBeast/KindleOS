/*
 * KindleOS widgets — small live tiles for Home.
 * Each widget renders into a .widget box: w-label, w-value, w-sub.
 * Data comes from the same storage the apps use, so they always agree.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util;

  // Paint from the local cache at once, then again if the kernel has newer data.
  function load(app, key, def, paint) {
    var db = KOS.kv(app), first = db.peek(key, def);
    paint(first);
    db.get(key, function (err, v) {
      if (JSON.stringify(v) !== JSON.stringify(first)) paint(v || def);
    }, def);
  }

  // sub: the small line; as an array, wordings of the same thing with the
  // longest first: the first that fits is shown ("No upcoming…", 2026-12-24).
  // label: may be such an array too.
  // line: the small line's wordings where the widgets are lines without a label
  // (the largest text): what the label alone said ("Tomorrow", the city) is in
  // them. "Dinner 20:00" was tomorrow's (2026-12-24). line.whole: the value is
  // never what is cut, a shorter small line comes first (the sky, 25 Dec 2026).
  function fill(box, icon, label, value, sub, line) {
    box.kosLine = line || null;
    var ways = box.kosWays = sub instanceof Array ? sub : [sub], names = box.kosNames = label instanceof Array ? label : [label];
    sub = ways[0];
    label = names[0];
    U.removeClass(box, 'w-bare');
    box.innerHTML = KOS.icon(icon) + '<div class="w-label">' + U.esc(label) + '</div>' +
      '<div class="w-value">' + KOS.ui.times(value) + '</div><div class="w-sub">' + KOS.ui.times(KOS.ui.dots(sub || '')) + '</div>';
    room(box);
    // Drawn before Home was on the page, it can't be measured yet. Home asks each tile to fit
    // itself the moment it is on the page (shell.js, renderHome: `kosFit`); the turn after is
    // for whoever fills a tile elsewhere. (Only the turn after, until 28 Dec 2026: an answer
    // of the kernel's that landed in between found “Everythin / g” on the screen.)
    box.kosFit = function () { room(box); };
    setTimeout(function () { room(box); }, 0);
  }
  KOS.widgets.fill = fill; // (News, Today and Wikipedia have theirs in their own files)
  // "Calendar" is not cut to "Calen…" for its picture (the largest text)
  function room(box) {
    function tops() { // of the two texts, in their box
      var y = box.getBoundingClientRect().top;
      return [v, s].map(function (e) { var r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().top - y; });
    }
    var l = box.querySelector('.w-label'), s = box.querySelector('.w-sub'), ways = box.kosWays || [], names = box.kosNames || [];
    for (var i = 1; s && s.clientWidth && i < ways.length && s.scrollWidth > s.clientWidth + 1; i++) s.innerHTML = KOS.ui.times(KOS.ui.dots(ways[i]));
    // widgets as lines (the largest text): a long name gives way to the short
    // line after it, "Dinner with Maria… 20:00": the hour is never what goes
    var v = box.querySelector('.w-value'), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    if (v) v.style.cssText = '';
    if (s) s.style.cssText = '';
    box.style.minHeight = '';
    // a word wider than its tile: smaller letters before it is broken in two
    // ("“Progress, not perfectio / n.”", in Mono; at 130 % a tile has room for
    // nine letters of 0.85rem and ten of 0.75)
    if (v && v.clientWidth && window.getComputedStyle(v).display !== 'inline') {
      v.style.wordWrap = 'normal';
      // The smallest letters are the normal text size's smallest (0.75rem there), not 0.75rem of
      // a larger one: at 130 % a tile has room for ten such letters and broke a highlight's
      // “acknowledg / ed” (the Kindle's night run, 28 Dec 2026). At 140 % they go down to 0.55rem,
      // which is as large on the screen as 0.77rem at the normal size.
      var least = 0.7 / Math.max(1, Number(KOS.settings.get('textScale')) || 1) + 0.01;
      for (var size = 1.05; size > least && v.scrollWidth > v.clientWidth + 1; size -= 0.05) v.style.fontSize = size.toFixed(2) + 'rem';
      // (it stays whole when it fits: “Everythin / g” in serif at 120 % was one
      // pixel over, on the Kindle)
      if (v.scrollWidth > v.clientWidth + 1) v.style.wordWrap = '';
    }
    if (s && v && s.offsetWidth && window.getComputedStyle(s).display === 'inline') {
      var place = box.clientWidth - 3.5 * rem; // (the picture, the frame's gaps and the one between the two)
      var says = box.kosLine || ways; // (half the line at most: “Tomorrow 20:00” in Mono lost its hour at 45 %, 25 Dec 2026)
      if (says !== box.kosSaid) {
        for (var j = 0; j < says.length; j++) {
          if (j || box.kosLine) s.innerHTML = KOS.ui.times(KOS.ui.dots(says[j] || ''));
          if (v.offsetWidth + s.offsetWidth <= place || !says.whole && s.offsetWidth < place * 0.5) break;
        }
        box.kosSaid = says;
      }
      if (v.offsetWidth + s.offsetWidth > place && s.offsetWidth < place * 0.5) {
        // (a box of its own changes the line: this one came out 4 px lower than
        // the lines beside it; seen on the Kindle, 25 Dec 2026)
        var high = box.offsetHeight, at = tops();
        v.style.cssText = 'display:inline-block;vertical-align:top;overflow:hidden;text-overflow:ellipsis;max-width:' + Math.floor(place - s.offsetWidth) + 'px';
        box.style.minHeight = high + 'px';
        var now = tops();
        if (Math.round(at[0] - now[0])) v.style.cssText += ';position:relative;top:' + Math.round(at[0] - now[0]) + 'px';
        if (Math.round(at[1] - now[1])) s.style.cssText = 'position:relative;left:0;top:' + Math.round(at[1] - now[1]) + 'px'; // (in a tile it stands at the left edge)
      }
      return;
    }
    var cut = function () { return l && l.clientWidth && l.scrollWidth > l.clientWidth + 1; };
    if (!cut()) return;
    U.addClass(box, 'w-bare');
    // (the weather's picture is the sky: it only leaves if that makes the city whole)
    if (box.getAttribute('data-widget') === 'weather' && cut()) U.removeClass(box, 'w-bare');
    for (var n = 1; n < names.length && cut(); n++) l.innerHTML = U.esc(names[n]);
  }

  /** The name of your city, '' as long as none is chosen. */
  KOS.city = function () {
    var l = KOS.settings.get('location') || {};
    return l.lat || l.lon ? l.name || 'Weather' : '';
  };
  /**
   * Your city, as ui.citySearch gives it. The clock goes along, also from one
   * city to the next; a time zone chosen in Date & time stays.
   */
  KOS.setCity = function (r, cb) {
    var S = KOS.settings, patch = { location: { name: r.name, lat: r.lat, lon: r.lon, zone: r.timezone || S.get('location.zone') || '' } }, now = S.get('timezone', 'system');
    if (r.timezone && (now === 'system' || now === S.get('location.zone'))) patch.timezone = r.timezone;
    S.set(patch, cb);
  };

  KOS.widgets.register({
    id: 'weather', name: 'Weather', icon: 'cloud', description: 'Today’s weather where you are',
    open: function () { KOS.shell.launch('weather'); },
    render: function (box) {
      KOS.forecast.watch(box, function (f, failed) {
        if (f) show(f);
        // (with a city it only waits for Wi-Fi: "Set city" was wrong there)
        else if (!KOS.city()) fill(box, 'cloud', 'Weather', 'Set city', ['Tap to choose', 'Choose']);
        else if (failed) fill(box, 'cloud', KOS.city(), 'No forecast', ['It comes with Wi-Fi', 'Needs Wi-Fi']);
        else fill(box, 'cloud', KOS.city(), '—', 'Loading…');
      });
      function show(f) {
        var d = f.daily && f.daily[0];
        // the high and low and the rain each stay whole: side by side, one
        // under the other where that is too wide and a line is free, and
        // under a sky of two lines ("13° / Overcast") only the rain
        var hi = d && U.deg(d.max), lo = d && U.deg(d.min), rain = d && d.rain ? d.rain + '% rain' : '';
        var line = rain ? [hi + ' / ' + lo + ' · ' + rain, hi + ' / ' + lo, rain] : [d ? hi + ' / ' + lo : ''];
        box.kosSky = null;
        line.whole = true; // (as a line: never "28%…", nor "9° Partly…")
        fill(box, KOS.sky(f), f.place || 'Weather', U.deg(f.temp) + ' ' + f.text,
          d ? hi + ' / ' + lo + (rain ? ' · ' + rain : '') : '', line);
        whole();
        box.kosFit = function () { room(box); whole(); }; // (as fill's own: the moment Home is on the page)
        setTimeout(whole, 0); // drawn before Home was on the page
        function whole() {
          var sub = box.querySelector('.w-sub'), val = box.querySelector('.w-value'), i, sky,
            ways = d && rain ? [hi + ' / ' + lo + '<br> ' + rain, rain] : [], two;
          // (asked twice, and the second time the sky was over there already: it
          // was written over, and Mono said “3°” without “Freezing drizzle”, 25 Dec 2026)
          if (box.kosSky !== f && val && val.clientHeight && window.getComputedStyle(sub).display !== 'inline' && KOS.ui.hidesLine(val)) box.kosSky = f;
          if (box.kosSky === f && val) {
            // "16° / Partly…": the sky goes over to the small lines, whole
            sky = U.esc(f.text) + '<br>';
            val.textContent = U.deg(f.temp);
            ways = !d ? [sky] : [hi + ' / ' + lo + (rain ? '\u00A0· ' + rain : '')].concat(rain ? [rain] : []).map(function (w) { return sky + ' ' + w; });
            two = U.esc(f.text).replace(' ', '<br> ') + '<br> '; // a sky of two long words, one under the other
            if (two !== sky + ' ') ways = ways.concat(d ? [two + hi + ' / ' + lo] : [], [two]);
            sub.innerHTML = ways.shift();
          }
          function fits() { return sub.scrollWidth <= sub.clientWidth + 1 && sub.offsetTop >= val.offsetTop + val.offsetHeight - 2; }
          if (sub && sub.clientWidth) for (i = 0; i < ways.length && !fits(); i++) sub.innerHTML = ways[i];
        }
      }
    }
  });

  KOS.widgets.register({
    id: 'agenda', apps: ['calendar'], name: 'Next event', icon: 'calendar', description: 'Your next calendar event',
    open: function () { KOS.shell.launch('calendar'); },
    render: function (box) {
      // yours and your subscriptions' (calendarUtil.all reads both caches)
      var shown = null;
      function paint() {
        var next = KOS.calendarUtil ? KOS.calendarUtil.upcoming(KOS.calendarUtil.all(), 1)[0] : null;
        var v = next ? [next.when, next.event.title, next.event.time || 'All day'] : ['Calendar', 'Free day', ['No upcoming events', 'No events']];
        if (shown === v.join('|')) return;   // no needless E-Ink redraw
        shown = v.join('|');
        fill(box, 'calendar', v[0], v[1], v[2], next && next.when !== 'Today' ? [next.when + ' ' + (next.event.time || ''), next.when] : null);
      }
      paint();
      var db = KOS.kv('calendar'), left = 2;
      function got() { if (--left === 0) paint(); }
      db.get('events', got, []);
      db.get('feedEvents', got, []);
    }
  });

  KOS.widgets.register({
    id: 'tasks', apps: ['todo'], name: 'Tasks', icon: 'todo', description: 'Open and due tasks',
    open: function () { KOS.shell.launch('todo'); },
    render: function (box) {
      load('todo', 'items', [], function (items) {
        var today = U.ymd(KOS.time.now());
        // the line under names the first due task, or else the first open one
        var open = 0, due = 0, first = '', firstDue = '';
        U.each(items, function (t) {
          if (t.done) return;
          open++;
          if (t.due && t.due <= today) { due++; if (!firstDue) firstDue = t.text; }
          if (!first) first = t.text;
        });
        fill(box, 'todo', 'Tasks', open ? open + ' open' : 'All done', due ? due + ' due · ' + firstDue : first || ['Nothing to do', 'No tasks']);
      });
    }
  });

  KOS.widgets.register({
    id: 'battery', name: 'Battery', icon: 'battery', description: 'Charge and free space',
    open: function () { KOS.shell.quickSettings(); },
    render: function (box) {
      var s = KOS.shell.status || {};
      fill(box, 'battery', 'Battery', (s.battery !== undefined ? s.battery + '%' : '—'), s.charging ? 'Charging' : (s.freeMB ? Math.round(s.freeMB / 1024 * 10) / 10 + ' GB free' : ''));
    }
  });

  KOS.widgets.register({
    id: 'notes', apps: ['notes'], name: 'Latest note', icon: 'notes', description: 'Your most recent note',
    // opens the note it shows
    open: function () {
      var ns = KOS.kv('notes').peek('items', []).slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
      KOS.shell.launch('notes', ns.length ? { id: ns[0].id } : null);
    },
    render: function (box) {
      load('notes', 'items', [], function (notes) {
        if (!notes.length) return fill(box, 'notes', 'Notes', 'No notes', 'Tap to write');
        var n = notes.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); })[0];
        fill(box, 'notes', 'Notes · ' + notes.length, n.title || 'Untitled', (n.body || '').replace(/\s+/g, ' ').slice(0, 60));
      });
    }
  });

  KOS.widgets.register({
    id: 'habits', apps: ['habits'], name: 'Habits', icon: 'habit', description: 'Today’s check-ins',
    open: function () { KOS.shell.launch('habits'); },
    render: function (box) {
      load('habits', 'items', [], function (habits) {
        var today = U.ymd(KOS.time.now()), done = 0;
        U.each(habits, function (h) { if (h.log && h.log[today]) done++; });
        fill(box, 'habit', 'Habits', habits.length ? done + ' / ' + habits.length : 'None yet', habits.length ? 'done today' : ['Build a routine', 'Tap to start']);
      });
    }
  });

  KOS.widgets.register({
    id: 'highlight', apps: ['highlights'], name: 'Highlight of the day', icon: 'highlight', description: 'A passage you highlighted, a new one each day',
    open: function () { KOS.shell.launch('highlights'); },
    render: function (box) {
      var H = KOS.highlightsUtil;
      function paint(s) {
        if (s && s.daily) return fill(box, 'highlight', 'Highlight', KOS.util.quote(s.daily.text), s.daily.book);
        fill(box, 'highlight', 'Highlight', 'None yet', ['Highlight in a book', 'In your books']);
      }
      if (!H) return paint(null);
      paint(H.cached());
      H.fetch(function (err, s) { paint(s); });
    }
  });

  KOS.widgets.register({
    id: 'reading', apps: ['library'], name: 'Continue reading', icon: 'book', description: 'Jump back into your book',
    open: function () { KOS.shell.launch('library'); },
    render: function (box) {
      // the reader's progress when there is some, else the last book opened
      function paint(rep) {
        var R = KOS.readingUtil, cur = rep && rep.books && rep.books[0];
        if (cur && R) return fill(box, 'book', 'Reading', cur.title, [R.progressShort(cur), R.progressShort(cur).split(/\s*\u00B7/)[0]]);
        var last = KOS.kv('library').peek('lastBook');
        fill(box, 'book', 'Reading', last ? last.title : 'Library', last ? ['Tap to continue', 'Tap to read'] : ['Open your books', 'Your books']);
      }
      if (!KOS.readingUtil) return paint(null);
      paint(KOS.readingUtil.cached());
      KOS.readingUtil.fetch(function (err, rep) { paint(rep); });
    }
  });

  // ------------------------------------------------------------ more widgets

  KOS.widgets.register({
    id: 'world', name: 'World clock', icon: 'globe', description: 'Time in your first Clock city',
    everyMinute: true,
    open: function () { KOS.shell.launch('clock', { tab: 'world' }); },
    render: function (box) {
      load('clock', 'cities', [], function (cities) {
        var c = cities[0];
        if (!c || !KOS.clockUtil) return fill(box, 'globe', ['World clock', 'World'], 'Add a city', ['Tap to open Clock', 'Tap to add']);
        var d = KOS.clockUtil.wall(c);
        var here = KOS.time.now();
        var diff = Math.round((d.getTime() - here.getTime()) / 3600000), off = diff === 0 ? 'same time' : (diff > 0 ? '+' : '') + diff + ' h';
        fill(box, 'globe', c.name, KOS.time.clock(d), [KOS.time.DAYS[d.getDay()].slice(0, 3) + ' · ' + off, off], [c.name + ' · ' + off, c.name]);
      });
    }
  });

  KOS.widgets.register({
    id: 'countdown', name: 'Countdown', icon: 'flag', description: 'Days until a date you pick',
    open: function () {
      var cur = KOS.settings.get('countdown', {}) || {};
      KOS.ui.prompt('Count down to…', { value: cur.title || '', placeholder: 'Holiday, birthday, deadline' }, function (title) {
        if (!title) return;
        KOS.ui.pickDate(title, { value: cur.date || '' }, function (date) {
          KOS.settings.set('countdown', { title: title, date: date });
          KOS.shell.home();
        });
      });
    },
    render: function (box) {
      var c = KOS.settings.get('countdown', {}) || {};
      if (!c.date) return fill(box, 'flag', ['Countdown', 'Days left'], 'Set a date', ['Tap to choose', 'Choose']);
      var p = c.date.split('-'), now = KOS.time.now();
      var target = new Date(+p[0], +p[1] - 1, +p[2]);
      var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      var days = Math.round((target - today) / 86400000), on = target.getDate() + ' ' + KOS.time.MONTHS[target.getMonth()].slice(0, 3);
      fill(box, 'flag', c.title || ['Countdown', 'Days left'], days > 1 ? days + ' days' : days === 1 ? 'Tomorrow' : days === 0 ? 'Today!' : Math.abs(days) + ' days ago',
        [KOS.time.DAYS[target.getDay()].slice(0, 3) + ' ' + on + ' ' + target.getFullYear(), on + ' ' + target.getFullYear(), on], c.title ? [c.title + ' · ' + on, c.title] : null);
    }
  });

  KOS.widgets.register({
    id: 'focus', apps: ['focus'], name: 'Focus today', icon: 'focus', description: 'Minutes of focus today',
    open: function () { KOS.shell.launch('focus'); },
    render: function (box) {
      load('focus', 'log', [], function (log) {
        var today = U.ymd(KOS.time.now()), min = 0, n = 0;
        U.each(log || [], function (e) { if (e.date === today) { min += e.minutes || 0; n++; } });
        fill(box, 'focus', 'Focus', min ? (min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60) + ' min' : min + ' min') : 'Not yet', n ? [n + (n === 1 ? ' session' : ' sessions') + ' today', n + (n === 1 ? ' session' : ' sessions')] : ['Tap to start a session', 'Tap to start']);
      });
    }
  });

  KOS.widgets.register({
    id: 'journal', apps: ['journal'], name: 'Journal', icon: 'journal', description: 'Have you written today?',
    open: function () { KOS.shell.launch('journal'); },
    render: function (box) {
      load('journal', 'entries', {}, function (entries) {
        var e = entries && entries[U.ymd(KOS.time.now())];
        var moods = ['', 'Awful', 'Bad', 'Okay', 'Good', 'Great'];
        if (e && e.text) fill(box, 'journal', 'Journal', 'Written', (e.mood ? moods[e.mood] + ' day · ' : '') + e.text.replace(/\s+/g, ' ').slice(0, 50));
        else fill(box, 'journal', 'Journal', 'Not yet', ['How was your day?', 'Tap to write']);
      });
    }
  });

  var QUOTES = [
    ['Small steps every day.', ''], ['Read more. Scroll less.', ''], ['Do the hard thing first.', ''],
    ['Simplicity is the ultimate sophistication.', 'Leonardo da Vinci'], ['Well begun is half done.', 'Aristotle'],
    ['The secret of getting ahead is getting started.', 'Mark Twain'], ['Stay curious.', ''],
    ['One page at a time.', ''], ['Quiet mind, clear work.', ''], ['Progress, not perfection.', ''],
    ['Be kind. Work hard. Rest well.', ''], ['What we think, we become.', 'Buddha'],
    ['Nothing is particularly hard if you divide it into small jobs.', 'Henry Ford'], ['Make it simple, then make it beautiful.', '']
  ];
  KOS.widgets.quoteOfTheDay = function () {
    var d = KOS.time.now();
    var n = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
    return QUOTES[n % QUOTES.length];
  };
  KOS.widgets.register({
    id: 'quote', name: 'Quote of the day', icon: 'quote', description: 'A new line every day',
    render: function (box) {
      var q = KOS.widgets.quoteOfTheDay();
      fill(box, 'quote', 'Today', q[0], q[1] || ['Quote of the day', 'Daily quote']);
    }
  });

  KOS.widgets.register({
    id: 'storage', name: 'Storage', icon: 'folder', description: 'Free space on the Kindle',
    open: function () { KOS.shell.launch('files'); },
    render: function (box) {
      KOS.get('/api/system', function (err, s) {
        if (err || !s || !s.totalMB) return fill(box, 'folder', 'Storage', '—', 'Unavailable');
        var free = s.freeMB / 1024, total = s.totalMB / 1024, used = Math.round(100 - s.freeMB / s.totalMB * 100) + '% used';
        fill(box, 'folder', 'Storage', (Math.round(free * 10) / 10) + ' GB free', ['of ' + (Math.round(total * 10) / 10) + ' GB · ' + used, used]);
      });
    }
  });
})(window.KOS);

/* Widgets (widgets.js, today.js, and shell.js's widget row and hold menu):
 * every registered widget is put on Home with the hold menu, shows the data
 * it's about (empty and with data), and a tap opens its app. Then the menu
 * itself: Move left, Move right, Remove from Home, Add widget, and the
 * "every widget is already on Home" case. Home goes back to Weather, Next
 * event and Tasks after each test.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa;
  var T = function (name, fn, o) { ST.test('Widgets', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var DEF = ['weather', 'agenda', 'tasks'];

  function box(id) { return document.querySelector('#view .page.home .widget[data-widget="' + id + '"]'); }
  function part(id, cls) { var b = box(id), e = b && b.querySelector('.' + cls); return e ? ST.norm(e.textContent) : null; }
  // (sub: the words, or the wordings one of which is shown)
  function shows(id, label, value, sub) {
    return function () {
      if (sub instanceof Array) return sub.some(function (s) { return shows(id, label, value, s)(); });
      return (label === null || part(id, 'w-label') === ST.norm(label)) && (value === null || part(id, 'w-value') === ST.norm(value)) && (sub === null || part(id, 'w-sub') === ST.norm(sub) || shorter(id, ST.norm(sub)));
    };
  }
  // the widget's own shorter wording of these words, where they have no room
  // (Mono at 140%: “No events” for “No upcoming events”)
  function shorter(id, sub) {
    var b = box(id), now = part(id, 'w-sub'), ways = b && b.kosWays || [], first = ST.norm(ways[0]);
    if (KOS.settings.get('font') !== 'mono' || first !== sub) return false;
    return ways.concat(b.kosLine || []).some(function (w) { return ST.norm(w) === now; });
  }
  function onHome() {
    var out = [], b = document.querySelectorAll('#view .page.home .widgets .widget[data-widget]');
    for (var i = 0; i < b.length; i++) out.push(b[i].getAttribute('data-widget'));
    return out;
  }
  // (an entry: its name, and what it shows under it)
  function entry(x) { return x.name + (x.description || ''); }
  // puts the widget in a slot with the hold menu's "Change to another widget"
  function place(t, id) {
    var w = KOS.widgets.get(id), slot = DEF.indexOf(id) >= 0 ? DEF.indexOf(id) : 0;
    A.set(t, 'homeWidgetIds', DEF);
    A.set(t, 'homeWidgets', true).home()
      .hold({ text: 'widget ' + DEF[slot], 'in': '#view .page.home .widgets' })
      .see(KOS.widgets.get(DEF[slot]).name)
      .tap({ text: 'Change to another widget', 'in': '#overlay' })
      .see('Change widget')
      .ok(function () {
        var items = A.menuItems(), want = [];
        U.each(KOS.widgets.all(), function (x) { if (DEF.indexOf(x.id) < 0 || x.id === DEF[slot]) want.push(entry(x)); });
        return A.same(items, want);
      }, 'the list has every widget not already on Home')
      .tap({ text: entry(w), 'in': '#overlay' })
      .noOverlay()
      .until(function () { return onHome()[slot] === id; }, w.name + ' is on Home')
      .setting('homeWidgetIds', function (v) { return v && v[slot] === id || JSON.stringify(v); })
      // held, it offers its own menu
      .hold({ text: 'widget ' + id, 'in': '#view .page.home .widgets' })
      .until(function () { var h = document.querySelector('#overlay .sheet h2'); return h && ST.norm(h.textContent) === w.name; }, 'holding it opens a menu named ' + w.name)
      .tap('$#overlay .scrim')
      .noOverlay();
    return t;
  }
  function restore(t) {
    A.set(t, 'homeWidgetIds', DEF).home();
    return t;
  }
  // tap the widget: its app opens (or what it opens), then Home
  function opens(t, id, check, what) {
    return t.tap({ text: 'widget ' + id, 'in': '#view .page.home .widgets' })
      .until(check, what);
  }
  function current(id) { return function () { return KOS.shell.current === id; }; }

  T('Weather: the forecast where you are; opens Weather', function (t) {
    var f = null;
    t.api('GET', '/api/weather', null, function (d) { f = d; return !!(d && d.place); });
    place(t, 'weather')
      .until(function () {
        var d = f.daily && f.daily[0];
        // (Mono: a sky of two lines moves to the small ones)
        if (shows('weather', f.place, Math.round(f.temp) + '°', null)()) return KOS.settings.get('font') === 'mono' && part('weather', 'w-sub').indexOf(f.text) === 0;
        return shows('weather', f.place, Math.round(f.temp) + '° ' + f.text, d ? Math.round(d.max) + '° / ' + Math.round(d.min) + '°' + (d.rain ? ' · ' + d.rain + '% rain' : '') : '')();
      }, 'the place, temperature, sky, high and low')
      // two whole lines fit: the box was 4 px short of them and cut the tail
      // of the second line's "y" (seen on the Kindle, 2026-12-22)
      .ok(function () {
        var vs = document.querySelectorAll('.widgets:not(.wlist) .widget:not(.add) .w-value');
        for (var i = 0; i < vs.length; i++) {
          var cs = window.getComputedStyle(vs[i]), two = 2 * parseFloat(cs.lineHeight), max = parseFloat(cs.maxHeight);
          if (two && max && max < two) return 'a widget’s text box is ' + max.toFixed(1) + ' px high, two lines need ' + two.toFixed(1);
        }
        return vs.length > 0 || 'no widget on show';
      }, 'two whole lines fit in a widget')
      .kv('weather', 'last', function (v) { return !!v && v.place === f.place; });
    opens(t, 'weather', current('weather'), 'Weather opens');
    restore(t);
  });

  T('Weather: on a day with rain, the high and low and the rain each stay whole', function (t) {
    var K = ST.kit, f = null;
    t.api('GET', '/api/weather', null, function (d) { f = d; return !!(d && d.daily && d.daily[0]); });
    A.set(t, 'homeWidgetIds', DEF);
    A.set(t, 'homeWidgets', true);
    // the sky in one line or in two, and figures of every width
    U.each([['Fog', -10, -18, 100], ['Overcast', 14, 11, 98], ['Overcast', -10, -18, 100], ['Freezing drizzle', 3, -2, 60], ['Clear', 9, 8, 5]], function (day) {
      t['do'](day.join(' '), function () { f.temp = day[1]; f.text = day[0]; f.daily[0].max = day[1]; f.daily[0].min = day[2]; f.daily[0].rain = day[3]; });
      t.step('the kernel says so', function (done) { K.fake({ 'do': function (n, fn) { fn(); return t; } }, '/api/weather', null, f); done(); });
      t.home()
      .until(function () { return ((part('weather', 'w-value') || '').indexOf(day[0]) > 0 || (part('weather', 'w-sub') || '').indexOf(day[0]) === 0) && (part('weather', 'w-sub') || '').indexOf(day[3] + '% rain') >= 0 || (part('weather', 'w-sub') || '') === 'Freezing drizzle' && KOS.settings.get('font') === 'mono' || part('weather', 'w-value') + ' ' + part('weather', 'w-sub'); }, 'its rain')
      .ok(function () { // no line on another (the sky's second line was under the high and low, 24 Dec 2026)
        var v = box('weather').querySelector('.w-value').getBoundingClientRect(), s = box('weather').querySelector('.w-sub').getBoundingClientRect();
        return s.left > v.left + 5 || s.top >= v.bottom - 2 || 'the small line starts ' + Math.round(v.bottom - s.top) + ' px too high: ' + part('weather', 'w-sub');
      }, 'the sky and the small line under each other')
      .ok(function () {
        var s = box('weather').querySelector('.w-sub'), r = document.createRange(), l, b = s.getBoundingClientRect();
        r.selectNodeContents(s);
        l = r.getBoundingClientRect();
        return s.scrollWidth <= s.clientWidth + 1 && l.right <= b.right + 1 && l.bottom <= b.bottom + 2 || 'cut: ' + s.innerHTML + ' ' + [l.right, b.right, l.bottom, b.bottom].join(' ');
      }, 'all of it to be seen');
    });
    K.unfake(t);
    t.api('GET', '/api/weather', null, function (d) { KOS.kv('weather').put('last', d); return true; }).home();
    restore(t);
  });

  T('The largest text: no name of a widget is cut, and the sky is whole', function (t) {
    var K = ST.kit, f = null;
    K.save(t, [], ['textScale', 'bigTargets', 'font']);
    A.del(t, 'calendar', 'events');
    A.del(t, 'calendar', 'feedEvents');
    t.api('GET', '/api/weather', null, function (d) { f = d; return !!(d && d.daily && d.daily[0]); });
    A.set(t, 'homeWidgetIds', DEF);
    A.set(t, 'homeWidgets', true);
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif' });
    t['do']('the kernel says so', function () { K.fake({ 'do': function (n, fn) { fn(); return t; } }, '/api/weather', null, f); });
    U.each([['Partly cloudy', 16, 18, 8, 0], ['Partly cloudy', 16, 18, 8, 60], ['Partly cloudy', 9, 13, 8, 20], ['Clear', 9, 9, 8, 0], ['Rain', 13, 14, 11, 100]], function (day) {
      t['do'](day.join(' '), function () { f.text = day[0]; f.temp = day[1]; f.daily[0].max = day[2]; f.daily[0].min = day[3]; f.daily[0].rain = day[4]; }).home()
        .until(function () { var s = part('weather', 'w-value') + ' ' + part('weather', 'w-sub'); return s.indexOf(day[0]) >= 0 && s.indexOf(day[1] + '°') === 0 || s; }, 'the sky and the temperature', 5000)
        .wait(120)
        .ok(function () {
          var v = box('weather').querySelector('.w-value'), s = box('weather').querySelector('.w-sub'), a = v.getBoundingClientRect(), b = s.getBoundingClientRect();
          // (tiles: one under the other; lines, on the Kindle's own page: side by side, inside the frame)
          var line = window.getComputedStyle(s).display === 'inline', f = box('weather').getBoundingClientRect();
          return (line ? b.left >= a.right + 4 && b.right <= f.right - 4 && !v.style.maxWidth : !KOS.ui.hidesLine(v) && s.scrollWidth <= s.clientWidth + 1 && b.top >= a.bottom - 2) || 'cut or one on the other: ' + v.innerHTML + ' | ' + s.innerHTML;
        }, day[0] + ': whole, and nothing on another line');
    });
    t.ok(function () {
      var cut = [];
      U.each(document.querySelectorAll('#view .page.home .widget .w-label'), function (l) { if (l.scrollWidth > l.clientWidth + 1) cut.push(ST.norm(l.textContent)); });
      return !cut.length && part('agenda', 'w-label') === 'Calendar' || 'cut: ' + cut.join(', ') + ' ' + part('agenda', 'w-label');
    }, 'every name whole');
    K.unfake(t);
    t.api('GET', '/api/weather', null, function (d) { KOS.kv('weather').put('last', d); return true; });
    K.restore(t);
    t.home();
    restore(t);
  });

  // The Kindle's serif letters are 4 px higher than their line: that hides
  // nothing, and the sky keeps its place beside the degrees (25 Dec 2026)
  T('Letters a little higher than their line push nothing away; a hidden line does', function (t) {
    var K = ST.kit, css = null;
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    K.set(t, { font: 'sans', textScale: 1, bigTargets: false });
    t.home().until(function () { var v = document.querySelector('[data-widget="weather"] .w-value'); return v && /\d°/.test(v.textContent) || 'no weather yet'; }, 'the weather is there')
      ['do']('letters higher than their line', function () {
        css = document.createElement('style');
        // (a letter of 1.35 in a line of 1.2; the Kindle's own serif is 1.26)
        css.appendChild(document.createTextNode('@font-face{font-family:st-tall;src:local("Segoe UI"),local("Arial"),local("DejaVu Sans");ascent-override:105%;descent-override:30%}.widget .w-value{font-family:st-tall,sans-serif !important;font-size:1rem !important}'));
        document.body.appendChild(css);
      }).home().wait(200)
      .ok(function () {
        var v = document.querySelector('[data-widget="weather"] .w-value'), more = v.scrollHeight - v.clientHeight;
        return /° [A-Z]/.test(ST.norm(v.textContent)) && !KOS.ui.hidesLine(v) && more >= 0 || v.textContent + ', ' + more + ' px more';
      }, 'the sky stands beside the degrees')
      .ok(function () {
        var d = document.createElement('div'), one, two;
        d.style.cssText = 'position:absolute;left:0;top:0;width:10rem;height:1.5rem;line-height:1.5rem;overflow:hidden;visibility:hidden';
        d.innerHTML = 'one'; document.body.appendChild(d); one = KOS.ui.hidesLine(d);
        d.innerHTML = 'one<br>two'; two = KOS.ui.hidesLine(d); document.body.removeChild(d);
        return !one && two || one + ', ' + two;
      }, 'one line fits, two don’t')
      ['do']('as before', function () { document.body.removeChild(css); });
    K.restore(t);
    t.home();
  });

  T('The size or the font changed while Home is open: each widget chooses its words again', function (t) {
    var K = ST.kit;
    K.save(t, [], ['font', 'textScale', 'bigTargets']);
    t.home().until(function () { var v = document.querySelector('[data-widget="weather"] .w-value'); return v && /\d°/.test(v.textContent) || 'no weather yet'; }, 'the weather is there');
    U.each([['mono', 1.4], ['serif', 1.4], ['sans', 1], ['mono', 1]], function (l) {
      K.set(t, { font: l[0], textScale: l[1] });
      t.wait(120).ok(function () {
        var bad = '';
        U.each(document.querySelectorAll('.home .widget'), function (w) {
          var v = w.querySelector('.w-value');
          if (v && v.clientHeight && window.getComputedStyle(v).display !== 'inline' && KOS.ui.hidesLine(v)) bad += ' “' + v.textContent + '” ' + v.scrollHeight + ' in ' + v.clientHeight;
        });
        return !bad || bad;
      }, l[0] + ', ' + l[1] * 100 + '%');
    });
    K.restore(t);
  });

  // ("Everythin / g" in serif and Mono at 120 %, on the Kindle, 25 Dec 2026)
  T('A word of ten letters stays whole in its tile, in every font, at 100, 120 and 130 %', function (t) {
    var K = ST.kit;
    K.save(t, ['calendar/events', 'calendar/feedEvents'], ['textScale', 'bigTargets', 'font', 'homeWidgetIds', 'homeWidgets']);
    A.del(t, 'calendar', 'feedEvents');
    A.put(t, 'calendar', 'events', [{ id: 'stw-e10', title: 'Everything ready for tomorrow', date: A.ymd(1), time: '20:00', end: '22:00', allDay: false, repeat: 'none', location: '', notes: '' }]);
    function whole() {
      var b = box('agenda'), v = b && b.querySelector('.w-value'), n = v, r = document.createRange(), a, z;
      while (n && n.nodeType !== 3) n = n.firstChild;
      if (!n || n.nodeValue.indexOf('Everything') !== 0) return 'it says ' + (v ? v.textContent : 'nothing');
      r.setStart(n, 0); r.setEnd(n, 1); a = r.getBoundingClientRect();
      r.setStart(n, 9); r.setEnd(n, 10); z = r.getBoundingClientRect();
      var f = b.getBoundingClientRect();
      return Math.abs(a.top - z.top) < a.height / 2 && z.right <= f.right - 4 || [a.top, z.top, z.right, f.right].map(Math.round).join(' ');
    }
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([1, 1.2, 1.3], function (big) {
        K.set(t, { textScale: big, bigTargets: false, font: font, homeWidgets: true, homeWidgetIds: ['agenda', 'tasks', 'weather'] });
        t.home().wait(200).ok(whole, font + ' ' + big * 100 + ' %: “Everything” whole, inside its frame');
        // (fitted a turn after Home was drawn, the screen could be drawn in between with “Everythin / g”:
        // the kernel's answer to a setting landed there, 28 Dec 2026)
        t.ok(function () {
          KOS.shell.home(true);
          var w = whole();
          return w === true || 'first and last letter, the frame: ' + w;
        }, font + ' ' + big * 100 + ' %: whole in the very turn Home is drawn, not one turn later');
      });
    });
    K.restore(t);
  });

  // The Kindle's night run of 28 Dec 2026, in the book font at 140 %: a highlight's
  // “acknowledg / ed”. The smallest letters a tile takes were 0.75rem whatever the text size, and
  // at 130 % and more that has room for ten letters, not twelve. (At 140 % on the whole screen
  // the widgets are lines; in the tests' shorter frame they are still tiles.)
  T('A word of twelve letters stays whole in its tile too, in every font, at 120, 130 and 140 %', function (t) {
    var K = ST.kit;
    K.save(t, ['calendar/events', 'calendar/feedEvents'], ['textScale', 'bigTargets', 'font', 'homeWidgetIds', 'homeWidgets']);
    A.del(t, 'calendar', 'feedEvents');
    A.put(t, 'calendar', 'events', [{ id: 'stw-e12', title: 'Acknowledged by the whole town', date: A.ymd(1), time: '20:00', end: '22:00', allDay: false, repeat: 'none', location: '', notes: '' }]);
    function whole() {
      var b = box('agenda'), v = b && b.querySelector('.w-value'), n = v, r = document.createRange(), a, z;
      while (n && n.nodeType !== 3) n = n.firstChild;
      if (!n || n.nodeValue.indexOf('Acknowledged') !== 0) return 'it says ' + (v ? v.textContent : 'nothing');
      r.setStart(n, 0); r.setEnd(n, 1); a = r.getBoundingClientRect();
      r.setStart(n, 11); r.setEnd(n, 12); z = r.getBoundingClientRect();
      var f = b.getBoundingClientRect();
      return Math.abs(a.top - z.top) < a.height / 2 && z.right <= f.right - 4 || 'letters of ' + window.getComputedStyle(v).fontSize + ': ' + [a.top, z.top, z.right, f.right].map(Math.round).join(' ');
    }
    U.each(['sans', 'serif', 'mono'], function (font) {
      U.each([1.2, 1.3, 1.4], function (big) {
        K.set(t, { textScale: big, bigTargets: big === 1.4, font: font, homeWidgets: true, homeWidgetIds: ['agenda', 'tasks', 'weather'] });
        t.home().wait(200).ok(whole, font + ' ' + big * 100 + ' %: “Acknowledged” whole, inside its frame')
          // never smaller than the smallest letters of the normal text size
          .ok(function () {
            var v = box('agenda').querySelector('.w-value'), px = parseFloat(window.getComputedStyle(v).fontSize), rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
            return px >= 0.7 * rem / big - 0.6 || 'letters of ' + px + ' px, the normal size’s smallest are ' + (0.7 * rem / big).toFixed(1);
          }, font + ' ' + big * 100 + ' %: its letters no smaller than the normal size’s smallest');
      });
    });
    K.restore(t);
  });

  T('The largest text: a long event gives way to its hour, never the hour to it', function (t) {
    var K = ST.kit, f = null;
    K.save(t, ['calendar/events', 'calendar/feedEvents'], ['textScale', 'bigTargets', 'font', 'homeWidgetIds', 'homeWidgets']);
    A.del(t, 'calendar', 'feedEvents');
    t.api('GET', '/api/weather', null, function (d) { f = d; return !!(d && d.daily && d.daily[0]); })
      ['do']('an overcast day with rain', function () { f.text = 'Overcast'; f.temp = 10; f.daily[0].max = 13; f.daily[0].min = 8; f.daily[0].rain = 28; K.fake({ 'do': function (n, fn) { fn(); return t; } }, '/api/weather', null, f); });
    A.put(t, 'calendar', 'events', [{ id: 'stw-e9', title: 'Dinner with everybody who has ever been to the harbour', date: A.ymd(1), time: '20:00', end: '22:00', allDay: false, repeat: 'none', location: '', notes: '' }]);
    U.each(['sans', 'serif', 'mono'], function (font) {
      K.set(t, { textScale: 1.4, bigTargets: true, font: font, homeWidgets: true, homeWidgetIds: ['agenda', 'tasks', 'weather'] });
      t.home().wait(500).until(function () {
        var b = box('agenda'), v = b.querySelector('.w-value').getBoundingClientRect(), s = b.querySelector('.w-sub').getBoundingClientRect(), f = b.getBoundingClientRect();
        return /20:00/.test(ST.norm(b.querySelector('.w-sub').textContent)) && s.right <= f.right - 4 && (s.left >= v.right + 4 || s.top >= v.bottom - 2) && v.width > f.width * 0.4 || [v.right, s.left, s.right, f.right].join(' ');
      }, font + ': the name ends in …, the hour beside it (or under it in a tile), inside the frame')
        // ("10° Overcast 13° / 8° · 28%…" was half said, in Mono: 25 Dec 2026)
        .ok(function () {
          var was = f.temp + '|' + f.text;
          var s = box('weather').querySelector('.w-sub'), v = box('weather').querySelector('.w-value'), b = box('weather').getBoundingClientRect(), r = s.getBoundingClientRect();
          return !/\d$/.test(ST.norm(s.textContent)) && r.right <= b.right - 4 && s.scrollWidth <= s.clientWidth + 1 || was + ': ' + ST.norm(v.textContent + ' ' + s.textContent) + ' ' + [r.right, b.right].map(Math.round).join();
        }, font + ': the weather’s small words whole')
        // (its box stood 4 px less high than the other two, on the Kindle)
        .ok(function () {
          var w = [box('agenda'), box('tasks'), box('weather')].map(function (b) {
            var y = b.getBoundingClientRect(), t = function (sel) { // (its first letter: the colon of an hour is lifted)
              var r = document.createRange(), n = b.querySelector(sel);
              while (n && n.nodeType !== 3) n = n.firstChild;
              r.setStart(n, 0); r.setEnd(n, 1); return r.getBoundingClientRect().top - y.top;
            };
            return window.getComputedStyle(b.querySelector('.w-sub')).display === 'inline' ? [y.height, t('.w-value'), t('.w-sub')] : [y.height, 0, 0];
          });
          return w.every(function (x) { return x.every(function (n, i) { return Math.abs(n - w[1][i]) <= 1; }); }) || w.map(function (x) { return x.map(function (n) { return n.toFixed(1); }).join(' '); }).join(' | ');
        }, font + ': three lines equally tall, their words at one height');
    });
    K.unfake(t);
    t.api('GET', '/api/weather', null, function (d) { KOS.kv('weather').put('last', d); return true; });
    K.restore(t);
    t.home();
    restore(t);
  });

  T('The largest text: a line without its label still says which day, which city, what is counted', function (t) {
    var K = ST.kit;
    K.save(t, ['calendar/events', 'calendar/feedEvents', 'clock/cities'], ['textScale', 'bigTargets', 'font', 'homeWidgetIds', 'homeWidgets', 'countdown']);
    A.del(t, 'calendar', 'feedEvents');
    A.put(t, 'calendar', 'events', [{ id: 'stw-e8', title: 'Dinner', date: A.ymd(1), time: '20:00', end: '22:00', allDay: false, repeat: 'none', location: '', notes: '' }]);
    A.put(t, 'clock', 'cities', [{ id: 'stw-c3', name: 'Tokyo', label: 'Japan', tz: 'Asia/Tokyo', off: 540, dst: '' }]);
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif', homeWidgets: true, homeWidgetIds: ['agenda', 'world', 'countdown'], countdown: { title: 'Holiday', date: A.ymd(12) } });
    t.home().wait(500);
    U.each([['agenda', /Tomorrow/, /20:00/], ['world', /Tokyo/, /h$|same time$|^Tokyo$/], ['countdown', /Holiday/, /^12 days/]], function (w) {
      t.until(function () {
        var b = box(w[0]), l = b.querySelector('.w-label'), says = (l.offsetWidth ? part(w[0], 'w-label') + ' ' : '') + part(w[0], 'w-value') + ' ' + part(w[0], 'w-sub');
        return w[1].test(says) && (w[0] === 'countdown' ? /12 days/.test(says) : w[2].test(part(w[0], 'w-sub')) || w[0] === 'world') || says;
      }, w[0] + ': the line says it all');
    });
    K.restore(t);
    t.home();
    restore(t);
  });

  T('The largest text: every widget’s own words are whole, in bold too', function (t) {
    var K = ST.kit, all = [], KEYS = ['calendar/events', 'calendar/feedEvents', 'todo/items', 'notes/items', 'habits/items', 'clock/cities', 'focus/log', 'journal/entries'];
    U.each(KOS.widgets.all(), function (w) { all.push(w.id); });
    K.save(t, KEYS, ['textScale', 'bigTargets', 'font', 'contrast', 'countdown', 'homeWidgetIds', 'homeWidgets', 'location']);
    U.each(KEYS, function (k) { A.del(t, k.split('/')[0], k.split('/')[1]); });
    K.set(t, { textScale: 1.4, bigTargets: true, font: 'serif', homeWidgets: true, countdown: { date: '', title: '' }, location: { name: '', lat: 0, lon: 0 } });
    U.each([2, 4, 5], function (step) {
      var theme = 'contrast ' + step;
      K.set(t, { contrast: step });
      for (var i = 0; i < all.length; i += 3) (function (ids) {
        t['do'](ids.join(', ') + ', ' + theme, function () { KOS.settings.set('homeWidgetIds', ids); }).home().wait(500)
          .ok(function () {
            var cut = [];
            U.each(ids, function (id) {
              if (id === 'highlight' || id === 'quote' || id === 'wiki') return; // somebody's name, an article
              var s = box(id).querySelector('.w-sub'), l = box(id).querySelector('.w-label');
              if (l.scrollWidth > l.clientWidth + 1) cut.push(id + ' ' + ST.norm(l.textContent));
              if (s.scrollWidth > s.clientWidth + 1) cut.push(id + ': ' + ST.norm(s.textContent));
            });
            return !cut.length || 'cut: ' + cut.join('; ');
          }, 'nothing cut: ' + ids.join(', ') + ', ' + theme);
      })(all.slice(i, i + 3));
    });
    K.restore(t);
    t.home();
    restore(t);
  });

  T('Next event: your next event, or a free day; opens Calendar', function (t) {
    var tomorrow = A.ymd(1);
    A.del(t, 'calendar', 'events');
    A.del(t, 'calendar', 'feedEvents');
    place(t, 'agenda')
      .until(shows('agenda', 'Calendar', 'Free day', ['No upcoming events', 'No events']), 'no events: a free day');
    A.put(t, 'calendar', 'events', [{ id: 'stw-e1', title: 'Widget dentist', date: tomorrow, time: '09:30', end: '10:00', allDay: false, repeat: 'none', location: '', notes: '' },
      { id: 'stw-e2', title: 'Later thing', date: A.ymd(5), time: '', end: '', allDay: true, repeat: 'none', location: '', notes: '' }]).home()
      .until(shows('agenda', 'Tomorrow', 'Widget dentist', '09:30'), 'the next event: when, what and the time');
    A.put(t, 'calendar', 'events', [{ id: 'stw-e2', title: 'Later thing', date: A.ymd(5), time: '', end: '', allDay: true, repeat: 'none', location: '', notes: '' }]).home()
      .until(function () { return part('agenda', 'w-value') === 'Later thing' && part('agenda', 'w-sub') === 'All day'; }, 'an all-day event says All day');
    opens(t, 'agenda', current('calendar'), 'Calendar opens');
    A.del(t, 'calendar', 'events');
    restore(t);
  });

  T('Tasks: open and due tasks; opens To-Do', function (t) {
    A.del(t, 'todo', 'items');
    place(t, 'tasks')
      .until(shows('tasks', 'Tasks', 'All done', 'Nothing to do'), 'no tasks: all done');
    A.put(t, 'todo', 'items', [
      { id: 'stw-t1', text: 'Call the plumber', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 },
      { id: 'stw-t2', text: 'Water plants', done: false, due: A.ymd(0), priority: 0, list: 'Personal', notes: '', created: 2 },
      { id: 'stw-t3', text: 'Pay rent', done: false, due: A.ymd(-1), priority: 0, list: 'Personal', notes: '', created: 3 },
      { id: 'stw-t4', text: 'Done thing', done: true, due: A.ymd(0), priority: 0, list: 'Personal', notes: '', created: 4 }
    ]).home()
      .until(shows('tasks', 'Tasks', '3 open', '2 due · Water plants'), 'three open, two due (today and overdue), the first due one');
    A.put(t, 'todo', 'items', [{ id: 'stw-t1', text: 'Call the plumber', done: false, due: '', priority: 0, list: 'Personal', notes: '', created: 1 }]).home()
      .until(shows('tasks', 'Tasks', '1 open', 'Call the plumber'), 'nothing due: the first open task');
    opens(t, 'tasks', current('todo'), 'To-Do opens');
    A.del(t, 'todo', 'items');
    restore(t);
  });

  T('Battery: charge and free space; opens quick settings', function (t) {
    var s = null;
    t.api('GET', '/api/system', null, function (d) { s = d; return !!d; });
    place(t, 'battery')
      // on the charger the charge moves between the reading and the widget
      // (the Kindle's full run, 2026-12-22): read it again while waiting
      .until(function () {
        KOS.get('/api/system', function (err, d) { if (!err && d) s = d; });
        // the widget shows what the bar's last reading was (KOS.shell.status),
        // which may be a percent behind the kernel's
        var b = KOS.shell.status || {};
        if (b.battery === undefined || Math.abs(b.battery - s.battery) > 2) return 'the bar has ' + b.battery + '%, the kernel ' + s.battery + '%';
        return shows('battery', 'Battery', b.battery + '%', b.charging ? 'Charging' : Math.round(b.freeMB / 1024 * 10) / 10 + ' GB free')();
      }, 'the charge and the free space');
    opens(t, 'battery', function () { return !!document.querySelector('#overlay .qs-grid'); }, 'quick settings open')
      .tap('$#overlay .scrim').noOverlay();
    restore(t);
  });

  T('Latest note: the newest note; opens it', function (t) {
    A.del(t, 'notes', 'items');
    place(t, 'notes')
      .until(shows('notes', 'Notes', 'No notes', 'Tap to write'), 'no notes');
    A.put(t, 'notes', 'items', [
      { id: 'stw-n1', title: 'Older note', body: 'old', pinned: false, tags: [], created: 1, updated: 1000 },
      { id: 'stw-n2', title: 'Newest note', body: 'Line one\n\nline   two', pinned: false, tags: [], created: 2, updated: 2000 }
    ]).home()
      .until(shows('notes', 'Notes · 2', 'Newest note', 'Line one line two'), 'the count, the newest title and its text');
    opens(t, 'notes', function () { var i = ST.layer().querySelector('input[placeholder="Title"]'); return KOS.shell.current === 'notes' && i && i.value === 'Newest note'; }, 'that note opens');
    t.home();
    A.del(t, 'notes', 'items');
    restore(t);
  });

  T('Habits: today’s check-ins; opens Habits', function (t) {
    var log = {};
    log[A.ymd(0)] = true;
    A.del(t, 'habits', 'items');
    place(t, 'habits')
      .until(shows('habits', 'Habits', 'None yet', 'Build a routine'), 'no habits');
    A.put(t, 'habits', 'items', [
      { id: 'stw-h1', name: 'Read', icon: 'book', target: 7, log: log, created: 1 },
      { id: 'stw-h2', name: 'Walk', icon: 'habit', target: 7, log: {}, created: 2 }
    ]).home()
      .until(shows('habits', 'Habits', '1 / 2', 'done today'), 'one of two done today');
    opens(t, 'habits', current('habits'), 'Habits opens');
    A.del(t, 'habits', 'items');
    restore(t);
  });

  T('Highlight of the day: a passage and its book; opens Highlights', function (t) {
    var s = null;
    t.api('GET', '/api/highlights', null, function (d) { s = d; return !!(d && d.daily) || 'no highlight of the day: ' + JSON.stringify(d); });
    place(t, 'highlight')
      .until(function () { return shows('highlight', 'Highlight', ST.norm('“' + s.daily.text + '”'), ST.norm(s.daily.book))(); }, 'the passage and the book');
    opens(t, 'highlight', current('highlights'), 'Highlights opens');
    restore(t);
  });

  T('Continue reading: the book in progress; opens the Library', function (t) {
    var r = null;
    t.api('GET', '/api/reading', null, function (d) { r = d; return !!d; });
    place(t, 'reading')
      .until(function () {
        var cur = r.books && r.books[0];
        if (cur) return shows('reading', 'Reading', cur.title, KOS.readingUtil.progressShort(cur))();
        var last = KOS.kv('library').peek('lastBook');
        return shows('reading', 'Reading', last ? last.title : 'Library', last ? 'Tap to continue' : 'Open your books')();
      }, 'the book and how far along');
    opens(t, 'reading', current('library'), 'the Library opens');
    restore(t);
  });

  T('World clock: the first Clock city’s time; opens the World tab', function (t) {
    var city = { id: 'stw-c1', name: 'Tokyo', label: 'Japan', tz: 'Asia/Tokyo', off: 540, dst: '' };
    var city2 = { id: 'stw-c2', name: 'Sydney', label: 'Australia', tz: 'Australia/Sydney', off: 600, dst: 'au' };
    A.del(t, 'clock', 'cities');
    place(t, 'world')
      .until(shows('world', 'World clock', 'Add a city', 'Tap to open Clock'), 'no city yet');
    A.put(t, 'clock', 'cities', [city]).home()
      .until(function () {
        var d = KOS.clockUtil.wall(city), diff = Math.round((d.getTime() - KOS.time.now().getTime()) / 3600000);
        return shows('world', 'Tokyo', KOS.time.clock(d), KOS.time.DAYS[d.getDay()].slice(0, 3) + ' · ' + (diff === 0 ? 'same time' : (diff > 0 ? '+' : '') + diff + ' h'))();
      }, 'the city, its time, its day and the difference')
      // Home left open: the widget is drawn again with the minute (its time
      // stood still). Seen here by a change it only reads when it draws.
      ['do']('another first city, without drawing Home again', function () { KOS.kv('clock').put('cities', [city2, city]); })
      .until(function () { return part('world', 'w-label') === 'Sydney'; }, 'at the next minute the widget is drawn again, with Home left open', 75000);
    A.put(t, 'clock', 'cities', [city]).home();
    opens(t, 'world', current('clock'), 'Clock opens')
      .until(function () { var s = ST.layer().querySelector('.seg .sel, .seg .on, .seg button.active'); return s ? ST.norm(s.textContent) === 'World' : ST.textIn().indexOf('Tokyo') >= 0; }, 'on the World tab');
    A.del(t, 'clock', 'cities');
    restore(t);
  }, { timeout: 150000 });

  T('Countdown: set it from the widget; days to go, tomorrow, today, days ago', function (t) {
    var target = A.ymd(10), p = target.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
    var sub = KOS.time.DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + KOS.time.MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear();
    A.set(t, 'countdown', { title: '', date: '' });
    place(t, 'countdown')
      .until(shows('countdown', 'Countdown', 'Set a date', 'Tap to choose'), 'no date yet')
      // Cancel: nothing changes
      .tap({ text: 'widget countdown', 'in': '#view .page.home .widgets' })
      .see('Count down to…')
      .tap('Cancel').noOverlay()
      // no title: stops there
      .tap({ text: 'widget countdown', 'in': '#view .page.home .widgets' })
      .type('Holiday, birthday, deadline', '')
      .tap('Save').noOverlay()
      // no day tapped: nothing is saved
      .tap({ text: 'widget countdown', 'in': '#view .page.home .widgets' })
      .type('Holiday, birthday, deadline', 'Trip')
      .tap('Save')
      .see('Trip')
      .step('a tap beside it', function (done) { KOS.ui.closeTopOverlay(); setTimeout(done, 200); }).noOverlay()
      .setting('countdown', function (v) { return !v || !v.date || JSON.stringify(v); })
      // and a good one is saved and shown
      .tap({ text: 'widget countdown', 'in': '#view .page.home .widgets' })
      .type('Holiday, birthday, deadline', 'Trip')
      .tap('Save')
      .chooseDate(target)
      .noOverlay()
      .setting('countdown', function (v) { return v && v.title === 'Trip' && v.date === target || JSON.stringify(v); })
      .until(shows('countdown', 'Trip', '10 days', sub), '10 days to the trip')
      // editing starts from what's saved
      .tap({ text: 'widget countdown', 'in': '#view .page.home .widgets' })
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'Trip'; }, 'the title is filled in')
      .tap('Save')
      .ok(function () { var c = ST.layer().querySelector('.pk .on'); return c && c.getAttribute('aria-label') === KOS.time.dateLong(U.parseYmd(target)); }, 'the date is filled in')
      .step('a tap beside it', function (done) { KOS.ui.closeTopOverlay(); setTimeout(done, 200); }).noOverlay();
    A.set(t, 'countdown', { title: 'Trip', date: A.ymd(1) }).home()
      .until(function () { return part('countdown', 'w-value') === 'Tomorrow'; }, 'tomorrow');
    A.set(t, 'countdown', { title: 'Trip', date: A.ymd(0) }).home()
      .until(function () { return part('countdown', 'w-value') === 'Today!'; }, 'today');
    A.set(t, 'countdown', { title: 'Trip', date: A.ymd(-3) }).home()
      .until(function () { return part('countdown', 'w-value') === '3 days ago'; }, 'three days ago');
    A.set(t, 'countdown', { title: '', date: '' });
    restore(t);
  }, { timeout: 150000 });

  T('Focus today: minutes and sessions; opens Focus', function (t) {
    A.del(t, 'focus', 'log');
    place(t, 'focus')
      .until(shows('focus', 'Focus', 'Not yet', ['Tap to start a session', 'Tap to start']), 'no focus yet');
    A.put(t, 'focus', 'log', [{ date: A.ymd(0), minutes: 25 }]).home()
      .until(shows('focus', 'Focus', '25 min', ['1 session today', '1 session']), 'one session');
    A.put(t, 'focus', 'log', [{ date: A.ymd(0), minutes: 25 }, { date: A.ymd(0), minutes: 50 }, { date: A.ymd(-1), minutes: 90 }]).home()
      .until(shows('focus', 'Focus', '1 h 15 min', '2 sessions today'), 'today’s sessions only, in hours and minutes');
    opens(t, 'focus', current('focus'), 'Focus opens');
    A.del(t, 'focus', 'log');
    restore(t);
  });

  T('Journal: written today or not; opens the Journal', function (t) {
    var e = {};
    e[A.ymd(0)] = { text: 'A good   day\nat the lake', mood: 5, updated: 1 };
    A.del(t, 'journal', 'entries');
    place(t, 'journal')
      .until(shows('journal', 'Journal', 'Not yet', 'How was your day?'), 'not written yet');
    A.put(t, 'journal', 'entries', e).home()
      .until(shows('journal', 'Journal', 'Written', 'Great day · A good day at the lake'), 'written, with the mood and the text');
    opens(t, 'journal', current('journal'), 'Journal opens');
    A.del(t, 'journal', 'entries');
    restore(t);
  });

  T('Quote of the day: today’s line (it opens nothing)', function (t) {
    var q = KOS.widgets.quoteOfTheDay();
    place(t, 'quote')
      .until(shows('quote', 'Today', q[0], q[1] || 'Quote of the day'), 'the quote and who said it')
      .ok(function () { return !KOS.widgets.get('quote').open; }, 'it has nothing to open')
      .tap({ text: 'widget quote', 'in': '#view .page.home .widgets' })
      .wait(300)
      .ok(function () { return KOS.shell.current === null && !!A.home(); }, 'a tap stays on Home');
    restore(t);
  });

  T('Storage: free space; opens Files', function (t) {
    var s = null;
    t.api('GET', '/api/system', null, function (d) { s = d; return !!(d && d.totalMB); });
    place(t, 'storage')
      .until(function () {
        return shows('storage', 'Storage', Math.round(s.freeMB / 1024 * 10) / 10 + ' GB free',
          ['of ' + Math.round(s.totalMB / 1024 * 10) / 10 + ' GB · ' + Math.round(100 - s.freeMB / s.totalMB * 100) + '% used', Math.round(100 - s.freeMB / s.totalMB * 100) + '% used'])();
      }, 'free, total and used');
    opens(t, 'storage', current('files'), 'Files opens');
    restore(t);
  });

  T('Today: events, due tasks and habits left; opens Today', function (t) {
    var log = {};
    log[A.ymd(-1)] = true;
    A.put(t, 'calendar', 'events', [{ id: 'stw-te', title: 'Late meeting', date: A.ymd(0), time: '23:58', end: '23:59', allDay: false, repeat: 'none', location: '', notes: '' }]);
    A.put(t, 'todo', 'items', [{ id: 'stw-tt', text: 'Due today', done: false, due: A.ymd(0), priority: 0, list: 'Personal', notes: '', created: 1 }]);
    A.put(t, 'habits', 'items', [{ id: 'stw-th', name: 'Stretch', icon: 'habit', target: 7, log: log, created: 1 }]);
    place(t, 'today')
      .until(function () {
        var s = KOS.todayUtil.summary();
        return s.events === 1 && s.due === 1 && s.habits === 1 && s.habitsLeft === 1 && shows('today', 'Today', '1 event', '1 due · 1 habit left')();
      }, 'one event, one due task, one habit left');
    opens(t, 'today', current('today'), 'Today opens');
    A.del(t, 'calendar', 'events');
    A.del(t, 'todo', 'items');
    A.del(t, 'habits', 'items');
    t.home()
      .until(function () { return part('today', 'w-value') === 'No events' && part('today', 'w-sub') === 'Nothing due'; }, 'with nothing: No events, Nothing due');
    restore(t);
  });

  T('Wikipedia today: the featured article; a Wikipedia without a daily feed; offline; opens Wikipedia', function (t) {
    function off(on) { return t.kernel('wiki-offline', { on: on }, function (r) { return r.state === 'pass' || r.detail; }); }
    A.put(t, 'wiki', 'lang', 'en');
    A.del(t, 'wiki', 'today');
    off(false);
    place(t, 'wiki')
      .until(shows('wiki', 'Wikipedia', 'Lisbon', 'Featured today · Capital of Portugal'), 'the featured article and what it is');
    // Italian: the stand-in has no daily feed, as many real languages
    A.put(t, 'wiki', 'lang', 'it');
    A.del(t, 'wiki', 'today');
    t.home()
      .until(shows('wiki', 'Wikipedia', 'Look something up', ['Search Wikipedia', 'Tap to search']), 'no feed: an invitation to search');
    // offline: the day's feed the kernel kept still shows
    A.put(t, 'wiki', 'lang', 'en');
    A.del(t, 'wiki', 'today');
    off(true);
    t.home()
      .until(shows('wiki', 'Wikipedia', 'Lisbon', 'Featured today · Capital of Portugal'), 'offline: the feed kept for today');
    // offline in a language never read: says when it will show
    A.put(t, 'wiki', 'lang', 'de');
    A.del(t, 'wiki', 'today');
    t.home()
      .until(shows('wiki', 'Wikipedia', 'Look something up', ['Open when the Kindle is online', 'Needs Wi-Fi']), 'offline, nothing kept: says when it will show');
    off(false);
    A.put(t, 'wiki', 'lang', 'en');
    opens(t, 'wiki', current('wiki'), 'Wikipedia opens');
    A.del(t, 'wiki', 'today');
    restore(t);
  });

  T('Hold menu: move left and right, remove, add; saved and kept', function (t) {
    A.set(t, 'homeWidgetIds', DEF);
    A.set(t, 'homeWidgets', true).home()
      .hold({ text: 'widget weather', 'in': '#view .page.home .widgets' })
      .see('Weather')
      .ok(function () { return A.same(A.menuItems(), ['Change to another widget', 'Move right', 'Remove from Home']); }, 'the first has no Move left')
      .tap({ text: 'Move right', 'in': '#overlay' })
      .until(function () { return A.same(onHome(), ['agenda', 'weather', 'tasks']); }, 'Weather moved right')
      .setting('homeWidgetIds', function (v) { return A.same(v, ['agenda', 'weather', 'tasks']); })
      .hold({ text: 'widget weather', 'in': '#view .page.home .widgets' })
      .ok(function () { return A.same(A.menuItems(), ['Change to another widget', 'Move left', 'Move right', 'Remove from Home']); }, 'the middle one can go both ways')
      .tap({ text: 'Move left', 'in': '#overlay' })
      .until(function () { return A.same(onHome(), DEF); }, 'Weather moved back left')
      .hold({ text: 'widget tasks', 'in': '#view .page.home .widgets' })
      .ok(function () { return A.same(A.menuItems(), ['Change to another widget', 'Move left', 'Remove from Home']); }, 'the last has no Move right')
      // a tap outside closes the menu, nothing changes
      .tap('$#overlay .scrim')
      .noOverlay()
      .ok(function () { return A.same(onHome(), DEF); }, 'nothing changed')
      .hold({ text: 'widget tasks', 'in': '#view .page.home .widgets' })
      .tap({ text: 'Remove from Home', 'in': '#overlay' })
      .until(function () { return A.same(onHome(), ['weather', 'agenda']); }, 'Tasks removed')
      .setting('homeWidgetIds', function (v) { return A.same(v, ['weather', 'agenda']); })
      .ok(function () { return !!A.look({ text: 'Add widget', 'in': '#view .page.home .widgets' }); }, 'an Add widget tile takes its place')
      // kept after leaving Home
      .launch('notes').home()
      .ok(function () { return A.same(onHome(), ['weather', 'agenda']); }, 'still two after leaving Home')
      .tap({ text: 'Add widget', 'in': '#view .page.home .widgets' })
      .see('Add a widget')
      .ok(function () {
        var want = [];
        U.each(KOS.widgets.all(), function (x) { if (x.id !== 'weather' && x.id !== 'agenda') want.push(entry(x)); });
        return A.same(A.menuItems(), want);
      }, 'every widget not on Home is offered')
      .tap({ text: /^TasksOpen/, 'in': '#overlay' })
      .until(function () { return A.same(onHome(), DEF); }, 'Tasks added at the end')
      .ok(function () { return !A.look({ text: 'Add widget', 'in': '#view .page.home .widgets' }); }, 'three widgets: no Add widget');
    // removing all three, then adding back from empty
    U.each(DEF, function () {
      t.hold('$#view .page.home .widgets .widget[data-widget]')
        .tap({ text: 'Remove from Home', 'in': '#overlay' })
        .noOverlay();
    });
    t.until(function () { return onHome().length === 0; }, 'no widgets left')
      .ok(function () { return !!A.look({ text: 'Add widget', 'in': '#view .page.home .widgets' }); }, 'just the Add widget tile')
      .setting('homeWidgetIds', function (v) { return A.same(v, []); });
    U.each(DEF, function (id) {
      t.tap({ text: 'Add widget', 'in': '#view .page.home .widgets' })
        .tap({ text: entry(KOS.widgets.get(id)), 'in': '#overlay' })
        .noOverlay();
    });
    t.until(function () { return A.same(onHome(), DEF); }, 'the three are back in order');
    restore(t);
  }, { timeout: 120000 });

  T('Odd saved lists: unknown, repeated and extra widgets are left out', function (t) {
    A.set(t, 'homeWidgetIds', ['nope', 'weather', 'weather', 'agenda', 'tasks', 'notes']).home()
      .ok(function () { return A.same(onHome(), DEF); }, 'three widgets, each once, unknown ones left out')
      // the menu works on what's shown
      .hold({ text: 'widget tasks', 'in': '#view .page.home .widgets' })
      .tap({ text: 'Remove from Home', 'in': '#overlay' })
      .until(function () { return A.same(onHome(), ['weather', 'agenda']); }, 'Tasks removed')
      .setting('homeWidgetIds', function (v) { return A.same(v, ['weather', 'agenda']); });
    restore(t);
  });

  T('When every widget is already on Home, Add widget says so', function (t) {
    // a Kindle with only the widgets that are on Home (e.g. Store widgets
    // removed): the list of others is empty
    var all = null;
    A.set(t, 'homeWidgetIds', ['weather', 'agenda']).home()
      ['do']('only two widgets exist', function () {
        all = KOS.widgets.all;
        KOS.widgets.all = function () { return [KOS.widgets.get('weather'), KOS.widgets.get('agenda')]; };
      })
      .tap({ text: 'Add widget', 'in': '#view .page.home .widgets' })
      .toast('Every widget is already on Home')
      .ok(function () { return !document.querySelector('#overlay .menu-item'); }, 'no empty menu')
      ['do']('every widget again', function () { KOS.widgets.all = all; });
    restore(t);
  });
})();

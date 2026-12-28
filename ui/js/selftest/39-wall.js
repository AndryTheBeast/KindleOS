/* Wall: the dashboard full screen (no bottom bar), the time, today's events
 * and the tasks due, ticking a task from the wall, tiles from Home Assistant
 * (the simulator's sample home): adding, working a light, a scene, a sensor
 * that is only shown, moving and removing tiles, what is shown, the Home
 * Assistant page (a wrong address, the token never sent back), keeping the
 * screen on, Find, and leaving. Plus the kernel's routes. A number sensor's
 * last 24 hours (the graph's pixels, in Paper and Ink) and the thermostat's
 * − and + (stepped at once, sent once the taps stop, its limits), with the
 * tiles' heights and the full-width tile's place.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, pick = ST.pick, U = KOS.util;
  var T = function (name, fn, o) { ST.test('Wall', name, fn, o); };
  ST.alike('wall', /^switch .+$/, 'a switch');
  // a thermostat's − and + (named by its id until Home Assistant answers)
  ST.alike('wall', /^(Raise|Lower) .+$/, 'a thermostat’s − or +');
  // the sample home's entities: one row of the kind is enough
  ST.alike('wall', /^(Living room|Outside humidity|Kitchen light|Bedroom light|Coffee machine|Front door|Front door lock|Movie night|Thermostat)$/, 'an entity');

  function tile(name) {
    var t = ST.layer().querySelectorAll('.wall-tile');
    for (var i = 0; i < t.length; i++) if ((t[i].getAttribute('aria-label') || '').indexOf(name + ': ') === 0) return t[i];
    return null;
  }
  function tileText(name) { var t = tile(name); return t ? t.getAttribute('aria-label').slice(name.length + 2) : null; }
  function tileNames() {
    var out = [], t = ST.layer().querySelectorAll('.wall-tile .wt-name');
    for (var i = 0; i < t.length; i++) out.push(ST.norm(t[i].textContent));
    return out;
  }
  // the sample home's lights as they are now
  var kitchen = null;

  T('The wall: full screen, the time and date, today, tasks due (ticked from the wall), no tiles yet; Leave', function (t) {
    var today = D.ymd(0);
    D.put(t, 'wall', 'config', { tiles: [] });
    D.put(t, 'calendar', 'events', [{ id: 'st-w1', title: 'ST Dentist', date: today, time: '10:30', end: '11:00', allDay: false, repeat: 'none', location: '' }]);
    D.put(t, 'todo', 'items', [{ id: 'st-t1', text: 'ST Water the plants', due: today, created: 1 }, { id: 'st-t2', text: 'ST Later', due: D.ymd(3), created: 2 }]);
    t.launch('wall')
      .until(function () { return !!ST.layer().querySelector('.wall-time'); }, 'the wall')
      .ok(function () { return U.hasClass(document.body, 'no-silk'); }, 'no bottom bar')
      .ok(function () { return ST.norm(ST.layer().querySelector('.wall-date').textContent) === ST.dateLong(KOS.time.now()); }, 'the date')
      .ok(function () { var c = KOS.time.clock(KOS.time.now()).replace(/\s*[AP]M$/, ''); return ST.norm(ST.layer().querySelector('.wall-time').textContent).indexOf(c) === 0; }, 'the time')
      .see('ST Dentist')
      .see('ST Water the plants')
      .ok(function () { return ST.textIn().indexOf('ST Later') < 0; }, 'a task due later isn’t shown')
      .see('Add tiles from Home Assistant: ⋯ › Edit the wall')
      .ok(function () { return /^Updated /.test(ST.norm(ST.layer().querySelector('.wall-foot span').textContent)); }, 'when it was updated')
      .tap(/^Today ST Water the plants$/)
      .kv('todo', 'items', function (v) { return v && v[0].done === true; })
      .ok(function () { return U.hasClass(pick(/^Today ST Water the plants$/), 'done'); }, 'struck through')
      .toast('Done')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { return !!v && !v[0].done && v[0].doneAt === undefined || JSON.stringify(v && v[0]); })
      .until(function () { var l = pick(/^Today ST Water the plants$/); return !!l && !U.hasClass(l, 'done'); }, 'Undo: the wall draws it open again')
      .tap('More')
      .see('Edit the wall').see('Refresh the screen')
      .tap('Leave the wall')
      .until(function () { return !KOS.shell.current && !U.hasClass(document.body, 'no-silk'); }, 'home, with the bar');
    D.put(t, 'todo', 'items', []);
    D.put(t, 'calendar', 'events', []);
  });

  // A Kindle that slept a whole day with the wall open wakes at the same hour: until 28 Dec 2026 the
  // wall knew the hour by its number alone, saw none pass, and kept yesterday's lists under the new date.
  T('A whole day asleep: at the same hour of the next day the wall shows that day’s date, its events and its tasks, within a minute', function (t) {
    var real = KOS.time.offsetMs, today = D.ymd(0), next = D.ymd(1);
    D.put(t, 'wall', 'config', { tiles: [] });
    D.put(t, 'calendar', 'events', [
      { id: 'st-w1', title: 'ST Dentist', date: today, time: '23:58', end: '23:59', allDay: false, repeat: 'none', location: '' },
      { id: 'st-w2', title: 'ST Market', date: next, time: '23:58', end: '23:59', allDay: false, repeat: 'none', location: '' }]);
    D.put(t, 'todo', 'items', [{ id: 'st-t1', text: 'ST Water the plants', due: today, created: 1 }]);
    t.launch('wall')
      .until(function () { return !!ST.layer().querySelector('.wall-time') && ST.textIn().indexOf('ST Dentist') >= 0; }, 'the wall, with today’s event')
      .ok(function () { return ST.textIn().indexOf('ST Market') < 0 || 'tomorrow’s event is shown today'; }, 'and not tomorrow’s')
      ['do']('a whole day later, to the minute', function () { KOS.time.set(real + 86400000); })
      .until(function () {
        var d = ST.norm(ST.layer().querySelector('.wall-date').textContent), x = ST.textIn();
        return d === ST.dateLong(KOS.time.now()) && x.indexOf('ST Market') >= 0 && x.indexOf('ST Dentist') < 0 || d + ': ' + (x.indexOf('ST Market') >= 0 ? 'the new day’s event' : 'no new event') + (x.indexOf('ST Dentist') < 0 ? '' : ', yesterday’s still there');
      }, 'the next day’s date and event, yesterday’s gone', 75000)
      .ok(function () { return /Water the plants/.test(ST.textIn()) || 'a task due yesterday is gone from the wall'; }, 'a task that was due yesterday is still to do')
      ['do']('the true time again', function () { KOS.time.set(real); })
      .tap('More').tap('Leave the wall')
      .until(function () { return !KOS.shell.current && !U.hasClass(document.body, 'no-silk'); }, 'home, with the bar');
    D.put(t, 'todo', 'items', []);
    D.put(t, 'calendar', 'events', []);
  }, { timeout: 200000 });

  // (“Partly clo…” at the largest text, 25 Dec 2026)
  T('The sky is whole at the largest text, in every font and every weather', function (t) {
    var A = ST.sa, real = null;
    A.set(t, 'textScale', 1.4);
    t.do('the forecast can be set', function () { real = KOS.forecast.watch; });
    U.each(['sans', 'serif', 'mono'], function (f) {
      A.set(t, 'font', f);
      U.each(['Partly cloudy', 'Thunderstorm', 'Overcast', 'Drizzle'], function (w) {
        t.do(f + ': ' + w, function () {
          KOS.shell.home();
          KOS.forecast.watch = function (el, cb) { cb({ temp: -12, text: w, icon: 'cloud', place: 'ST', daily: [{ max: -10, min: -18 }] }); };
          KOS.shell.launch('wall', {}, { sure: true });
          KOS.forecast.watch = real;
        }).until(function () { return !!ST.layer().querySelector('.wall-wx .wx-sky'); }, 'the sky')
          .ok(function () {
            var s = ST.layer().querySelector('.wall-wx .wx-sky'), d = ST.layer().querySelector('.wall-now').getBoundingClientRect(), r = document.createRange();
            r.selectNodeContents(s);
            var b = r.getBoundingClientRect(), left = parseFloat(window.getComputedStyle(document.documentElement).fontSize) * 0.4;
            return s.scrollWidth <= s.clientWidth + 1 && b.left - d.right >= left && b.right <= s.getBoundingClientRect().right + 1 || f + ', ' + w + ': ' + s.scrollWidth + ' in ' + s.clientWidth + ', ' + Math.round(b.left - d.right) + ' px from the time';
          }, 'whole, and clear of the time')
          .ok(function () { // (the cloud ended 11 px before the words under it)
            var s = ST.layer().querySelector('.wall-wx svg'), ps = s.querySelectorAll('path, circle, line, polyline, rect'), box = ST.icBox(s), far = 0, i, q;
            for (i = 0; i < ps.length; i++) { q = ps[i].getBBox(); far = Math.max(far, q.x + q.width + 1); }
            var off = s.parentNode.getBoundingClientRect().right - (box.left + far * box.width / 24);
            return Math.abs(off) <= 2 || f + ', ' + w + ': the picture ends ' + off.toFixed(1) + ' px before the edge';
          }, 'the picture on the same edge');
      });
    });
  });

  // Mono hid “lock” of “Front door lock”, with no sign that it was missing (25 Dec 2026)
  T('A tile’s name is whole at the largest text, in every font; the tiles stay equally tall', function (t) {
    var A = ST.sa, get;
    D.put(t, 'wall', 'config', { tiles: ['light.kitchen', 'sensor.living_room_temperature', 'lock.front_door', 'scene.movie_night'], weather: false, events: false, tasks: false });
    function names() { return ST.layer().querySelectorAll('.wall-tile:not(.wide) .wt-name'); }
    A.set(t, 'textScale', 1.4);
    U.each(['sans', 'serif', 'mono'], function (f) {
      A.set(t, 'font', f);
      t.home().launch('wall').until(function () { return names().length === 4 || names().length + ' tiles'; }, 'the sample home')
        .ok(function () {
          var bad = '', tall = -1; // (0: not all the same)
          U.each(names(), function (n) {
            if (KOS.ui.hidesLine(n) || /…/.test(n.textContent)) bad += ' ' + n.textContent + ' (' + n.scrollHeight + ' in ' + n.clientHeight + ')';
            tall = n.parentNode.offsetHeight === tall || tall < 0 ? n.parentNode.offsetHeight : 0;
          });
          return !bad && tall > 0 || f + ':' + bad + (tall > 0 ? '' : ' the tiles are not equally tall');
        }, 'every name whole, one height, ' + f);
    });
    // the look changed while the Wall hangs there: its names are fitted again
    t.do('sans, on the open Wall', function () { KOS.settings.set('font', 'sans'); }).wait(200).do('Mono again', function () { KOS.settings.set('font', 'mono'); }).wait(200)
      .ok(function () {
        var bad = '';
        U.each(names(), function (n) { if (KOS.ui.hidesLine(n) || /…|_/.test(n.textContent)) bad += ' ' + n.textContent + ' (' + n.scrollHeight + ' in ' + n.clientHeight + ')'; });
        return names().length === 4 && !bad || bad;
      }, 'names whole after a new font');
    // a name with no end to it: three lines and “…”, never cut in silence
    t.home().do('a very long name', function () {
      get = KOS.get;
      KOS.get = function (p, cb, o) {
        return get.call(KOS, p, /ha\/states/.test(p) ? function (e, l) { U.each(l || [], function (x) { if (x.id === 'light.kitchen') x.name = 'ST ' + new Array(12).join('light over the kitchen table '); }); cb(e, l); } : cb, o);
      };
    }).launch('wall').until(function () { return names().length === 4 && /^ST /.test(names()[0].textContent); }, 'its tile')
      .ok(function () { var n = names()[0]; return /\S…$/.test(n.textContent) && !KOS.ui.hidesLine(n) && n.textContent.length > 10 || n.textContent + ', ' + n.scrollHeight + ' in ' + n.clientHeight; }, 'cut with its sign')
      .do('the names again', function () { KOS.get = get; });
  });

  T('More than four events and tasks: four of each, and how many there are', function (t) {
    var today = D.ymd(0), ev = [], td = [], i;
    for (i = 0; i < 6; i++) ev.push({ id: 'st-we' + i, title: 'ST Event ' + i, date: today, time: '1' + i + ':00', end: '', allDay: false, repeat: 'none' });
    for (i = 0; i < 5; i++) td.push({ id: 'st-wt' + i, text: 'ST Task ' + i, due: today, created: i });
    function heads() { return (ST.layer().innerText || ST.layer().textContent).toUpperCase().match(/4 OF \d+/g) || []; }
    D.put(t, 'wall', 'config', { tiles: [] });
    D.put(t, 'calendar', 'events', ev);
    D.put(t, 'todo', 'items', td);
    t.launch('wall').until(function () { return ST.layer().querySelectorAll('.wall-line').length === 8 && heads().join() === '4 OF 6,4 OF 5' || heads().join() + ' ' + ST.layer().querySelectorAll('.wall-line').length; }, '4 of 6 events, 4 of 5 tasks');
    D.put(t, 'todo', 'items', td.slice(0, 4));
    t.home().launch('wall').until(function () { return heads().join() === '4 OF 6'; }, 'four tasks: no number');
    D.put(t, 'todo', 'items', []);
    D.put(t, 'calendar', 'events', []);
  });

  T('Tiles: add from the sample home, work a light, run a scene, a lock only shown; move, remove; what is shown', function (t) {
    D.put(t, 'wall', 'config', { tiles: [] });
    t.api('GET', '/api/ha/states?ids=light.kitchen', null, function (d) { kitchen = d && d[0] && d[0].state; return !!kitchen || JSON.stringify(d); })
      .launch('wall')
      .tap('More')
      .tap('Edit the wall')
      .until(function () { return D.bar() === 'Edit the wall' && ST.textIn().indexOf('The simulator shows a sample home') >= 0; }, 'the sample home')
      .see('The weather').see('Today’s events').see('Tasks due today')
      .tap('Add a tile')
      .until(function () { return !!pick('Kitchen light'); }, 'the home’s entities')
      .see('Front door lock')
      .type('Find a light, a switch…', 'living')
      .ok(function () { return D.titles().join('|') === 'Living room|Thermostat' || D.titles().join('|'); }, 'Find narrows it (names and ids: climate.living_room)')
      .type('Find a light, a switch…', 'nothing like it')
      .see('Nothing called that')
      .type('Find a light, a switch…', '')
      .tap('Kitchen light')
      .toast('Added Kitchen light')
      .until(function () { return D.bar() === 'Edit the wall' && !!pick('Kitchen light'); }, 'back on Edit, listed')
      .tap('Add a tile')
      .until(function () { return !!pick('Movie night') && !pick('Kitchen light'); }, 'a tile on the wall isn’t offered again')
      .tap('Movie night')
      .tap('Add a tile')
      .until(function () { return !!pick('Front door lock'); }, 'the list')
      .tap('Front door lock')
      .tap('Add a tile')
      .until(function () { return !!pick('Living room'); }, 'the list')
      .tap('Living room')
      .kv('wall', 'config', function (v) { return v && v.tiles.join(',') === 'light.kitchen,scene.movie_night,lock.front_door,sensor.living_room_temperature'; })
      // move the sensor up, remove the scene
      .tap('Living room')
      .tap('Move up')
      .kv('wall', 'config', function (v) { return v && v.tiles.join(',') === 'light.kitchen,scene.movie_night,sensor.living_room_temperature,lock.front_door'; })
      .tap('Movie night')
      .ok(function () { return !!pick('Move up') && !!pick('Move down'); }, 'up and down')
      .tap('Move down')
      .kv('wall', 'config', function (v) { return v && v.tiles.join(',') === 'light.kitchen,sensor.living_room_temperature,scene.movie_night,lock.front_door'; })
      .tap('Movie night')
      .tap('Remove the tile')
      .kv('wall', 'config', function (v) { return v && v.tiles.join(',') === 'light.kitchen,sensor.living_room_temperature,lock.front_door'; })
      .tap('switch The weather')
      .kv('wall', 'config', function (v) { return v && v.weather === false && v.events !== false; })
      .tap('Back')
      .until(function () { return tileNames().join('|') === 'Kitchen light|Living room|Front door lock'; }, 'the tiles, in order')
      .ok(function () { return !ST.layer().querySelector('.wall-wx b'); }, 'no weather')
      .ok(function () { return tileText('Living room') === '21.5 °C' && tileText('Front door lock') === 'Locked'; }, 'a sensor’s value and unit; a lock')
      .ok(function () { return tileText('Kitchen light') === (kitchen === 'on' ? 'On' : 'Off') && U.hasClass(tile('Kitchen light'), 'on') === (kitchen === 'on'); }, 'the light as it is')
      .ok(function () { return tile('Kitchen light').getAttribute('role') === 'button' && !tile('Front door lock').getAttribute('role') && !tile('Living room').getAttribute('role'); }, 'only the light can be tapped');
    ST.sa.tapEl(t, 'the Kitchen light tile', function () { return tile('Kitchen light'); })
      .until(function () { return tileText('Kitchen light') === (kitchen === 'on' ? 'Off' : 'On'); }, 'it switched')
      .api('GET', '/api/ha/states?ids=light.kitchen', null, function (d) { return d[0].state !== kitchen || 'still ' + d[0].state; });
    ST.sa.tapEl(t, 'the Kitchen light tile again', function () { return tile('Kitchen light'); })
      .until(function () { return tileText('Kitchen light') === (kitchen === 'on' ? 'On' : 'Off'); }, 'back as it was')
      .api('POST', '/api/ha/toggle', { id: 'scene.movie_night' }, function (d, st) { return st === 200 || st; })
      .api('POST', '/api/ha/toggle', { id: 'lock.front_door' }, function (d, st) { return st === 502 || 'a lock was worked: ' + st; })
      .tap('More')
      .tap('Refresh the screen')
      .until(function () { return tileNames().length === 3; }, 'still there');
    // in Ink: white tile borders, an on tile white, the small text light grey
    var theme = null;
    t['do']('Ink', function () { theme = KOS.settings.get('theme', 'paper'); KOS.settings.apply({ theme: 'ink' }); })
      .until(function () { return U.hasClass(document.body, 't-ink'); }, 'the Ink theme')
      .ok(function () {
        var l = ST.layer(), bad = [], cs = function (el) { return window.getComputedStyle(el, null); };
        var tiles = l.querySelectorAll('.wall-tile > div');
        for (var i = 0; i < tiles.length; i++) if (cs(tiles[i]).borderTopColor !== 'rgb(255, 255, 255)') bad.push('a tile’s border is ' + cs(tiles[i]).borderTopColor);
        var lr = tile('Living room');
        U.addClass(lr, 'on');
        if (cs(lr.firstChild).backgroundColor !== 'rgb(255, 255, 255)') bad.push('an on tile is ' + cs(lr.firstChild).backgroundColor);
        U.removeClass(lr, 'on');
        var foot = l.querySelector('.wall-foot span');
        if (!foot || cs(foot).color !== 'rgb(187, 187, 187)') bad.push('the foot is ' + (foot ? cs(foot).color : 'missing'));
        return bad.length ? bad.join('; ') : true;
      }, 'the tiles and the small text in Ink')
      ['do']('back to the theme', function () { KOS.settings.apply({ theme: theme }); });
    D.put(t, 'wall', 'config', { tiles: [] });
  });

  // the dark (or, in Ink, light) pixels of a sensor's graph
  function graphInk(name, light) {
    var t = tile(name), cv = t && t.querySelector('canvas');
    if (!cv || !cv.width) return 0;
    var d = KOS.ui.imageData(cv.getContext('2d'), 0, 0, cv.width, cv.height).data, n = 0;
    for (var i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && (light ? d[i] > 200 : d[i] < 60)) n++;
    return n;
  }
  function rect(name) { var t = tile(name); return t ? t.firstChild.getBoundingClientRect() : null; }
  // the thermostat's target in Home Assistant, once the taps were sent
  function climate(t, want) {
    return t.step('Home Assistant’s target is ' + want + '°', function (done) {
      var end = Date.now() + 6000, got = null;
      (function poll() {
        KOS.get('/api/ha/states?ids=climate.living_room', function (err, d) {
          got = d && d[0] && d[0].target;
          if (got === want) return done();
          if (Date.now() > end) return done('the target is ' + got);
          setTimeout(poll, 300);
        });
      })();
    });
  }

  // (the wall looks every five minutes, and Home Assistant takes its time: a
  // tile tapped meanwhile was drawn as switched, then the older look put it
  // back. apps/wall.js, load)
  T('A look that arrives after a tile was tapped: the light stays as it was switched, the wall looks once more, and the home agrees', function (t) {
    var get = null, held = null, looks = 0, was = '';
    D.put(t, 'wall', 'config', { tiles: ['light.kitchen'], weather: false, events: false, tasks: false });
    t.api('GET', '/api/ha/states?ids=light.kitchen', null, function (d) { kitchen = d && d[0] && d[0].state; return !!kitchen || JSON.stringify(d); })
      .launch('wall')
      .until(function () { return tileText('Kitchen light') === (kitchen === 'on' ? 'On' : 'Off') || tileText('Kitchen light'); }, 'the light as it is', 8000)
      ['do']('the wall\u2019s next look is kept back on its way', function () {
        get = KOS.get;
        KOS.get = function (path, cb, o) {
          if (!/^\/api\/ha\/states/.test(path)) return get.apply(this, arguments);
          looks++;
          if (held) return get.apply(this, arguments);
          return get.call(this, path, function (err, v) { held = function () { cb(err, v); }; }, o);
        };
      })
      .tap('More').tap('Refresh the screen')
      .until(function () { return !!held || 'no look yet'; }, 'the look has been answered, and its answer has not arrived', 8000);
    ST.sa.tapEl(t, 'the Kitchen light tile', function () { return tile('Kitchen light'); })
      .until(function () { was = tileText('Kitchen light'); return was === (kitchen === 'on' ? 'Off' : 'On') || was; }, 'it switched', 6000)
      ['do']('the older look arrives now', function () { held(); })
      .wait(900)
      .ok(function () { return tileText('Kitchen light') === was && U.hasClass(tile('Kitchen light'), 'on') === (was === 'On') || 'the tile says ' + tileText('Kitchen light') + ' after it was switched ' + was; }, 'the light stays as it was switched')
      .ok(function () { return looks >= 2 || 'asked ' + looks + ' times'; }, 'and the wall has looked once more instead')
      .api('GET', '/api/ha/states?ids=light.kitchen', null, function (d) { return d[0].state === was.toLowerCase() || 'the home says ' + d[0].state; }, 'the home says the same');
    // as it was
    ST.sa.tapEl(t, 'the Kitchen light tile again', function () { return tile('Kitchen light'); })
      .until(function () { return tileText('Kitchen light') === (kitchen === 'on' ? 'On' : 'Off') || tileText('Kitchen light'); }, 'back as it was', 6000)
      ['do']('the wall asks by itself again', function () { if (get) KOS.get = get; })
      .home();
    return t;
  });

  T('A sensor’s last 24 hours and the thermostat’s − and +: one tile height, the full-width tile leaves no gap', function (t) {
    var theme = null;
    D.put(t, 'wall', 'config', { tiles: ['sensor.living_room_temperature', 'climate.living_room', 'light.kitchen', 'sensor.outside_humidity'], weather: false, events: false, tasks: false });
    t.api('POST', '/api/ha/climate', { id: 'climate.living_room', target: 21 }, function (d) { return d.target === 21 || JSON.stringify(d); })
      .api('POST', '/api/ha/climate', { id: 'climate.living_room' }, function (d, st) { return st === 400 || st; })
      .api('GET', '/api/ha/history?id=sensor.living_room_temperature', null, function (d) { return (d.points.length >= 48 && d.min < d.max && d.points[d.points.length - 1].v === 21.5) || JSON.stringify(d).slice(0, 120); })
      .api('GET', '/api/ha/history?id=light.kitchen', null, function (d, st) { return st === 502 || st; })
      .launch('wall')
      .until(function () { return graphInk('Living room') > 60 && graphInk('Outside humidity') > 60; }, 'both sensors draw their day')
      .ok(function () { var c = tile('Living room').querySelector('canvas'); return /^Last 24 hours: \d+(\.\d)? to \d+(\.\d)? °C$/.test(c.getAttribute('aria-label')) || c.getAttribute('aria-label'); }, 'the graph says its range')
      .ok(function () { return tileNames().join('|') === 'Living room|Kitchen light|Thermostat|Outside humidity'; }, 'the thermostat waits for the row to fill')
      .ok(function () {
        var a = rect('Living room'), b = rect('Kitchen light'), c = rect('Thermostat'), d = rect('Outside humidity');
        var bad = [];
        if (Math.abs(a.top - b.top) > 0.5 || Math.abs(a.height - b.height) > 0.5 || Math.abs(a.height - d.height) > 0.5) bad.push('half tiles differ');
        if (Math.abs(c.left - a.left) > 0.5 || Math.abs(c.right - b.right) > 0.5) bad.push('the thermostat isn’t the full width');
        if (Math.abs(c.height - a.height) > 0.5) bad.push('the thermostat is ' + c.height + ' tall, the tiles ' + a.height);
        if (c.top < a.bottom || d.top < c.bottom) bad.push('tiles overlap');
        return bad.length ? bad.join('; ') : true;
      }, 'one height, two even columns')
      .ok(function () { return tileText('Thermostat') === '21°C' && ST.norm(tile('Thermostat').querySelector('.wt-sub').textContent) === 'Heating · now 20.5°C'; }, 'the target, the mode, the room now')
      .tap('Raise Thermostat')
      .tap('Raise Thermostat')
      .ok(function () { return tileText('Thermostat') === '22°C' || tileText('Thermostat'); }, 'two half degrees up at once');
    climate(t, 22);
    // − and + in the middle of their buttons, in every size (24 Dec 2026: with
    // Larger tap targets they stood in the corner)
    U.each([{ textScale: 1, bigTargets: false }, { textScale: 1, bigTargets: true }, { textScale: 1.4, bigTargets: true }], function (look) {
      ST.kit.set(t, look);
      t.ok(function () {
        var off = [];
        U.each(tile('Thermostat').querySelectorAll('.wt-btns .btn-ic'), function (b) {
          var i = ST.icBox(b.querySelector('.ic')), r = b.getBoundingClientRect(), x = (i.left + i.right - r.left - r.right) / 2, y = (i.top + i.bottom - r.top - r.bottom) / 2;
          if (Math.abs(x) > 0.6 || Math.abs(y) > 0.6) off.push(b.getAttribute('aria-label') + ' ' + x + ', ' + y);
        });
        return !off.length || off.join('; ');
      }, '− and + in the middle of their buttons at ' + look.textScale * 100 + '%' + (look.bigTargets ? ', larger targets' : ''));
    });
    ST.kit.set(t, { textScale: 1, bigTargets: false });
    t.tap('Lower Thermostat')
      .ok(function () { return tileText('Thermostat') === '21.5°C' || tileText('Thermostat'); }, 'half a degree down')
      .do('the Wall drawn again before the answer', function () { KOS.settings.set('font', KOS.settings.get('font', 'sans')); }).wait(120)
      .ok(function () { return tileText('Thermostat') === '21.5°C' || tileText('Thermostat'); }, 'still the degrees asked for');
    climate(t, 21.5);
    t.api('POST', '/api/ha/climate', { id: 'climate.living_room', target: 99 }, function (d) { return d.target === 30 || JSON.stringify(d); })
      .tap('More').tap('Refresh the screen')
      .until(function () { return tileText('Thermostat') === '30°C'; }, 'the wall reads 30° again')
      .tap('Raise Thermostat')
      .toast('That’s as warm as it goes')
      .ok(function () { return tileText('Thermostat') === '30°C'; }, 'no higher than its top');
    // Ink: the graph drawn again in white
    t['do']('Ink', function () { theme = KOS.settings.get('theme', 'paper'); KOS.settings.apply({ theme: 'ink' }); })
      .until(function () { return U.hasClass(document.body, 't-ink') && graphInk('Living room', true) > 60; }, 'in Ink, the graph is white')
      .ok(function () { return window.getComputedStyle(tile('Thermostat').querySelector('.wt-btns .btn-ic'), null).borderTopColor === 'rgb(255, 255, 255)'; }, 'the buttons’ borders are white')
      ['do']('back to the theme', function () { KOS.settings.apply({ theme: theme }); })
      .api('POST', '/api/ha/climate', { id: 'climate.living_room', target: 21 }, function (d) { return d.target === 21 || JSON.stringify(d); });
    D.put(t, 'wall', 'config', { tiles: [] });
  });

  T('Home Assistant: a wrong address; the token kept and never sent back; forgotten; back to the sample home', function (t) {
    t.launch('wall', { edit: true })
      .until(function () { return D.bar() === 'Edit the wall'; }, 'Edit')
      .tap('Not connected')
      .see('Address').see('Token')
      .type('Address', 'ftp://example')
      .tap('Save')
      .toast('An address such as http://homeassistant.local:8123')
      .type('Address', 'ha.invalid:8123')
      .type('Long-lived access token', 'st-secret-token')
      .tap('Save')
      .toast('Saved')
      .until(function () { return !!pick('ha.invalid:8123'); }, 'the address on Edit')
      .see('Connected with a token')
      .api('GET', '/api/ha/config', null, function (d) { return (d.url === 'http://ha.invalid:8123' && d.hasToken === true && d.demo === false && JSON.stringify(d).indexOf('st-secret') < 0) || JSON.stringify(d); })
      .tap('Add a tile')
      .until(function () { return ST.textIn().indexOf('Can’t reach Home Assistant') >= 0; }, 'it can’t be reached')
      .back()
      .tap('ha.invalid:8123')
      .ok(function () { return pick('$input[placeholder="Keep the token you gave"]').value === ''; }, 'the token isn’t shown')
      .type('Keep the token you gave', '')
      .tap('Forget the token')
      .toast('Token forgotten')
      .api('GET', '/api/ha/config', null, function (d) { return d.hasToken === false || JSON.stringify(d); })
      .api('POST', '/api/ha/config', { url: '', token: '-' }, function (d) { return d.demo === true || JSON.stringify(d); });
  });

  // Mono at 140%: "15:32" lost a part of its 2 when the wall was opened
  T('The clock is whole and keeps one size from 9:59 to 10:00, each font, at 100% and 140%, 24 and 12 hours', function (t) {
    var K = ST.kit, size = 0, real = KOS.time.offsetMs;
    K.save(t, [], ['font', 'bigTargets', 'textScale', 'clock24h']);
    U.each([['sans', 1], ['serif', 1.4], ['mono', 1.4]], function (l) {
      U.each([true, false], function (h24) {
        var look = l[0] + ' ' + l[1] * 100 + '%' + (h24 ? '' : ', 12 hours');
        K.set(t, { font: l[0], textScale: l[1], bigTargets: l[1] > 1, clock24h: h24 });
        t.home().launch('wall').until(function () { return !!ST.layer().querySelector('.wall-time'); }, 'the wall, ' + look);
        U.each([[9, 59], [10, 0], [20, 48]], function (hm, i) {
          t['do']('at ' + hm.join(':'), function () { var d = KOS.time.now(); d.setHours(hm[0], hm[1], 5, 0); KOS.time.set(KOS.time.offsetMs + d.getTime() - KOS.time.now().getTime()); })
            .ok(function () {
              var el = ST.layer().querySelector('.wall-time'), px = parseFloat(window.getComputedStyle(el).fontSize);
              if (!i) size = px;
              // (where its last sign ends, not scrollWidth: the line starts a few px early, so that the ink of a 1 stands over the day's)
              var r = document.createRange(); r.selectNodeContents(el);
              var over = r.getBoundingClientRect().right - el.getBoundingClientRect().right;
              return over <= 0.5 && px === size && px > 60 && /\d/.test(el.textContent) || el.textContent + ': ' + over.toFixed(1) + ' px past its place, ' + px + ' px (' + size + ')';
            }, 'whole, ' + look);
        });
      });
    });
    t['do']('the true time again', function () { KOS.time.set(real); });
    K.restore(t);
  }, { timeout: 90000 });

  T('The screen stays on while the wall shows, and is let go; Find', function (t) {
    t.launch('wall')
      .until(function () { return !!ST.layer().querySelector('.wall-time'); }, 'the wall')
      .api('POST', '/api/wall/awake', { on: true }, function (d) { return (d.awake || []).indexOf('wall') >= 0 || JSON.stringify(d); })
      .home()
      .wait(400)
      .api('POST', '/api/wall/awake', { on: false }, function (d) { return (d.awake || []).indexOf('wall') < 0 || JSON.stringify(d); })
      .step('Find “dashboard”', function (done) {
        var got = [];
        U.each(KOS.find.list, function (fn) { fn('dashboard', function (r) { got.push(r); }); });
        done(got.some(function (r) { return r.app === 'wall'; }) ? null : 'Find has no Wall');
      });
  });
})();

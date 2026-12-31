/* Companion places (pet.js, kernel/petplaces.go): the places of its home.
 * Behind the door in the bar is the list of them, each with a word about it;
 * sent to one, it is seen there and says so. The garden has the weather the
 * Kindle last knew and the season; the library has its owner's own books on
 * the shelves and names one. It eats in the kitchen and is washed in the
 * bathroom, whatever it was sent to, and is back afterwards; it sleeps in its
 * own room; an ill one stays in; a game that runs is none for the library.
 * And what is odd: a place that is none, two fingers on the door, a list that
 * doesn't come or comes too late, and the list at the biggest text.
 *
 * The pet's clock and the sky over its garden are the kernel's
 * (/api/pet/clock, a sandbox and the simulator only): every test puts them
 * back, and takes away the books it wrote.
 * Not checked here: the pixels of a place (kernel/petplaces_test.go, the
 * sweeps, and the Kindle's own pictures).
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, K = ST.kit, D = ST.daily, P = ST.pet;
  var T = function (name, fn, o) { ST.test('Companion places', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  var pic = P.pic, said = P.said, sheet = P.sheet, fits = P.fits, well = P.well, shape = P.shape, given = P.given, clock = P.clock, tidy = P.tidy,
    back = P.back, there = P.there, is = P.is, spots = P.spots, room = P.room;
  var NAMES = ['Its room', 'The kitchen', 'The bathroom', 'The garden', 'The library'];
  var SEASON = /^(Winter|Spring|Summer|Autumn)$/, BOOKS = /^(No books yet|One book of yours|\d+ books of yours)$/;
  var OTHER = { Winter: 'Summer', Summer: 'Winter', Spring: 'Autumn', Autumn: 'Spring' };
  var IN_KITCHEN = /^(Pip looks into the cupboard\.|Pip sits by the table, and waits\.|It smells of something good here\.)$/;
  var IN_BATH = /^(Pip looks at itself in the mirror\.|Pip taps the tub\. It rings\.|Pip sniffs the soap\.)$/;
  var IN_LIBRARY = /^(Pip looks along your shelves\.|Pip reads a page, and then another\.|Pip turns a page, very carefully\.|The shelves are empty: no book is on this Kindle yet\.|Pip dusts an empty shelf\.|Pip has found \u201c.+\u201d on your shelf\.)$/;
  var UNDER = {
    none: /^(Pip is out in the garden\.|Pip smells the grass\.|Pip watches a beetle\.|Pip smells the blossom\.|Pip lies in the warm grass\.|Pip rustles through the leaves\.|Pip breathes little clouds\.)$/,
    clear: /^(Pip sits in the sun\.|Pip watches a beetle\.|Pip smells the grass\.|Pip smells the blossom\.|Pip lies in the warm grass\.|Pip rustles through the leaves\.|Pip breathes little clouds\.)$/,
    cloud: /^(Pip watches the clouds go by\.|Pip smells the grass\.|A grey day\. Pip doesn\u2019t mind\.|Pip smells the blossom\.|Pip lies in the warm grass\.|Pip rustles through the leaves\.|Pip breathes little clouds\.)$/,
    fog: /^(Pip can hardly see the fence\.|Fog\. Pip stays close\.)$/,
    rain: /^(It rains\. Pip catches a drop on its nose\.|Pip listens to the rain\.)$/,
    snow: /^(Snow! Pip looks at every flake\.|Pip leaves small prints in the snow\.)$/,
    storm: /^(Thunder! Pip would rather go in\.|Pip counts between the flash and the thunder\.)$/
  };
  var SKY_WORD = { clear: 'Clear, 12\u00B0', cloud: 'Cloud, 12\u00B0', fog: 'Fog, 12\u00B0', rain: 'Rain, 12\u00B0', snow: 'Snow, 12\u00B0', storm: 'Storm, 12\u00B0' };
  var SHELF = ['documents/ST Pet Shelf Alpha.txt', 'documents/ST Pet Shelf Beta.txt'];

  function title() { var s = sheet(), h2 = s && s.querySelector('h2'); return h2 ? ST.norm(h2.textContent) : ''; }
  // a menu's lines: what each is called, and what stands under it
  function menu() {
    var out = {}, order = [], s = sheet();
    U.each(s ? s.querySelectorAll('.menu-item') : [], function (m) {
      var b = m.querySelector('b'), sm = m.querySelector('small');
      if (b) { out[ST.norm(b.textContent)] = sm ? ST.norm(sm.textContent) : ''; order.push(ST.norm(b.textContent)); }
    });
    out._ = order.join(',');
    return out;
  }
  function shut(t) { return t['do'](function () { KOS.ui.closeSheets(); }, 'the sheet shut').noOverlay(); }
  function state(t, check, what) { return t.kv('pet', 'state', function (v) { return v ? check(v) : 'nothing is kept'; }, what); }
  function label() { var m = /aria-label="([^"]*)"/.exec(pic()); return m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : ''; }
  function booksSay(n) { return n === 0 ? 'No books yet' : n === 1 ? 'One book of yours' : n + ' books of yours'; }
  function sheets() { return document.querySelectorAll('#overlay .sheet').length; }
  // the list behind the door in the bar
  function door(t, what) {
    return t.tap('Its places').until(function () {
      // (the last line is the way to its friends: 71-petfriends.js)
      return title() === 'Where to, Pip?' && menu()._ === NAMES.join(',') + ',A friend\u2019s,Beside the clock' || '\u201c' + title() + '\u201d: ' + menu()._;
    }, what || 'the list of its places: its room, the kitchen, the bathroom, the garden, the library, and a friend\u2019s', 6000);
  }
  function send(t, name) { door(t); return t.tap(new RegExp('^' + name)).noOverlay(); }
  // it is seen in a place, and says something
  function at(t, id, line, what) {
    return t.until(function () {
      return is('place') === id && (!line || (line instanceof RegExp ? line.test(said()) : said() === line)) || 'in the ' + is('place') + ', saying \u201c' + said() + '\u201d';
    }, what || 'in the ' + id + (line ? ': \u201c' + (line instanceof RegExp ? line.source.slice(0, 50) : line) + '\u201d' : ''), 8000);
  }
  // the moment is over (what was said of going there), and somebody looks in again
  function later(t) { clock(t, { add: 60000 }); return back(t); }
  // What is seen for six seconds is watched for from BEFORE the tap that brings it. Between a tap
  // and the test's next look lie three steps, and before each the runner reads the whole screen:
  // on the Kindle that took longer than the six seconds, so a meal in the kitchen came, was seen
  // its whole time, and was over before the test looked (its runs of 27 and 28 Dec 2026).
  var eye = null;
  function watch(t, what, fn) {
    return t['do']('watching for: ' + what, function () {
      if (eye) clearInterval(eye.iv);
      var w = eye = { hit: false, last: 'not looked yet', iv: 0, born: Date.now() };
      w.iv = setInterval(function () {
        var r;
        try { r = fn(); } catch (e) { r = String(e && e.message); }
        w.n = (w.n || 0) + 1;
        if (r === true) w.hit = true; else w.last = r + ' (look ' + w.n + ', ' + (Date.now() - w.born) + ' ms on)';
        if (w.hit || Date.now() - w.born > 60000) clearInterval(w.iv); // (never left running: a test that fell stops here)
      }, 120);
    });
  }
  function watched(t, what) {
    return t.until(function () { return eye ? eye.hit || eye.last : 'nothing was watched for'; }, what, 15000)
      ['do']('seen', function () { if (eye) clearInterval(eye.iv); eye = null; });
  }
  function places(t, check, what) {
    return t.api('GET', '/api/pet/places', null, function (d, st) {
      if (st !== 200 || !d || !(d.places instanceof Array) || d.places.length !== 5) return 'its places answered ' + st + ' ' + JSON.stringify(d).slice(0, 120);
      return check(d);
    }, what);
  }
  function write(t, path, text) { return t.api('POST', '/api/fs/write?path=' + encodeURIComponent(path), text, function (d) { return d && d.ok === true || JSON.stringify(d); }, { raw: true }); }
  function remove(t, path) { return t.api('POST', '/api/fs/delete', { path: path }, function () { return true; }); }

  // ------------------------------------------------------------------ the five places

  T('Its home: five places behind the door in the bar, each with a word about it; sent to each, it is seen there and says so; the list knows where it is; and back in its room', function (t) {
    var errs = K.noErrors(t), own = '', seen = [];
    function sentTo(name, id, line, words, quiet) {
      send(t, name);
      at(t, id, line)
        .until(function () { return fits(room()); }, 'the ' + id + ' is drawn, as large as its frame', 8000)
        .ok(function () {
          if (seen.indexOf(pic()) >= 0 || pic() === own) return 'the ' + id + ' looks like a place it was in before';
          seen.push(pic());
          return new RegExp('^Pip, the fox, is [a-z ]+, in ' + words + '$').test(label()) || 'its picture says \u201c' + label() + '\u201d';
        }, 'a picture of its own, which says in words where it is')
        .ok(function () { return spots() === 'head,tummy' || spots(); }, 'its head and its tummy to touch, and no lamp: that stands in its room');
      state(t, function (v) { return v.where === id || 'kept: ' + v.where; }, 'kept: in the ' + id);
      door(t, 'the list again')
        .ok(function () {
          var m = menu(), here = 0, k;
          for (k in m) if (m.hasOwnProperty(k) && m[k] === 'Pip is here') here++;
          return here === 1 && m[name] === 'Pip is here' && m['Its room'] === 'Where it sleeps, with its things' || JSON.stringify(m);
        }, 'the list knows where it is, and no other place says so');
      t.tap(new RegExp('^' + name)).noOverlay();
      at(t, id, 'Pip is there already.', 'sent to where it is: \u201cPip is there already.\u201d');
      later(t);
      there(t, 'baby');
      at(t, id, quiet, 'a minute later it says something of the place');
    }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clock(t, { sky: 'none' });
    t.launch('pet');
    there(t, 'baby', 'calm')
      .ok(function () { own = pic(); return is('place') === 'room' && spots() === 'head,tummy,lamp' && !/, in /.test(label()) || is('place') + ', ' + spots() + ', \u201c' + label() + '\u201d'; }, 'at first it is in its own room, by its lamp')
      .ok(function () { return !!ST.find('Its places') && !!ST.find('Its things') && !!ST.find('About') || 'the bar has no door'; }, 'the bar: a door, its leaves, and About');
    places(t, function (d) {
      var ids = [];
      U.each(d.places, function (x) { ids.push(x.id + (x.here ? '*' : '')); });
      return ids.join(',') === 'room*,kitchen,bath,garden,library' && d.here === 'room' || ids.join(',') + ' here ' + d.here;
    }, 'the kernel\u2019s list: five places, and it is in its room');
    door(t)
      .ok(function () {
        var m = menu();
        return m['Its room'] === 'Pip is here' && m['The kitchen'] === 'Where it eats' && m['The bathroom'] === 'Tub, towel and toothbrush' && SEASON.test(m['The garden']) && BOOKS.test(m['The library']) || JSON.stringify(m);
      }, 'each with a word: where it is, what the kitchen and the bathroom are for, the season out of doors, your books');
    t.tap(/^Its room/).noOverlay();
    at(t, 'room', 'Pip is there already.', 'sent to its room from its room: \u201cPip is there already.\u201d');
    sentTo('The kitchen', 'kitchen', 'Pip sniffs at the cupboard.', 'the kitchen', IN_KITCHEN);
    sentTo('The bathroom', 'bath', 'Pip looks into the mirror.', 'the bathroom', IN_BATH);
    sentTo('The garden', 'garden', 'Out into the garden!', 'the garden', UNDER.none);
    sentTo('The library', 'library', 'Pip looks along your shelves.', 'the library', IN_LIBRARY);
    send(t, 'Its room');
    at(t, 'room', 'Back in its room.')
      .ok(function () { return spots() === 'head,tummy,lamp' && !/, in /.test(label()) || spots() + ' \u201c' + label() + '\u201d'; }, 'by its lamp again');
    state(t, function (v) { return v.where === undefined || 'kept: ' + v.where; }, 'kept: nowhere but its room');
    t.api('POST', '/api/pet/do', { what: 'go', where: 'moon' }, function (d, st, err) { return st === 400 && /There is no such place\./.test(err && err.message || '') || st + ' ' + (err && err.message); }, 'the kernel knows no moon')
      .api('POST', '/api/pet/do', { what: 'go' }, function (d, st) { return st === 400 || 'sent nowhere: ' + st; }, 'and sends it nowhere without a place');
    errs.check();
    tidy(t);
  });

  T('An egg has no places yet: no door in its bar, and the kernel says why', function (t) {
    var errs = K.noErrors(t);
    given(t, { kind: 'owl', name: 'Pip', warm: 2 });
    t.launch('pet');
    there(t, 'egg')
      .ok(function () { return !ST.find('Its places') && !ST.find('Its things') && !!ST.find('About') && is('place') === 'room' || 'the bar of an egg'; }, 'an egg\u2019s bar has no door and no leaves, only About')
      .api('GET', '/api/pet/places', null, function (d, st, err) { return st === 409 && /Pip is still in its egg\./.test(err && err.message || '') || st + ' ' + (err && err.message); }, 'its places: \u201cPip is still in its egg.\u201d')
      .api('POST', '/api/pet/do', { what: 'go', where: 'garden' }, function (d, st) { return st === 409 || 'an egg sent out: ' + st; }, 'and it can\u2019t be sent out');
    given(t, null);
    t.api('GET', '/api/pet/places', null, function (d, st) { return st === 409 || 'the places of nobody: ' + st; }, 'nobody has no places either');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ the garden

  T('The garden under every sky: each a picture of its own with a line of that weather, and the list says it; at night it is dark out there; snow lies; and with no weather the list says the season', function (t) {
    var errs = K.noErrors(t), seen = [], season = '';
    function under(sky) {
      clock(t, { sky: sky, add: 60000 });
      places(t, function (d) { return d.places[3].sub === SKY_WORD[sky] && d.here === 'garden' || d.places[3].sub; }, 'the list: \u201c' + SKY_WORD[sky] + '\u201d');
      back(t);
      there(t, 'baby');
      at(t, 'garden', UNDER[sky], 'under ' + sky + ': a line of that weather')
        .until(function () { return fits(room()); }, 'drawn', 8000)
        .ok(function () { if (seen.indexOf(pic()) >= 0) return 'this sky looks like one before it'; seen.push(pic()); return true; }, 'a sky of its own');
    }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clock(t, { sky: 'none' });
    places(t, function (d) { season = d.places[3].sub; return SEASON.test(season) || season; }, 'no weather: the list says the season');
    t.launch('pet');
    there(t, 'baby', 'calm');
    send(t, 'The garden');
    at(t, 'garden', 'Out into the garden!')
      .ok(function () { seen.push(pic()); return is('night') === '0' || 'night at noon'; }, 'out, by day');
    under('clear');
    under('cloud');
    under('fog');
    under('rain');
    under('snow');
    under('storm');
    // snow that lies under a clear sky
    clock(t, { sky: 'clear', snowy: true, add: 60000 });
    back(t);
    there(t, 'baby');
    at(t, 'garden', /^(Pip sits in the sun\.|Pip watches a beetle\.|Pip smells the grass\.|Pip leaves small prints in the snow\.|Pip smells the blossom\.|Pip lies in the warm grass\.|Pip rustles through the leaves\.|Pip breathes little clouds\.)$/, 'a clear day over snow')
      .ok(function () { if (seen.indexOf(pic()) >= 0) return 'snow that lies is not seen'; seen.push(pic()); return true; }, 'snow that lies is seen');
    // at night: dark, and up at its bedtime it yawns or looks at the night, and says nothing of a window
    shape(t, 'awake at night, out in the garden', function (v, now) { well(v, now); v.where = 'garden'; v.rest = 95; }, '22:00');
    clock(t, { sky: 'clear' });
    back(t);
    there(t, 'baby', 'sleepy');
    at(t, 'garden', /^(It is night, and Pip is still up with you\.|Pip yawns\. Bedtime\?|Pip counts the stars\.|The moon is out, and so is Pip\.)$/, 'out at night: a yawn, or a word of the night sky')
      .ok(function () { if (is('night') !== '1') return 'no night'; if (seen.indexOf(pic()) >= 0) return 'the night looks like a day'; seen.push(pic()); return !/window/.test(said()) || said(); }, 'dark out there, and no word of a window');
    clock(t, { sky: 'rain', add: 60000 });
    back(t);
    at(t, 'garden', /^(It is night, and Pip is still up with you\.|Pip yawns\. Bedtime\?|It rains\. Pip catches a drop on its nose\.|Pip listens to the rain\.)$/, 'rain at night')
      .ok(function () { if (seen.indexOf(pic()) >= 0) return 'rain at night looks like another sky'; seen.push(pic()); return true; }, 'a picture of its own');
    // no weather again: the season, and half a year on the other one
    clock(t, { sky: 'none' });
    places(t, function (d) { return d.places[3].sub === season || d.places[3].sub; }, 'no weather: the season again');
    clock(t, { add: 182 * P.DAY });
    places(t, function (d) { return d.places[3].sub === OTHER[season] || 'half a year after ' + season + ': ' + d.places[3].sub; }, 'half a year on: the other season');
    // a sky nobody has
    t.api('POST', '/api/pet/clock', { sky: 'hail' }, function (d, st) { return st === 400 || 'a sky of hail: ' + st; }, 'the test clock knows no hail')
      .api('POST', '/api/pet/clock', { snowy: true }, function (d, st) { return st === 400 || 'snow under no sky: ' + st; }, 'and no snow under no sky');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ the library

  T('The library holds its owner\u2019s books: as many as the Library lists; two more stand on the shelf when it walks in again, one is named in its line; and none of a book that has gone', function (t) {
    var errs = K.noErrors(t), n = -1, empty = '', before = '', lines = [];
    function strokeAndLook(i) {
      // (a stroke, and what it says in a quiet moment moves on by one)
      t.step('a stroke, the ' + (i + 1) + '. time', function (done) { ST.press(P.spot('head')); setTimeout(function () { done(); }, 400); });
      later(t);
      there(t, 'baby');
      at(t, 'library', IN_LIBRARY, 'a line of the library')
        .ok(function () { lines.push(said()); return true; }, 'what it says');
    }
    U.each(SHELF, function (f) { remove(t, f); });
    t.api('GET', '/api/books', null, function (d) { n = d instanceof Array ? d.length : -1; return n >= 0 || 'the Library\u2019s list: ' + JSON.stringify(d).slice(0, 80); }, 'how many books the Library lists');
    given(t, { kind: 'owl', name: 'Pip', out: true });
    places(t, function (d) { return d.places[4].sub === booksSay(Math.min(n, 120)) || d.places[4].sub + ', and the Library lists ' + n; }, 'the list says as many as the Library has (120 at most)');
    t.launch('pet');
    there(t, 'baby', 'calm');
    send(t, 'The library');
    at(t, 'library', 'Pip looks along your shelves.')
      .until(function () { return fits(room()); }, 'the library is drawn', 8000)
      .ok(function () { before = pic(); return /, in the library$/.test(label()) || 'it says ' + label(); }, 'in the library');
    U.each(SHELF, function (f, i) { write(t, f, 'A book for the companion\u2019s shelf, number ' + (i + 1) + '.\n'); });
    // a look reads no folder: the shelves are as they were when it walked in
    later(t);
    there(t, 'baby')
      .ok(function () { return pic() === before || n >= 30 || 'a look read the folder again'; }, 'a look alone leaves the shelves as they were');
    send(t, 'Its room');
    at(t, 'room', 'Back in its room.');
    door(t).ok(function () { return n >= 119 || menu()['The library'] === booksSay(n + 2) || menu()['The library']; }, 'the list counts the two new books');
    t.tap(/^The library/).noOverlay();
    at(t, 'library', 'Pip looks along your shelves.')
      .ok(function () { return n >= 30 || pic() !== before || 'two more books, and the shelves look the same'; }, 'walked in again: two more spines on the shelf');
    // one of the owner's own books by its name: every third quiet line
    strokeAndLook(0);
    strokeAndLook(1);
    strokeAndLook(2);
    t.ok(function () {
      var found = 0;
      U.each(lines, function (l) { if (/^Pip has found \u201c.+\u201d on your shelf\.$/.test(l)) found++; });
      return found === 1 || 'of three lines, ' + found + ' name a book: ' + lines.join(' | ');
    }, 'one of three lines names a book on your shelf');
    // the books go again
    U.each(SHELF, function (f) { remove(t, f); });
    places(t, function (d) { return d.places[4].sub === booksSay(Math.min(n, 120)) || d.places[4].sub; }, 'the books gone: the list counts as before');
    later(t);
    there(t, 'baby')
      .ok(function () { empty = pic(); return n >= 30 || empty === before || 'the two spines still stand there'; }, 'and the shelves are as they were');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ what it does where

  T('It eats in the kitchen and brushes its teeth and bathes in the bathroom, and is back in the garden afterwards; nobody is sent out of the tub; no running in the library; more fun out of doors', function (t) {
    var errs = K.noErrors(t), fun = 0, inside = 0;
    // rested and a little bored, in a place, and thrown a ball
    function ball(where, what, sight) {
      shape(t, 'rested, in ' + (where || 'its room'), function (v, now) { well(v, now); v.rest = 90; v.fun = 20; v.food = 90; if (where) v.where = where; else delete v.where; v.toys = { ball: 1, peekaboo: 1 }; });
      back(t);
      there(t, 'baby');
      watch(t, what, sight);
      t.tap('Play').tap(/^Ball/).noOverlay();
      return watched(t, what);
    }
    function sees(place, mood, line) {
      return function () {
        return (place === null || is('place') === place) && (!mood || is('mood') === mood) && (!line || (line instanceof RegExp ? line.test(said()) : said() === line)) ||
          'in the ' + is('place') + ', ' + is('mood') + ', saying \u201c' + said() + '\u201d';
      };
    }
    // how much fun it has now, as the kernel keeps it
    function funNow(what) { return state(t, function (v) { fun = Math.round(v.fun); return true; }, what); }
    given(t, { kind: 'fox', name: 'Pip', out: true });
    clock(t, { sky: 'clear' });
    shape(t, 'hungry, in the garden', function (v, now) { well(v, now); v.food = 30; v.where = 'garden'; });
    t.launch('pet');
    there(t, 'baby');
    at(t, 'garden', null, 'in the garden');
    // (what it says depends on its taste, and that on the moment its egg came: one pet in eleven
    // loves porridge, and this test fell for each of those until 28 Dec 2026)
    watch(t, 'it eats in the kitchen', function () {
      return is('place') === 'kitchen' && is('mood') === 'eating' && /^Pip eats the porridge|^Now you know: Pip loves porridge!$/.test(said()) && /, in the kitchen$/.test(label()) ||
        'in the ' + is('place') + ', ' + is('mood') + ', saying \u201c' + said() + '\u201d, its picture \u201c' + label() + '\u201d';
    });
    t.tap('Feed').tap(/^Porridge, /).noOverlay();
    watched(t, 'it eats in the kitchen, and its picture says so');
    state(t, function (v) { return v.where === 'garden' || 'kept: ' + v.where; }, 'kept: sent to the garden all the same');
    later(t);
    there(t, 'baby');
    at(t, 'garden', null, 'after its meal: out in the garden again');
    watch(t, 'its teeth are brushed in the bathroom', sees('bath'));
    t.tap('Wash').tap(/^Brush teeth/).noOverlay();
    watched(t, 'its teeth are brushed in the bathroom');
    later(t);
    at(t, 'garden', null, 'and back');
    t.tap('Wash').tap(/^Bath/).noOverlay();
    there(t, 'baby', 'bath');
    at(t, 'bath', 'Into the tub! Now the soap.', 'the tub stands in the bathroom')
      .ok(function () { return !/, in /.test(label()) && /in the tub$/.test(label()) || 'it says ' + label(); }, 'in the tub, its picture says just that');
    t.tap('Its places');
    t.until(function () { return title() === 'Where to, Pip?' && menu()['The bathroom'] === 'Pip is here' || JSON.stringify(menu()); }, 'the list: it is in the bathroom', 6000)
      .tap(/^The library/).noOverlay();
    at(t, 'bath', 'Pip is in the tub.', 'nobody is sent out of the tub');
    state(t, function (v) { return v.where === 'garden' && v.bath > 0 || 'kept: ' + v.where + ', bath ' + v.bath; }, 'kept: still in the tub');
    shape(t, 'dry again', function (v, now) { well(v, now); v.where = 'garden'; });
    back(t);
    there(t, 'baby');
    at(t, 'garden', null, 'dry, and out again');
    // a game that runs
    ball('library', 'no running in the library', sees('library', null, 'Shh. Not in the library, says Pip.'));
    funNow('a ball in the library')
      .ok(function () { return fun === 20 && is('mood') !== 'playing' || 'fun ' + fun + ', ' + is('mood'); }, 'and nothing played');
    watch(t, 'a quiet game is one for the library', sees('library', 'playing', /^Peekaboo! Pip laughs\./));
    t.tap('Play').tap(/^Peekaboo/).noOverlay();
    watched(t, 'a quiet game is one for the library');
    ball('', 'in its room it plays', sees(null, 'playing'));
    funNow('a ball in its room')
      .ok(function () { inside = fun; return inside === 50 || inside === 60 || 'fun ' + inside; }, 'in its room a ball is 30 more fun (and 10 more for a favourite)');
    ball('garden', 'out of doors it runs', sees('garden', 'playing', /^Pip runs after the ball!/));
    funNow('a ball in the garden')
      .ok(function () { return fun === inside + 5 || 'fun ' + fun + ', in its room ' + inside; }, 'and that is 5 more fun than in its room');
    errs.check();
    tidy(t);
  });

  T('Put to bed out of the garden it sleeps in its own room, and is not sent out asleep; an ill one comes in and stays in, but may go to the library', function (t) {
    var errs = K.noErrors(t);
    given(t, { kind: 'cat', name: 'Pip', out: true });
    clock(t, { sky: 'clear' });
    shape(t, 'tired, out in the garden at night', function (v, now) { well(v, now); v.rest = 30; v.where = 'garden'; }, '22:30');
    t.launch('pet');
    there(t, 'baby');
    at(t, 'garden', null, 'out in the garden at night')
      .tap('Sleep');
    there(t, 'baby', 'asleep');
    at(t, 'room', null, 'asleep: in its own room')
      .ok(function () { return !/, in /.test(label()) || 'it says ' + label(); }, 'its picture says nothing of a garden');
    state(t, function (v) { return v.where === undefined && v.bed > 0 || 'kept: ' + v.where + ', bed ' + v.bed; }, 'kept: it came in to sleep');
    door(t).ok(function () { return menu()['Its room'] === 'Pip is here' || JSON.stringify(menu()); }, 'the list: in its room');
    t.tap(/^The garden/).noOverlay();
    at(t, 'room', 'Pip is asleep.', 'a sleeper is not sent out');
    // ill: it comes in from the garden, and stays in
    shape(t, 'ill with a cold, and sent to the garden before', function (v, now) { well(v, now); v.sick = 'cold'; v.sickAt = now; v.well = now + 2 * P.DAY; v.where = 'garden'; }, '12:00');
    back(t);
    there(t, 'baby');
    at(t, 'room', null, 'ill: in, whatever it was sent to');
    send(t, 'The garden');
    at(t, 'room', 'Pip is not well, and stays in.', 'an ill one is not sent out');
    later(t);
    send(t, 'The library');
    at(t, 'library', 'Pip looks along your shelves.', 'the library is its to go to');
    shape(t, 'well again', function (v, now) { well(v, now); v.where = 'garden'; });
    back(t);
    there(t, 'baby');
    at(t, 'garden', null, 'well again: out in the garden');
    errs.check();
    tidy(t);
  });

  // ------------------------------------------------------------------ odd

  T('Odd: a place that is none, two fingers on the door, a list that doesn\u2019t come, one that comes after something else was opened or the page was left; and the list whole at the biggest text', function (t) {
    var errs = K.noErrors(t);
    function odd(where, what) {
      shape(t, what, function (v, now) { well(v, now); v.where = where; });
      back(t);
      there(t, 'baby', 'calm');
      at(t, 'room', null, what + ': it is in its own room')
        .ok(function () { return spots() === 'head,tummy,lamp' && !/, in /.test(label()) || spots() + ' ' + label(); }, 'by its lamp');
    }
    K.save(t, [], ['scrollMode', 'textScale', 'bigTargets', 'font']);
    given(t, { kind: 'hedgehog', name: 'Pip', out: true });
    t.launch('pet');
    there(t, 'baby', 'calm');
    odd('attic', 'kept in an attic');
    odd('GARDEN', 'kept in a GARDEN');
    odd(7, 'kept in a number');
    odd(['garden'], 'kept in a list');
    t.step('a stroke', function (done) { ST.press(P.spot('head')); setTimeout(function () { done(); }, 600); });
    state(t, function (v) { return v.where === undefined || 'still kept: ' + JSON.stringify(v.where); }, 'after the next thing done with it, the odd place is gone');
    // two fingers on the door: one list
    t.step('two taps on the door at once', function (done) {
      var b = ST.find('Its places');
      if (!b) return done('no door in the bar');
      ST.press(b); ST.press(b);
      setTimeout(function () { done(); }, 900);
    }).ok(function () { return sheets() === 1 && title() === 'Where to, Pip?' || sheets() + ' sheets, \u201c' + title() + '\u201d'; }, 'one list, not two');
    shut(t);
    // a list that doesn't come
    K.fake(t, '/api/pet/places', 'The Kindle is busy');
    t.tap('Its places').toast('The Kindle is busy').ok(function () { return !sheet() || 'a list opened all the same'; }, 'no list: said so, and nothing opened');
    K.unfake(t);
    K.fake(t, '/api/pet/places', null, { places: 'none' });
    t.tap('Its places').toast('No answer').ok(function () { return !sheet() || 'a list opened all the same'; }, 'an answer that is no list: said so');
    K.unfake(t);
    // a list that comes late: something else was opened meanwhile
    K.fake(t, '/api/pet/places', null, undefined, 1500);
    t.tap('Its places').tap('Play')
      .until(function () { return title() === 'Play with Pip' || title(); }, 'the games, opened while the list is on its way', 4000)
      .wait(2200)
      .ok(function () { return sheets() === 1 && title() === 'Play with Pip' || sheets() + ' sheets, \u201c' + title() + '\u201d'; }, 'the late list is not put over the games');
    shut(t);
    door(t, 'and the door opens the list again');
    shut(t);
    // …or the page was left
    t.tap('Its places').home().wait(2200)
      .ok(function () { return !sheet() || 'a list of places over Home: \u201c' + title() + '\u201d'; }, 'left while the list was on its way: nothing opens over Home');
    K.unfake(t);
    // the list at the biggest text in Mono, with larger targets: every line whole
    K.set(t, { scrollMode: 'finger', textScale: 1.4, bigTargets: true, font: 'mono' });
    clock(t, { sky: 'storm' });
    t.launch('pet');
    there(t, 'baby');
    door(t, 'the list at the biggest text in Mono')
      .ok(function () {
        var s = sheet(), items = s.querySelectorAll('.menu-item'), a = s.getBoundingClientRect(), i, b, sm;
        if (a.top < -1 || a.bottom > window.innerHeight + 1) return 'the list goes from ' + Math.round(a.top) + ' to ' + Math.round(a.bottom) + ' on a screen of ' + window.innerHeight;
        for (i = 0; i < items.length; i++) {
          b = items[i].getBoundingClientRect();
          sm = items[i].querySelector('small');
          if (b.left < a.left - 0.5 || b.right > a.right + 0.5) return 'a line is wider than the list';
          if (items[i].scrollWidth > items[i].clientWidth + 1) return '\u201c' + ST.norm(items[i].textContent) + '\u201d is cut short';
          if (sm && sm.getBoundingClientRect().right > b.right + 0.5) return 'the word under \u201c' + ST.norm(items[i].querySelector('b').textContent) + '\u201d runs out of its line';
        }
        return menu()['The garden'] === 'Storm, 12\u00B0' || menu()['The garden'];
      }, 'whole on the screen, every line inside it, and the storm in its words');
    t.tap(/^The garden/).noOverlay();
    at(t, 'garden', 'Out into the garden!')
      .until(function () { return fits(room()); }, 'the garden in a low room, in whole pixels', 8000)
      .ok(function () { var w = document.querySelector('#view .pt-line'); return w.scrollWidth <= w.clientWidth + 1 || 'its line is cut'; }, 'its line whole under it');
    K.restore(t);
    errs.check();
    tidy(t);
  });
})();

/* What this Kindle has (kernel/can.go, KOS.can): the simulator plays seven
 * Kindles, and on each every place that needs a light, a warm light or a pen
 * offers it only where it is there: Quick settings, Settings › Display, Night
 * light, a new alarm, Wallet, Find and its commands, the manual, and the page
 * that says what was found.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var S = KOS.settings, U = KOS.util;
  var T = function (name, fn, o) { ST.test('This Kindle', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };
  // the names, then: light, warm light, sensor, pen, buttons, Bluetooth, mobile, color, screen
  var KINDLES = [
    ['basic-8', 'Kindle 8th gen', 0, 0, 0, 0, 0, 0, 0, 0, '600 × 800'],
    ['pw11', 'Kindle Paperwhite 11th gen', 24, 24, 0, 0, 0, 1, 0, 0, '1236 × 1648'],
    ['pw11-warm', 'Kindle Paperwhite Signature 11th gen', 24, 24, 1, 0, 0, 1, 0, 0, '1236 × 1648'],
    ['oasis', 'Kindle Oasis 10th gen', 24, 24, 1, 0, 1, 1, 1, 0, '1264 × 1680'],
    ['scribe', 'Kindle Scribe', 24, 24, 1, 1, 0, 1, 0, 0, '1860 × 2480'],
    ['colorsoft', 'Kindle Colorsoft', 24, 24, 1, 0, 0, 1, 0, 1, '1264 × 1680'],
    ['basic-11', 'Kindle 11th gen', 24, 0, 0, 0, 0, 1, 0, 0, '1072 × 1448']
  ];

  function play(t, id) {
    var can = null;
    return t.kernel('play-kindle', { id: id }, function (r) { can = r.data; return r.state === 'pass' || r.detail; })
      ['do']('the shell asks again', function () { KOS.shell.refreshStatus(); })
      .until(function () { return !!can && JSON.stringify(KOS.shell.status.can) === JSON.stringify(can); }, 'the shell knows it is ' + id);
  }
  function sliders(root) {
    var out = [];
    U.each((root || ST.layer()).querySelectorAll('.slider'), function (x) { out.push(x.getAttribute('aria-label')); });
    return out.join(', ');
  }
  function row(title) {
    var all = ST.layer().querySelectorAll('.row');
    for (var i = 0; i < all.length; i++) if (ST.norm(all[i].querySelector('.r-title').textContent) === title) return ST.norm(all[i].querySelector('.r-end').textContent);
    return null;
  }

  U.each(KINDLES, function (K) {
    var light = K[2], warm = K[3], both = light ? 'Front light' + (warm ? ', Warmth' : '') : '',
      // (the contrast needs no light: every Kindle has its slider, right under the brightness)
      panel = (light ? 'Front light, ' : '') + 'Contrast' + (warm ? ', Warmth' : '');
    T(K[1] + ': it offers what this one has, and nothing else', function (t) {
      play(t, K[0]).home()
        .tap(ST.sa.stat).until(function () { return !!document.querySelector('#overlay .qs-grid'); }, 'Quick settings')
        .ok(function () { var l = sliders(document.querySelector('#overlay .sheet')); return l === panel || l; }, 'its sliders: ' + panel)
        .tap('$#overlay .scrim').noOverlay()
        .launch('settings', { section: 'display' })
        .ok(function () { return sliders() === both || sliders(); }, 'Display: the same')
        ['do']('no wind-down', function () { S.set('nightLight.windDown', false); })
        .launch('settings', { section: 'night' })
        .ok(function () { var l = sliders(), want = light ? (warm ? 'Warmth, ' : '') + 'Light, at most (never brighter than it is)' : ''; return l === want || l; }, 'Night light: its levels')
        .ok(function () { return /warm/i.test(ST.textIn()) === !!warm || ST.textIn(); }, warm ? 'it speaks of warmth' : 'not a word about warmth')
        .ok(function () { return /This Kindle has no light of its own/.test(ST.textIn()) === !light; }, light ? 'it dims the light' : 'it says there is no light')
        .tap('switch Wind-down')
        .ok(function () { return (sliders().indexOf('Light, at most, ') >= 0 || /Light, at most$/.test(sliders())) === !!light || sliders(); }, 'wind-down’s light')
        .tap('switch Wind-down')
        .launch('clock', { tab: 'alarm' }).tap('New alarm')
        .ok(function () { return (ST.textIn().indexOf('Try the sunrise') >= 0) === !!light; }, light ? 'an alarm has its sunrise' : 'an alarm without a sunrise')
        .ok(function () { return (ST.textIn().indexOf(', warm first,') >= 0) === !!warm; }, warm ? 'warm first' : 'no warmth in it')
        .see('Label').back()
        .launch('settings', { section: 'kindle' })
        .until(function () { return row('Kindle') === K[1] || row('Kindle'); }, 'its name')
        .ok(function () {
          var want = { 'Front light': light ? light + ' steps' : 'No', 'Warm light': warm ? warm + ' steps' : 'No', 'Light sensor': K[4] ? 'Yes' : 'No', Pen: K[5] ? 'Yes' : 'No',
            'Page buttons': K[6] ? 'Yes' : 'No', Bluetooth: K[7] ? 'Yes' : 'No', 'Mobile network': K[8] ? 'Yes' : 'No', Speaker: 'No', Screen: K[10] };
          for (var k in want) if (row(k) !== want[k]) return k + ': ' + row(k) + ', not ' + want[k];
          return (ST.textIn().indexOf('and color') >= 0) === !!K[9] || 'color';
        }, 'and what was found');
    });
  });

  // on the simulator's own Kindle, as the last one above leaves it
  T('Find, its commands and the manual keep to what the Kindle has', function (t) {
    function find(term, there, not) {
      t.tap({ text: 'Find', 'in': '#silk' }).until(function () { return KOS.shell.current === '__find'; }, 'Find').type('Search apps, notes, tasks, events…', term)
        .until(function () { return ST.textIn().indexOf(there) >= 0; }, '“' + term + '” finds ' + there);
      if (not) t.ok(function () { return ST.textIn().indexOf(not) < 0; }, 'and not ' + not);
    }
    function manual(warm, light) {
      t.launch('settings', { section: 'manual' }).tap(/^Night light and wind-down/)
        .until(function () { return ST.textIn().indexOf('Wind-down') >= 0 && !!ST.layer().querySelector('.md li'); }, 'the chapter')
        .ok(function () { return /warm/i.test(ST.textIn()) === warm || ST.textIn().slice(0, 300); }, warm ? 'the manual tells about warmth' : 'the manual says nothing of warmth')
        .ok(function () { return (ST.textIn().indexOf('never brighter than it is') >= 0) === light; }, light ? 'and about the light' : 'nor of a light')
        .ok(function () { return !/<!--|--&gt;|-->/.test(ST.textIn()); }, 'no mark is left in it');
    }
    play(t, 'basic-11');
    find('amber', 'No matches'); find('warm light', 'What this Kindle has', 'Night light'); find('brightness', 'Display & refresh');
    manual(false, true);
    play(t, 'oasis');
    find('amber', 'Night light');
    manual(true, true);
    play(t, 'basic-8');
    find('light 8', 'No matches', 'Front light to'); find('brightness', 'No matches');
    manual(false, false);
    play(t, 'basic-11');
    find('light 8', 'Front light to 33%');
    t.home();
  });
})();

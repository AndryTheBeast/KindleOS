/* Welcome: the first-run setup a fresh KindleOS opens with. */
(function () {
  'use strict';
  if (!window.ST) return;
  var T = function (name, fn, o) { ST.test('Welcome', name, fn, o); };
  // the places a search finds are one control (tapping one proves them all)
  ST.alike('welcome', /^(Lisbon|Tokyo|Kathmandu),/, 'a place found');

  T('A fresh KindleOS opens the setup', function (t) {
    t.until(function () { return KOS.shell.current === 'welcome'; }, 'Welcome is open', 15000)
      .see('Welcome to KindleOS')
      .ok(function () { return !document.querySelector('#view .page .bar'); }, 'no title bar on the setup');
  });

  T('Setup: every step, back and forth, is saved at the end', function (t) {
    t.launch('welcome')
      .tap('Get started')
      .see('What should we call you?')
      .tap('Back').see('Welcome to KindleOS')
      .tap('Get started')
      .type('Your name', 'Ada')
      .tap('Continue')
      .see('Pick a look')
      // every look, then back to Paper
      .tap(/^Ink/).until(function () { return /t-ink/.test(document.body.className); }, 'Ink is on')
      .tap(/^Contrast/).until(function () { return /t-contrast/.test(document.body.className); }, 'Contrast is on')
      .tap(/^Paper/).until(function () { return /t-paper/.test(document.body.className); }, 'Paper is on')
      .tap('Continue')
      .see('Where are you?')
      .see('Skip')
      .type('City name', 'Lisbon', { enter: true })
      .see(/Lisbon.*Portugal/)
      .type('City name', 'Lisbon')
      .tap('Search')
      .tap('$.city-found .row')
      .see('✓ Lisbon')
      .see('Continue')
      .tap('Continue')
      .see('Your lock screen')
      .ok(function () { var i = ST.layer().querySelector('input'); return i && i.value === 'Ada’s Kindle' || i.value === "Ada's Kindle"; }, 'the property text is suggested from the name')
      .type('e.g. Sam’s Kindle', 'Ada’s self-test Kindle')
      .tap('Continue')
      .see('All set, Ada!')
      .setting('setupDone', function (v) { return v === true; })
      .setting('owner', function (v) { return v === 'Ada'; })
      .setting('deviceName', function (v) { return /^Ada/.test(v); })
      .setting('lockscreen.propertyText', function (v) { return v === 'Ada’s self-test Kindle'; })
      .setting('location.name', function (v) { return v === 'Lisbon'; })
      .setting('timezone', function (v) { return v === 'Europe/Lisbon'; })
      .setting('theme', function (v) { return v === 'paper'; })
      .tap('Start using KindleOS')
      .until(function () { return KOS.shell.current !== 'welcome' && !!document.querySelector('#view .home, #view .page'); }, 'Home opens');
  });

  T('Setup without a city or name still finishes', function (t) {
    t.launch('welcome')
      .tap('Get started')
      .type('Your name', '')
      .tap('Continue')
      .tap('Continue')
      // a search with no match
      .type('City name', 'Nowhere at all', { enter: true })
      .see('No places found')
      .see('Skip')
      .tap('Skip')
      .tap('Continue')
      .see('All set!')
      .setting('setupDone', function (v) { return v === true; })
      // put the name back for the rest of the run
      .api('POST', '/api/settings', { owner: 'Ada', deviceName: 'Ada’s Kindle' })
      .tap('Start using KindleOS');
  });
})();

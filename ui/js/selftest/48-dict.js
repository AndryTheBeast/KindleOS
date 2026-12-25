/* Dictionary (ui/js/apps/dict.js, kernel/dict.go, dict_online.go; the
 * stand-in's four dictionaries, their list and its Wiktionary in
 * kernel/dict_fixture.go): the start page without a dictionary; the languages
 * there are, their search, one whose letters the fonts can't draw left out;
 * what is said before a download (words, size, date, licence); two downloads
 * at once and one stopped; one that fails; an update; which answers first;
 * removal; looking up: suggestions while typing, Enter, a word's page (its
 * forms, meanings, examples), "ran" is "run", another dictionary's answer,
 * Saved and Recent; Wiktionary when no dictionary has the word, what it is
 * without a connection, a word nobody has; "define …" and Find; the Kids
 * profile. Not checked: the real Wiktionary and the real packs. */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, MF = ST.mf;
  var T = function (name, fn, o) { ST.test('Dictionary', name, function (t) { ST.sa.adult(t); fresh(t); return fn(t); }, o); };
  var FIELD = 'Look up a word';
  var LONG = 'English to Italian, the large edition with every word there is';

  // words, languages and dictionaries are data: one control each
  ST.alike('dict', /^(English|Greek|Italian)( Explained in .*)?$/, 'a language or its dictionary');
  ST.alike('dict', /^(Greek to English|English to Italian, the large.*)$/, 'a dictionary');
  ST.alike('dict', /^(run|ran|light|lighthouse|paper|perché|carta|serendipity|casa|house|zyxgone|lantern|qqqq|word\w*)$/i, 'a word');
  ST.alike('dict', /^Look up “.*”$/, 'look up what was typed');

  function net(t, o) { return t.kernel('dict-net', o || {}, function (r) { return r.state === 'pass' || r.detail; }); }
  function pack(t, id, on) { return t.kernel('dict-pack', { id: id, on: on }, function (r) { return r.state === 'pass' || r.detail; }); }
  function fresh(t) {
    net(t, {});
    U.each(['en', 'it', 'el', 'big'], function (id) { pack(t, id, false); });
    MF.kvPut(t, 'dict', 'saved', []);
    MF.kvPut(t, 'dict', 'recent', []);
    return t['do']('no order', function () { KOS.settings.set('dict.order', []); });
  }
  function L() { return ST.layer(); }
  function rows(sel) {
    var out = [], r = L().querySelectorAll((sel || '') + ' .row');
    for (var i = 0; i < r.length; i++) out.push(ST.norm(r[i].querySelector('.r-title').textContent));
    return out.join('|');
  }
  function cardOf(title) {
    var c = L().querySelectorAll('.dc-card');
    for (var i = 0; i < c.length; i++) if (ST.norm(c[i].querySelector('h2').textContent) === title) return c[i];
    return null;
  }
  function cardText(title) { var c = cardOf(title); return c ? ST.norm(c.textContent) : 'no card “' + title + '”'; }
  function button(t, title, label) {
    return t.until(function () { return !!btn(title, label); }, title + ': ' + label, 15000)['do'](label + ' (' + title + ')', function () { btn(title, label).click(); });
  }
  function btn(title, label) {
    var c = cardOf(title), b = c ? c.querySelectorAll('.btn') : [];
    for (var i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === label && !b[i].disabled) return b[i];
    return null;
  }
  function entryText(n) { var e = L().querySelectorAll('.dc-e'); return e[n || 0] ? ST.norm(e[n || 0].textContent) : 'no entry'; }
  function enter(t) {
    return t['do']('Enter', function () {
      var e = document.createEvent('HTMLEvents');
      e.initEvent('keyup', true, true);
      e.keyCode = 13;
      L().querySelector('.search input').dispatchEvent(e);
    });
  }
  function lookUp(t, w) { t.launch('dict').type(FIELD, w); return enter(t); }
  function title(re) { return function () { return re.test(MF.title()) || MF.title(); }; }
  function languages(t) {
    return t.launch('dict').see('Get a dictionary').tap(/Get a dictionary/)
      .see('No dictionary yet')
      .api('GET', '/api/dict', null, function (d) { return d.freeMB > 0 === /free on this Kindle/.test(ST.textIn()) || 'free: ' + d.freeMB; }) // the simulator doesn't know its room
      .tap('Choose a language')
      .until(function () { return rows() === 'English|Greek|Italian' || rows(); }, 'the three languages, in order', 15000);
  }

  T('Without a dictionary: how to get one; the languages, a search, letters that can’t be drawn', function (t) {
    var draws = KOS.dict.draws;
    t.launch('dict')
      .see('Save a word to find it again here').see('Words you look up show here');
    languages(t)
      .ok(title(/3 languages/), 'how many')
      .see('Explained in English and Italian').see('Explained in Italian')
      .type('Find a language', 'ελλ')
      .until(function () { return rows() === 'Greek' || rows(); }, 'found by its own name')
      .type('Find a language', 'klingon')
      .see('No such language')
      .type('Find a language', '')
      .until(function () { return rows() === 'English|Greek|Italian' || rows(); }, 'all again')
      .ok(function () { return draws('en') && draws('it') && draws('xx'); }, 'Latin letters are always drawn')
      ['do']('a Kindle without Greek letters', function () { KOS.dict.draws = function (l) { return l !== 'el'; }; })
      .back().tap('Choose a language')
      .until(function () { return rows() === 'English|Italian' || rows(); }, 'Greek isn’t offered')
      .see('1 dictionary is left out: this Kindle’s fonts can’t draw its letters.')
      ['do']('as before', function () { KOS.dict.draws = draws; });
  });

  T('Downloading: what is said before, two at once, on the Kindle after', function (t) {
    languages(t).tap(/^English/)
      .ok(title(/^English2 dictionaries|^English 2 dictionaries/), 'the language')
      .ok(function () { return /^Explained in English19 words · \d+ KB · December 2026the self-test’s stand-in · CC BY-SA 4\.0Download$/.test(cardText('Explained in English')) || cardText('Explained in English'); }, 'its words, size, date and licence')
      .ok(function () { return cardText('Explained in Italian').indexOf('3,002 words') > 0 || cardText('Explained in Italian'); }, 'thousands are written with a comma');
    button(t, 'Explained in English', 'Download');
    button(t, 'Explained in Italian', 'Download');
    t.until(function () { return /On this Kindle/.test(cardText('Explained in English')) && /On this Kindle/.test(cardText('Explained in Italian')) || cardText('Explained in English') + ' / ' + cardText('Explained in Italian'); }, 'both are on the Kindle', 20000)
      .back()
      .until(function () { return L().querySelector('.row .r-ic').innerHTML.indexOf('M5 12') >= 0 || !!L().querySelector('.row'); }, 'the languages')
      .back()
      .until(function () { return rows() === 'English|' + LONG || rows(); }, 'both are listed')
      .ok(title(/2 on this Kindle/), 'and counted')
      .see('The one at the top answers first.')
      .api('GET', '/api/dict', null, function (d) { return d.packs.length === 2 && d.jobs.length === 0 || JSON.stringify(d); })
      .api('GET', '/api/dict/catalog', null, function (d) { return d.packs.length === 4 && d.packs[0].installed && !d.packs[1].installed || JSON.stringify(d.packs); });
  });

  T('A download shows how far it is, and stops', function (t) {
    net(t, { slow: true });
    languages(t).tap(/^Italian/);
    button(t, 'Explained in Italian', 'Download');
    t.until(function () { return /KB of \d+ KB/.test(cardText('Explained in Italian')) || cardText('Explained in Italian'); }, 'how much of it is here', 15000)
      .until(function () { var f = L().querySelector('.dc-card .meter i'); return f && f.offsetWidth > 2; }, 'the bar moves', 15000)
      .back().back()
      .see('Downloading')
      .ok(function () { return !!cardOf('Italian') || 'no card'; }, 'Dictionaries shows it too');
    button(t, 'Italian', 'Stop')
      .toast('Download stopped')
      .until(function () { return !cardOf('Italian'); }, 'it is gone', 15000)
      .see('No dictionary yet')
      .api('GET', '/api/dict', null, function (d) { return !d.packs.length && !d.jobs.length || JSON.stringify(d); });
    net(t, {});
  });

  T('A download that fails says so; Try again, or Close', function (t) {
    languages(t).tap(/^Greek/);
    net(t, { down: true });
    button(t, 'Explained in English', 'Download');
    t.until(function () { return /connection was lost|answered 503|Try again/.test(cardText('Explained in English')) || cardText('Explained in English'); }, 'what went wrong', 45000);
    button(t, 'Explained in English', 'Close')
      .until(function () { return !!btn('Explained in English', 'Download'); }, 'as before');
    button(t, 'Explained in English', 'Download');
    t.until(function () { return !!btn('Explained in English', 'Try again'); }, 'failed again', 45000);
    net(t, {});
    button(t, 'Explained in English', 'Try again')
      .until(function () { return /On this Kindle/.test(cardText('Explained in English')) || cardText('Explained in English'); }, 'now it comes', 20000);
  }, { timeout: 180000 });

  T('Dictionaries: which answers first, an update, removal', function (t) {
    pack(t, 'en', true); pack(t, 'it', true); pack(t, 'big', true);
    net(t, { newer: true });
    t.launch('dict').ok(title(/Dictionary/), 'the start page')
      .tap('More').tap('Dictionaries')
      .until(function () { return rows() === 'English|' + LONG + '|Italian' || rows(); }, 'by name at first')
      .until(function () { return /Update available/.test(ST.textIn()); }, 'newer ones are out', 15000)
      .tap(/^Italian/)
      .see(/6 words · \d+ (KB|MB) · December 2026 · 2 forms\. From the self-test’s stand-in, CC BY-SA 4\.0\./)
      .tap('Let it answer first')
      .until(function () { return rows() === 'Italian|English|' + LONG || rows(); }, 'Italian first')
      .setting('dict.order', function (v) { return v && v[0] === 'dict.it.it.selftest' && v.length === 3 || JSON.stringify(v); })
      .tap(/^Italian/).tap('Move it down')
      .until(function () { return rows() === 'English|Italian|' + LONG || rows(); }, 'and one down')
      .tap(/^Italian/).tap('Update it')
      .until(function () { var r = L().querySelectorAll('.row .r-sub'); return r.length === 3 && !cardOf('Italian') && !/Update/.test(r[1].textContent) || (r[1] && r[1].textContent); }, 'updated, in its place', 20000)
      .tap(/^English to Italian/).tap('Remove it')
      .see('Remove this dictionary?').see(/frees \d+ KB/)
      .tap('Cancel')
      .tap(/^English to Italian/).tap('Remove it').tap('Remove')
      .toast('Dictionary removed')
      .until(function () { return rows() === 'English|Italian' || rows(); }, 'two are left')
      .tap('Get more dictionaries')
      .until(title(/Get dictionaries/), 'more');
    net(t, {});
  });

  T('Looking up: suggestions, a word’s page, a form, Saved and Recent', function (t) {
    pack(t, 'en', true); pack(t, 'it', true);
    t.launch('dict')
      .until(title(/2 dictionaries/), 'two are there')
      .type(FIELD, 'lig')
      .until(function () { return rows() === 'Look up “lig”|light|lighthouse' || rows(); }, 'words that begin so')
      .type(FIELD, 'light')
      .until(function () { return rows() === 'Look up “light”|light|lighthouse' || rows(); }, 'and as it goes on')
      .tap(/^lighthouse/)
      .until(title(/^lighthouse ?English$/), 'its page')
      .ok(function () { return entryText() === 'lighthouseNoun /ˈlaɪt.haʊs/Plural lighthouses1a tower by the sea with a strong light that shows ships the way' || entryText(); }, 'what it says')
      .tap('Save this word')
      .kv('dict', 'saved', function (v) { return v && v.length === 1 && v[0].w === 'lighthouse' && v[0].lang === 'en' || JSON.stringify(v); })
      .back()
      .type(FIELD, 'Ran');
    enter(t)
      .until(title(/^run ?English$/), '“Ran” is “run”')
      .ok(function () { return entryText() === 'runVerb /ɹʌn/“Ran” is its past1to move fast on foot, faster than when walking“She ran to the station.”2to work, said of a machine“The clock has run for years.”3to manage“He runs a small library.”' || entryText(); }, 'and why')
      .ok(function () { return L().querySelectorAll('.dc-e').length === 2; }, 'the verb and the noun')
      .back()
      .type(FIELD, '')
      .until(function () { return rows() === 'lighthouse|run|lighthouse' || rows(); }, 'one saved, two recent')
      .tap(/^lighthouse/)
      .tap('Remove from Saved')
      .kv('dict', 'saved', function (v) { return v && !v.length || JSON.stringify(v); })
      .back()
      .see('Save a word to find it again here')
      .tap('More').tap('Clear recent words').toast('Recent words cleared')
      .see('Words you look up show here');
    lookUp(t, 'perche')
      .until(title(/^perché ?Italian$/), 'found without its accent')
      .ok(function () { return KOS.dict.formText('x', 'form') === '“x” is a form of this word' && KOS.dict.formText('x', 'alternative') === '“x” is another way to write it'; }, 'forms in plain words');
  });

  T('Typed and tapped: “Look up …” without Enter; words of two languages say which; a word held on a word’s page', function (t) {
    pack(t, 'en', true); pack(t, 'it', true);
    t.launch('dict').type(FIELD, 'ca')
      .until(function () { return rows().indexOf('Look up “ca”|') === 0 || rows(); }, 'words that begin so')
      .type(FIELD, 'light').tap(/^Look up “light”/)
      .until(title(/^light ?English$/), 'its page');
    ST.words.hold(t, function () { return L().querySelector('.dc-e'); }, 'light');
    ST.words.shows(t, 'light').tap('Add note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) { return /light, Dictionary$/.test(v[0].body) || v[0].body; })
      ['do']('take the note away', function () { KOS.kv('notes').put('items', (KOS.kv('notes').peek('items', []) || []).slice(1)); });
    // a word both languages have a neighbour of: each says its language
    t.step('a list of two languages', function (done) {
      var get = KOS.get;
      KOS.get = function (path, cb, o) {
        if (!/^\/api\/dict\/(words|suggest|prefix)/.test(path)) return get.call(KOS, path, cb, o);
        KOS.get = get;
        setTimeout(function () { cb(null, { words: [{ w: 'casa', from: 'it' }, { w: 'case', from: 'en' }] }, 200); }, 20);
      };
      done();
    }).back().type(FIELD, 'cas')
      .until(function () { var e = K0(); return e === 'Italian|English' || e; }, 'each says its language');
    function K0() { var out = [], r = L().querySelectorAll('.row'); for (var i = 0; i < r.length; i++) { var e = r[i].querySelector('.r-end'); if (e && ST.norm(e.textContent)) out.push(ST.norm(e.textContent)); } return out.join('|'); }
  });

  T('The list of dictionaries doesn’t come: it says so, and Try again asks once more', function (t) {
    // (the kernel itself keeps the last list, and gives that without Wi-Fi)
    var get = KOS.get;
    function answers(what, say, status, body) {
      t['do'](what, function () {
        KOS.get = function (path, cb, o) {
          if (path.indexOf('/api/dict/catalog') !== 0) return get.call(KOS, path, cb, o);
          setTimeout(function () { cb(say ? { message: say } : null, body, status); }, 60);
        };
      });
    }
    // as the kernel answers it: with the words in the answer too (that was taken for a list, 2026-12-24)
    var none = 'The dictionaries aren’t published yet.', off = 'Couldn’t get the list of dictionaries. Is the Kindle online?';
    answers('none published', none, 404, { error: none });
    t.launch('dict').tap(/Get a dictionary/).tap('Choose a language')
      .see('None to download yet', 15000).see(none).back().back();
    answers('an empty list', '', 200, { packs: null });
    t.tap(/Get a dictionary/).tap('Choose a language')
      .see('None to download yet', 15000).see('The list of dictionaries is empty.').back().back();
    answers('no list', off, 502, { error: off });
    t.launch('dict').tap(/Get a dictionary/).tap('Choose a language')
      .see('Couldn’t get the list', 15000)
      ['do']('and now there is one', function () { KOS.get = get; });
    t.tap('Try again').until(function () { return rows() === 'English|Greek|Italian' || rows(); }, 'and now it comes', 15000);
  });

  T('Two dictionaries answer, in their order; Wiktionary too', function (t) {
    pack(t, 'en', true); pack(t, 'big', true);
    lookUp(t, 'paper')
      .until(title(/^paper ?2 dictionaries$/), 'two of them')
      .ok(function () { var s = L().querySelectorAll('.section-title'); return s.length === 2 && ST.norm(s[0].textContent) === 'English' && ST.norm(s[1].textContent) === LONG; }, 'each by its name')
      .ok(function () { return entryText().indexOf('Informal. a newspaper') > 0 || entryText(); }, 'a label before the meaning')
      .tap('Look up in Wikipedia')
      .until(title(/^Wikipedia/), 'the same word in Wikipedia')
      .back()
      .until(title(/^paper/), 'and back');
    lookUp(t, 'run')
      .tap('See it in Wiktionary too')
      .until(title(/^run ?Wiktionary$/), 'a page of its own')
      .see('Act or instance of running.').see('From Wiktionary, under CC BY-SA 4.0.')
      .back()
      .until(title(/^run ?English$/), 'back to the dictionary’s');
  });

  T('Wiktionary answers for a word no dictionary has; offline and unknown words are said', function (t) {
    lookUp(t, 'Serendipity')
      .until(title(/^serendipity ?Wiktionary$/), 'its page', 15000)
      .ok(function () { return entryText() === 'serendipityNoun1Uncountable. A combination of events which have come together by chance to make a surprisingly good outcome.“The most random serendipity brought the two of us together.”2An unsought, unintended discovery.' || entryText(); }, 'in plain text')
      .see('From Wiktionary, under CC BY-SA 4.0.');
    pack(t, 'it', true);
    lookUp(t, 'qqqq').see('No such word', 15000);
    net(t, { down: true });
    lookUp(t, 'serendipity')
      .until(title(/^serendipity ?Wiktionary$/), 'a word asked once is kept', 15000)
      .see('None of your dictionaries has this word.');
    lookUp(t, 'lantern')
      .see('Not in your dictionaries', 15000)
      .notSee('Get a dictionary')
      .tap('Try again')
      .see('Not in your dictionaries');
    pack(t, 'it', false);
    lookUp(t, 'lantern')
      .see('With a dictionary on the Kindle, words open without Wi-Fi.')
      .tap('Get a dictionary')
      .see('No dictionary yet');
    net(t, {});
  });

  T('A saved word no dictionary has any more leaves the list from its page', function (t) {
    pack(t, 'en', true);
    MF.kvPut(t, 'dict', 'saved', [{ w: 'zyxgone', lang: 'en', m: 'a word that was', at: 2 }, { w: 'lantern', lang: 'en', m: 'a lamp', at: 1 }]);
    net(t, { offline: false });
    t.launch('dict').tap('zyxgone').see('No such word')
      .tap('Remove from Saved').toast('Removed from Saved')
      .until(function () { return /^Dictionary/.test(MF.title()); }, 'its page closes')
      .notSee('zyxgone').see('lantern')
      .kv('dict', 'saved', function (v) { return v.length === 1 && v[0].w === 'lantern'; });
  });

  T('“define …” and Find; opened for a word, Back leaves', function (t) {
    pack(t, 'en', true);
    t.home()
      .ok(function () { var c = KOS.commands.match('define Paper')[0]; return !!c && c.title === 'Look up “Paper” in the Dictionary' || (c ? c.title : 'no command'); }, 'Find knows “define”')
      ['do']('run it', function () { KOS.commands.match('define Paper')[0].run(function () {}); })
      .until(title(/^paper ?English$/), 'the word at once')
      .back()
      .until(function () { return !/paper/.test(MF.title()); }, 'Back leaves the Dictionary');
    var hits = [];
    t['do']('ask Find', function () { U.each(KOS.find.list, function (f) { f('pap', function (x) { hits.push(x); }); }); })
      .ok(function () { for (var i = 0; i < hits.length; i++) if (hits[i].app === 'dict' && hits[i].title === 'paper') return true; return 'found: ' + JSON.stringify(hits).slice(0, 200); }, 'a word looked up is found again')
      ['do']('opened with a search', function () { KOS.shell.launch('dict', { q: 'hou' }); })
      .until(function () { return rows() === 'Look up “hou”|house' || rows(); }, 'a search')
      ['do']('opened at Dictionaries', function () { KOS.shell.launch('dict', { get: true }); })
      .until(title(/^Dictionaries/), 'Dictionaries')
      .api('GET', '/api/dict/lookup?q=', null, function (d, s) { return s === 400; })
      .api('POST', '/api/dict/install', { id: 'nope' }, function (d, s) { return s === 409; })
      .api('POST', '/api/dict/stop', { id: 'nope' }, function (d, s) { return s === 409; })
      .api('POST', '/api/dict/remove', { id: '../x' }, function (d, s) { return s === 400; });
  });
})();

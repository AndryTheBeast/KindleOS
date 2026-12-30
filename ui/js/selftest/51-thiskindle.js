/* Settings › AI assistants › This Kindle (ui/js/apps/settings.js "aikindle";
 * kernel/tinyai.go, tinystore.go): what the Kindle's own small AI does, a
 * sentence to try it with, the models on the Kindle with their size and
 * Remove, and the list to download one from: a download that arrives, one
 * that is stopped, one that arrives damaged, one that is gone, no list at
 * all, and a server that doesn't answer.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util, A = ST.sa, ui = KOS.ui;
  var T = function (name, fn, o) { ST.test('This Kindle', name, function (t) { A.adult(t); return fn(t); }, o); };
  function K() { return ST.kit; }
  function row(title) { return K().row(title); }
  function sub(title) { return K().sub(row(title)); }
  function tapRow(t, title) { return K().pick(t, 'the row “' + title + '”', function () { return row(title); }); }
  function btn(label, root) {
    var b = K().all('button', root);
    for (var i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === label) return b[i];
    return null;
  }
  function tapBtn(t, label) { return K().pick(t, 'the button “' + label + '”', function () { return btn(label); }); }
  function overlayBtn(t, label) { return K().pick(t, '“' + label + '”', function () { return btn(label, document.getElementById('overlay')); }); }
  function models(t, how) { return t.kernel('tiny-ai', { how: how }, function (r) { return r.state === 'pass' || r.detail; }); }
  function net(t, how) { return t.kernel('tiny-net', { how: how }, function (r) { return r.state === 'pass' || r.detail; }); }
  function open(t) {
    return t.launch('settings', { section: 'aikindle', only: true })
      .until(function () { return !!row('Understands a request') && /kinds of request/.test(sub('Understands a request')); }, 'the page is drawn');
  }
  function status(t, check) { return t.api('GET', '/api/tiny', null, function (d) { return check(d) || JSON.stringify(d).slice(0, 300); }); }
  function getPage(t) {
    return tapBtn(t, 'Get a model').until(function () { return !!row('Meanings, small') && !!row('Talker, small'); }, 'the list of models');
  }
  function card() { return K().one('.card'); }

  T('From AI assistants and from Find; without a model it says what each part needs; a sentence is tried and nothing is done', function (t) {
    K().save(t, ['todo/items'], []);
    models(t, 'none');
    t.api('PUT', '/api/kv/todo/items', []);
    t.launch('settings', { section: 'ai', only: true })
      .until(function () { return !!row('This Kindle') && sub('This Kindle') === 'Understands a request, offline' || sub('This Kindle') || 'no row “This Kindle”'; }, 'AI assistants names This Kindle and what it does');
    tapRow(t, 'This Kindle')
      .until(function () { return !!row('Understands a request'); }, 'its page opens')
      .ok(function () { return /^In Find: a sentence becomes something to tap · 22 kinds of request · a part of KindleOS, nothing to add$/.test(sub('Understands a request')); }, 'understanding is built in')
      .ok(function () { return sub('Finds by meaning') === 'Needs a model of meanings: “my teeth” then finds the note about the dentist'; }, 'finding by meaning needs a model')
      .ok(function () { return /^Needs a speaking model, and its size and \d+ MB more of memory free while it writes$/.test(sub('Writes short answers')); }, 'speaking needs a model, and memory')
      .see('None yet. Understanding a request needs none: it is a part of KindleOS itself.')
      .see('All of this runs on this Kindle’s own processor, with the computer and Wi-Fi off, and nothing it reads leaves the Kindle.')
      .ok(function () { return !row('Ask it a test question'); }, 'no test question without a speaking model');
    // a sentence
    t.see('What it makes of a sentence')
      .type('Write a request', 'remind me to call the dentist tomorrow at 9');
    K().pick(t, 'Try it', function () { return K().one('button[aria-label="Try it"]'); })
      .until(function () { return !!row(/^Add the task “Call the dentist/); }, 'it shows what Find would offer')
      .ok(function () { return /^To-Do · due tomorrow · \d+% sure$/.test(K().sub(row(/^Add the task/))); }, 'with how sure it is')
      .api('GET', '/api/kv/todo/items', null, function (v) { return (v || []).length === 0 || 'a task was added from the try'; });
    // by the keyboard's Enter; not sure; talk; a search
    t.type('Write a request', 'purple monkey dishwasher', { enter: true })
      .until(function () { return !!row('Not sure'); }, 'a sentence it is not sure of')
      .ok(function () { return /^Only \d+% sure, and below 60% it offers nothing\. Find then only searches\.$/.test(sub('Not sure')); }, 'says how sure, and what follows');
    t.type('Write a request', 'tell me something funny', { enter: true })
      .until(function () { return !!row('Talk, with nothing to do in it'); }, 'talk');
    t.type('Write a request', 'find the note where I wrote about the paint', { enter: true })
      .until(function () { return !!row('A search for “the paint”'); }, 'a search');
    t.type('Write a request', 'set a timer for 12 minutes', { enter: true })
      .until(function () { return !!row('Start a 12-minute timer'); }, 'a timer')
      .kv('clock', 'timer', function (v) { return !v || v.state !== 'run' || 'the timer was started from the try'; });
    // Find knows the page
    t['do']('open Find', function () { KOS.shell.openFind(); })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'own ai')
      .until(function () { return !!row('This Kindle’s own AI'); }, 'Find offers the page');
    tapRow(t, 'This Kindle’s own AI')
      .until(function () { return !!row('Understands a request'); }, 'and opens it');
    K().restore(t);
  });

  T('Get a model: the list with what each is for, a download that arrives and is used at once; then Remove', function (t) {
    models(t, 'none');
    net(t, '');
    open(t);
    getPage(t)
      .ok(function () { return /^Finds notes, tasks and events by what they mean · English and Portuguese · [\d.]+ [KM]B$/.test(sub('Meanings, small')); }, 'what it is for, its languages and its size')
      .ok(function () { return K().titles().join('|') === 'Meanings, small|Talker, small|Meanings, damaged on the way|Talker, gone from the server'; }, 'only what can be a model of this Kindle is listed');
    tapRow(t, 'Meanings, small')
      .until(function () { return ui.hasOverlay() && /[KM]B to download, and 40 MB of memory must be free while it works/.test(ST.textIn(document.getElementById('overlay'))); }, 'the sheet says its size and the memory it needs')
      .ok(function () { return /From Made up for the self-test · MIT/.test(ST.norm(ST.textIn(document.getElementById('overlay')))); }, 'and where it is from');
    K().pick(t, 'Download', function () { var b = K().all('button', document.getElementById('overlay')); for (var i = 0; i < b.length; i++) if (/^Download /.test(ST.norm(b[i].textContent))) return b[i]; return null; });
    t.toast('The download has begun')
      .until(function () { return !!row('made-up-words') && /^Finds by meaning · [\d.]+ [KM]B$/.test(sub('made-up-words')); }, 'back on its page, the model is listed', 20000)
      .ok(function () { return /^In Find, under “By meaning” · made-up-words, [\d.]+ [KM]B$/.test(sub('Finds by meaning')); }, 'and finding by meaning says it is there')
      .ok(function () { return !card(); }, 'the download’s card is gone');
    status(t, function (d) { return d.words.length === 1 && d.words[0].file === 'made-up-words.kte' && d.jobs.length === 0; });
    // the list knows it
    getPage(t)
      .ok(function () { return / · on this Kindle$/.test(sub('Meanings, small')) && !!row('Meanings, small').querySelector('.r-ic svg'); }, 'the list marks it');
    tapRow(t, 'Meanings, small')
      .until(function () { return ui.hasOverlay() && /It is on this Kindle already\./.test(ST.textIn(document.getElementById('overlay'))); }, 'and offers no second download')
      ['do'](function () { ui.closeTopOverlay(); })
      .back()
      .until(function () { return !!row('made-up-words'); }, 'back');
    // remove it: asked first
    tapRow(t, 'made-up-words')
      .until(function () { return ui.hasOverlay() && /Finds by meaning\. It takes [\d.]+ [KM]B of storage, and 40 MB of memory must be free while it works/.test(ST.textIn(document.getElementById('overlay'))); }, 'its sheet');
    overlayBtn(t, 'Remove it')
      .until(function () { return /“made-up-words” leaves the Kindle and frees [\d.]+ [KM]B\. You can get it again\./.test(ST.textIn(document.getElementById('overlay'))); }, 'it asks first');
    overlayBtn(t, 'Cancel');
    status(t, function (d) { return d.words.length === 1; });
    tapRow(t, 'made-up-words').until(function () { return ui.hasOverlay(); }, 'its sheet again');
    overlayBtn(t, 'Remove it').until(function () { return !!btn('Remove', document.getElementById('overlay')); }, 'the question');
    overlayBtn(t, 'Remove');
    t.toast('Model removed')
      .until(function () { return !row('made-up-words') && /^Needs a model of meanings/.test(sub('Finds by meaning')); }, 'it is gone from the page')
      .see('None yet.');
    status(t, function (d) { return d.words.length === 0; });
  }, { timeout: 120000 });

  T('A download is shown as it comes and can be stopped; a damaged one and one that is gone say so, and nothing of them stays', function (t) {
    models(t, 'none');
    net(t, 'slow');
    open(t);
    getPage(t);
    tapRow(t, 'Talker, small').until(function () { return ui.hasOverlay(); }, 'its sheet')
      // a speaking model needs its own size and the spare free: reckoned here, whatever the list says (120)
      .ok(function () { var m = /and (\d+) MB of memory must be free while it works/.exec(ST.textIn(document.getElementById('overlay'))); return !!m && +m[1] > 2 && +m[1] < 120 || ST.textIn(document.getElementById('overlay')); }, 'the memory it needs is its size and the spare');
    K().pick(t, 'Download', function () { var b = K().all('button', document.getElementById('overlay')); for (var i = 0; i < b.length; i++) if (/^Download /.test(ST.norm(b[i].textContent))) return b[i]; return null; });
    t.until(function () { return !!card() && !!btn('Stop') && /^Talker, small/.test(ST.textIn(card())); }, 'a card shows it coming', 15000)
      .until(function () { var f = card() && card().querySelector('.meter > i'); return f && parseInt(f.style.width, 10) > 0 && parseInt(f.style.width, 10) < 100 && /^[\d.]+ [KM]B of [\d.]+ [KM]B$/.test(K().text('.card .small')); }, 'its line and bar move', 15000);
    // a second one beside it is refused in words
    t.api('POST', '/api/tiny/get', { id: 'made-up-words' }, function (d, status, err) { return status === 400 && /One model is coming already/.test(err.message); });
    tapBtn(t, 'Stop');
    t.toast('Download stopped')
      .until(function () { return !card(); }, 'the card is gone');
    status(t, function (d) { return d.jobs.length === 0 && d.talk.length === 0 && d.partial.length === 0; });
    // damaged on the way
    net(t, '');
    t.api('POST', '/api/tiny/get', { id: 'damaged' }, function (d) { return d && d.id === 'damaged' || JSON.stringify(d); })
      .until(function () { return !!card() && /The download was damaged on the way\. Try again\./.test(ST.textIn(card())) && !!btn('Try again') && !!btn('Close'); }, 'the card says it arrived damaged', 15000);
    tapBtn(t, 'Try again')
      .wait(600)
      .until(function () { return !!card() && /damaged on the way/.test(ST.textIn(card())); }, 'a second try fails the same way', 15000);
    tapBtn(t, 'Close').until(function () { return !card(); }, 'Close puts it away');
    // gone from the server
    t.api('POST', '/api/tiny/get', { id: 'gone' }, function (d) { return d && d.id === 'gone' || JSON.stringify(d); })
      .until(function () { return !!card() && !!btn('Close') && ST.textIn(card()).length > 30; }, 'the card says why it failed', 15000);
    tapBtn(t, 'Close').until(function () { return !card(); }, 'Close');
    status(t, function (d) { return d.jobs.length === 0 && d.talk.length === 0 && d.words.length === 0 && d.partial.length === 0; });
    // what the kernel refuses by itself
    t.api('POST', '/api/tiny/get', { id: 'no-such-model' }, function (d, status, err) { return status === 400 && /no such model/.test(err.message); })
      .api('POST', '/api/tiny/get', { id: '../../bin/kosd' }, function (d, status) { return status === 400; })
      .api('GET', '/api/tiny/get', null, function (d) { return d && d.jobs && d.jobs.length === 0; });
  }, { timeout: 180000 });

  T('No list was published, and a server that doesn’t answer: the page says which, and Try again works', function (t) {
    models(t, 'none'); // (and the list that was kept goes with them)
    net(t, 'none');
    open(t);
    tapBtn(t, 'Get a model')
      .see('None to download yet')
      .see('There is no list of models to download from yet. Understanding a request works without one.')
      .back();
    net(t, 'down');
    tapBtn(t, 'Get a model')
      .see('Couldn’t get the list', 20000)
      .until(function () { return !!btn('Try again'); }, 'with Try again');
    net(t, '');
    tapBtn(t, 'Try again')
      .until(function () { return !!row('Meanings, small'); }, 'the list is there', 15000);
    // once it was read, it is shown without the server too
    net(t, 'down');
    t.back();
    tapBtn(t, 'Get a model')
      .until(function () { return !!row('Meanings, small'); }, 'the list that was kept', 20000);
    net(t, '');
    t.api('GET', '/api/tiny/offers', null, function (d) { return d.models.length === 4 && d.models[0].file === 'made-up-words.kte' && !d.models[0].installed; });
  }, { timeout: 120000 });

  T('With models: the one that speaks answers a test question; half a fetch and a file that is no model can be removed', function (t) {
    models(t, 'both');
    // (the row in AI assistants says all three, as one sentence: with "· offline" at its end that
    // word stood alone on a second line in Mono at 140 %, 28 Dec 2026)
    t.launch('settings', { section: 'ai', only: true })
      .until(function () { return !!row('This Kindle') && sub('This Kindle') === 'Understands a request, finds by meaning, writes short answers, all offline' || sub('This Kindle') || 'no row “This Kindle”'; }, 'AI assistants says what this Kindle does with both models');
    open(t)
      .ok(function () { return /^made-up-talk, [\d.]+ [KM]B · in Local AI’s chat without the computer, and where you ask for it by name; gone from memory a minute later$/.test(sub('Writes short answers')); }, 'the speaking model is named')
      .ok(function () { return /^Writes short answers · [\d.]+ [KM]B$/.test(sub('made-up-talk')) && /^Finds by meaning · [\d.]+ [KM]B$/.test(sub('made-up-words')); }, 'both are listed with what they do and their size')
      .ok(function () { return sub('Ask it a test question') === 'How long this Kindle takes to write a sentence'; }, 'a test question is offered');
    tapRow(t, 'Ask it a test question')
      // (a model of chance may say nothing at all: both ends are told in words)
      .until(function () { var s = sub('Ask it a test question'); return /^“.*” · (in|first words after) [\d.]+ s/.test(s) || s === 'It gave no answer.'; }, 'it answers, and says how long it took', 40000);
    status(t, function (d) { return d.helper.starts >= 1; });
    // half a fetch (the lab's), told as it is
    models(t, 'half');
    t.back();
    open(t)
      .until(function () { return !!row('smollm2-135m') && /^A fetch that never ended · 3 MB of it are here$/.test(sub('smollm2-135m')); }, 'half a fetch is told of');
    tapRow(t, 'smollm2-135m').until(function () { return ui.hasOverlay() && /never arrived whole/.test(ST.textIn(document.getElementById('overlay'))); }, 'its sheet');
    overlayBtn(t, 'Remove it').until(function () { return !!btn('Remove', document.getElementById('overlay')); }, 'the question');
    overlayBtn(t, 'Remove');
    t.toast('Removed')
      .until(function () { return !row('smollm2-135m'); }, 'it is gone');
    status(t, function (d) { return d.partial.length === 0; });
    // a file that is no model: listed (it lies there), and the test question says what it is
    models(t, 'broken');
    t.back();
    open(t).until(function () { return !!row('broken'); }, 'the file is listed');
    tapRow(t, 'Ask it a test question')
      .until(function () { return /not a speaking model/i.test(sub('Ask it a test question')); }, 'asked, it says the file is no speaking model', 40000);
    tapRow(t, 'broken').until(function () { return ui.hasOverlay(); }, 'its sheet');
    overlayBtn(t, 'Remove it').until(function () { return !!btn('Remove', document.getElementById('overlay')); }, 'the question');
    overlayBtn(t, 'Remove');
    t.toast('Model removed');
    status(t, function (d) { return d.talk.length === 0 && d.words.length === 0; });
    models(t, 'none');
  }, { timeout: 180000 });
})();

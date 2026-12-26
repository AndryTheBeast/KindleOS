/* Held words (ui.words in ui/js/ui.js, ui/sdk/kos-words.js): a word held in a
 * text is marked and a panel offers the Dictionary (its first meaning there at
 * once), Wikipedia, Find here, Copy, a note, a card; two handles and the
 * finger that stays down stretch the mark; text fields have Copy, Cut, Paste
 * and Mark all; scripts without spaces; where the panel lies; every page of
 * the built-in apps with text to read; a Store app's page through the SDK; the
 * Kids profile. The book reader and News have theirs in their own suites, with
 * ST.words. Not checked here: a real finger (the lab does it on the Kindle). */
(function () {
  'use strict';
  if (!window.ST || !ST.mf) return;
  var U = KOS.util, MF = ST.mf, W = ST.words = {};
  var T = function (name, fn, o) { ST.test('Held words', name, function (t) { ST.sa.adult(t); return fn(t); }, o); };

  // ------------------------------------------------------------ helpers (ST.words)

  // where text is in el: its nth place on screen, {n, x, y, b}
  W.where = function (el, text, nth) {
    var d = el.ownerDocument, w = d.createTreeWalker(el, 4, null, false), n, r = d.createRange(), left = nth || 0;
    while ((n = w.nextNode())) {
      var i = -1;
      while ((i = n.nodeValue.indexOf(text, i + 1)) >= 0) {
        r.setStart(n, i);
        r.setEnd(n, i + text.length);
        var b = r.getClientRects()[0];
        if (!b || !b.width || left-- > 0) continue;
        return { n: n, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, b: b };
      }
    }
    return null;
  };
  function mouse(el, type, x, y) {
    var d = el.ownerDocument, e = d.createEvent('MouseEvents');
    e.initMouseEvent(type, true, true, d.defaultView, 1, x, y, x, y, false, false, false, false, 0, null);
    el.dispatchEvent(e);
  }
  W.mouse = mouse;
  W.pop = function () { var p = document.querySelectorAll('#overlay .wd-pop'), l = p[p.length - 1]; return l && l.style.visibility !== 'hidden' ? l : null; };
  W.head = function () { var p = W.pop(), w = p && p.querySelector('.wd-w'); return w ? ST.norm(w.textContent) : ''; };
  W.meaning = function () { var p = W.pop(), g = p && p.querySelector('.wd-g'); return g ? ST.norm(g.textContent) : null; };
  W.actions = function () { var p = W.pop(), l = p ? p.querySelectorAll('.wd-b') : [], out = []; for (var i = 0; i < l.length; i++) out.push(ST.norm(l[i].textContent)); return out.join('|'); };
  // the marks lie on what is marked: their boxes, against text's own
  W.markBox = function () {
    var m = document.querySelectorAll('#overlay .wd-m'), out = [];
    for (var i = 0; i < m.length; i++) out.push(m[i].getBoundingClientRect());
    return out;
  };
  // Hold text in root() (an element, or a function that gives it); to: {text, nth}: the finger goes there before it lifts
  // what a hold met, for the message of one that opened nothing
  W.under = '';
  function under(x, y, text, on) {
    var e = document.elementFromPoint(x, y), r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    return (document.querySelector('#overlay .wd') ? 'a panel' : 'no panel') + ' at the end of the hold; under the finger ' + (e ? e.tagName + '.' + String(e.className).slice(0, 40) : 'nothing') +
      ', the text “' + (r && r.startContainer.nodeValue ? r.startContainer.nodeValue.slice(Math.max(0, r.startOffset - 10), r.startOffset + 10) : '') + '”' + (document.body.contains(on) ? '' : ', the held text is gone from the page');
  }
  W.hold = function (t, root, text, o) {
    o = o || {};
    return t.step('hold “' + text + '”' + (o.to ? ' and draw to “' + o.to + '”' : ''), function (done) {
      var el = typeof root === 'function' ? root() : root, p = el && W.where(el, text, o.nth);
      if (!p) return done('“' + text + '” isn’t on the page (' + ST.textIn().slice(0, 160) + ')');
      var on = p.n.parentNode;
      ST.lastAction = Date.now();
      mouse(on, 'mousedown', p.x, p.y);
      setTimeout(function () {
        var q = o.to && W.where(el, o.to, o.toNth);
        if (q) { mouse(on, 'mousemove', (p.x + q.x) / 2, (p.y + q.y) / 2); }
        setTimeout(function () {
          if (q) mouse(on, 'mousemove', q.x, q.y);
          W.under = under(p.x, p.y, text, on);
          mouse(on, 'mouseup', q ? q.x : p.x, q ? q.y : p.y);
          mouse(on, 'click', p.x, p.y);
          setTimeout(function () { if (!document.querySelector('#overlay .wd')) W.under += ', and gone after the lift'; done(); }, 250);
        }, q ? 120 : 0);
      }, 650);
    });
  };
  // draw a handle ('a' or 'b') to text in root()
  W.drag = function (t, end, root, text, nth) {
    return t.step('draw the ' + (end === 'a' ? 'first' : 'last') + ' handle to “' + text + '”', function (done) {
      var hs = document.querySelectorAll('#overlay .wd-h'), hd = hs[end === 'a' ? 0 : 1], el = typeof root === 'function' ? root() : root, q = W.where(el, text, nth);
      if (!hd || !hd.offsetWidth || !q) return done('no handle, or no “' + text + '”');
      var b = hd.getBoundingClientRect(), x = (b.left + b.right) / 2, y = b.bottom - 8, at = hd.at;
      mouse(hd, 'mousedown', x, y);
      mouse(hd, 'mousemove', q.x + x - at.x, q.y + y - at.y);
      setTimeout(function () { mouse(hd, 'mouseup', q.x + x - at.x, q.y + y - at.y); setTimeout(done, 300); }, 100);
    });
  };
  W.shows = function (t, word) { return t.until(function () { return W.head() === word || 'the panel says “' + W.head() + '”' + (W.head() ? '' : '; ' + W.under); }, 'the panel for “' + word + '”', 8000); };
  W.closed = function (t) { return t.until(function () { return !document.querySelector('#overlay .wd'); }, 'the panel and the marks are gone'); };

  function pack(t, id, on) { return t.kernel('dict-pack', { id: id, on: on }, function (r) { return r.state === 'pass' || r.detail; }); }
  // no dictionaries, and nobody to ask (Translate and Ask: 50-ask.js)
  function none(t) {
    U.each(['en', 'it', 'el', 'big'], function (id) { pack(t, id, false); });
    return t.api('DELETE', '/api/secrets/gemini', null, function () { return true; }).api('POST', '/api/claude/unpair', {}, function () { return true; })
      ['do']('nobody to ask', function () { KOS.ask.look(); }).until(function () { return !KOS.ask.ways().length; }, 'the shell knows it');
  }
  function clip(t, s) { return t['do'](s ? 'copied before: ' + s : 'nothing copied', function () { KOS.clip.text = s; }); }
  function L() { return ST.layer(); }
  function pageEl() { var p = document.querySelectorAll('#view .page'); return p[p.length - 1]; }
  function bar() { return MF.title(); }

  // ------------------------------------------------------------ a note to read

  var BODY = 'The old lantern stood by the harbour. A light burned in it, and the boats ran home before dark.\n\n' +
    'Nobody knew who lit the lantern, or when. It was simply there, a light over the water.\n\n' +
    'Sometimes the lantern was dark for a night, and nobody spoke of it.';
  function note(t, body) {
    var now = Date.now();
    MF.kvPut(t, 'notes', 'items', [{ id: 'st-w', title: 'The harbour', body: body || BODY, pinned: false, tags: [], created: now, updated: now }]);
    return t.launch('notes', { id: 'st-w', only: true }).until(function () { return !!view() && view().offsetHeight > 0; }, 'the note, to read');
  }
  // (the page itself: while the panel is open, ST.layer() is the panel)
  function view() { var m = pageEl().querySelectorAll('.md'), i; for (i = 0; i < m.length; i++) if (m[i].offsetWidth) return m[i].parentNode; return null; }
  function first() { return view().querySelectorAll('p')[0]; }
  function second() { return view().querySelectorAll('p')[1]; }

  T('A word: marked, its first meaning, the Dictionary and back', function (t) {
    pack(none(t), 'en', true);
    note(t);
    W.hold(t, view, 'light');
    W.shows(t, 'light')
      .until(function () { return /^Noun/i.test(W.meaning()) && W.meaning().length > 20 || W.meaning(); }, 'its kind and first meaning')
      .ok(function () { return W.actions() === 'Dictionary|Wikipedia|Translate|Find here|Copy|Add note|Add card' || W.actions(); }, 'what can be done')
      .ok(function () {
        var m = W.markBox(), p = W.where(view(), 'light').b;
        return m.length === 1 && Math.abs(m[0].left - p.left) <= 2 && Math.abs(m[0].right - p.right) <= 2 && Math.abs(m[0].top - p.top) <= 1 || JSON.stringify([m, p]);
      }, 'the mark lies on the word')
      .ok(function () {
        var h = document.querySelectorAll('#overlay .wd-h'), m = W.markBox()[0], a = h[0].firstChild.getBoundingClientRect(), b = h[1].firstChild.getBoundingClientRect();
        return Math.abs(a.right - m.left) <= 1.5 && Math.abs(b.left - m.right) <= 1.5 || 'handles at ' + a.left + ' and ' + b.left;
      }, 'a handle at each end')
      .ok(function () { var p = W.pop().getBoundingClientRect(), o = document.getElementById('os').getBoundingClientRect(); return Math.abs(p.bottom - o.bottom) < 2 || 'the panel ends at ' + p.bottom; }, 'the panel at the foot of the screen')
      .tap('Dictionary')
      .until(function () { return /^light/.test(bar()); }, 'its page in the Dictionary', 15000)
      .back()
      .until(function () { return !!view() && !document.querySelector('#overlay .wd'); }, 'Back is the note, nothing marked');
    // a form of a word
    W.hold(t, view, 'ran');
    W.shows(t, 'ran').until(function () { return /^run/.test(W.meaning()) || W.meaning(); }, '“ran” is “run”').back();
    W.closed(t).ok(function () { return !!view(); }, 'Back closed the panel, not the note');
    // tap beside it
    W.hold(t, view, 'light');
    W.shows(t, 'light').tap('$.scrim');
    W.closed(t);
    // a word no dictionary has
    W.hold(t, view, 'simply');
    W.shows(t, 'simply').until(function () { return W.meaning() === 'None of your dictionaries has it. Dictionary asks Wiktionary.' || W.meaning(); }, 'said so').back();
    pack(t, 'en', false);
    W.hold(t, view, 'light');
    W.shows(t, 'light').until(function () { return W.meaning() === 'No dictionary on this Kindle yet. Dictionary asks Wiktionary.' || W.meaning(); }, 'no dictionary: said so').back();
  });

  T('Stretched: by the finger that stays down, by the handles, over lines and paragraphs', function (t) {
    none(t);
    note(t);
    W.hold(t, view, 'old', { to: 'stood' });
    W.shows(t, 'old lantern stood');
    W.drag(t, 'b', first, 'harbour');
    W.shows(t, '“old lantern stood by the harbour”').ok(function () { return W.meaning() === null; }, 'a sentence has no meaning in a dictionary');
    W.drag(t, 'a', first, 'The');
    W.shows(t, '“The old lantern stood by the harbour”');
    W.drag(t, 'a', second, 'water'); // past the other end: it stays
    W.shows(t, '“The old lantern stood by the harbour”');
    W.drag(t, 'b', second, 'knew');
    t.until(function () { return /before dark\. Nobody knew”$/.test(W.head()) || W.head(); }, 'into the next paragraph')
      .ok(function () { var m = W.markBox(); return m.length >= 3 || m.length + ' lines marked'; }, 'every line of it marked')
      .tap('Copy').toast('Copied: hold a text field to paste it')
      .ok(function () { return /before dark\.\nNobody knew$/.test(KOS.clip.text) || JSON.stringify(KOS.clip.text); }, 'copied, a line for each paragraph');
    // upwards, from the second paragraph to the first
    W.hold(t, view, 'Nobody', { to: 'boats' });
    t.until(function () { return /^“boats ran home before dark\. Nobody”$/.test(W.head()) || W.head(); }, 'drawn upwards').back();
    W.closed(t);
    // nothing beside the text
    t.step('hold beside the text', function (done) {
      var v = view(), b = v.getBoundingClientRect(), y = b.top + v.offsetHeight + 40;
      mouse(v, 'mousedown', b.left + 4, y);
      setTimeout(function () { mouse(v, 'mouseup', b.left + 4, y); setTimeout(function () { done(document.querySelector('#overlay .wd') ? 'something was marked' : null); }, 200); }, 650);
    });
  });

  T('Find here: every place, round and round; nowhere else', function (t) {
    none(t);
    note(t);
    function pos() { var p = W.pop(), e = p && p.querySelector('.wd-pos'); return e ? ST.norm(e.textContent) : ''; }
    function onIt(n) { var m = W.markBox()[0], p = W.where(view(), 'lantern', n); return !!m && !!p && Math.abs(m.left - p.b.left) <= 2 && Math.abs(m.top - p.b.top) <= 1; }
    W.hold(t, view, 'lantern');
    W.shows(t, 'lantern').tap('Find here')
      .until(function () { return pos() === '2 of 3 on this page' || pos(); }, 'the next place')
      .ok(function () { return onIt(1); }, 'marked there')
      .tap('Next').ok(function () { return pos() === '3 of 3 on this page' && onIt(2); }, 'the last')
      .tap('Next').ok(function () { return pos() === '1 of 3 on this page' && onIt(0); }, 'the first again')
      .tap('Previous').ok(function () { return pos() === '3 of 3 on this page'; }, 'and back')
      .tap('Done');
    W.closed(t);
    W.hold(t, view, 'boats');
    W.shows(t, 'boats').tap('Find here').toast('Nowhere else on this page');
    W.closed(t);
  });

  T('Wikipedia, a note, a card', function (t) {
    pack(none(t), 'en', true);
    note(t);
    MF.kvPut(t, 'cards', 'decks', []);
    W.hold(t, view, 'harbour');
    W.shows(t, 'harbour').tap('Wikipedia')
      .until(function () { var i = L().querySelectorAll('input'); for (var k = 0; k < i.length; k++) if (i[k].value === 'harbour') return true; return false; }, 'Wikipedia, asked for it', 20000)
      .back()
      .until(function () { return !!view(); }, 'the note again');
    W.hold(t, view, 'light');
    W.shows(t, 'light').until(function () { return !!W.meaning(); }, 'its meaning').tap('Add note').toast('Kept in Notes')
      .kv('notes', 'items', function (v) {
        var n = v && v[0];
        return n && v.length === 2 && n.title === 'light' && /^“light”\n.{10,}\n\n— The harbour$/.test(n.body) || JSON.stringify(v && v[0]);
      })
      .tap({ text: 'Open', 'in': '#toast' }).until(function () { var i = pageEl().querySelector('input'); return !!i && i.value === 'light'; }, 'Open is the new note').back()
      .until(function () { return !!view(); }, 'and Back the first');
    // the first card makes a deck
    W.hold(t, view, 'light');
    W.shows(t, 'light').until(function () { return !!W.meaning(); }, 'its meaning').tap('Add card').toast('Card added to Words')
      .kv('cards', 'decks', function (v) { var c = v && v[0] && v[0].cards; return c && v[0].name === 'Words' && c.length === 1 && c[0].front === 'light' && c[0].back.length > 10 || JSON.stringify(v); });
    // without a meaning: what is on its back is written; with decks, into which
    MF.kvPut(t, 'cards', 'decks', [{ id: 'st-d1', name: 'ST Boats', cards: [], created: 1 }, { id: 'st-d2', name: 'ST Lights', cards: [], created: 2 }]);
    W.hold(t, view, 'old', { to: 'stood' });
    W.shows(t, 'old lantern stood').tap('Add card').see('Add card').type('The answer, on its back', 'ST a sentence').tap('Next')
      .see('Into which deck?').see('A new deck, “Words”').tap('ST Lights').toast('Card added to ST Lights')
      .kv('cards', 'decks', function (v) { return v && v[0].cards.length === 0 && v[1].cards.length === 1 && v[1].cards[0].front === 'old lantern stood' && v[1].cards[0].back === 'ST a sentence' || JSON.stringify(v); });
    MF.kvPut(t, 'cards', 'decks', []);
    MF.kvDel(t, 'cards', 'wordDeck');
  });

  T('Text fields: Copy, Cut, Paste and Mark all; Paste in an empty one', function (t) {
    none(t);
    var now = Date.now();
    MF.kvPut(t, 'notes', 'items', [{ id: 'st-w', title: 'The harbour', body: 'one lantern two', pinned: false, tags: [], created: now, updated: now }]);
    clip(t, '');
    function area() { return pageEl().querySelector('textarea'); }
    // a field's words are drawn by the browser: their place is asked of a copy, made here as ui.words makes it
    function holdIn(get, i, label) {
      return t.step('hold ' + label, function (done) {
        var el = get(), F = window.KOSWords, r = el.getBoundingClientRect(), f = F.field(el, r.left + 20, r.top + 20, true), n = f.s.root.firstChild, q = document.createRange();
        // (an empty range has no place at all, null, on the Kindle; the copy, left
        // over the page by an error here, broke every test after this one)
        if (n && n.nodeType === 3) { q.setStart(n, i); q.setEnd(n, Math.min(i + 1, n.nodeValue.length)); }
        var b = n && n.nodeType === 3 && q.getBoundingClientRect() || { width: 0, height: 0 }, x = b.width ? (b.left + b.right) / 2 : r.left + 30, y = b.height ? (b.top + b.bottom) / 2 : r.top + 20;
        f.done();
        mouse(el, 'mousedown', x, y);
        setTimeout(function () { mouse(el, 'mouseup', x, y); mouse(el, 'click', x, y); setTimeout(done, 250); }, 650);
      });
    }
    t.launch('notes', { id: 'st-w', only: true }).tap('Write').until(function () { return !!area(); }, 'the note, to write in');
    holdIn(area, 6, '“lantern” in the text');
    W.shows(t, 'lantern')
      .ok(function () { return W.actions() === 'Dictionary|Wikipedia|Copy|Cut|Mark all' || W.actions(); }, 'nothing copied yet: no Paste')
      .wait(500)
      .tap('Copy').toast('Copied: hold a text field to paste it').ok(function () { return KOS.clip.text === 'lantern' && area().value === 'one lantern two'; }, 'copied, the text as it was');
    holdIn(area, 1, '“one”');
    W.shows(t, 'one').wait(500).tap('Paste').until(function () { return area().value === 'lantern lantern two' || area().value; }, 'pasted over the word');
    holdIn(area, 1, 'the first word');
    W.shows(t, 'lantern').wait(500).tap('Cut').until(function () { return area().value === ' lantern two' || area().value; }, 'cut');
    holdIn(area, 3, 'a word');
    W.shows(t, 'lantern').wait(500).tap('Mark all').until(function () { return W.head() === 'lantern two' || W.head(); }, 'all of it')
      .ok(function () { return W.actions().indexOf('Mark all') < 0; }, 'no Mark all once all is marked')
      .tap('Cut').until(function () { return area().value === '' && KOS.clip.text === ' lantern two'.replace(/^ /, '') || JSON.stringify([area().value, KOS.clip.text]); }, 'an empty field');
    holdIn(area, 0, 'the empty field');
    t.until(function () { return W.actions() === 'Paste' || W.actions(); }, 'only Paste')
      .ok(function () { var l = document.querySelectorAll('#overlay .wd-h'); return !l[0].offsetWidth && !l[1].offsetWidth; }, 'no handles')
      .tap('Paste').until(function () { return area().value === 'lantern two' || area().value; }, 'pasted')
      .until(function () { return !document.querySelector('.page textarea[style*="color: transparent"]') && !document.querySelector('body > div[style*="pre-wrap"]'); }, 'no copy of the field left behind')
      .kv('notes', 'items', function (v) { return v && v[0].body === 'lantern two' || JSON.stringify(v && v[0].body); }, 8000);
    clip(t, '');
    t.step('hold an empty field with nothing copied', function (done) {
      area().value = '';
      var r = area().getBoundingClientRect();
      mouse(area(), 'mousedown', r.left + 30, r.top + 20);
      setTimeout(function () { mouse(area(), 'mouseup', r.left + 30, r.top + 20); setTimeout(function () { done(document.querySelector('#overlay .wd') ? 'a panel with nothing in it' : null); }, 200); }, 650);
    });
  });

  T('No spaces between the words: the dictionaries know where one ends', function (t) {
    pack(none(t), 'en', true);
    note(t, 'Words without spaces: 私は図書館に行く and on.\n\nDon’t split a well-known one: l’acqua, naïve.');
    W.hold(t, view, '書');
    W.shows(t, '図書館').until(function () { return /a library/i.test(W.meaning()) || W.meaning(); }, 'its meaning').back();
    W.hold(t, view, 'known');
    W.shows(t, 'well-known').back();
    W.hold(t, view, 'Don’t');
    W.shows(t, 'Don’t').back();
    W.hold(t, view, 'naïve');
    W.shows(t, 'naïve').back();
    pack(t, 'en', false);
    W.hold(t, view, '書');
    W.shows(t, '書').back();
  });

  T('Low on the page: the panel is at the top', function (t) {
    none(t);
    var many = [];
    for (var i = 1; i < 40; i++) many.push('Line' + i + ' of a note that is longer than the screen.');
    note(t, many.join('\n\n'));
    var last = '';
    t['do']('find the lowest whole line', function () {
      var foot = document.getElementById('silk').getBoundingClientRect().top;
      for (var k = 1; k < 40; k++) { var p = W.where(view(), 'Line' + k + ' '); if (p && p.b.bottom < foot - 30) last = 'Line' + k; }
    });
    t.step('hold it', function (done) { W.hold({ step: function (n, f) { f(done); return t; } }, view, last + ' '); });
    t.until(function () { return W.head() === last || W.head(); }, 'its panel')
      .ok(function () { var p = W.pop().getBoundingClientRect(), o = document.getElementById('os').getBoundingClientRect(); return Math.abs(p.top - o.top) < 2 || 'the panel begins at ' + p.top; }, 'at the top of the screen')
      .ok(function () { return W.markBox()[0].top > W.pop().getBoundingClientRect().bottom; }, 'the word in sight below it')
      .back();
    W.closed(t);
  });

  T('The Kids profile: only what is allowed there', function (t) {
    none(t);
    t['do']('Kids, with Notes', function () { KOS.settings.apply({ kids: { on: true, apps: ['notes'] } }); });
    note(t);
    W.hold(t, view, 'light');
    W.shows(t, 'light').ok(function () { return W.actions() === 'Find here|Copy|Add note' || W.actions(); }, 'no Dictionary, Wikipedia or card').back();
    t['do']('Kids off', function () { KOS.settings.apply({ kids: { on: false, apps: [] } }); });
  });

  // ------------------------------------------------------------ every page with text to read

  function reads(t, root, word, what) {
    W.hold(t, root, word);
    W.shows(t, word).ok(function () { var m = W.markBox(), p = W.where(typeof root === 'function' ? root() : root, word); return m.length === 1 && !!p && Math.abs(m[0].left - p.b.left) <= 2 && Math.abs(m[0].top - p.b.top) <= 1 || 'marked at ' + JSON.stringify(m); }, 'marked: ' + what).back();
    return W.closed(t);
  }
  function L_(sel) { return function () { return pageEl().querySelector(sel); }; }

  T('Read in: the manual, a text file, a recipe, a flashcard, an event', function (t) {
    none(t);
    t.launch('settings').tap('Manual').until(function () { return bar() === 'Manual'; }, 'the manual').tap('Notes').until(function () { return !!L().querySelector('.md p'); }, 'the chapter on Notes', 15000);
    var word = '';
    t.step('hold a word of it', function (done) {
      word = /[a-z]{5,}/.exec(L().querySelector('.md p').textContent)[0];
      W.hold({ step: function (n, f) { f(done); return t; } }, L().querySelector('.md p'), word);
    }).until(function () { return W.head() === word || W.head(); }, 'its panel').back();
    MF.write(t, 'documents/Selftest words.log', 'A plain text file about a lighthouse.\n');
    t.launch('files', { path: 'documents' }).tap('Selftest words.log').until(function () { var p = L().querySelector('.fm-text'); return !!p && /lighthouse/.test(p.textContent); }, 'the file');
    reads(t, L_('.fm-text'), 'lighthouse', 'Files');
    MF.remove(t, 'documents/Selftest words.log');
    MF.kvPut(t, 'cook', 'recipes', [{ id: 'st-r', title: 'ST Pancakes', serves: 0, minutes: 0, ingredients: ['flour'], steps: ['Whisk the flour and the milk.'], source: '', site: '', added: 1 }]);
    t.launch('cook', { id: 'st-r', only: true }).see('ST Pancakes');
    reads(t, L_('.ck-steps'), 'Whisk', 'a recipe’s steps');
    t.tap('Start cooking').until(function () { return !!L().querySelector('.ck-step'); }, 'cooking');
    reads(t, L_('.ck-step'), 'milk', 'the step');
    t.back();
    MF.kvPut(t, 'cook', 'recipes', []);
    MF.kvPut(t, 'cards', 'state', {});
    MF.kvPut(t, 'cards', 'decks', [{ id: 'st-d', name: 'ST Deck', cards: [{ id: 'st-c', front: 'ST the lantern', back: 'la lanterna' }], created: 1 }]);
    t.launch('cards', { id: 'st-d', only: true }).see('ST Deck').tap(/^Review/).until(function () { return !!L().querySelector('.fc-front'); }, 'the review');
    reads(t, L_('.fc-card'), 'lantern', 'a flashcard')
      .ok(function () { return !L().querySelector('.fc-back'); }, 'held, not tapped: the answer is still hidden');
    MF.kvPut(t, 'cards', 'decks', []);
  });

  T('Read in: Wikipedia, the Library’s texts, highlights, the Dictionary', function (t) {
    pack(none(t), 'en', true);
    t.launch('wiki', { title: 'Lisbon', lang: 'en', only: true }).until(function () { return !!L().querySelector('.wk-art p'); }, 'the article', 15000);
    reads(t, L_('.wk-art p'), 'capital', 'an article');
    MF.write(t, 'documents/Selftest Words - ST.txt', 'A story of a lantern.\n\nIt burned all night.');
    t.launch('library').see('Selftest Words').tap('Selftest Words').until(function () { return !!L().querySelector('.lib-reader p'); }, 'the text', 15000).wait(200);
    reads(t, L_('.lib-reader'), 'lantern', 'a text of the Library');
    MF.remove(t, 'documents/Selftest Words - ST.txt');
    t.launch('dict', { word: 'light', lang: 'en' }).until(function () { return !!L().querySelector('.dc-s'); }, 'a word’s page', 15000);
    W.hold(t, L_('.dc-s'), 'the');
    W.shows(t, 'the').back();
    t.launch('highlights').until(function () { return !!L().querySelector('.hl-text'); }, 'the highlight of the day', 15000);
    var word = '';
    t.step('hold a word of it', function (done) {
      word = /[A-Za-z]{4,}/.exec(L().querySelector('.hl-text').textContent)[0];
      W.hold({ step: function (n, f) { f(done); return t; } }, L().querySelector('.hl-text'), word);
    }).until(function () { return W.head() === word || W.head(); }, 'its panel').back();
    W.closed(t).ok(function () { return /^Highlights/.test(bar()); }, 'held, not tapped: the same page');
  });

  T('A Store app: the shell marks the words of its page', function (t) {
    pack(none(t), 'en', true);
    clip(t, '');
    var fr = null;
    function said() { return fr.contentDocument.getElementById('text'); }
    t.step('a page of a Store app', function (done) {
      fr = document.createElement('iframe');
      fr.style.cssText = 'position:absolute;left:20px;top:140px;width:400px;height:300px;border:0;background:#fff;z-index:3';
      document.getElementById('os').appendChild(fr);
      var d = fr.contentDocument;
      d.open();
      d.write('<!DOCTYPE html><html><head><script src="' + KOS.apiBase + '/sdk/kos-sdk.js"></scr' + 'ipt></head><body style="margin:0;font-size:18px;height:300px;overflow:auto"><div id="text"><p>The light in the lantern.</p><p>A second lantern, and a light.</p><p id="ja">灯台の明かり</p></div><textarea id="f">one two</textarea><div data-cut="1"><div style="height:900px"></div><p>far</p></div></body></html>');
      d.close();
      window.addEventListener('message', W.onMsg = function (e) {
        var m;
        try { m = JSON.parse(e.data); } catch (x) { return; }
        if (e.source === fr.contentWindow && m.action === 'words') KOS.ui.words.remote(fr, m, 'ST app');
      }, false);
      setTimeout(done, 500);
    }).step('its words can be held', function (done) { fr.contentWindow.KOS.words(said(), { lang: 'en', from: 'ST story' }); setTimeout(done, 400); });
    W.hold(t, said, 'light');
    W.shows(t, 'light').until(function () { return !!W.meaning(); }, 'its meaning')
      .ok(function () { var m = W.markBox()[0], p = W.where(said(), 'light').b, f = fr.getBoundingClientRect(); return Math.abs(m.left - p.left - f.left) <= 2 && Math.abs(m.top - p.top - f.top) <= 1 || JSON.stringify([m, p, f]); }, 'marked where it is, over the frame')
      .step('draw the last handle to “lantern”', function (done) {
        var hd = document.querySelectorAll('#overlay .wd-h')[1], q = W.where(said(), 'lantern'), f = fr.getBoundingClientRect(), b = hd.getBoundingClientRect(), x = (b.left + b.right) / 2, y = b.bottom - 8, to = { x: q.x + f.left + x - hd.at.x, y: q.y + f.top + y - hd.at.y };
        mouse(hd, 'mousedown', x, y);
        mouse(hd, 'mousemove', to.x, to.y);
        setTimeout(function () { mouse(hd, 'mouseup', to.x, to.y); setTimeout(done, 300); }, 150);
      });
    W.shows(t, 'light in the lantern').tap('Sentence');
    W.shows(t, '“The light in the lantern.”').tap('Word');
    W.shows(t, 'light').tap('Sentence').tap('Copy').ok(function () { return KOS.clip.text === 'The light in the lantern.' || KOS.clip.text; }, 'its sentence, marked by the app’s own page');
    W.hold(t, said, 'light', { to: 'lantern' });
    W.shows(t, 'light in the lantern').tap('Copy').ok(function () { return KOS.clip.text === 'light in the lantern'; }, 'copied');
    W.hold(t, said, 'The', { to: 'the' });
    W.shows(t, 'The light in the').back();
    W.hold(t, said, 'lantern');
    W.shows(t, 'lantern').tap('Find here')
      .until(function () { var e = W.pop() && W.pop().querySelector('.wd-pos'); return !!e && ST.norm(e.textContent) === '2 of 2 on this page'; }, 'the other one')
      .ok(function () { var m = W.markBox()[0], p = W.where(said(), 'lantern', 1).b, f = fr.getBoundingClientRect(); return !!m && Math.abs(m.top - p.top - f.top) <= 1; }, 'marked')
      .tap('Done');
    W.closed(t);
    W.hold(t, said, 'second');
    W.shows(t, 'second').tap('Find here').toast('Nowhere else on this page');
    // no spaces: one letter is marked, then what the dictionaries call the word there
    ST.kit.fake(t, '/api/dict/word', null, { from: 0, to: 2 });
    W.hold(t, function () { return fr.contentDocument.getElementById('ja'); }, '灯');
    W.shows(t, '灯台').ok(function () { var m = W.markBox()[0], p = W.where(fr.contentDocument.getElementById('ja'), '灯台').b; return m.right - m.left >= p.right - p.left - 2 || 'the mark is ' + (m.right - m.left) + ' wide'; }, 'both letters are marked').back();
    ST.kit.unfake(t);
    t['do']('take the page away', function () { window.removeEventListener('message', W.onMsg, false); fr.parentNode.removeChild(fr); });
    pack(t, 'en', false);
    clip(t, '');
  });
})();

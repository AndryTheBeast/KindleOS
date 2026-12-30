/* Notes: the list, search, the editor (autosave, pin, tags, preview with
 * checklists), [[links]] with the link picker, the Links page, backlinks,
 * renames that follow links, sketch pages, saving as a text file, delete,
 * Find, and opening a note directly (the Home widget's way).
 *
 * Also defines ST.daily: small helpers shared by the daily-app suites
 * (30–35), which load after this file.
 */
(function () {
  'use strict';
  if (!window.ST) return;
  var U = KOS.util;
  // ST.find, under a name the ES5 checker doesn't take for Array.prototype.find
  var pick = ST.pick = ST['find'];

  // ------------------------------------------------------------ shared helpers

  var D = ST.daily = {
    // kv write (cache and kernel), as a step; v may be a function, called
    // when the step runs (for values with times in them)
    put: function (t, app, key, v) {
      return t.step('seed ' + app + '/' + key, function (done) {
        KOS.kv(app).put(key, typeof v === 'function' ? v() : v, function (err) { done(err ? 'seed ' + app + '/' + key + ': ' + err.message : null); });
      });
    },
    del: function (t, app, key) {
      return t.step('clear ' + app + '/' + key, function (done) {
        KOS.kv(app).del(key, function (err) { done(err ? 'clear ' + app + '/' + key + ': ' + err.message : null); });
      });
    },
    // a change made elsewhere (another device, Claude, a restore): the kernel
    // has it, this Kindle's cache still has the old value
    elsewhere: function (t, app, key, v) {
      return t.step('change ' + app + '/' + key + ' elsewhere', function (done) {
        KOS.api('PUT', '/api/kv/' + app + '/' + key, v, function (err) { done(err ? err.message : null); });
      });
    },
    ymd: function (n) {
      var d = KOS.time.now();
      return U.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + (n || 0)));
    },
    // the titles of the rows on the top layer, in order
    titles: function () {
      var out = [], l = ST.layer().querySelectorAll('.r-title');
      for (var i = 0; i < l.length; i++) out.push(ST.norm(l[i].textContent));
      return out;
    },
    // the page's title-bar text (title and subtitle)
    bar: function () {
      var b = ST.layer().querySelector('.bar-t');
      if (!b) return '';
      var sm = b.querySelector('small');
      // (at the largest text a To-Do list's name takes the title's place: ui.page, swap)
      if (sm && sm.style.display === 'none' && b.firstChild.nodeType === 3 && KOS.shell.current === 'todo' && sm.textContent.indexOf(b.firstChild.nodeValue) === 0) return ST.norm('To-Do ' + sm.textContent);
      return ST.norm(b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.nodeValue + (sm ? ' ' + sm.textContent : '') : b.textContent);
    },
    // the title bar says this; at a larger text the small words may leave out
    // their last parts ("Session 3 of 4 · 2 completed", "Session 3 of 4")
    barIs: function (want) {
      var got = D.bar();
      if (got === want) return true;
      // (that page's own shorter title: Settings › Recently deleted)
      if (/^Recently deleted /.test(want) && got === want.slice(9).replace(/^d/, 'D')) return KOS.settings.get('textScale') > 1 || KOS.settings.get('font') === 'mono';
      return (KOS.settings.get('textScale') > 1 || KOS.settings.get('font') === 'mono') && !!got && want.indexOf(got + ' ') === 0 &&
        (want.slice(got.length, got.length + 3) === ' · ' || want.indexOf(' · ') > got.length);
    },
    // a control that shows it's on (a seg button, a chip, a page action)
    on: function (el) { return !!el && /(^| )on( |$)/.test(el.className); },
    // click any element on the top layer by CSS selector (for things that are
    // not controls of their own, like a link inside a preview)
    click: function (t, sel, what) {
      return t.step(what || 'click ' + sel, function (done) {
        var el = pick('$' + sel);
        if (!el) return done((what || sel) + ': not on screen (' + ST.textIn().slice(0, 140) + ')');
        el.click();
        setTimeout(function () { done(); }, 200);
      });
    },
    // forget the toasts so far (the runner's toast check looks back to the
    // start of the test, so a second toast with the same text needs this)
    freshToasts: function (t) {
      return t.step('forget earlier toasts', function (done) { ST.toasts.length = 0; done(); });
    },
    // a note's button under the text: Checklist, Link or Sketch. At a large
    // text the keyboard leaves no room for them, and they are taken from ⋯
    foot: function (t, label) {
      return t.step('tap ' + label + ' (under the text, or in the menu)', function (done) {
        var b = ST.layer().querySelectorAll('.nts-foot .btn'), i, more, end = Date.now() + 4000;
        for (i = 0; i < b.length; i++) if (ST.norm(b[i].textContent) === label && b[i].offsetHeight) { b[i].click(); return setTimeout(function () { done(); }, 250); }
        if (!(KOS.settings.get('textScale') > 1)) return done('no ' + label + ' under the text');
        more = ST.layer().querySelector('.bar [aria-label="More"]');
        if (!more) return done('no ⋯');
        more.click();
        (function poll() {
          var l = document.querySelectorAll('#overlay .sheet .menu-item');
          for (i = 0; i < l.length; i++) if (ST.norm(l[i].textContent) === ({ Link: 'Link to a note…', Sketch: 'Add a sketch page' }[label] || label)) { l[i].click(); return setTimeout(function () { done(); }, 250); }
          if (Date.now() > end) return done('no ' + label + ' in the menu');
          setTimeout(poll, 100);
        })();
      });
    },
    // the toast text shown since the test began
    toasted: function (re) {
      for (var i = ST.toasts.length - 1; i >= 0; i--) if (re.test(ST.toasts[i].text)) return true;
      return false;
    }
  };

  var T = function (name, fn, o) { ST.test('Notes', name, fn, o); };
  // Every note made here has a title starting "ST ": their rows (list, link
  // picker, Links page, backlinks, sketch pages) are data, one control.
  ST.alike('notes', /^ST /, 'a note');
  // named after what is typed so far: one control, not one for each letter
  ST.alike('notes', /^New note: /, 'a new title in the link picker');
  ST.alike('notes', /^Task: /, 'a checklist item');
  ST.alike('notes', /^an item in .+$/, 'a note');
  ST.alike('notes', /^(Today|Yesterday|# \w+( #)?), #$/, 'a version in History');

  function note(id, title, body, extra) {
    var n = { id: id, title: title, body: body || '', pinned: false, tags: [], created: Date.now() - 60000, updated: Date.now() - 60000 };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) n[k] = extra[k];
    return n;
  }
  function byTitle(list, title) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].title === title) return list[i];
    return null;
  }
  // removes what a test made: notes, their sketch pages, the text file
  function cleanup(t) {
    D.put(t, 'notes', 'items', []);
    t.step('remove the test sketches', function (done) {
      KOS.kv('sketch').get('items', function (e, l) {
        var keep = (l || []).filter(function (s) { return !/^ST /.test(s.title || ''); });
        KOS.kv('sketch').put('items', keep, function () { done(); });
      }, []);
    });
    return t;
  }

  // ------------------------------------------------------------ tests

  T('No notes: the empty list and its New note button; an empty new note is not kept', function (t) {
    D.del(t, 'notes', 'items');
    t.launch('notes')
      .see('No notes yet')
      .ok(function () { return D.bar() === 'Notes'; }, 'no “0 notes” over “No notes yet”')
      .tap('$.empty .btn', 'tap the empty list’s New note')
      .ok(function () { return /New note/.test(D.bar()); }, 'a new note opened')
      .until(function () { return document.activeElement && document.activeElement.getAttribute('placeholder') === 'Title'; }, 'the title field has the caret')
      .tap('Back')
      .see('No notes yet')
      .kv('notes', 'items', function (v) { return !v || v.length === 0 || 'an empty note was kept'; });
  });

  T('Write a note: title and text save on leaving a field and every 5 s while typing; it lists and survives reopening', function (t) {
    D.put(t, 'notes', 'items', []);
    t.launch('notes')
      .tap('New note')
      .type('Title', 'ST Groceries')
      .type('$textarea', 'Milk\nEggs', { blur: true })
      .kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].title === 'ST Groceries' && v[0].body === 'Milk\nEggs'; })
      .ok(function () { return /Saved/.test(D.bar()); }, 'the subtitle says Saved')
      // typing without leaving the field: saved within 5 s (keep: putting the
      // keyboard away leaves the field, which saves; the Kindle shows it)
      .type('$textarea', '\nBread', { append: true, keep: true })
      .wait(800)
      .kv('notes', 'items', function (v) { return v && v[0].body === 'Milk\nEggs' || 'saved on the first keystroke, not after 5 s'; }, 500)
      .kv('notes', 'items', function (v) { return v && v[0].body === 'Milk\nEggs\nBread'; }, 7000)
      .tap('Back')
      .see('ST Groceries')
      .see('Milk')
      .ok(function () { return /1 note$/.test(D.bar()); }, 'the subtitle says 1 note')
      .home()
      .launch('notes')
      .see('ST Groceries')
      .tap(/^ST Groceries$/)
      .ok(function () { return /^Note.*Edited/.test(D.bar()); }, 'an existing note says when it was edited')
      .ok(function () { return !pick('$textarea') && pick('$.pad h1').textContent === 'ST Groceries'; }, 'it opens to be read')
      .tap('Write')
      .ok(function () { return pick('$textarea').value === 'Milk\nEggs\nBread'; }, 'the text came back')
      .ok(function () { return pick('$input[placeholder=Title]').value === 'ST Groceries'; }, 'the title came back')
      .until(function () { var x = document.activeElement; return x === pick('$textarea') && x.selectionStart === x.value.length; }, 'the caret is at its end')
      .back();
    // a note without a title is listed by its first line
    t.tap('New note')
      .type('$textarea', '# ST From the first line\nmore', { blur: true })
      .back()
      .see('ST From the first line')
      .kv('notes', 'items', function (v) { return v && v.length === 2 && byTitle(v, 'ST From the first line') ? true : 'the first line didn’t become the title'; });
    cleanup(t);
  });

  T('A tag longer than the page ends in … inside it', function (t) {
    ST.kit.save(t, ['notes/items'], ['textScale']);
    ST.kit.set(t, { textScale: 1.4 });
    D.put(t, 'notes', 'items', [note('n1', 'ST Long tag', 'apples', { tags: ['a-tag-that-goes-on-for-much-longer-than-any-page-is-wide-so-it-has-to-end', 'short'] })]);
    t.launch('notes').tap(/^ST Long tag/)
      .until(function () { return ST.layer().querySelectorAll('.nts-tags .chip').length === 2; }, 'both tags')
      .ok(function () {
        var c = ST.layer().querySelectorAll('.nts-tags .chip'), p = c[0].parentNode.getBoundingClientRect(), a = c[0].getBoundingClientRect(), b = c[1].getBoundingClientRect();
        return a.right <= p.right + 1 && a.left >= p.left - 1 && b.top >= a.bottom && Math.abs(a.height - b.height) < 1 || JSON.stringify([a.right, p.right, a.height, b.height]);
      }, 'the long one as wide as the page, the short one under it, as high');
    ST.kit.restore(t);
  });

  T('Search: by title, by text, by tag (with or without #), and no matches', function (t) {
    D.put(t, 'notes', 'items', [
      note('n1', 'ST Alpha', 'apples and pears', { tags: ['work'] }),
      note('n2', 'ST Beta', 'bananas'),
      note('n3', 'ST Gamma', 'cherries', { tags: ['home'] })
    ]);
    t.launch('notes')
      .see('ST Gamma')
      .type('Search notes', 'beta')
      .until(function () { return D.titles().join('|') === 'ST Beta'; }, 'only Beta (by title)')
      .type('Search notes', 'pears')
      .until(function () { return D.titles().join('|') === 'ST Alpha'; }, 'only Alpha (by text)')
      .type('Search notes', '#home')
      .until(function () { return D.titles().join('|') === 'ST Gamma'; }, 'only Gamma (by #tag)')
      .type('Search notes', 'work')
      .until(function () { return D.titles().join('|') === 'ST Alpha'; }, 'only Alpha (by tag)')
      .type('Search notes', 'zzz nothing')
      .see('No matches')
      .see('Nothing contains “zzz nothing”.')
      .type('Search notes', '')
      .until(function () { return D.titles().length === 3; }, 'all three again')
      .see('#work')
      .ok(function () { return /3 notes/.test(D.bar()); }, 'the subtitle counts every note');
    cleanup(t);
  });

  T('Pin: a pinned note goes to the top under Pinned; unpin puts it back; saved', function (t) {
    D.put(t, 'notes', 'items', [
      note('n1', 'ST Old', 'x', { updated: Date.now() - 900000 }),
      note('n2', 'ST New', 'y', { updated: Date.now() - 1000 })
    ]);
    t.launch('notes')
      .until(function () { return D.titles().join('|') === 'ST New|ST Old'; }, 'newest first')
      .tap(/^ST Old$/)
      .ok(function () { return !D.on(pick('Pin')); }, 'Pin is off')
      .tap('Pin')
      .toast('Pinned to the top')
      .ok(function () { return D.on(pick('Pin')); }, 'Pin is on')
      .kv('notes', 'items', function (v) { var n = byTitle(v, 'ST Old'); return n && n.pinned === true; })
      .back()
      .see('Pinned')
      .until(function () { return D.titles()[0] === 'ST Old'; }, 'the pinned note is first')
      .ok(function () { var s = ST.layer().querySelectorAll('.section-title'); return s.length === 2 && ST.norm(s[0].textContent) === 'Pinned' && ST.norm(s[1].textContent) === 'Notes'; }, 'Pinned, then Notes')
      .tap(/^ST Old$/)
      .tap('Pin')
      .toast('Unpinned')
      .kv('notes', 'items', function (v) { var n = byTitle(v, 'ST Old'); return n && n.pinned === false; })
      .back()
      .notSee('Pinned');
    cleanup(t);
  });

  T('Tags: More › Tags… sets them (commas, spaces, #, no repeats), Cancel and tapping outside change nothing', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Tagged', 'body')]);
    t.launch('notes')
      .tap(/^ST Tagged$/)
      .tap('More')
      .see('Tags…')
      .tap('$.scrim', 'tap outside the menu')
      .noOverlay()
      .tap('More')
      .tap('Tags…')
      .see('Separate tags with commas.')
      .type('work, ideas', 'nothing')
      .tap('Cancel')
      .noOverlay()
      .kv('notes', 'items', function (v) { return v && v[0].tags.length === 0; })
      .tap('More')
      .tap('Tags…')
      .type('work, ideas', '#work, ideas home work')
      .tap('Save')
      .kv('notes', 'items', function (v) { return v && v[0].tags.join(',') === 'work,ideas,home' || JSON.stringify(v && v[0].tags); })
      // the prompt shows the current tags
      .tap('More')
      .tap('Tags…')
      .ok(function () { return pick('$.dialog input').value === 'work, ideas, home'; }, 'the current tags are filled in')
      .type('work, ideas', 'work', { enter: true })
      .noOverlay()
      .kv('notes', 'items', function (v) { return v && v[0].tags.join(',') === 'work'; })
      .until(function () { return ST.norm(ST.layer().querySelector('.nts-tags').textContent) === '#work'; }, 'the tag stands under the title')
      .back()
      .see('#work');
    cleanup(t);
  });

  T('A note opens to be read: Markdown, boxes tick and untick and are saved; the pencil writes, Done reads again', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Shopping', '## Heading\n**bold** text\n- [ ] Task: milk\n- [x] Task: eggs\nafter')]);
    t.launch('notes')
      .tap(/^ST Shopping$/)
      .ok(function () { return !!pick('$.md h3') && ST.norm(pick('$.md h3').textContent) === 'Heading'; }, 'the heading is drawn')
      .ok(function () { return !!pick('$.md b') && pick('$.md b').textContent === 'bold'; }, 'bold is drawn')
      .ok(function () { return pick('$.pad h1').textContent === 'ST Shopping'; }, 'the title heads the note')
      .ok(function () { return pick('$.nts-foot') === null && !pick('$textarea'); }, 'nothing to write with yet')
      .ok(function () { return ST.layer().querySelectorAll('.nts-ck').length === 2 && ST.layer().querySelectorAll('.nts-ck.on').length === 1; }, 'two boxes, one ticked')
      .tap(/^Task: milk$/)
      .ok(function () { return ST.layer().querySelectorAll('.nts-ck.on').length === 2; }, 'milk is ticked')
      .tap(/^Task: eggs$/)
      .ok(function () { return ST.layer().querySelectorAll('.nts-ck.on').length === 1; }, 'eggs is unticked')
      .kv('notes', 'items', function (v) { return v && v[0].body === '## Heading\n**bold** text\n- [x] Task: milk\n- [ ] Task: eggs\nafter'; }, 8000)
      .tap('Write')
      .ok(function () { return (!!pick('$.nts-foot') || KOS.settings.get('textScale') > 1) && pick('$textarea').value.indexOf('- [x] Task: milk') >= 0; }, 'the text to write has the ticks')
      .type('$textarea', '\n- [ ] Task: bread', { append: true })
      .tap('Done')
      .until(function () { return ST.layer().querySelectorAll('.nts-ck').length === 3; }, 'read again, with the third box');
    // an empty note
    t.back()
      .tap('New note')
      .type('Title', 'ST Empty')
      .tap('Done')
      .see('Nothing here yet')
      .tap('$.empty .btn', 'tap its Write')
      .until(function () { return document.activeElement === pick('$textarea'); }, 'the text has the caret')
      .back();
    t.tap(/^ST Empty$/)
      .ok(function () { return !!pick('$textarea'); }, 'an empty note opens to be written');
    t.back();
    cleanup(t);
  });

  T('Lists while writing: Checklist gives the line a box, Enter goes on with the list, an empty one ends it', function (t) {
    function enter(what) {
      return t['do'](what || 'Enter', function () {
        var x = pick('$textarea'), at = x.selectionStart, e = document.createEvent('HTMLEvents');
        x.value = x.value.slice(0, at) + '\n' + x.value.slice(at);
        x.selectionStart = x.selectionEnd = at + 1;
        e.initEvent('input', true, false);
        x.dispatchEvent(e);
      });
    }
    function put(s) {
      return t['do']('type ' + s, function () {
        var x = pick('$textarea'), at = x.selectionStart, e = document.createEvent('HTMLEvents');
        x.value = x.value.slice(0, at) + s + x.value.slice(at);
        x.selectionStart = x.selectionEnd = at + s.length;
        e.initEvent('input', true, false);
        x.dispatchEvent(e);
      });
    }
    function has(s) { return t.ok(function () { return pick('$textarea').value === s || JSON.stringify(pick('$textarea').value); }, 'the text: ' + JSON.stringify(s)); }
    D.put(t, 'notes', 'items', []);
    t.launch('notes').tap('New note').type('Title', 'ST List');
    D.foot(t, 'Checklist');
    has('- [ ] ');
    put('milk'); enter();
    has('- [ ] milk\n- [ ] ');
    put('eggs'); enter(); enter('Enter on the empty one');
    has('- [ ] milk\n- [ ] eggs\n');
    put('1. one'); enter();
    has('- [ ] milk\n- [ ] eggs\n1. one\n2. ');
    enter('Enter on the empty number');
    put('- dot'); enter();
    has('- [ ] milk\n- [ ] eggs\n1. one\n- dot\n- ');
    put('x');
    D.foot(t, 'Checklist');
    has('- [ ] milk\n- [ ] eggs\n1. one\n- dot\n- [ ] x');
    D.foot(t, 'Checklist');
    has('- [ ] milk\n- [ ] eggs\n1. one\n- dot\nx');
    t.tap('More').tap({ text: 'Checklist', 'in': '.sheet' }).noOverlay();
    has('- [ ] milk\n- [ ] eggs\n1. one\n- dot\n- [ ] x');
    t.tap('Done')
      .until(function () { return ST.layer().querySelectorAll('.nts-ck').length === 3; }, 'three boxes to tick')
      .back();
    cleanup(t);
  });

  T('Links: the Link button, the picker (search, an existing note, a new title, Enter), typing [[ opens it, and the No other notes hint', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Hub', ''), note('n2', 'ST Target', 'the target note')]);
    t.launch('notes')
      .tap(/^ST Hub$/)
      .tap('More').see('Links and sketch pages').back().noOverlay();
    D.foot(t, 'Link')
      .see('Link to a note')
      .ok(function () { return D.titles().join('|') === 'ST Target'; }, 'the other note is offered, not this one')
      .type('Search, or a new title', 'ST Targ')
      .see('ST Target')
      .tap(/^ST Target$/)
      .noOverlay()
      .ok(function () { return pick('$textarea').value === '[[ST Target]]'; }, 'the link was inserted')
      .kv('notes', 'items', function (v) { var n = byTitle(v, 'ST Hub'); return n && n.body === '[[ST Target]]'; })
      // typing [[ opens the picker; a new title links a note to write later
      .type('$textarea', ' and [[', { append: true })
      .see('Link to a note')
      .type('Search, or a new title', 'ST Later')
      .see('A new note: link it now, write it later')
      .tap('New note: ST Later')
      .noOverlay()
      .ok(function () { return pick('$textarea').value === '[[ST Target]] and [[ST Later]]'; }, 'the [[ was completed')
      // Enter picks what was typed
      .tap('More')
      .tap('Link to a note…')
      .type('Search, or a new title', 'ST Third', { enter: true })
      .noOverlay()
      .ok(function () { return / \[\[ST Third\]\]$/.test(pick('$textarea').value); }, 'Enter linked the typed title, with a space before it')
      .tap('More').see('Links and sketch pages (3)').back().noOverlay();
    D.foot(t, 'Link')
      .tap('$.scrim', 'tap outside the picker')
      .noOverlay()
      .ok(function () { return (pick('$textarea').value.match(/\[\[/g) || []).length === 3; }, 'closing the picker inserts nothing')
      .kv('notes', 'items', function (v) { var n = byTitle(v, 'ST Hub'); return n && n.body === '[[ST Target]] and [[ST Later]] [[ST Third]]'; })
      .back();
    // with no other note the picker says how to link one
    D.put(t, 'notes', 'items', [note('n9', 'ST Alone', '')]);
    t.launch('notes')
      .tap(/^ST Alone$/);
    D.foot(t, 'Link')
      .see('No other notes yet. Type a title to link a note you will write later.')
      .tap('$.scrim', 'tap outside the picker')
      .back();
    cleanup(t);
  });

  T('Links page: links out (open one, write a missing one), Linked from, the empty page; backlinks under the note', function (t) {
    D.put(t, 'notes', 'items', [
      note('n1', 'ST Hub', 'See [[ST Target]] and [[ST Missing]]'),
      note('n2', 'ST Target', 'target text'),
      note('n3', 'ST Fan', '- [ ] [[ST Target]] soon')
    ]);
    t.launch('notes')
      .tap(/^ST Hub$/)
      .tap('More').tap('Links and sketch pages (2)')
      .see('This note links to')
      .ok(function () { return /^Links.*ST Hub/.test(D.bar()); }, 'the Links page names the note')
      .see('Not written yet. Tap to write it.')
      .tap(/^ST Target$/)
      .ok(function () { return pick('$.pad h1').textContent === 'ST Target'; }, 'the linked note opened')
      .tap('More').tap('Links and sketch pages (2)')
      .see('Linked from')
      .see('ST Fan')
      .see('ST Target soon')
      .tap(/^ST Fan$/)
      .ok(function () { return pick('$.pad h1').textContent === 'ST Fan'; }, 'the backlink opened the linking note')
      .back().back().back()
      .ok(function () { return /^Links.*ST Hub/.test(D.bar()); }, 'back on Hub’s Links page')
      .tap(/^ST Missing$/)
      .ok(function () { return /New note/.test(D.bar()) && pick('$input[placeholder=Title]').value === 'ST Missing'; }, 'a new note with the missing title')
      .until(function () { return document.activeElement === pick('$textarea'); }, 'the text has the caret')
      .type('$textarea', 'now written', { blur: true })
      .back()
      .see('ST Target')
      .notSee('Not written yet')
      .back()
      .back();
    // backlinks under the note
    t.tap(/^ST Target$/)
      .see('Linked from')
      .see('ST Fan')
      .tap(/^ST Fan$/)
      .ok(function () { return pick('$.pad h1').textContent === 'ST Fan'; }, 'it opens the note')
      .back()
      .back();
    // a note with no links
    t.tap('New note')
      .type('Title', 'ST Lonely', { blur: true })
      .tap('More').tap('Links and sketch pages')
      .see('No links yet')
      .tap('Back')
      .back();
    cleanup(t);
  });

  T('Links in a note: an existing one opens its note, a missing one offers to write it (Cancel, Write it)', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Hub', 'Go to [[ST Target]] or [[ST Nowhere]]'), note('n2', 'ST Target', 't')]);
    t.launch('notes')
      .tap(/^ST Hub$/)
      .ok(function () { var l = ST.layer().querySelectorAll('.nts-wl'); return l.length === 2 && !/missing/.test(l[0].className) && /missing/.test(l[1].className); }, 'one solid link, one dashed');
    D.click(t, '.nts-wl:not(.missing)', 'tap the link to ST Target')
      .ok(function () { return pick('$.pad h1').textContent === 'ST Target'; }, 'the linked note opened')
      .back();
    D.click(t, '.nts-wl.missing', 'tap the link to ST Nowhere')
      .see('Write “ST Nowhere”?')
      .tap('Cancel')
      .noOverlay();
    D.click(t, '.nts-wl.missing', 'tap the link to ST Nowhere again')
      .tap('Write it')
      .ok(function () { return /New note/.test(D.bar()) && pick('$input[placeholder=Title]').value === 'ST Nowhere'; }, 'a new note with that title')
      .type('$textarea', 'exists now', { blur: true })
      .back()
      .until(function () { var l = ST.layer().querySelectorAll('.nts-wl.missing'); return l.length === 0; }, 'the link is solid now')
      .kv('notes', 'items', function (v) { return v && v.length === 3 && !!byTitle(v, 'ST Nowhere'); });
    cleanup(t);
  });

  T('Rename: links to a note follow its new title', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST One', 'to [[ST Two]]'), note('n2', 'ST Two', 'two'), note('n3', 'ST Three', '[[st two]] lower case')]);
    t.launch('notes')
      .tap(/^ST Two$/)
      .tap('Write')
      .type('Title', 'ST Deux', { blur: true })
      .back()
      .toast('Updated the links in 2 notes')
      .kv('notes', 'items', function (v) {
        return v && byTitle(v, 'ST One').body === 'to [[ST Deux]]' && byTitle(v, 'ST Three').body === '[[ST Deux]] lower case' && !!byTitle(v, 'ST Deux');
      });
    cleanup(t);
  });

  T('Sketch pages: from the footer and the menu, listed on Links and under the note, opened from there; delete keeps them in Sketch', function (t) {
    var noteId = 'nsk';
    function draw(t2) {
      return t2.until(function () { return KOS.shell.current === 'sketch' && !!document.querySelector('#view .page .sk-wrap canvas'); }, 'Sketch opened on top', 8000)
        .wait(300)
        .step('draw a stroke', function (done) {
          var cvs = document.querySelectorAll('#view .page .sk-wrap canvas'), cv = cvs[cvs.length - 1];
          var r = cv.getBoundingClientRect();
          ST.mouse(cv, 'mousedown', r.left + 40, r.top + 40);
          ST.mouse(cv, 'mousemove', r.left + 90, r.top + 80);
          ST.mouse(cv, 'mousemove', r.left + 140, r.top + 60);
          ST.mouse(cv, 'mouseup', r.left + 140, r.top + 60);
          setTimeout(function () { done(); }, 200);
        })
        .back()
        .until(function () { return KOS.shell.current === 'notes'; }, 'back in Notes');
    }
    D.put(t, 'notes', 'items', [note(noteId, 'ST Sketchy', 'has drawings')]);
    t.launch('notes')
      .tap(/^ST Sketchy$/)
      .tap('Write');
    D.foot(t, 'Sketch');
    draw(t)
      .tap('More')
      .see('Links and sketch pages (1)')
      .tap('Add a sketch page');
    draw(t)
      .step('both sketch pages belong to the note', function (done) {
        KOS.kv('sketch').get('items', function (e, l) {
          var mine = (l || []).filter(function (s) { return s.note === noteId; });
          done(mine.length === 2 && mine[0].title === 'ST Sketchy' && mine[1].title === 'ST Sketchy (2)' ? null : 'sketch pages: ' + JSON.stringify(mine.map(function (s) { return s.title; })));
        }, []);
      })
      .tap('More').tap('Links and sketch pages (2)')
      .see('Sketch pages')
      .see('ST Sketchy (2)')
      .see('1 stroke')
      .tap(/^ST Sketchy \(2\)$/)
      .until(function () { return KOS.shell.current === 'sketch'; }, 'the sketch page opened')
      .back()
      .until(function () { return KOS.shell.current === 'notes'; }, 'back in Notes')
      .tap('Add a sketch page');
    // a third from the Links page (no stroke: an empty page is not kept)
    t.until(function () { return KOS.shell.current === 'sketch'; }, 'Sketch opened from Links')
      .back()
      .until(function () { return KOS.shell.current === 'notes'; }, 'back in Notes')
      .tap('Back')
      .tap('Done')
      .see('Sketch pages')
      .tap(/^ST Sketchy$/)
      .until(function () { return KOS.shell.current === 'sketch'; }, 'the sketch page opened from the note')
      .back()
      .until(function () { return KOS.shell.current === 'notes'; }, 'back in Notes')
      .back()
      .see('2 sketch pages')
      .tap(/^ST Sketchy$/)
      .tap('More')
      .tap('Delete note')
      .see('Its 2 sketch pages stay in Sketch.')
      .tap('Delete')
      .see('No notes yet')
      .kv('notes', 'items', function (v) { return v && v.length === 0; })
      .step('the sketch pages stay, as ordinary sketches', function (done) {
        KOS.kv('sketch').get('items', function (e, l) {
          var mine = (l || []).filter(function (s) { return /^ST Sketchy/.test(s.title); });
          done(mine.length === 2 && !mine[0].note && !mine[1].note ? null : JSON.stringify(mine));
        }, []);
      });
    // the empty Links page's button adds a sketch page too
    t.tap('New note')
      .type('Title', 'ST Empty links', { blur: true })
      .tap('More').tap('Links and sketch pages')
      .see('No links yet')
      .tap('Add a sketch page')
      .until(function () { return KOS.shell.current === 'sketch'; }, 'Sketch opened from the empty Links page')
      .back()
      .until(function () { return KOS.shell.current === 'notes'; }, 'back in Notes');
    cleanup(t);
  });

  T('Save as text file writes <title>.txt into Your files › Notes', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST File: a/b', 'line one\nline two')]);
    t.launch('notes')
      .tap(/^ST File: a\/b$/)
      .tap('More')
      .tap('Save as text file')
      .toast('Saved in Your files › Notes')
      .api('GET', '/api/fs/read?path=' + encodeURIComponent('kindleos/user/Notes/ST File a b.txt'), null, function (d) {
        return d === 'ST File: a/b\n\nline one\nline two' || JSON.stringify(d);
      }, { text: true })
      .api('POST', '/api/fs/delete', { path: 'kindleos/user/Notes/ST File a b.txt' });
    cleanup(t);
  });

  T('Delete: Cancel keeps the note, Delete removes it', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Doomed', 'bye'), note('n2', 'ST Keeper', 'stay')]);
    t.launch('notes')
      .tap(/^ST Doomed$/)
      .tap('More')
      .tap('Delete note')
      .see('Delete note?')
      .tap('Cancel')
      .noOverlay()
      .tap('More')
      .tap('Delete note')
      .tap('Delete')
      .until(function () { return D.titles().join('|') === 'ST Keeper'; }, 'only Keeper is left')
      .kv('notes', 'items', function (v) { return v && v.length === 1 && v[0].title === 'ST Keeper'; });
    cleanup(t);
  });

  T('A change made elsewhere shows up when Notes opens', function (t) {
    D.put(t, 'notes', 'items', [note('n1', 'ST Cached', 'old')]);
    D.elsewhere(t, 'notes', 'items', [note('n1', 'ST Cached', 'old'), note('n2', 'ST From elsewhere', 'new')]);
    t.launch('notes')
      .until(function () { return D.titles().indexOf('ST From elsewhere') >= 0; }, 'the other note appears')
      .ok(function () { return /2 notes/.test(D.bar()); }, '2 notes');
    cleanup(t);
  });

  T('Find finds a note by its text and opens it; the Home widget’s way (open by id) works', function (t) {
    D.put(t, 'notes', 'items', [note('nf', 'ST Findable', 'a quokka was here')]);
    t.step('open Find', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .see('Type at least two letters to search every app at once, or a command')
      .tap('Back')
      .ok(function () { return KOS.shell.current !== '__find'; }, 'Back left Find')
      .step('open Find again', function (done) { KOS.shell.openFind(); setTimeout(function () { done(); }, 300); })
      .type('Search apps, notes, tasks, events…', 'quokka')
      .see('Notes')
      .see('ST Findable')
      .tap(/^ST Findable$/)
      .until(function () { return KOS.shell.current === 'notes'; }, 'Notes opened')
      .ok(function () { return pick('$.pad h1').textContent === 'ST Findable'; }, 'the note opened')
      .back()
      .see('ST Findable')
      // opened by id with only: the list is skipped, Back leaves Notes
      .launch('notes', { id: 'nf', only: true })
      .ok(function () { return pick('$.pad h1').textContent === 'ST Findable'; }, 'the note opened directly')
      .back()
      .ok(function () { return KOS.shell.current !== 'notes'; }, 'Back left Notes');
    cleanup(t);
  });
  // ST.qrShows(t, text, what): the QR code on screen (KOS.qrView's boxes)
  // is the kernel's encoding of text, module by module (also Settings' Wi-Fi)
  ST.qrShows = function (t, text, what) {
    return t.step(what || 'the QR code holds ' + text, function (done) {
      var end = Date.now() + 8000;
      (function poll() {
        var cv = ST.layer().querySelector('.qr-code');
        if (!cv) {
          if (Date.now() > end) return done('no QR code on screen (' + ST.textIn().slice(0, 120) + ')');
          return setTimeout(poll, 150);
        }
        KOS.post('/api/qr', { text: typeof text === 'function' ? text() : text }, function (err, q) {
          if (err) return done('/api/qr: ' + err.message);
          // the boxes back into modules (boxes, not a canvas: sharp on the Kindle)
          var n = q.rows.length, unit = +cv.getAttribute('data-unit'), quiet = +cv.getAttribute('data-quiet'), dark = {}, cr = KOS.ui.canvasRatio();
          if (unit * cr < 2) return done('the modules are ' + unit * cr + ' device px: too small to scan');
          var bars = cv.querySelectorAll('i');
          for (var i = 0; i < bars.length; i++) {
            var s = bars[i].style, bx = parseFloat(s.left) / unit - quiet, by = parseFloat(s.top) / unit - quiet, bw = parseFloat(s.width) / unit;
            if (bx !== Math.floor(bx) || by !== Math.floor(by) || bw !== Math.floor(bw)) return done('a box off the module grid');
            for (var k = 0; k < bw; k++) dark[(bx + k) + ',' + by] = 1;
          }
          for (var y = -4; y < n + 4; y++) {
            for (var x = -4; x < n + 4; x++) {
              var want = x >= 0 && y >= 0 && x < n && y < n && q.rows[y].charAt(x) === '1';
              if (!!dark[x + ',' + y] !== want) return done('module ' + x + ',' + y + ' is ' + (dark[x + ',' + y] ? 'dark' : 'light') + (x < 0 || y < 0 || x >= n || y >= n ? ' (the quiet zone)' : ''));
            }
          }
          var r = cv.getBoundingClientRect(), b = ST.layer().querySelector('.body').getBoundingClientRect();
          if (Math.abs((r.left - b.left) - (b.right - r.right)) > 0.6) return done('not centred: ' + (r.left - b.left) + ' / ' + (b.right - r.right));
          done();
        });
      })();
    });
  };

  T('Show as QR code: a link in the note, the whole note (its title first), and one too long for a code', function (t) {
    D.put(t, 'notes', 'items', [
      note('nq1', 'ST Ferry', 'Times: https://example.com/ferry/nafplio.\nAnd https://example.org/hotel'),
      note('nq2', 'ST Long', new Array(30).join('a long line '))
    ]);
    t.launch('notes', { id: 'nq1', only: true })
      .tap('More')
      .tap('Show as QR code')
      .see('The whole note').see('example.com/ferry/nafplio').see('example.org/hotel')
      .tap('example.com/ferry/nafplio')
      .until(function () { return D.bar() === 'QR code ST Ferry'; }, 'the QR code page, for the note')
      .see('https://example.com/ferry/nafplio');
    ST.qrShows(t, 'https://example.com/ferry/nafplio', 'the link, without the full stop after it');
    t.back()
      .tap('More')
      .tap('Show as QR code')
      .tap('example.org/hotel')
      .see('https://example.org/hotel');
    ST.qrShows(t, 'https://example.org/hotel', 'the second link');
    t.back()
      .tap('More')
      .tap('Show as QR code')
      .tap('The whole note')
      .see('Scan with a phone’s camera to take the note');
    ST.qrShows(t, 'ST Ferry\n\nTimes: https://example.com/ferry/nafplio.\nAnd https://example.org/hotel', 'the whole note, its title first');
    t.back().back()
      .launch('notes', { id: 'nq2', only: true })
      .tap('More')
      .tap('Show as QR code')
      .see('No QR code')
      .see('A QR code holds about 200 characters; this is longer. Send it with Beam, or save it as a text file, instead.')
      .ok(function () { return !ST.layer().querySelector('.qr-code'); }, 'no code drawn')
      .back();
    cleanup(t);
  }, { timeout: 300000 }); // three QR codes read back pixel by pixel: over 120 s on the Kindle

  T('History: a version each time the editor closes (not twice the same, the last 20), Restore this version, the current one, gone with the note', function (t) {
    var hist = function (check) { return t.kv('notes', 'hist-hn1', check); };
    D.put(t, 'notes', 'items', [{ id: 'hn1', title: 'ST Draft', body: 'one', tags: [], created: 1, updated: Date.now() - 3600000 }]);
    D.del(t, 'notes', 'hist-hn1');
    t.launch('notes').tap(/^ST Draft/);
    hist(function (v) { return v && v.length === 1 && v[0].body === 'one'; });   // as it was when opened
    t.tap('Write').type('$textarea', 'one two')
      .back();
    hist(function (v) { return v && v.length === 2 && v[1].body === 'one two'; });
    t.tap(/^ST Draft/).back();
    hist(function (v) { return v && v.length === 2; });                            // unchanged: no new version
    t.tap(/^ST Draft/)
      .tap('More')
      .tap('History')
      .until(function () { return D.bar() === 'History ST Draft' && D.titles().length === 2; }, 'two versions')
      .see('A version is kept each time you close the note (the last 20).')
      .ok(function () {
        var subs = ST.layer().querySelectorAll('.r-sub');
        return ST.norm(subs[0].textContent) === 'This version · 2 words · ST Draft' && ST.norm(subs[1].textContent) === '1 word · ST Draft';
      }, 'newest first; the current one says so')
      .ok(function () { return /^Today, \d\d:\d\d$/.test(D.titles()[0]); }, 'when, in words');
    A_tapRow(t, 1);
    // the first version is an hour old: "Yesterday" in a run's first hour
    // after midnight (the Kindle's overnight run, 2026-12-22)
    t.until(function () { return /^Version (Today|Yesterday), /.test(D.bar()); }, 'the old version')
      .ok(function () { return ST.norm(ST.layer().querySelector('.nts-ver').textContent) === 'one'; }, 'its text, read-only')
      .tap('Restore this version')
      .toast(/^Restored the version from (Today|Yesterday), /)
      .until(function () { return /^Note/.test(D.bar()) && ST.norm((pick('$.md') || {}).textContent || '') === 'one'; }, 'back in the note, restored')
      .kv('notes', 'items', function (v) { return v && v[0].body === 'one'; });
    hist(function (v) { return v && v.length === 3 && v[2].body === 'one' && v[1].body === 'one two'; }); // the one replaced stays
    t.tap('More').tap('History');
    A_tapRow(t, 0);
    t.see('This is how the note is now.')
      .ok(function () { return !pick('Restore this version'); }, 'nothing to restore for the current one')
      .back().back().back();
    // the last 20 only
    D.put(t, 'notes', 'hist-hn1', function () {
      var l = [];
      for (var i = 0; i < 20; i++) l.push({ at: Date.now() - (30 - i) * 60000, title: 'ST Draft', body: 'v' + i });
      return l;
    });
    t.tap(/^ST Draft/).tap('Write').type('$textarea', 'newest').back();
    hist(function (v) { return v && v.length === 20 && v[0].body === 'v1' && v[19].body === 'newest'; });
    // deleted: History waits with the note in the bin, and goes when the bin lets go
    t.tap(/^ST Draft/).tap('More').tap('Delete note').tap('Delete');
    hist(function (v) { return v && v.length === 20; });
    t.step('empty the bin', function (done) { KOS.bin.empty('notes', function () { done(); }); })
      .step('History went with it', function (done) {
        setTimeout(function () { KOS.get('/api/kv/notes/hist-hn1', function (err, v) { done(!v ? null : 'still kept: ' + JSON.stringify(v).slice(0, 80)); }); }, 300);
      });
    cleanup(t);
  });
  // taps the n-th row of the top layer
  function A_tapRow(t, n) {
    return t.step('tap row ' + (n + 1), function (done) {
      var r = ST.layer().querySelectorAll('.list .row')[n];
      if (!r) return done('no row ' + (n + 1));
      r.click();
      setTimeout(function () { done(); }, 250);
    });
  }
})();

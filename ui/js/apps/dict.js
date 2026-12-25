/*
 * Dictionary — look words up without Wi-Fi in dictionaries kept on the
 * Kindle (kernel/dict.go), and in Wiktionary when none of them has the word.
 *
 * The start page: a search field that suggests words as you type, the words
 * you saved and the last ones looked up. A word's page shows what every
 * dictionary says, the one you put first at the top; a form ("ran") opens its
 * word ("run"). "Dictionaries" lists those on the Kindle (which one answers
 * first, updates, removal) and the ones there are to download, by language,
 * with their words, size and date said before; several can download at once,
 * each with its progress and a Stop. A language whose letters the Kindle's
 * own fonts can't draw isn't offered.
 *
 * kv dict:
 *   saved    [{ w, lang, m, at }]     m: its first meaning
 *   recent   [{ w, lang, m, at }]     the last 30
 * setting dict.order: the dictionaries' ids, the one that answers first first
 *
 * Opens with params {word, lang} (a word, alone: Back leaves), {q} (a
 * search) or {get: true} (Dictionaries). Every page where text is held uses
 * KOS.dict: { look(word, lang, cb, only), first(answer), open(word, lang),
 * formText(asked, of), draws(lang), langName(code) }.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var KEEP = 30;

  function db() { return KOS.kv('dict'); }
  function trim(s) { return String(s || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }
  function num(n) { return String(Math.round(n || 0)).replace(/(\d)(?=(\d{3})+$)/g, '$1,'); }
  function count(n, one, many) { return num(n) + ' ' + (n === 1 ? one : many); }
  function size(n) {
    n = n || 0;
    if (n < 1048576) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n < 104857600 ? Math.round(n / 104857.6) / 10 : Math.round(n / 1048576)) + ' MB';
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function month(ymd) { return KOS.wiki ? KOS.wiki.monthOf(ymd) : String(ymd || ''); }
  function facts(m) { return [count(m.words, 'word', 'words'), size(m.size), month(m.date)].join(' · '); }
  function rtl(lang) { return /^(ar|fa|he|ur|ps|yi)$/.test(lang || ''); }

  // ------------------------------------------------------------ what the Kindle can draw

  // one letter of each script that isn't Latin
  var LETTERS = { el: '\u03BE', grc: '\u1F04', ru: '\u0436', uk: '\u0457', bg: '\u0436', be: '\u045E', sr: '\u0452', mk: '\u0453', mn: '\u04E9', kk: '\u049B',
    ar: '\u0639', fa: '\u067E', ur: '\u0679', ps: '\u0693', he: '\u05E9', yi: '\u05E9', hi: '\u0915', mr: '\u0933', ne: '\u0915', sa: '\u0915', bn: '\u0995',
    pa: '\u0A15', gu: '\u0A95', ta: '\u0B95', te: '\u0C15', kn: '\u0C95', ml: '\u0D15', si: '\u0D9A', th: '\u0E01', lo: '\u0E81', my: '\u1000', km: '\u1780',
    bo: '\u0F40', ka: '\u10E5', hy: '\u0561', am: '\u12A0', ja: '\u3042', zh: '\u6F22', yue: '\u6F22', ko: '\uD55C', vi: '\u1EC7' };
  var drawn = {}, noGlyph = null;
  // a letter as pixels, in the font pages are read in
  function pixels(ch) {
    var c = document.createElement('canvas'), out = '', i;
    c.width = c.height = 48;
    var g = c.getContext('2d');
    g.font = '30px "Bookerly","Caecilia",Georgia,serif';
    g.fillText(ch, 8, 36);
    var d = ui.imageData(g, 0, 0, 48, 48).data;
    for (i = 3; i < d.length; i += 4) out += d[i] > 110 ? '1' : '0';
    return out;
  }
  function draws(lang) {
    var ch = LETTERS[lang];
    if (!ch) return true;
    if (drawn[ch] === undefined) {
      // a letter no font has is drawn as an empty box, or not at all
      if (noGlyph === null) noGlyph = pixels('\u0378');
      var p = pixels(ch);
      drawn[ch] = p.indexOf('1') >= 0 && p !== noGlyph;
    }
    return drawn[ch];
  }

  // ------------------------------------------------------------ looking up

  function first(d) {
    var r = d && d.results && d.results[0], e = r && r.entries[0];
    return e ? { w: e.w, p: e.p || '', i: e.i || '', of: e.of || '', g: e.s[0].g, l: e.s[0].l || '', from: r.from, name: r.name } : null;
  }
  // cb(err, {q, results, online}). The Kindle's own dictionaries first; when
  // none has the word, Wiktionary (not with only: true).
  function look(word, lang, cb, only) {
    var qs = '?q=' + encodeURIComponent(word) + '&lang=' + encodeURIComponent(lang || '');
    KOS.get('/api/dict/lookup' + qs, function (err, d) {
      if (err) return cb(err);
      if (d.results.length || only) return cb(null, d);
      KOS.get('/api/dict/online' + qs, function (err2, o) {
        if (err2) { err2.packs = d.packs; return cb(err2); }
        o.online = true;
        o.packs = d.packs;
        cb(null, o);
      }, { timeout: 45000 });
    });
  }
  // "“ran” is its past", said under "run"
  function formText(asked, of) {
    return '“' + asked + '” is ' + (of === 'form' ? 'a form of this word' : of === 'alternative' ? 'another way to write it' : 'its ' + of);
  }
  function open(word, lang) { KOS.shell.launch('dict', { word: word, lang: lang || '' }, { stack: true }); }
  function langName(code) { return KOS.wiki ? KOS.wiki.langName(code) : String(code || '').toUpperCase(); }
  KOS.dict = { look: look, first: first, open: open, formText: formText, draws: draws, langName: langName };

  KOS.find.register(function (term, add) {
    var seen = {};
    U.each([['saved', 'bookmark'], ['recent', 'dictionary']], function (src) {
      U.each(db().peek(src[0], []) || [], function (x) {
        if (seen[x.w] || x.w.toLowerCase().indexOf(term) < 0) return;
        seen[x.w] = true;
        add({ group: 'Dictionary', icon: src[1], title: x.w, sub: (src[0] === 'saved' ? 'Saved · ' : '') + (x.m || 'A word you looked up'), app: 'dict', params: { word: x.w, lang: x.lang } });
      });
    });
  });

  function injectCss() {
    if (document.getElementById('dc-css')) return;
    var serif = 'font-family:"Bookerly","Caecilia",Georgia,serif;';
    var css =
      '.dc-e{padding:0 0 1rem}' +
      '.dc-e + .dc-e{padding-top:1rem;border-top:1px dotted #777}' +
      '.dc-w{' + serif + 'font-size:1.5rem;font-weight:bold;line-height:1.25;word-wrap:break-word}' +
      '.dc-p{line-height:1.4;color:#444;margin-top:0.15rem}' +
      '.dc-p .dc-i{' + serif + 'white-space:nowrap}' +
      '.dc-f{font-size:0.85rem;line-height:1.4;color:#444;margin-top:0.15rem}' +
      '.dc-s{display:table;width:100%;table-layout:fixed;margin-top:0.7rem;' + serif + 'line-height:1.45}' +
      '.dc-s > div{display:table-cell;vertical-align:baseline;word-wrap:break-word}' +
      '.dc-s > .dc-n{width:1.9rem;font-weight:bold}' +
      '.dc-s.dc-one > .dc-n{display:none}' +
      '.dc-l{font-style:italic}' +
      '.dc-x{color:#444;font-style:italic;margin-top:0.2rem}' +
      '.dc-note{margin:0 0 1rem}' +
      '.dc-end{margin-top:1.1rem}' +
      '.dc-card h2{margin:0 0 0.2rem;font-size:1rem}' +
      '.dc-card .btn{margin-top:0.8rem}' +
      '.dc-card .meter{margin-top:0.8rem}' +
      '.dc-src{margin-top:0.2rem}' +
      '.btn.dc-get{margin-top:1.1rem}' +
      '.dc-bad{font-weight:bold;margin-top:0.5rem}' +
      'body.t-ink .dc-p,body.t-ink .dc-f,body.t-ink .dc-x{color:#bbb}' +
      'body.t-contrast .dc-p,body.t-contrast .dc-f,body.t-contrast .dc-x{color:#000}' +
      'body.t-contrast .dc-e + .dc-e{border-top:2px solid #000}';
    var s = document.createElement('style');
    s.id = 'dc-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'dict', name: 'Dictionary', icon: 'dictionary', category: 'reading',
    description: 'Look words up, without Wi‑Fi too',
    open: function (ctx) {
      injectCss();
      var store = ctx.kv, want = ctx.params || {};
      var info = { packs: [], jobs: [], freeMB: 0, catalog: false }, ready = false, dirty = false;
      var words = null, term = '', seq = 0;
      var listeners = []; // the open pages that show downloads

      function loadInfo(cb) {
        KOS.get('/api/dict', function (err, d) {
          if (!err && d) { info = d; ready = true; }
          if (cb) cb(err);
        });
      }
      function onDict(d) {
        if (!d) return;
        // a step of a download changes one line; anything else is asked anew
        if (d.state === 'getting' || d.state === 'checking') {
          var known = false;
          U.each(info.jobs, function (j) { if (j.id === d.id) { j.state = d.state; j.done = d.done; j.total = d.total; known = true; } });
          if (known) { U.each(listeners, function (f) { f(d); }); return; }
        }
        loadInfo(function () { U.each(listeners, function (f) { f(null); }); render(); });
      }
      KOS.events.on('dict', onDict);

      // ---------------------------------------------------------- the start page

      var p = ui.page({ title: 'Dictionary', actions: [{ icon: 'more', label: 'More', onclick: more }] });
      var q = ui.input('', 'Look up a word');
      q.setAttribute('aria-label', 'Look up a word');
      var box = ui.searchField(q);
      p.body.appendChild(box);

      function more() {
        ui.menu('Dictionary', [
          !KOS.kids.on() && { icon: 'dictionary', label: 'Dictionaries', onclick: manage },
          (store.peek('recent', []) || []).length > 0 && { icon: 'trash', label: 'Clear recent words', onclick: function () {
            store.put('recent', []);
            ui.toast('Recent words cleared');
            render();
          } }
        ]);
      }

      var ask = U.debounce(function () {
        var mine = ++seq, t = trim(q.value);
        if (!t) return;
        KOS.get('/api/dict/suggest?q=' + encodeURIComponent(t), function (err, d) {
          if (mine !== seq || trim(q.value) !== t) return;
          words = err || !d ? [] : d.words;
          render();
        });
      }, 250);
      function typed(e) {
        var t = trim(q.value);
        if (e && e.type === 'keyup' && e.keyCode === 13) { if (t) wordPage(t, ''); return; }
        if (t === term) return;
        var had = !!term;
        term = t;
        if (!t) { seq++; words = null; return render(); }
        if (!had) { words = null; render(); }
        else if (box.nextSibling) firstRow().textContent = 'Look up “' + t + '”';
        ask();
      }
      q.addEventListener('keyup', typed, false);
      q.addEventListener('input', typed, false);
      function firstRow() { return p.body.querySelector('.dc-ask .r-title') || h('div'); }

      function render() {
        dirty = false;
        while (p.body.lastChild !== box) p.body.removeChild(p.body.lastChild);
        var b = p.body, t = trim(q.value);
        p.setTitle('Dictionary', ready && info.packs.length ? count(info.packs.length, 'dictionary', 'dictionaries') : '');
        if (t) {
          var l = h('div', { cls: 'list' }), many = {}, langs = 0;
          l.appendChild(ui.row({ icon: 'search', title: 'Look up “' + t + '”', cls: 'dc-ask', chevron: true, onclick: function () { wordPage(trim(q.value), ''); } }));
          U.each(words || [], function (w) { if (!many[w.from]) { many[w.from] = true; langs++; } });
          U.each(words || [], function (w) {
            l.appendChild(ui.row({ icon: 'dictionary', title: w.w, end: langs > 1 ? nameOf(w.from) : undefined, chevron: true, onclick: function () { wordPage(w.w, w.from); } }));
          });
          b.appendChild(l);
          return p.refreshPager();
        }
        if (ready && !info.packs.length && info.catalog && !KOS.kids.on()) {
          var job = info.jobs[0];
          var card = ui.action(job ? { eyebrow: 'Dictionaries', title: job.state === 'failed' ? 'A download has stopped' : 'Downloading a dictionary', sub: job.name, icon: 'download', onclick: manage } :
            { eyebrow: 'Without Wi‑Fi', title: 'Get a dictionary', sub: 'Pick your languages. Words then open at once, with Wi‑Fi off.', icon: 'download', onclick: manage });
          card.style.marginTop = '1.1rem';
          b.appendChild(card);
        }
        section(b, 'Saved', store.peek('saved', []) || [], 'bookmark', 'Save a word to find it again here');
        section(b, 'Recent', store.peek('recent', []) || [], 'dictionary', 'Words you look up show here');
        p.refreshPager();
      }
      function section(b, title, list, icon, none) {
        b.appendChild(h('div', { cls: 'caps section-title', text: title }));
        var l = h('div', { cls: 'list' });
        if (!list.length) l.appendChild(ui.row({ icon: icon, title: none, titleWrap: true, cls: 'quiet' }));
        U.each(list, function (x) { l.appendChild(ui.row({ icon: icon, title: x.w, sub: x.m, chevron: true, onclick: function () { wordPage(x.w, x.lang); } })); });
        b.appendChild(l);
      }
      function nameOf(code) {
        var n = '';
        U.each(info.packs, function (m) { if (m.from === code && m.fromName) n = m.fromName; });
        return n || langName(code);
      }

      // ---------------------------------------------------------- a word

      function at(list, w) { for (var i = 0; i < list.length; i++) if (list[i].w === w) return i; return -1; }
      function remember(w, lang, m) {
        var l = (store.peek('recent', []) || []).slice(), i = at(l, w);
        if (i > -1) l.splice(i, 1);
        l.unshift({ w: w, lang: lang, m: m, at: Date.now() });
        if (l.length > KEEP) l.length = KEEP;
        store.put('recent', l);
        dirty = true;
      }

      function entry(e, asked, from) {
        var el = h('div', { cls: 'dc-e' });
        el.appendChild(h('div', { cls: 'dc-w', text: e.w, lang: from || null, dir: rtl(from) ? 'rtl' : null }));
        if (e.p || e.i) {
          var line = h('div', { cls: 'dc-p', text: e.p ? cap(e.p) : '' });
          if (e.i) {
            if (e.p) line.appendChild(document.createTextNode('  '));
            line.appendChild(h('span', { cls: 'dc-i', text: e.i }));
          }
          el.appendChild(line);
        }
        if (e.of) el.appendChild(h('div', { cls: 'dc-f', text: KOS.dict.formText(asked, e.of) }));
        else if (e.f) el.appendChild(h('div', { cls: 'dc-f', text: cap(e.f) }));
        U.each(e.s, function (s, i) {
          var text = h('div');
          if (s.l) { text.appendChild(h('span', { cls: 'dc-l', text: cap(s.l) + '.' })); text.appendChild(document.createTextNode(' ')); }
          text.appendChild(document.createTextNode(s.g));
          if (s.x) text.appendChild(h('div', { cls: 'dc-x', text: '“' + s.x + '”' }));
          el.appendChild(h('div', { cls: 'dc-s' + (e.s.length === 1 ? ' dc-one' : '') }, [h('div', { cls: 'dc-n', text: String(i + 1) }), text]));
        });
        return el;
      }

      function wordPage(word, lang) {
        var wp = ui.page({ title: word, subtitle: 'Looking it up…' });
        var main = null, closed = false;
        ui.words(wp.body, { page: wp, from: function () { return main ? main.w + ', Dictionary' : ''; }, when: function () { return !!main; } });
        function isSaved() { return main && at(store.peek('saved', []) || [], main.w) > -1; }
        function actions() {
          wp.setActions([
            KOS.apps.get('wiki') && KOS.kids.allows('wiki') && { icon: 'wiki', label: 'Look up in Wikipedia', onclick: function () { KOS.shell.launch('wiki', { q: main ? main.w : word }, { stack: true }); } },
            main && { icon: 'bookmark', label: isSaved() ? 'Remove from Saved' : 'Save this word', on: isSaved(), onclick: function () {
              var l = (store.peek('saved', []) || []).slice(), i = at(l, main.w);
              if (i > -1) l.splice(i, 1); else l.unshift({ w: main.w, lang: main.from, m: main.g, at: Date.now() });
              store.put('saved', l);
              dirty = true;
              actions();
            } }
          ]);
        }
        function show(d) {
          ui.clear(wp.body);
          main = first(d);
          if (!main) {
            wp.setTitle(word, 'Not found');
            var kept = store.peek('saved', []) || [], i = at(kept, word); // (its dictionary may have been deleted)
            wp.body.appendChild(ui.empty('dictionary', 'No such word', 'Neither your dictionaries nor Wiktionary has “' + word + '”.',
              i < 0 ? null : { icon: 'trash', label: 'Remove from Saved', onclick: function () {
                store.put('saved', kept.filter(function (x, n) { return n !== i; }));
                dirty = true;
                ui.toast('Removed from Saved');
                KOS.shell.back(true);
              } }));
            actions();
            return wp.refreshPager();
          }
          wp.setTitle(main.w, d.online ? 'Wiktionary' : d.results.length > 1 ? count(d.results.length, 'dictionary', 'dictionaries') : d.results[0].name);
          U.each(d.results, function (r) {
            // whose words these are: said when there is more than one answer
            if (d.results.length > 1) wp.body.appendChild(h('div', { cls: 'caps section-title', text: d.online ? r.fromName || r.name : r.name }));
            U.each(r.entries, function (e) { wp.body.appendChild(entry(e, d.q, r.from)); });
          });
          if (d.online) {
            wp.body.appendChild(h('div', { cls: 'small muted', text: 'From Wiktionary, under CC\u00A0BY-SA\u00A04.0.' + (d.packs ? ' None of your dictionaries has this word.' : '') }));
          } else {
            wp.body.appendChild(h('button', { cls: 'btn block', text: 'See it in Wiktionary too', onclick: function () { online(); } }));
          }
          remember(main.w, main.from, main.g);
          actions();
          wp.refreshPager();
        }
        function failed(err) {
          wp.setTitle(word, err.refused ? '' : 'Offline');
          ui.clear(wp.body);
          wp.body.appendChild(ui.empty(err.refused ? 'dictionary' : 'wifiOff', 'Not in your dictionaries',
            err.message + (err.packs ? '' : ' With a dictionary on the Kindle, words open without Wi‑Fi.'), { icon: 'refresh', label: 'Try again', onclick: load }));
          if (!err.packs && !KOS.kids.on()) wp.body.appendChild(h('button', { cls: 'btn block dc-get', text: 'Get a dictionary', onclick: manage }));
          actions();
          wp.refreshPager();
        }
        // what Wiktionary says, on a page of its own
        function online() {
          var asked = ui.toast('Asking Wiktionary…', 45000);
          KOS.get('/api/dict/online?q=' + encodeURIComponent(main.w) + '&lang=' + encodeURIComponent(main.from || ''), function (err, d) {
            asked();
            if (closed) return;
            if (err) return ui.alert('Couldn’t ask Wiktionary', err.message);
            if (!d.results.length) return ui.toast('Wiktionary doesn’t have this word');
            var op = ui.page({ title: main.w, subtitle: 'Wiktionary' });
            ui.words(op.body, { page: op, from: main.w + ', Wiktionary' });
            U.each(d.results, function (r) {
              if (d.results.length > 1) op.body.appendChild(h('div', { cls: 'caps section-title', text: r.fromName || r.name }));
              U.each(r.entries, function (e) { op.body.appendChild(entry(e, d.q, r.from)); });
            });
            op.body.appendChild(h('div', { cls: 'small muted', text: 'From Wiktionary, under CC\u00A0BY-SA\u00A04.0.' }));
            ctx.show(op);
          }, { timeout: 45000 });
        }
        function load() {
          ui.clear(wp.body).appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'search', title: 'Looking it up…', cls: 'quiet' })]));
          look(word, lang, function (err, d) {
            if (closed) return;
            if (err) failed(err); else show(d);
          });
        }
        wp.onClose = function () { closed = true; };
        actions();
        ctx.show(wp);
        load();
      }

      // ---------------------------------------------------------- dictionaries: on the Kindle

      function jobOf(id) { var f = null; U.each(info.jobs, function (j) { if (j.id === id) f = j; }); return f; }
      function jobLine(j) {
        if (j.state === 'failed') return j.error || 'The download has failed.';
        if (j.state === 'waiting') return 'Waiting for the others';
        if (j.state === 'checking') return 'Checking it…';
        return size(j.done) + ' of ' + size(j.total);
      }
      function act(what, id, then) {
        KOS.post('/api/dict/' + what, { id: id }, function (err) {
          if (err) ui.alert(what === 'install' ? 'Can’t download' : what === 'stop' ? 'Can’t stop' : 'Can’t remove', err.message);
          loadInfo(function () { U.each(listeners, function (f) { f(null); }); render(); if (then && !err) then(); });
        });
      }
      function listen(page, f) {
        listeners.push(f);
        page.onClose = function () { for (var i = 0; i < listeners.length; i++) if (listeners[i] === f) { listeners.splice(i, 1); break; } };
      }
      // a download's line: how far it is, and Stop
      function meter(j) {
        var fill = h('i', { style: 'width:' + part(j) + '%' });
        var bar = h('div', { cls: 'meter' }, [fill]);
        bar.fill = fill;
        return bar;
      }
      function part(j) { return j.total > 0 ? Math.min(100, Math.floor(j.done / j.total * 100)) : 0; }

      function manage() {
        var mp = ui.page({ title: 'Dictionaries' }), lines = {}, updates = {};
        function draw() {
          lines = {};
          ui.clear(mp.body);
          var b = mp.body;
          mp.setTitle('Dictionaries', info.packs.length ? count(info.packs.length, 'on this Kindle', 'on this Kindle') : '');
          if (info.jobs.length) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'Downloading' }));
            U.each(info.jobs, function (j) { b.appendChild(jobCard(j, j.name, lines)); });
          }
          if (!info.packs.length && !info.jobs.length) {
            b.appendChild(ui.empty('dictionary', 'No dictionary yet', 'Download the languages you read. Words then open at once, with Wi‑Fi off.',
              { icon: 'download', label: 'Choose a language', onclick: getMore }));
            b.appendChild(h('div', { cls: 'small muted dc-end', style: 'text-align:center', text: free() }));
            return mp.refreshPager();
          }
          if (info.packs.length) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'On this Kindle' }));
            var l = h('div', { cls: 'list' });
            U.each(info.packs, function (m, i) {
              l.appendChild(ui.row({ icon: 'dictionary', title: m.name, titleWrap: true, sub: (updates[m.id] ? 'Update available · ' : '') + facts(m), wrap: true, chevron: true, onclick: function () { pack(m, i); } }));
            });
            b.appendChild(l);
            if (info.packs.length > 1) b.appendChild(h('div', { cls: 'small muted dc-end', text: 'The one at the top answers first.' }));
          }
          b.appendChild(h('button', { cls: 'btn primary block dc-get', html: KOS.icon('download') + 'Get more dictionaries', onclick: getMore }));
          b.appendChild(h('div', { cls: 'small muted dc-end', text: free() }));
          mp.refreshPager();
        }
        function free() { return info.freeMB > 0 ? (info.freeMB >= 1024 ? Math.round(info.freeMB / 102.4) / 10 + ' GB' : info.freeMB + ' MB') + ' free on this Kindle.' : ''; }
        function order(ids) { KOS.settings.set('dict.order', ids, function () { loadInfo(draw); }); }
        function pack(m, i) {
          function move(to) {
            var ids = [];
            U.each(info.packs, function (x) { if (x.id !== m.id) ids.push(x.id); });
            ids.splice(to, 0, m.id);
            order(ids);
          }
          ui.sheet(m.name, function (el, close) {
            el.appendChild(h('p', { cls: 'muted', text: facts(m) + (m.forms ? ' · ' + count(m.forms, 'form', 'forms') : '') + '.' + (m.source ? ' From ' + m.source + (m.license ? ', ' + m.license : '') + '.' : '') }));
            function item(icon, label, fn) { el.appendChild(h('button', { cls: 'menu-item hang', html: KOS.icon(icon) + U.esc(label), onclick: function () { close(); fn(); } })); }
            if (updates[m.id]) item('refresh', 'Update it', function () { act('install', m.id); });
            if (i > 0) item('up', 'Let it answer first', function () { move(0); });
            if (i < info.packs.length - 1) item('down', 'Move it down', function () { move(i + 1); });
            item('trash', 'Remove it', function () {
              ui.confirm('Remove this dictionary?', '“' + m.name + '” leaves the Kindle and frees ' + size(m.size) + '. You can download it again.', 'Remove', function () {
                act('remove', m.id, function () { ui.toast('Dictionary removed'); });
              }, true);
            });
          });
        }
        // which ones have a newer version out (asked again after each change)
        function news() {
          if (!info.packs.length || !info.catalog) return;
          KOS.get('/api/dict/catalog', function (err, c) {
            if (err || !c) return;
            var was = JSON.stringify(updates);
            updates = {};
            U.each(c.packs || [], function (o) { if (o.update) updates[o.id] = true; });
            if (was !== JSON.stringify(updates)) draw();
          }, { timeout: 45000 });
        }
        listen(mp, function (d) {
          if (d) { step(lines, d); return; }
          draw();
          news();
        });
        draw();
        ctx.show(mp);
        loadInfo(function () { draw(); news(); });
      }

      // one download as a card; step() then moves its bar without a redraw
      function jobCard(j, title, lines) {
        var say = h('div', { cls: 'small' + (j.state === 'failed' ? ' dc-bad' : ' muted'), text: jobLine(j) });
        var c = h('div', { cls: 'card dc-card' }, [h('h2', { text: title }), say]);
        if (j.state !== 'failed') {
          var bar = meter(j);
          c.appendChild(bar);
          lines[j.id] = { say: say, fill: bar.fill };
          c.appendChild(h('button', { cls: 'btn block', text: 'Stop', onclick: function () { act('stop', j.id, function () { ui.toast('Download stopped'); }); } }));
        } else {
          c.appendChild(h('div', { cls: 'btn-row' }, [
            h('button', { cls: 'btn', text: 'Close', onclick: function () { act('stop', j.id); } }),
            h('button', { cls: 'btn primary', text: 'Try again', onclick: function () { act('install', j.id); } })
          ]));
        }
        return c;
      }
      function step(lines, d) {
        var l = lines[d.id], j = jobOf(d.id);
        if (!l || !j) return;
        var text = jobLine(j), w = part(j) + '%';
        if (l.say.textContent !== text) l.say.textContent = text;
        if (l.fill.style.width !== w) l.fill.style.width = w;
      }

      // ---------------------------------------------------------- dictionaries: to download

      function getMore() {
        var gp = ui.page({ title: 'Get dictionaries', subtitle: '' }), cat = null, err = null, langs = [], left = 0, t = '';
        var gq = ui.input('', 'Find a language');
        gq.setAttribute('aria-label', 'Find a language');
        var gbox = ui.searchField(gq);
        function load(fresh) {
          err = null;
          if (fresh) { cat = null; draw(); }
          KOS.get('/api/dict/catalog' + (fresh ? '?refresh=1' : ''), function (e, c, status) {
            err = e;
            if (err) err.none = status === 404;
            cat = err || !c ? null : c; // (an answer that says no comes with words of its own)
            if (cat && !(cat.packs || []).length) { cat = null; err = { none: true, message: 'The list of dictionaries is empty.' }; }
            sort();
            draw();
          }, { timeout: 45000 });
        }
        function sort() {
          var by = {};
          langs = []; left = 0;
          U.each(cat ? cat.packs : [], function (o) {
            if (!KOS.dict.draws(o.from) || !KOS.dict.draws(o.to)) { left++; return; }
            if (!by[o.from]) { by[o.from] = { code: o.from, name: o.fromName || langName(o.from), own: langName(o.from), packs: [] }; langs.push(by[o.from]); }
            by[o.from].packs.push(o);
          });
          langs.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
          U.each(langs, function (g) { g.packs.sort(function (a, b) { return (a.to === g.code ? 0 : 1) - (b.to === g.code ? 0 : 1) || (a.toName < b.toName ? -1 : 1); }); });
        }
        function draw() {
          var b = gp.body, stays = cat && gbox.parentNode === b; // the field being typed in is never taken out
          while (b.lastChild && !(stays && b.lastChild === gbox)) b.removeChild(b.lastChild);
          if (!cat) {
            if (!err) b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'download', title: 'Getting the list…', cls: 'quiet' })]));
            else if (err.none) b.appendChild(ui.empty('dictionary', 'None to download yet', ui.whole(err.message)));
            else b.appendChild(ui.empty('wifiOff', 'Couldn’t get the list', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
            return gp.refreshPager();
          }
          gp.setTitle('Get dictionaries', count(langs.length, 'language', 'languages'));
          if (!stays) b.appendChild(gbox);
          var l = h('div', { cls: 'list' }), n = 0, w = t.toLowerCase();
          U.each(langs, function (g) {
            if (w && (g.name + ' ' + g.own).toLowerCase().indexOf(w) < 0) return;
            n++;
            var have = 0, to = [];
            U.each(g.packs, function (o) { if (o.installed) have++; to.push(o.to === g.code ? g.name : o.toName || langName(o.to)); });
            l.appendChild(ui.row({ icon: have ? 'check' : 'dictionary', title: g.name, sub: 'Explained in ' + (to.length > 3 ? to.slice(0, 2).join(', ') + ' and ' + (to.length - 2) + ' more' : to.length > 1 ? to.slice(0, -1).join(', ') + ' and ' + to[to.length - 1] : to[0]),
              chevron: true, onclick: function () { language(g); } }));
          });
          if (n) b.appendChild(l);
          else b.appendChild(ui.empty('search', 'No such language', 'There is no dictionary for “' + t + '” to download.'));
          if (left && !w) b.appendChild(h('div', { cls: 'small muted dc-end', text: count(left, 'dictionary is', 'dictionaries are') + ' left out: this Kindle’s fonts can’t draw ' + (left === 1 ? 'its' : 'their') + ' letters.' }));
          gp.refreshPager();
        }
        function gtyped() {
          var v = trim(gq.value);
          if (v === t) return;
          t = v;
          draw();
        }
        gq.addEventListener('keyup', gtyped, false);
        gq.addEventListener('input', gtyped, false);

        // a language's dictionaries, each with what it holds and weighs
        function language(g) {
          var lp = ui.page({ title: g.name, subtitle: count(g.packs.length, 'dictionary', 'dictionaries') }), lines = {};
          function drawL() {
            lines = {};
            ui.clear(lp.body);
            var had = {};
            U.each(info.packs, function (m) { had[m.id] = m; });
            U.each(g.packs, function (o) {
              var j = jobOf(o.id), title = 'Explained in ' + (o.to === g.code ? g.name : o.toName || langName(o.to)), m = had[o.id];
              if (j) { lp.body.appendChild(jobCard(j, title, lines)); return; }
              var newer = m && o.date > m.date;
              var c = h('div', { cls: 'card dc-card' }, [h('h2', { text: title }), h('div', { text: facts(o) }),
                h('div', { cls: 'small muted dc-src', text: [o.source, o.license].join(' · ') })]);
              c.appendChild(h('button', { cls: 'btn block' + (m && !newer ? '' : ' primary'), text: m ? newer ? 'Update' : 'On this Kindle' : 'Download', disabled: m && !newer ? true : null, onclick: function () { act('install', o.id); } }));
              lp.body.appendChild(c);
            });
            lp.refreshPager();
          }
          listen(lp, function (d) { if (d) step(lines, d); else drawL(); });
          drawL();
          ctx.show(lp);
        }
        listen(gp, function (d) { if (!d && cat) KOS.get('/api/dict/catalog', function (e, c) { if (!e && c) { cat = c; sort(); draw(); } }); });
        draw();
        ctx.show(gp);
        load(false);
      }

      p.onClose = function () { KOS.events.off('dict', onDict); };
      p.onShow = function () { if (dirty) render(); };
      if (want.word) { loadInfo(); wordPage(want.word, want.lang || ''); return; }
      render();
      ctx.show(p);
      loadInfo(function () { render(); if (want.get) manage(); });
      if (want.q) { q.value = want.q; typed(); }
    }
  });
})(window.KOS);

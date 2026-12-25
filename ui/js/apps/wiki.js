/*
 * Wikipedia — look things up, read articles as clean text in the reading
 * serif, follow their links, and keep articles to read without Wi-Fi.
 *
 * The kernel fetches and cleans every article (kernel/wiki.go): headings,
 * paragraphs, lists and quotes, links to other articles, and the infobox's
 * rows as "facts". Everything read is kept on the Kindle, so it opens again
 * offline; Saved articles are kept for good.
 *
 * kv wiki:
 *   lang     'en'                                   the Wikipedia to read
 *   saved    [{ title, lang, desc, words, at }]     kept for reading offline
 *   recent   [{ title, lang, desc, at }]            the last 20 read
 *   pos      { '<lang>:<title>': fraction }         where a saved article was left
 *   today    the day's feed as /api/wiki/today gave it (for the widget)
 *
 * Offline packs (kernel/wikipack.go; got in the Store, kind "wikipack"): a
 * small Wikipedia kept on the Kindle. The start page lists them, each opens a
 * page of its articles by letter with its own search; their articles open
 * from the pack at once ("Get the latest version" fetches a fresh copy), and
 * search falls back to them when there is no connection.
 *
 * Opens with params {title, lang} (an article; with only: true, alone),
 * {q} (a search) or {pack: id} (a pack's page). KOS.wiki: { langName(code),
 * minutes(words), key(lang, title), monthOf('YYYY-MM-DD'), fact(text) }.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var LANGS = [['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['fr', 'Français'], ['it', 'Italiano'],
    ['pt', 'Português'], ['el', 'Ελληνικά'], ['ja', '日本語']];
  // A fact's value: its dots stay with the word before them, and the spaces
  // that don't break only within a number ("9 789"). Wikipedia joins a whole
  // date with them, and a narrow column broke it in the middle: "202 / 3".
  // Of several facts between dots each short one stays whole ("HC / Olomouc"),
  // and a number keeps the word it counts ("(4 / years, 3 months"), "4 × 100
  // metres" its parts and a short figure its year ("71 / (2024)").
  function factText(s) {
    s = String(s).replace(/\s+\u00B7/g, ' \u00B7');
    var t = KOS.ui.dots(s.replace(/\u00A0/g, function (c, i) { return /\d/.test(s.charAt(i - 1)) && /\d{3}/.test(s.substr(i + 1, 3)) && !/\d/.test(s.charAt(i + 4)) ? c : ' '; }))
      .replace(/(\d) (?=[a-z]{1,8}\b)/g, '$1\u00A0')
      .replace(/(\d) ([\u00D7x]) (?=\d)/g, '$1\u00A0$2\u00A0')
      .replace(/(^|\s)([\d.,]{1,6}) (?=\(\d{4}\))/g, '$1$2\u00A0');
    // (a name kept whole must fit its line, with its dot: fewer letters where they are larger or wider)
    var most = 22 / Math.max(1, KOS.settings.get('textScale') || 1) * (KOS.settings.get('font') === 'mono' ? 0.8 : 1);
    return t.indexOf('\u00B7') < 0 ? t : t.replace(/[^\u00B7]+/g, function (f) {
      var m = /^(\s*)(.*?)(\s*)$/.exec(f);
      return !m || m[2].length > most ? f : m[1] + KOS.ui.glue(m[2]) + m[3];
    });
  }

  // "300–400" and 20°27′47″E stay whole too: a line ended at "300–" and an E stood alone (2026-12-24)
  function whole(html) {
    // (word by word, the spaces that hold together too: "Memot (1966–72) ·" is one piece, and broke inside its years)
    return html.replace(/[^ \u00A0]+/g, function (w) {
      return w.length < 17 && /\d[\u2013\u2212-]\d|[\u2032\u2033]/.test(w) ? '<span class="nb">' + w + '</span>' : w;
    });
  }

  function langName(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === code) return LANGS[i][1];
    if (code === 'simple') return 'Simple English';
    return String(code || '').toUpperCase();
  }
  // reading speed on a Kindle, about 230 words a minute
  function minutes(words) {
    var m = Math.max(1, Math.round((words || 0) / 230));
    return m + '\u00a0min\u00a0read'; // never “2” at the end of one line and “min read” on the next
  }
  function key(lang, title) { return lang + ':' + String(title || '').toLowerCase(); }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // 'YYYY-MM-DD' → 'December 2026' (by hand: the Kindle can't parse dates from text)
  function monthOf(ymd) {
    var m = /^(\d{4})-(\d{2})/.exec(String(ymd || ''));
    return m && MONTHS[+m[2] - 1] ? MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function articlesText(n) { return n + (n === 1 ? ' article' : ' articles'); }
  // a pack's title on its page in Wikipedia: "Wikipedia essentials: English"
  // is "Essentials" there (the app and the subtitle say the rest)
  function packTitle(pk) {
    var n = String((pk && pk.name) || '').replace(/^Wikipedia\s+/, ''), ln = ': ' + langName(pk && pk.lang);
    if (n.length > ln.length && n.slice(-ln.length) === ln) n = n.slice(0, -ln.length);
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : String((pk && pk.name) || 'Offline pack');
  }
  KOS.wiki = { langName: langName, minutes: minutes, key: key, monthOf: monthOf, packTitle: packTitle, fact: factText, whole: whole };

  function db() { return KOS.kv('wiki'); }
  function curLang() { return db().peek('lang', 'en') || 'en'; }
  function findIn(list, lang, title) {
    var k = key(lang, title);
    for (var i = 0; i < list.length; i++) if (key(list[i].lang, list[i].title) === k) return i;
    return -1;
  }

  // Find: saved and recent articles by title or description
  KOS.find.register(function (term, add) {
    var seen = {};
    U.each([['saved', 'bookmark'], ['recent', 'wiki']], function (src) {
      U.each(db().peek(src[0], []) || [], function (a) {
        var k = key(a.lang, a.title);
        if (seen[k] || (a.title + ' ' + (a.desc || '')).toLowerCase().indexOf(term) < 0) return;
        seen[k] = true;
        add({ group: 'Wikipedia', icon: src[1], title: a.title, sub: (src[0] === 'saved' ? 'Saved · ' : '') + (a.desc || langName(a.lang)),
          app: 'wiki', params: { title: a.title, lang: a.lang, only: true } });
      });
    });
  });

  // the day's feed for the widget and the start page: kept per day and language
  function today(cb) {
    var lang = curLang(), kept = db().peek('today', null), ymd = U.ymd(KOS.time.now());
    if (kept && kept.date === ymd && kept.lang === lang) return cb(kept);
    KOS.get('/api/wiki/today?lang=' + encodeURIComponent(lang), function (err, d) {
      if (err || !d) return cb(kept && kept.lang === lang ? kept : null);
      db().put('today', d);
      cb(d);
    }, { timeout: 30000 });
  }

  KOS.widgets.register({
    id: 'wiki', apps: ['wiki'], name: 'Wikipedia today', icon: 'wiki', description: 'The featured article, or what happened on this day',
    open: function () { KOS.shell.launch('wiki'); },
    render: function (box) {
      function fill(value, sub) { KOS.widgets.fill(box, 'wiki', 'Wikipedia', value, sub); }
      fill('Today’s article', 'Loading…');
      today(function (d) {
        if (d && d.featured) return fill(d.featured.title, d.featured.description ? 'Featured today · ' + d.featured.description : 'Featured today');
        if (d && d.onthisday && d.onthisday.length) return fill('On this day', d.onthisday[0].year + ' · ' + d.onthisday[0].text);
        fill('Look something up', d ? ['Search Wikipedia', 'Tap to search'] : ['Open when the Kindle is online', 'Needs Wi-Fi']);
      });
    }
  });

  function injectCss() {
    if (document.getElementById('wk-css')) return;
    var serif = 'font-family:"Bookerly","Caecilia",Georgia,serif;';
    var sans = 'font-family:"Amazon Ember","Helvetica Neue",Helvetica,Arial,sans-serif;'; // the OS's own
    var css =
      // the article, set like the Library's articles (paragraphs as in books) but
      // ragged-right, as on Wikipedia: bold links leave justified lines gappy
      // where the browser can't hyphenate (the Kindle's WebKit may not)
      '.wk-art{' + serif + 'line-height:1.55;-webkit-hyphens:auto;hyphens:auto;word-wrap:break-word}' +
      // the featured card: the same 1.1rem from the search field as between groups
      '.wk-feat{margin-top:1.1rem}' +
      '.wk-art p{margin:0 0 0.8em;text-indent:1.2em;text-align:left}' +
      '.wk-art p.wk-first,.wk-art p.wk-li,.wk-art p.wk-q,.wk-art p.wk-f,.wk-art p.wk-c{text-indent:0}' +
      // what isn't an article looks as on every other page, whatever the article's size
      '.wk-art .empty{' + sans + 'font-size:1rem;line-height:1.35}' +
      '.wk-art .empty h3{font-size:1.15rem;line-height:1.35;margin:0 0 0.3rem}' +
      '.wk-art h1{font-size:1.45em;font-weight:bold;line-height:1.25;margin:0 0 0.35em}' +
      '.wk-art .wk-meta{' + sans + 'font-size:0.72em;color:#444;margin:0 0 1.4em;padding-bottom:0.9em;border-bottom:1px dotted #777;line-height:1.45}' +
      '.wk-art .wk-meta .wk-off{display:block;color:#767676;margin-top:0.15em}' +
      '.wk-art .wk-meta .wk-nw{white-space:nowrap}' +
      '.wk-art h2,.wk-art h3,.wk-art h4{font-weight:bold;line-height:1.3;margin:1.3em 0 0.5em}' +
      '.wk-art h2{font-size:1.2em;padding-bottom:0.2em;border-bottom:1px solid #000}' +
      '.wk-art h3{font-size:1.05em}' +
      '.wk-art h4{font-size:1em;font-style:italic}' +
      '.wk-art p.wk-li{text-align:left;padding-left:1.1em;margin-bottom:0.4em}' +
      '.wk-art p.wk-li:before{content:"•";display:inline-block;width:1.1em;margin-left:-1.1em}' +
      // what follows a list stands a paragraph away from it, and a line that names
      // one ("Team time trial") closer to its own list than to the one before
      '.wk-art p.wk-li+p.wk-first{margin-top:0.8em}' +
      '.wk-art p.wk-lab,.wk-art p.wk-li+p.wk-lab{font-weight:bold;margin:1em 0 0.4em}' +
      '.wk-art .wk-h+p.wk-lab{margin-top:0}' +
      '.wk-art p.wk-l1{padding-left:2.2em}' +
      '.wk-art p.wk-l2{padding-left:3.3em}' +
      '.wk-art p.wk-q{margin:0.4em 1.2em 0.8em;text-align:left}' +
      '.wk-art p.wk-c{font-family:"Courier New",Courier,monospace;font-size:0.75em;line-height:1.45;margin:0.4em 0 1.1em;padding:0.6em 0.8em;border:2px solid #000;border-radius:0.55rem;white-space:pre-wrap;-webkit-hyphens:none;hyphens:none}' +
      'body.t-ink .wk-art p.wk-c{border-color:#fff}' +
      '.wk-art p.wk-f{margin-left:1.2em;-webkit-hyphens:none;hyphens:none}' + // where a paragraph begins
      // links in text: bold with a 2px underline (DESIGN › Links in text)
      '.wk-art a{color:inherit;font-weight:bold;text-decoration:none;border-bottom:2px solid #000}' +
      // the infobox's facts: caps labels, values beside them, dotted rules
      '.wk-facts{width:100%;border-collapse:collapse;margin:0 0 1.4em;' + sans + 'font-size:0.8em;line-height:1.35}' +
      '.wk-facts th{width:35%;text-align:left;vertical-align:baseline;text-transform:uppercase;letter-spacing:0.08em;font-size:0.9em;padding:0.45em 0.8em 0.45em 0;border-bottom:1px dotted #777}' +
      '.wk-facts td{vertical-align:baseline;padding:0.45em 0;font-weight:bold;border-bottom:1px dotted #777;word-wrap:break-word;word-break:break-word}' + // (a long word made the table wider than the page)
      'body.big-text .wk-facts th{font-size:0.72em;letter-spacing:0.04em}' + // ("REPRESENTATIVES" took more than half of the page)
      '.wk-facts tr:last-child th,.wk-facts tr:last-child td{border-bottom:0}' +
      '.wk-art p.wk-source{' + sans + 'font-size:0.72em;color:#444;margin:1.6em 0 0;padding-top:0.9em;border-top:1px dotted #777;line-height:1.45;text-indent:0;text-align:left}' +
      // a pack's page: the letters before and after, and the grid of all of them
      '.wk-nav{margin-top:0.7rem}' +
      '.wk-letters{font-size:0;margin:-0.25rem}' +
      '.wk-letters > span{display:inline-block;width:14.28%;padding:0.25rem;font-size:1rem;vertical-align:top}' +
      '.wk-letters .btn{display:block;width:100%;margin:0;padding-left:0;padding-right:0;text-align:center}' +
      '.wk-letters .btn.on{background:#000;color:#fff}' +
      '.wk-note{margin:0.7rem 0 0.3rem}' +
      'body.t-ink .wk-letters .btn.on{background:#fff;color:#000}' +
      // contents: sub-sections indented
      '.wk-toc .row.wk-t3 .r-main{padding-left:1.1rem}' +
      '.wk-toc .row.wk-t4 .r-main{padding-left:2.2rem}' +
      '.wk-toc .row .r-title{font-weight:normal}' +
      '.wk-toc .row.wk-t2 .r-title{font-weight:bold}' +
      // on this day: the year in the title, the event wrapping in the sub line
      '.wk-day .row .r-sub{color:#000}' +
      'body.t-ink .wk-art .wk-meta,body.t-ink .wk-source{color:#bbb}' +
      'body.t-ink .wk-art .wk-meta .wk-off{color:#aaa}' +
      'body.t-ink .wk-art h2{border-bottom-color:#fff}' +
      'body.t-ink .wk-art a{border-bottom-color:#fff}' +
      'body.t-ink .wk-day .row .r-sub{color:#fff}' +
      'body.t-ink .row.tap:active .wk-day .r-sub{color:#000}' +
      // what isn't the article's own text follows Settings › Appearance › Font
      'body.f-serif .wk-art .empty,body.f-serif .wk-art .wk-meta,body.f-serif .wk-art .wk-facts,body.f-serif .wk-art .wk-source{' + serif + '}' +
      'body.f-mono .wk-art .empty,body.f-mono .wk-art .wk-meta,body.f-mono .wk-art .wk-facts,body.f-mono .wk-art .wk-source{font-family:"Courier New",Courier,monospace}';
    var s = document.createElement('style');
    s.id = 'wk-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'wiki', name: 'Wikipedia', icon: 'wiki', category: 'reading',
    description: 'Look things up, and read articles offline',
    open: function (ctx) {
      injectCss();
      var store = ctx.kv;
      var lang = curLang();
      var term = '', searchSeq = 0, results = null, resultsOffline = false, searchErr = '', searchNo = false, dayData = null, dirty = false;
      var packs = [];

      var p = ui.page({ title: 'Wikipedia', subtitle: langName(lang), actions: [
        { icon: 'more', label: 'More', onclick: moreMenu },
        { icon: 'dice', label: 'Random article', onclick: random }
      ] });
      var q = ui.input('', 'Search Wikipedia');
      q.setAttribute('aria-label', 'Search Wikipedia');
      var searchBox = ui.searchField(q);
      p.body.appendChild(searchBox);
      // what's under the search box goes straight in the page body (a section
      // title is never the first child of a wrapper: DESIGN.md)
      function below() {
        while (p.body.lastChild && p.body.lastChild !== searchBox) p.body.removeChild(p.body.lastChild);
        return p.body;
      }

      function moreMenu() {
        var hasRecent = (store.peek('recent', []) || []).length > 0;
        ui.menu('Wikipedia', [
          { icon: 'globe', label: 'Language: ' + langName(lang), onclick: pickLang },
          // the Store is never in the Kids profile
          !KOS.kids.on() && { icon: 'download', label: packs.length ? 'More offline packs' : 'Offline packs', onclick: function () {
            KOS.shell.launch('store', { kind: 'wikipack' }, { stack: true });
          } },
          hasRecent && { icon: 'trash', label: 'Clear recent articles', onclick: function () {
            store.put('recent', []);
            ui.toast('Recent articles cleared');
            render();
          } }
        ]);
      }
      function pickLang() {
        var items = [];
        U.each(LANGS, function (l) {
          items.push({ icon: l[0] === lang ? 'check' : '', label: l[1], onclick: function () { setLang(l[0]); } });
        });
        items.push({ label: 'Another language…', onclick: function () {
          ui.prompt('Another language', { message: 'Its Wikipedia code, as in the address: “nl” for nl.wikipedia.org.', placeholder: 'e.g. nl', ok: 'Use it', check: function (v) { v = trim(v).toLowerCase(); return !v || /^[a-z]{2,8}(-[a-z]{2,8}){0,2}$/.test(v) ? '' : 'That isn’t a Wikipedia code: two or three letters, such as “nl”'; } }, function (v) {
            v = trim(v).toLowerCase();
            if (v) setLang(v);
          });
        } });
        ui.menu('Language', items);
      }
      function setLang(code) {
        if (code === lang) return;
        lang = code;
        store.put('lang', code);
        p.setTitle('Wikipedia', langName(lang));
        dayData = null;
        results = null;
        if (trim(q.value)) search(true);
        render();
        loadDay();
      }

      var picking = false;
      function random() {
        if (picking) return;
        picking = true;
        var picked = ui.toast('Picking an article…', 30000);
        KOS.get('/api/wiki/random?lang=' + encodeURIComponent(lang), function (err, r) {
          picked();
          picking = false;
          if (!ctx.front(p)) return; // something else was opened meanwhile
          if (err || !r || !r.title) return ui.alert('No article', err ? err.message : 'Try again.');
          article(r.title, lang);
        }, { timeout: 30000 });
      }

      // ---------------------------------------------------------- search

      var later = U.debounce(function () { search(false); }, 700);
      // typed (hardware keys or KindleOS's keyboard, whose suggestions send only input)
      function typed(e) {
        if (e && e.type === 'keyup' && e.keyCode === 13) return search(true);
        if (trim(q.value) === term) return;
        if (trim(q.value).length < 2) { term = trim(q.value); searchSeq++; results = null; searchErr = ''; render(); return; }
        later();
      }
      q.addEventListener('keyup', typed, false);
      q.addEventListener('input', typed, false);
      function search(now) {
        var t = trim(q.value);
        if (t.length < 2 && !now) return;
        if (!t) return;
        if (t === term && results && !now) return;
        term = t;
        var seq = ++searchSeq;
        searchErr = '';
        KOS.get('/api/wiki/search?lang=' + encodeURIComponent(lang) + '&q=' + encodeURIComponent(t), function (err, d) {
          if (seq !== searchSeq) return;
          results = err ? [] : (d && d.results) || [];
          resultsOffline = !err && !!(d && d.offline);
          searchErr = err ? err.message : '';
          searchNo = !!(err && err.refused);
          render();
        }, { timeout: 30000 });
      }

      // ---------------------------------------------------------- the start page

      function render() {
        dirty = false;
        var b = below();
        if (trim(q.value).length >= 2 && (results || searchErr)) return renderResults(b);
        if (trim(q.value).length >= 2) {
          b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'search', title: 'Searching…', cls: 'quiet' })]));
          return p.refreshPager();
        }
        var d = dayData;
        if (d && d.featured) {
          var feat = ui.action({ eyebrow: 'Featured today', title: d.featured.title, sub: d.featured.description || d.featured.extract, icon: 'wiki',
            onclick: function () { article(d.featured.title, lang); } });
          feat.className += ' wk-feat';
          b.appendChild(feat);
        }
        if (packs.length) {
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Offline packs' }));
          var pl = h('div', { cls: 'list' });
          U.each(packs, function (pk) {
            pl.appendChild(ui.row({ icon: 'download', title: pk.name, titleWrap: true, sub: packLine(pk), chevron: true, onclick: function () { browse(pk); } }));
          });
          b.appendChild(pl);
        }
        var saved = store.peek('saved', []) || [];
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Saved' }));
        var sl = h('div', { cls: 'list' });
        if (!saved.length) sl.appendChild(ui.row({ icon: 'bookmark', title: 'Save an article to read it without Wi‑Fi', titleWrap: true, cls: 'quiet' }));
        U.each(saved, function (a) { sl.appendChild(articleRow(a, 'bookmark')); });
        b.appendChild(sl);
        var recent = store.peek('recent', []) || [];
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Recent' }));
        var rl = h('div', { cls: 'list' });
        if (!recent.length) rl.appendChild(ui.row({ icon: 'wiki', title: 'Articles you read show here', cls: 'quiet' }));
        U.each(recent.slice(0, 8), function (a) { rl.appendChild(articleRow(a, 'wiki')); });
        b.appendChild(rl);
        if (d && d.onthisday && d.onthisday.length) {
          b.appendChild(h('div', { cls: 'caps section-title', text: 'On this day' }));
          var dl = h('div', { cls: 'list wk-day' });
          U.each(d.onthisday.slice(0, 2), function (ev) { dl.appendChild(eventRow(ev)); });
          if (d.onthisday.length > 2) dl.appendChild(ui.row({ icon: 'more', title: (d.onthisday.length - 2) + ' more from this day', cls: 'quiet', chevron: true, onclick: allEvents }));
          b.appendChild(dl);
        }
        b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'From Wikipedia, the free encyclopedia. Text under CC\u00A0BY-SA\u00A04.0.' }));
        p.refreshPager();
      }
      function articleRow(a, icon) {
        var sub = [a.desc, a.lang !== lang ? langName(a.lang) : '', a.words ? minutes(a.words) : ''].filter(function (x) { return x; }).join(' · ');
        return ui.row({ icon: icon, title: a.title, sub: sub, chevron: true, onclick: function () { article(a.title, a.lang); } });
      }
      function eventRow(ev) {
        return ui.row({ icon: 'calendar', title: String(ev.year), sub: ev.text, wrap: true, chevron: !!ev.title,
          onclick: ev.title ? function () { article(ev.title, lang); } : null });
      }
      function allEvents() {
        var ep = ui.page({ title: 'On this day', subtitle: KOS.time.now().getDate() + ' ' + KOS.time.MONTHS[KOS.time.now().getMonth()] });
        var l = h('div', { cls: 'list wk-day' });
        U.each(dayData.onthisday, function (ev) { l.appendChild(eventRow(ev)); });
        ep.body.appendChild(l);
        ctx.show(ep);
        ep.refreshPager();
      }
      function renderResults(b) {
        if (searchErr) {
          b.appendChild(ui.empty(searchNo ? 'wiki' : 'wifiOff', 'Couldn’t search', searchErr, { icon: 'refresh', label: 'Try again', onclick: function () { search(true); } }));
          return p.refreshPager();
        }
        if (!results.length) {
          b.appendChild(ui.empty('search', 'No matches', resultsOffline ?
            'Your offline packs have nothing for “' + term + '”. With Wi‑Fi on, all of Wikipedia is searched.' :
            'Wikipedia has nothing for “' + term + '”. Try other words.'));
          return p.refreshPager();
        }
        if (resultsOffline) b.appendChild(h('div', { cls: 'small muted wk-note', text: 'No connection: these are from your offline packs.' }));
        var l = h('div', { cls: 'list' });
        U.each(results, function (r) { l.appendChild(resultRow(r, lang)); });
        b.appendChild(l);
        p.refreshPager();
      }
      function resultRow(r, rlang) {
        var sub = [r.description || r.excerpt, r.words ? minutes(r.words) : ''].filter(function (x) { return x; }).join(' · ');
        return ui.row({ icon: 'wiki', title: r.title, sub: sub, chevron: true, onclick: function () { article(r.title, rlang); } });
      }

      // ---------------------------------------------------------- offline packs

      function packLine(pk) {
        return [articlesText(pk.articles), pk.lang !== lang ? langName(pk.lang) : '', monthOf(pk.date)].filter(function (x) { return x; }).join(' · ');
      }
      function loadPacks(cb) {
        KOS.get('/api/wiki/packs', function (err, d) {
          var was = JSON.stringify(packs);
          if (!err && d && d.packs instanceof Array) packs = d.packs;
          if (was !== JSON.stringify(packs) && !(trim(q.value).length >= 2)) render();
          if (cb) cb();
        });
      }
      function onPack(d) { if (d && d.state) loadPacks(); }
      KOS.events.on('wikipack', onPack);

      // a pack's page: its articles under one letter at a time, and a search of its own
      function browse(pk) {
        // inside Wikipedia the pack's name loses "Wikipedia " and its language
        // (said by the subtitle): "Wikipedia essentials: English" was cut to
        // "…Englis…" on the Kindle and pushed the subtitle off the tab
        var bp = ui.page({ title: packTitle(pk), subtitle: articlesText(pk.articles) + ' · ' + langName(pk.lang) });
        var bq = ui.input('', 'Search this pack');
        bq.setAttribute('aria-label', 'Search this pack');
        var box = ui.searchField(bq);
        bp.body.appendChild(box);
        var data = null, found = null, bterm = '', seq = 0, failed = '';
        function ask(letter) {
          var mine = ++seq;
          var url = '/api/wiki/pack?id=' + encodeURIComponent(pk.id) + (bterm ? '&q=' + encodeURIComponent(bterm) : letter ? '&letter=' + encodeURIComponent(letter) : '');
          KOS.get(url, function (err, d) {
            if (mine !== seq) return;
            failed = err ? err.message : '';
            if (!err && d) { if (bterm) found = d.articles || []; else { data = d; found = null; } }
            draw();
            if (!bterm) bp.pager.top();
          });
        }
        function letterAt(step) {
          if (!data) return null;
          for (var i = 0; i < data.letters.length; i++) if (data.letters[i].l === data.letter) return data.letters[i + step] || null;
          return null;
        }
        function pickLetter() {
          ui.sheet('Jump to a letter', function (el, close) {
            var grid = h('div', { cls: 'wk-letters' });
            U.each(data.letters, function (lt) {
              grid.appendChild(h('span', null, [h('button', { cls: 'btn' + (lt.l === data.letter ? ' on' : ''), text: lt.l,
                'aria-label': 'Letter ' + lt.l + ', ' + articlesText(lt.n), onclick: function () { close(); ask(lt.l); } })]));
            });
            el.appendChild(grid);
          });
        }
        function draw() {
          while (bp.body.lastChild && bp.body.lastChild !== box) bp.body.removeChild(bp.body.lastChild);
          var b = bp.body;
          if (failed) {
            b.appendChild(ui.empty('wiki', 'This pack can’t be read', failed));
            return bp.refreshPager();
          }
          if (bterm) {
            if (!found) b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'search', title: 'Searching…', cls: 'quiet' })]));
            else if (!found.length) b.appendChild(ui.empty('search', 'No matches', 'This pack has nothing for “' + bterm + '”.'));
            else {
              var fl = h('div', { cls: 'list' });
              U.each(found, function (r) { fl.appendChild(resultRow(r, pk.lang)); });
              b.appendChild(fl);
            }
            return bp.refreshPager();
          }
          if (!data) {
            b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'wiki', title: 'Opening the pack…', cls: 'quiet' })]));
            return bp.refreshPager();
          }
          var prev = letterAt(-1), next = letterAt(1), n = 0;
          U.each(data.letters, function (lt) { if (lt.l === data.letter) n = lt.n; });
          var pb = h('button', { cls: 'btn', text: prev ? '‹ ' + prev.l : '‹', 'aria-label': 'The letter before', onclick: function () { if (prev) ask(prev.l); } });
          var nb = h('button', { cls: 'btn', text: next ? next.l + ' ›' : '›', 'aria-label': 'The next letter', onclick: function () { if (next) ask(next.l); } });
          pb.disabled = !prev;
          nb.disabled = !next;
          b.appendChild(h('div', { cls: 'btn-row wk-nav' }, [pb, h('button', { cls: 'btn', text: 'All letters', onclick: pickLetter }), nb]));
          b.appendChild(h('div', { cls: 'caps section-title', text: data.letter + ' · ' + articlesText(n) }));
          var l = h('div', { cls: 'list' });
          U.each(data.articles, function (r) { l.appendChild(resultRow(r, pk.lang)); });
          b.appendChild(l);
          b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'As Wikipedia was in ' + monthOf(pk.date) + '. Text under CC\u00A0BY-SA\u00A04.0.' }));
          bp.refreshPager();
        }
        var blater = U.debounce(function () { ask(); }, 500);
        function btyped() {
          var t = trim(bq.value);
          if (t === bterm) return;
          bterm = t.length >= 2 ? t : '';
          found = null;
          if (bterm) { draw(); blater(); } else { seq++; if (data) draw(); else ask(); }
        }
        bq.addEventListener('keyup', btyped, false);
        bq.addEventListener('input', btyped, false);
        draw();
        ctx.show(bp);
        ask();
      }
      function loadDay() {
        today(function (d) {
          if (!d || d.lang !== lang) return;
          var was = JSON.stringify(dayData);
          dayData = d;
          if (was !== JSON.stringify(d) && !(trim(q.value).length >= 2)) render();
        });
      }

      // ---------------------------------------------------------- an article

      function remember(a) {
        var recent = (store.peek('recent', []) || []).slice();
        var i = findIn(recent, a.lang, a.title);
        if (i > -1) recent.splice(i, 1);
        recent.unshift({ title: a.title, lang: a.lang, desc: a.description || '', at: Date.now() });
        if (recent.length > 20) recent.length = 20;
        store.put('recent', recent);
        dirty = true;
      }
      function isSaved(a) { return findIn(store.peek('saved', []) || [], a.lang, a.title) > -1; }

      function article(title, alang) {
        alang = alang || lang;
        var a = null, ready = false, pour = null, goTo = 0, closed = false;
        var rp = ui.page({ title: title, lines: true, actions: [] });
        var text = h('div', { cls: 'wk-art', 'aria-label': 'article text', lang: alang });
        ui.words(rp.body.appendChild(text), { page: rp, lang: alang, from: function () { return (a ? a.title : title) + ', Wikipedia'; }, when: function () { if (pour) pour.all(); return !!a; } });
        var sc = rp.scroller;
        var font = function () { return (KOS.kv('library').peek('prefs', {}) || {}).fontSize || 1.15; };
        text.style.fontSize = font() + 'rem';

        var reading = ui.read(sc), fraction = reading.fraction;
        function updateSub() { if (a) rp.setTitle(a.title, reading.text()); }
        // The place is noted while the page is on screen and written a little
        // later. Read at writing time it was 0 when the page had closed in
        // between (a closed page has no height), and the place was lost: Back
        // within 0.6 s of a page turn (the Kindle's full runs, 2026-12-22).
        var place = -1;
        function writePos() {
          if (!ready || !isSaved(a) || place < 0) return;
          var pos = store.peek('pos', {}) || {}, k = key(a.lang, a.title);
          if (pos[k] === place) return;
          pos[k] = place;
          store.put('pos', pos);
        }
        var savePos = U.debounce(writePos, 600);
        // while the finger moves the text only the text is drawn: the figure on
        // the tab follows when it rests (a page turned says so at once)
        var restSub = U.debounce(function () { if (ready && !closed) updateSub(); }, 250);
        function scrolled() {
          if (ready) { if (KOS.settings.get('scrollMode', 'finger') === 'pages') updateSub(); else restSub(); }
          if (ready && sc.scrollHeight > 0 && document.body.contains(sc)) place = Math.round(fraction() * 1e6) / 1e6;
          savePos();
        }
        sc.addEventListener('scroll', scrolled, false);

        function actions() {
          rp.setActions([
            { icon: 'text', label: 'Text size', onclick: textSize },
            a && a.sections.length && { icon: 'list', label: 'Contents', onclick: contents },
            a && !a.partial && { icon: 'bookmark', label: isSaved(a) ? 'Remove from Saved' : 'Save for reading offline', on: isSaved(a), onclick: toggleSave },
            // an offline pack's copy, or one kept for more than a day: the article as it is on Wikipedia now
            a && (a.pack || old()) && { icon: 'refresh', label: 'Get the latest version', onclick: function () { load(true); } }
          ]);
        }
        function old() { return !a.pack && !a.partial && Date.now() - (a.fetched || 0) > 86400000; }
        function toggleSave() {
          var saved = (store.peek('saved', []) || []).slice(), i = findIn(saved, a.lang, a.title);
          if (i > -1) {
            saved.splice(i, 1);
            var pos = store.peek('pos', {}) || {};
            delete pos[key(a.lang, a.title)];
            store.put('pos', pos);
            ui.toast('Removed from Saved');
          } else {
            saved.unshift({ title: a.title, lang: a.lang, desc: a.description || '', words: a.words, at: Date.now() });
            ui.toast('Saved: it opens without Wi‑Fi too');
          }
          store.put('saved', saved);
          dirty = true;
          actions();
          if (i < 0) savePos(); // kept from where it is now
        }
        function textSize() {
          if (pour) pour.all();
          ui.sheet('Text size', function (el) {
            el.appendChild(ui.stepper(font(), { min: 0.8, max: 2.2, step: 0.1, format: function (v) { return Math.round(v * 100) + '%'; } }, function (v) {
              var frac = fraction();
              var lp = U.extend({}, KOS.kv('library').peek('prefs', {}) || {});
              lp.fontSize = v;
              KOS.kv('library').put('prefs', lp);
              text.style.fontSize = v + 'rem';
              setTimeout(function () { restore(frac); }, 0);
            }));
            el.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.8rem', text: 'Articles here and texts in the Library share this size.' }));
          });
        }
        function restore(frac) {
          reading.go(frac);
          rp.refreshPager();
          setTimeout(updateSub, 20);
        }
        // the section being read: the last heading above the middle of the screen (-1: before the first)
        function here() {
          var hs = text.querySelectorAll('.wk-h'), r = sc.getBoundingClientRect(), y = r.top + r.height / 2, n = -1;
          for (var i = 0; i < hs.length && hs[i].getBoundingClientRect().top < y; i++) n = i;
          return n;
        }
        function contents() {
          if (pour) pour.all();
          var now = here();
          ui.sheet('Contents', function (el, close) {
            var l = h('div', { cls: 'list wk-toc' });
            function row(t, cls, i) {
              l.appendChild(ui.row({ title: t, cls: cls + (i === now ? ' wk-now' : ''), end: i === now ? 'Here' : '', onclick: function () { close(); jump(i < 0 ? null : i); } }));
            }
            row(a.title, 'wk-t2', -1);
            U.each(a.sections, function (s, i) { row(s.title, 'wk-t' + s.level, i); });
            el.appendChild(l);
          }, { see: '.wk-now' });
        }
        // a section's heading at the top of the screen
        function jump(i) {
          if (pour) pour.all();
          var el = i === null ? null : text.querySelectorAll('.wk-h')[i];
          sc.scrollTop = el ? Math.max(0, sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 4) : 0;
          rp.refreshPager();
          setTimeout(updateSub, 20);
          KOS.screen.changed(2);
        }

        // links: one handler for the whole text
        ui.tap(text, function (e) {
          for (var n = e.target; n && n !== text; n = n.parentNode) {
            if (n.tagName === 'A' && n.getAttribute('data-t')) {
              if (e.preventDefault) e.preventDefault();
              article(n.getAttribute('data-t'), a ? a.lang : alang);
              return;
            }
          }
        });

        function runsHtml(runs) {
          var out = [];
          U.each(runs || [], function (r) {
            if (typeof r === 'string') out.push(U.esc(r));
            else if (r && r.length === 2) out.push('<a href="#" data-t="' + U.esc(r[1]) + '">' + U.esc(r[0]) + '</a>');
          });
          return out.join('');
        }
        function meta() {
          // the description may wrap; the short parts after it stay whole
          var parts = [a.description ? U.esc(a.description) : '', 'Wikipedia', U.esc(langName(a.lang))].filter(function (x) { return x; });
          for (var i = 1; i < parts.length; i++) parts[i] = '<span class="wk-nw">' + parts[i] + '</span>';
          // of its beginning alone the reading time isn't known: its room is kept,
          // so the text doesn't move when the rest comes
          var min = a.partial ? '00 min read' : minutes(a.words);
          var from = a.pack && a.packDate ? 'From your offline pack, as it was in ' + monthOf(a.packDate) :
            a.pack ? 'A newer copy than your offline pack’s, kept on this Kindle' :
            old() ? 'The copy kept on this Kindle since ' + KOS.time.dateShort(KOS.time.of(a.fetched)) : '';
          return parts.join('\u00a0· ') + // (no line begins with the dot)
            (min ? '<span' + (a.partial ? ' style="visibility:hidden"' : '') + '>\u00a0· <span class="wk-nw">' + min + '</span></span>' : '') +
            (from ? '<span class="wk-off">' + U.esc(from) + '</span>' : '');
        }
        // the article as one piece of HTML per block, its head first
        function pieces() {
          var html = '<h1>' + U.esc(a.title) + '</h1><div class="wk-meta">' + meta() + '</div>';
          if (a.facts && a.facts.length) {
            html += '<table class="wk-facts">';
            U.each(a.facts, function (f) { html += '<tr><th>' + U.esc(f[0]) + '</th><td>' + whole(U.esc(factText(f[1]))) + '</td></tr>'; });
            html += '</table>';
          }
          var out = [html], first = true;
          function plain(bl) { return (bl.r || []).map(function (r) { return typeof r === 'string' ? r : r && r[0] || ''; }).join(''); }
          // a few words over a list, no sentence: its name ("Individual road race" was indented like a paragraph, 25 Dec 2026)
          function names(bl, next) { var s = next && next.k === 'li' && !next.l ? plain(bl) : ''; return s.length > 0 && s.length <= 60 && !/[.,:;!?\u2026]["\u201D\u2019)]?\s*$/.test(s); }
          U.each(a.blocks, function (bl, i) {
            var inner = runsHtml(bl.r);
            if (/^h[234]$/.test(bl.k)) { out.push('<' + bl.k + ' class="wk-h">' + inner + '</' + bl.k + '>'); first = true; return; }
            if (bl.k === 'li') { out.push('<p class="wk-li' + (bl.l ? ' wk-l' + Math.min(2, bl.l) : '') + '">' + inner + '</p>'); first = true; return; }
            if (bl.k === 'c') { out.push('<p class="wk-c">' + inner + '</p>'); first = true; return; } // a program, its lines as they are
            if (bl.k === 'f') { out.push('<p class="wk-f">' + inner + '</p>'); first = true; return; } // a formula on a line of its own
            if (bl.k === 'q') { out.push('<p class="wk-q">' + inner + '</p>'); first = true; return; }
            var name = names(bl, a.blocks[i + 1]);
            out.push('<p' + (name || first ? ' class="wk-first' + (name ? ' wk-lab' : '') + '"' : '') + '>' + inner + '</p>');
            first = false;
          });
          if (!a.blocks.length) out.push('<p class="wk-first">This article has no text that can be shown here.</p>');
          return out;
        }
        // Puts the article on the page. was: its beginning, already there and
        // perhaps being read; when the whole article starts with the same
        // words, only what follows is added and nothing on the screen moves.
        function paint(was) {
          var all = pieces(), from = 0;
          if (pour) { if (was) pour.all(); pour.stop(); }
          if (was && JSON.stringify([was.title, was.description, was.facts, was.blocks]) === JSON.stringify([a.title, a.description, a.facts, a.blocks.slice(0, was.blocks.length)])) {
            from = was.blocks.length + 1;
            text.querySelector('.wk-meta').innerHTML = meta();
            var end = text.querySelector('.wk-rest');
            if (end) end.parentNode.removeChild(end);
          } else ui.clear(text);
          if (a.partial) {
            all.push('<p class="wk-source wk-rest">The rest of the article is on its way…</p>');
            pour = ui.pour(text, all.slice(from), null);
          } else {
            all.push('<p class="wk-source">From Wikipedia, the free encyclopedia, under CC\u00A0BY-SA\u00A04.0. ' + KOS.ui.breaks(a.url) + '</p>');
            pour = ui.pour(text, all.slice(from), function () { setTimeout(poured, 0); });
          }
          actions();
        }
        function poured() {
          if (closed) return;
          ready = true;
          if (goTo) restore(goTo);
          else { rp.refreshPager(); updateSub(); }
          goTo = 0;
        }

        // fresh: past the offline pack and the kept copy, to Wikipedia itself
        function load(fresh) {
          fresh = fresh === true;
          ready = false;
          rp.setTitle(title, fresh ? 'Getting the latest version…' : '');
          ui.soon(text, 'wiki');
          ask(fresh ? '&fresh=1' : '&first=1');
        }
        // first=1: the beginning of a big article comes first, then all of it
        function ask(how) {
          var fresh = how === '&fresh=1';
          KOS.get('/api/wiki/article?lang=' + encodeURIComponent(alang) + '&title=' + encodeURIComponent(title) + how, function (err, d, status) {
            if (closed) return;
            var was = a && a.partial ? a : null, no = err || !d || !d.title;
            // the latest version can't be had: the copy stays on screen
            if (no && fresh && a) {
              ready = true;
              updateSub();
              return ui.toast(status === 404 ? 'Wikipedia no longer has an article by this name' : 'Couldn’t reach Wikipedia: this is still the ' + (a.pack && a.packDate ? 'pack’s' : 'kept') + ' copy');
            }
            // the beginning is there, the rest isn't coming: its place says so
            if (no && was) {
              var end = text.querySelector('.wk-rest');
              if (!end) return;
              end.innerHTML = 'The rest of the article didn’t come. ' + U.esc(ui.whole(err ? err.message : '')) + '<br>';
              end.appendChild(h('button', { cls: 'btn small', style: 'margin-top:0.7rem', text: 'Try again', onclick: function () {
                end.innerHTML = 'The rest of the article is on its way…';
                ask('');
              } }));
              return rp.refreshPager();
            }
            if (no) {
              ui.clear(text);
              rp.setTitle(title, status === 404 ? 'Not found' : err && err.refused ? '' : 'Offline');
              if (status === 404) {
                // one that was kept and is gone from Wikipedia had no way out of the list
                var saved = store.peek('saved', []) || [];
                text.appendChild(ui.empty('wiki', 'No such article', 'Wikipedia has no article called “' + title + '”.',
                  findIn(saved, alang, title) < 0 ? null : { icon: 'trash', label: 'Remove from Saved', onclick: function () {
                    store.put('saved', saved.filter(function (s) { return s.lang !== alang || s.title !== title; }));
                    dirty = true;
                    ui.toast('Removed from Saved');
                    KOS.shell.back(true);
                  } }));
              } else if (err && err.refused) text.appendChild(ui.empty('wiki', 'Not now', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: function () { load(fresh); } }));
              else text.appendChild(ui.empty('wifiOff', 'Couldn’t open the article', (err ? err.message + ' ' : '') + 'Saved articles open without Wi‑Fi.',
                { icon: 'refresh', label: 'Try again', onclick: function () { load(fresh); } }));
              actions();
              return rp.refreshPager();
            }
            a = d;
            title = d.title;
            text.setAttribute('lang', a.lang);
            paint(was);
            rp.setTitle(a.title, '');
            if (a.partial) { ask(''); return rp.refreshPager(); }
            remember(a);
            if (fresh) {
              sc.scrollTop = 0;
              ui.toast('This is the article as it is now');
            }
            // a saved article opens where it was left: all of it now, before the screen is drawn
            goTo = !was && isSaved(a) ? (store.peek('pos', {}) || {})[key(a.lang, a.title)] : 0;
            if (goTo) pour.all();
          }, { timeout: 60000 });
        }
        rp.onClose = function () { closed = true; if (pour) pour.stop(); sc.removeEventListener('scroll', scrolled, false); writePos(); };
        actions();
        ctx.show(rp);
        load();
      }

      p.onClose = function () { KOS.events.off('wikipack', onPack); };
      p.onShow = function () {
        if (dirty) render();
        p.setTitle('Wikipedia', langName(lang));
      };
      render();
      loadDay();
      var want = ctx.params || {};
      loadPacks(function () {
        if (!want.pack) return;
        U.each(packs, function (pk) { if (pk.id === want.pack) { browse(pk); return false; } });
      });
      if (want.title && want.only) { article(want.title, want.lang); return; }
      ctx.show(p);
      if (want.q) { q.value = want.q; search(true); render(); }
      if (want.title) article(want.title, want.lang);
    }
  });
})(window.KOS);

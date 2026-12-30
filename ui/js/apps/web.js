/*
 * Browser: web pages without their scripts and styles, set in KindleOS's own
 * look. The kernel fetches and cleans every page (kernel/web.go, bookread/web.go):
 * text, titles, links, lists, tables, pictures in gray and forms. Good for
 * reading, searching, news and forums; a site that is a program shows nothing.
 *
 * Every page opened here replaces the one before in the same place on screen,
 * so a long evening of links doesn't fill the Kindle's memory; Back goes
 * through them (page.onBack, shell.js), then to the start page.
 *
 * kv web:
 *   marks    [{ title, url }]         bookmarks
 *   recent   [{ title, url, at }]     the last 20 pages
 *   pics     false                    pages without their pictures
 *
 * Opens with params {url} or {q} (a search). KOS.web: { address(text) → the
 * web address in it, or null; open(url) }.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var RECENT = 20;

  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function db() { return KOS.kv('web'); }
  function siteOf(url) { var m = /^https?:\/\/(?:www\.)?([^\/?#:]+)/i.exec(url); return m ? m[1] : url; }
  // "example.org/news" is an address; "e-ink paper" and "3.5 mm jack" aren't
  function address(text) {
    var t = trim(text);
    if (/^https?:\/\/[^\s\/]+/i.test(t)) return t;
    if (/\s/.test(t) || t.indexOf('@') > -1) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(t)) return 'http://' + t;
    if (/^([a-z0-9\-]+\.)+[a-z]{2,}(:\d+)?([\/?#].*)?$/i.test(t)) return 'https://' + t;
    return null;
  }
  // Pages show their pictures (the Browser's ⋯), here and in News
  function picsOn() { return db().peek('pics', true) !== false; }

  /**
   * KOS.web.view(page, text, o): the words of a page as the kernel cleaned it
   * (bookread/web.go) in `text`, on a ui.page of ours: its pictures, fetched as
   * they come near the screen, its folds and its links. The Browser's pages
   * and News' articles. o: { pics(), links(): the addresses its marks count;
   * parts(); open(url) }. → { pictures(), nearby(), jump(id), stop() }.
   */
  function view(vp, text, o) {
    var sc = vp.scroller, loading = false, live = true;
    function pictures() {
      var im = text.querySelectorAll('img'), W = text.clientWidth, on = picsOn(), k = W / 700; // a page's pictures are drawn for about 700 dots
      for (var i = im.length - 1; i >= 0; i--) {
        if (!on) { im[i].parentNode.removeChild(im[i]); continue; }
        fit(im[i], +im[i].getAttribute('data-w'), +im[i].getAttribute('data-h'), W, k);
        // its room stays an empty frame until it is here (the web engine wrote its
        // words there, and its own broken mark for a moment when it didn't come)
        if (im[i].getAttribute('data-alt') !== null) continue; // (the text size changed: it has all this)
        im[i].setAttribute('data-alt', im[i].getAttribute('alt') || '');
        im[i].removeAttribute('alt');
        im[i].src = ui.NOTHING;
      }
    }
    function fit(m, w, hh, W, k) {
      if (!(w > 0 && hh > 0)) { m.style.width = '6rem'; m.style.height = '4rem'; return; } // until it says how large it is
      var z = Math.min(w * k > W * 0.75 ? W / w : k, W / w, sc.clientHeight * 0.85 / hh);
      m.style.width = Math.max(1, Math.round(w * z)) + 'px';
      m.style.height = Math.max(1, Math.round(hh * z)) + 'px';
    }
    // only the pictures on screen and a page below it are fetched, one by one
    function nearby() {
      if (loading || !live) return;
      var im = text.querySelectorAll('img'), end = sc.getBoundingClientRect().bottom + sc.clientHeight, top = sc.getBoundingClientRect().top;
      for (var i = 0; i < im.length; i++) {
        var m = im[i], r = m.getBoundingClientRect();
        if (U.hasClass(m, 'here') || r.top > end || r.bottom < top) continue;
        return load(m);
      }
    }
    function load(m) {
      loading = true;
      var n = new Image();
      function done(ok) {
        loading = false;
        if (!live || !text.contains(m)) return nearby();
        var sized = +m.getAttribute('data-w') > 0 && +m.getAttribute('data-h') > 0;
        if (!ok) {
          // its words in its place, if it has any
          var words = String(m.getAttribute('data-alt') || '').replace(/^\s+|\s+$/g, '');
          if (words) m.parentNode.insertBefore(h('span', { cls: 'nopic-w', html: KOS.icon('image') + U.esc(words) }), m);
          m.parentNode.removeChild(m);
        } else {
          n.alt = m.getAttribute('data-alt') || '';
          U.each(['data-w', 'data-h', 'data-f', 'style', 'class'], function (a) { if (m.getAttribute(a) !== null) n.setAttribute(a, m.getAttribute(a)); });
          m.parentNode.replaceChild(n, m);
          m = n;
          U.addClass(m, 'here');
          if (!sized) { m.setAttribute('data-w', m.naturalWidth); m.setAttribute('data-h', m.naturalHeight); fit(m, m.naturalWidth, m.naturalHeight, text.clientWidth, text.clientWidth / 700); }
        }
        if (!sized || !ok) vp.refreshPager();
        nearby();
      }
      n.onload = function () { n.onload = null; done(n.naturalWidth > 24 || n.naturalHeight > 24); };
      n.onerror = function () { done(false); };
      n.src = KOS.url('/api/web/image?url=' + encodeURIComponent(o.pics()[+m.getAttribute('data-f')]));
    }
    var later = U.debounce(nearby, 300);
    sc.addEventListener('scroll', later, false);

    function jump(id, quiet) {
      var a = null, all = text.querySelectorAll('a[id]'), want = 'b-' + id;
      for (var i = 0; i < all.length; i++) if (all[i].id === want) a = all[i];
      if (!a) { if (!quiet) ui.toast(o.parts && o.parts() > 1 ? 'That is in another part of this page' : 'This page has no such place'); return; }
      sc.scrollTop = Math.max(0, sc.scrollTop + a.getBoundingClientRect().top - sc.getBoundingClientRect().top - 4);
      vp.refreshPager();
      nearby();
      KOS.screen.changed(1);
    }
    ui.tap(text, function (e) {
      for (var n = e.target; n && n !== text; n = n.parentNode) {
        if (U.hasClass(n, 'ft')) {
          U.toggleClass(n.parentNode, 'open', !U.hasClass(n.parentNode, 'open'));
          vp.refreshPager();
          nearby();
          return KOS.screen.changed(0.5);
        }
        if (n.tagName !== 'A' || !U.hasClass(n, 'ln')) continue;
        if (e.preventDefault) e.preventDefault();
        if (n.getAttribute('data-i') !== null) return jump(n.getAttribute('data-i'));
        U.addClass(n, 'on'); // the finger was heard; the page takes a moment
        return o.open(o.links()[+n.getAttribute('data-u')], n);
      }
    });
    return { pictures: pictures, nearby: nearby, jump: jump, stop: function () { live = false; sc.removeEventListener('scroll', later, false); } };
  }

  // the reading size of the Library, for pages and articles
  function size() { return Math.max(0.8, Math.min(2.2, ((KOS.kv('library').peek('prefs', {}) || {}).fontSize || 1.15))) * 0.9; }
  function textSize(changed) {
    ui.sheet('Text size', function (el) {
      var lib = KOS.kv('library'), now = (lib.peek('prefs', {}) || {}).fontSize || 1.15;
      el.appendChild(ui.stepper(now, { min: 0.8, max: 2.2, step: 0.1, format: function (x) { return Math.round(x * 100) + '%'; } }, function (x) {
        lib.put('prefs', U.extend({}, lib.peek('prefs', {}) || {}, { fontSize: x }));
        changed();
      }));
      el.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.8rem', text: 'The same size as articles and texts in the Library.' }));
    });
  }
  function save(url) {
    ui.toast('Saving…', 20000);
    KOS.api('POST', '/api/web/save', { url: url }, function (err, r) {
      var it = r && r.saved && r.saved[0];
      if (err || !it) return ui.alert('Couldn’t save it', err ? err.message : 'There is no article on this page.');
      ui.toast(it.kind === 'recipe' ? 'Kept in Cooking: ' + it.name : 'In the Library: ' + it.name);
    }, { timeout: 90000 });
  }

  KOS.web = { view: view, size: size, textSize: textSize, save: save, address: address, open: function (url) { KOS.shell.launch('web', { url: url }, { stack: true }); } };

  // Find: bookmarks and pages visited
  KOS.find.register(function (term, add) {
    var seen = {};
    U.each([['marks', 'bookmark'], ['recent', 'web']], function (src) {
      U.each(db().peek(src[0], []) || [], function (m) {
        if (seen[m.url] || (m.title + ' ' + siteOf(m.url)).toLowerCase().indexOf(term) < 0) return;
        seen[m.url] = true;
        add({ group: 'Web', icon: src[1], title: m.title, sub: siteOf(m.url), app: 'web', params: { url: m.url } });
      });
    });
  });

  KOS.apps.register({
    id: 'web', name: 'Browser', icon: 'web', category: 'reading',
    description: 'Web pages without the clutter',
    open: function (ctx) {
      var store = db(), dirty = false;
      var term = '', results = null, fault = '', refused = false, seq = 0, under = false; // under: the start page is shown, or lies under a page

      // ---------------------------------------------------------- the start page

      var p = ui.page({ title: 'Browser', actions: [{ icon: 'more', label: 'More', onclick: moreMenu }] });
      var q = ui.input('', 'Search or an address');
      q.setAttribute('aria-label', 'Search or an address');
      var box = ui.searchField(q);
      p.body.appendChild(box);

      function moreMenu() {
        ui.menu('Browser', [
          { icon: 'image', label: 'Pictures in pages: ' + (picsOn() ? 'on' : 'off'), onclick: function () {
            store.put('pics', !picsOn());
            ui.toast(picsOn() ? 'Pages show their pictures' : 'Pages open without pictures');
          } },
          { icon: 'trash', label: 'Clear browsing data', onclick: function () {
            ui.confirm('Clear browsing data?', 'The pages you visited and every sign-in are forgotten. Your bookmarks stay.', 'Clear', function () {
              KOS.post('/api/web/clear', {}, function (err) {
                if (err) return ui.alert('Couldn’t clear it', err.message);
                store.put('recent', []);
                render();
                ui.toast('Cleared');
              });
            }, true);
          } }
        ]);
      }

      q.addEventListener('keyup', function (e) { if (e.keyCode === 13) search(q.value); }, false);
      q.addEventListener('input', function () { if (!trim(q.value) && term) { term = ''; results = null; fault = ''; seq++; render(); } }, false);
      function search(text) {
        var t = trim(text), url = address(t);
        if (!t) return;
        q.blur();
        if (url) return visit(url, { typed: !/^https?:/i.test(t) });
        term = t; results = null; fault = '';
        render();
        var mine = ++seq;
        KOS.get('/api/web/search?q=' + encodeURIComponent(t), function (err, d) {
          if (mine !== seq) return;
          results = (d && d.results) || [];
          fault = err ? err.message : '';
          refused = !!(err && err.refused);
          render();
        }, { timeout: 60000 });
      }

      function render() {
        dirty = false;
        while (p.body.lastChild !== box) p.body.removeChild(p.body.lastChild);
        var b = p.body, l;
        function title(t) { b.appendChild(h('div', { cls: 'caps section-title', text: t })); l = h('div', { cls: 'list' }); b.appendChild(l); }
        if (term) {
          if (fault) b.appendChild(ui.empty(refused ? 'web' : 'wifiOff', 'Couldn’t search', fault, { icon: 'refresh', label: 'Try again', onclick: function () { search(term); } }));
          else if (!results) { l = h('div', { cls: 'list' }, [ui.row({ icon: 'search', title: 'Searching…', cls: 'quiet' })]); b.appendChild(l); }
          else if (!results.length) b.appendChild(ui.empty('search', 'Nothing found', 'Try other words.'));
          else {
            title('Results from DuckDuckGo');
            U.each(results, function (r) {
              var row = ui.row({ title: r.title, titleWrap: true, sub: r.text, wrap: true, cls: 'wb-hit', onclick: function () { visit(r.url); } });
              row.querySelector('.r-main').appendChild(h('div', { cls: 'wb-site', text: r.site }));
              l.appendChild(row);
            });
          }
          p.scroller.scrollTop = 0;
          return p.refreshPager();
        }
        var marks = store.peek('marks', []) || [], recent = store.peek('recent', []) || [];
        title('Bookmarks');
        if (!marks.length) l.appendChild(ui.row({ icon: 'bookmark', title: 'Keep a page with the bookmark at its top', titleWrap: true, cls: 'quiet' }));
        U.each(marks, function (m) { l.appendChild(pageRow(m, 'bookmark', function () { markMenu(m); })); });
        title('Recent');
        if (!recent.length) l.appendChild(ui.row({ icon: 'web', title: 'Pages you visit show here', cls: 'quiet' }));
        U.each(recent.slice(0, 10), function (m) { l.appendChild(pageRow(m, 'web')); });
        p.refreshPager();
      }
      function pageRow(m, icon, more) {
        return ui.row({ icon: icon, title: m.title, sub: siteOf(m.url), chevron: !more, onclick: function () { visit(m.url); },
          end: more ? h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options for ' + m.title, onclick: function (e) { if (e && e.stopPropagation) e.stopPropagation(); more(); } }) : null });
      }
      function markMenu(m) {
        ui.menu(m.title, [
          { icon: 'edit', label: 'Rename', onclick: function () {
            ui.prompt('Rename', { value: m.title, ok: 'Save' }, function (v) {
              if (!trim(v)) return;
              store.put('marks', (store.peek('marks', []) || []).map(function (x) { return x.url === m.url ? { title: trim(v), url: x.url } : x; }));
              render();
            });
          } },
          { icon: 'trash', label: 'Remove', onclick: function () { mark(m, false); render(); } }
        ]);
      }
      function marked(url) { var on = false; U.each(store.peek('marks', []) || [], function (m) { if (m.url === url) on = true; }); return on; }
      function mark(m, on) {
        var l = (store.peek('marks', []) || []).filter(function (x) { return x.url !== m.url; });
        if (on) l.unshift({ title: m.title, url: m.url });
        store.put('marks', l.slice(0, 200));
        dirty = true;
      }
      function remember(d) {
        var l = (store.peek('recent', []) || []).filter(function (x) { return x.url !== d.url; });
        l.unshift({ title: d.title, url: d.url, at: Date.now() });
        store.put('recent', l.slice(0, RECENT));
        dirty = true;
      }

      // ---------------------------------------------------------- a page

      var v = null; // the page view, while it is open
      function visit(url, o) {
        if (!v || !v.live) { v = viewer(); ctx.show(v.page); }
        v.go(U.extend({ url: url }, o || {}));
      }

      function viewer() {
        var my = { live: true }, trail = [], d = null, asked = 0, values = {};
        var vp = my.page = ui.page({ title: 'Browser', subtitle: 'Opening…', lines: true, actions: [] }); // the finger scrolls it, as everywhere (Settings › Scrolling)
        var text = h('div', { cls: 'wb-page', 'aria-label': 'web page' }), sc = vp.scroller;
        text.style.fontSize = size() + 'rem';
        ui.words(vp.body.appendChild(text), { page: vp, lang: function () { return (d && d.lang) || ''; }, from: function () { return d ? d.title + ', ' + d.site : ''; } });
        function here() { return trail[trail.length - 1]; }

        // to: {url, part, reader, scroll, frag, form, typed, d (an answer to a form: only here)}
        my.go = function (to, back) {
          var m = /#(.*)$/.exec(to.url), mine = ++asked;
          if (m) { to.frag = to.frag || m[1]; to.url = to.url.slice(0, m.index); }
          if (d) vp.setTitle(d.title, 'Opening ' + siteOf(to.url) + '…');
          function got(err, r) {
            if (mine !== asked || !my.live) return;
            if (err && to.typed && /^https:/.test(to.url) && !to.plain) { // typed without https://, and it has none
              to.plain = true;
              to.url = to.url.replace(/^https:/, 'http:');
              return ask();
            }
            if (err) return failed(err, to);
            if (!back) { if (d && here()) here().scroll = sc.scrollTop; trail.push(to); }
            if (to.form) { to.d = r; to.form = null; }
            else if (!to.d) to.url = r.url;
            show(r, to);
          }
          function ask() {
            if (to.d) return got(null, to.d);
            if (to.form) return KOS.api('POST', '/api/web', to.form, got, { timeout: 60000 });
            KOS.get('/api/web?url=' + encodeURIComponent(to.url) + (to.part ? '&part=' + to.part : '') + (to.reader ? '&reader=1' : '') + (to.fresh ? '&fresh=1' : back || to.kept ? '&kept=1' : ''), got, { timeout: 60000 });
          }
          ask();
        };
        function failed(err, to) {
          if (d) { title(); return ui.alert('Couldn’t open it', err.message); }
          vp.setTitle(siteOf(to.url), 'Not open');
          ui.clear(text);
          text.appendChild(ui.empty('wifiOff', 'Couldn’t open the page', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: function () { my.go(to); } }));
          vp.refreshPager();
        }
        function title() {
          var part = d.parts > 1 ? '  ·  part ' + (d.part + 1) + ' of ' + d.parts : '';
          vp.setTitle(d.title, (d.status >= 400 ? 'error ' + d.status + '  ·  ' : '') + d.site + part); // (first: with little room the end goes)
        }
        function actions() {
          var on = marked(d.url);
          vp.setActions([
            { icon: 'more', label: 'More', onclick: menu },
            (d.article || d.reader) && { icon: 'text', label: d.reader ? 'Show the whole page' : 'Show the article alone', on: d.reader, onclick: function () { my.go({ url: d.url, kept: true, reader: !d.reader }, false); } },
            { icon: 'bookmark', label: on ? 'Remove the bookmark' : 'Bookmark this page', on: on, onclick: function () {
              mark({ title: d.title, url: d.url }, !on);
              ui.toast(on ? 'Bookmark removed' : 'Bookmarked');
              actions();
            } }
          ]);
        }
        function menu() {
          ui.menu(d.site, [
            { icon: 'search', label: 'Search, or another address', onclick: function () {
              ui.prompt('Search or an address', { value: '', placeholder: d.url, ok: 'Go' }, function (t) {
                if (!trim(t)) return;
                var url = address(t);
                if (url) return my.go({ url: url, typed: !/^https?:/i.test(trim(t)) });
                q.value = trim(t);
                close();
                if (under) KOS.shell.back();
                else { under = true; ctx.replace(p); }
                search(t);
              });
            } },
            { icon: 'refresh', label: 'Load again', onclick: function () { var t = here(); if (t.d) return ui.toast('This page is the answer to a form: send the form again'); t.fresh = true; t.scroll = 0; my.go(t, true); } },
            { icon: 'book', label: 'Save to the Library', onclick: save },
            { icon: 'news', label: 'Follow this site in News', onclick: function () { KOS.news.follow(d.url); } },
            { icon: 'text', label: 'Text size', onclick: textSize },
            { icon: 'info', label: 'Address', onclick: function () { ui.alert('Address', d.url); } }
          ]);
        }
        function textSize() {
          KOS.web.textSize(function () {
            text.style.fontSize = size() + 'rem';
            pictures();
            setTimeout(function () { vp.refreshPager(); nearby(); }, 0);
          });
        }
        function save() { KOS.web.save(d.url); }

        // -------------------------------------------------- what is on it

        function show(r, to) {
          d = r;
          values = {};
          to.fresh = false;
          title();
          actions();
          text.innerHTML = d.html || ''; // cleaned by the kernel (bookread/web.go)
          ui.lists(text);
          if (d.file) file();
          else {
            fields();
            pictures();
            if (!d.fields.length && !d.pics.length && trim(text.textContent).length < 20) {
              ui.clear(text);
              text.appendChild(d.status >= 400 ? ui.empty('web', 'The site didn’t send the page', d.site + ' answered with error ' + d.status + (d.status === 401 || d.status === 403 ? ': it doesn’t let this browser in.' : '.')) :
                ui.empty('web', 'Nothing to show here', 'This page is made by its scripts, and this browser runs none.'));
            }
          }
          foot();
          if (!to.d && d.status < 400 && !d.part) remember(d);
          vp.refreshPager();
          sc.scrollTop = 0;
          if (to.scroll) sc.scrollTop = to.scroll;
          else if (to.frag) jump(to.frag, true);
          vp.refreshPager();
          nearby();
          KOS.screen.changed(1);
        }
        function foot() {
          var row = [];
          if (d.part > 0) row.push(h('button', { cls: 'btn', text: '‹ Part ' + d.part, onclick: function () { my.go(U.extend({}, plain(), { part: d.part - 1 })); } }));
          if (d.part < d.parts - 1) row.push(h('button', { cls: 'btn', text: 'Part ' + (d.part + 2) + ' ›', onclick: function () { my.go(U.extend({}, plain(), { part: d.part + 1 })); } }));
          if (row.length) text.appendChild(h('div', { cls: 'btn-row wb-parts' }, row));
        }
        function plain() { return { url: d.url, reader: d.reader, kept: true }; }
        function file() {
          var f = d.file, mb = f.size > 0 ? (f.size > 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') : '';
          text.appendChild(ui.empty(f.book ? 'book' : 'folder', f.name, [f.type, mb].filter(function (x) { return x; }).join(' · ') +
            (f.book ? '' : '. The Kindle can’t open this kind of file.'), f.book ? { icon: 'download', label: 'Save to the Library', onclick: save } : null));
        }

        var view = KOS.web.view(vp, text, {
          pics: function () { return d ? d.pics : []; }, links: function () { return d ? d.links : []; }, parts: function () { return d ? d.parts : 1; },
          open: function (url) { my.go({ url: url }); }
        });
        var pictures = view.pictures, nearby = view.nearby, jump = view.jump;

        // -------------------------------------------------- forms

        function fields() {
          var el = text.querySelectorAll('.wf');
          U.each(d.fields, function (f, i) { values[i] = f.kind === 'check' || f.kind === 'radio' ? !!f.on : f.value; });
          for (var i = 0; i < el.length; i++) put(el[i], +el[i].getAttribute('data-c'));
        }
        function put(el, i) {
          var f = d.fields[i], c;
          if (!f) return;
          if (f.kind === 'button') {
            c = h('button', { cls: 'btn', text: f.hint, onclick: function () { send(f.form, i); } });
          } else if (f.kind === 'select') {
            c = h('button', { cls: 'btn wb-sel', onclick: function () { choose(i, c); } });
            c.innerHTML = '<span>' + U.esc(textFor(f, values[i])) + '</span>' + KOS.icon('down');
            c.setAttribute('aria-label', (f.hint || f.name || 'Choice') + ': ' + textFor(f, values[i]));
          } else if (f.kind === 'check' || f.kind === 'radio') {
            c = h('span', { cls: 'wb-check' + (f.kind === 'radio' ? ' one' : '') + (values[i] ? ' on' : ''), role: f.kind === 'radio' ? 'radio' : 'checkbox', 'aria-label': f.hint || f.name || 'Choice',
              html: KOS.icon('check'), onclick: function () {
                if (f.kind === 'check') values[i] = !values[i];
                else U.each(d.fields, function (o, j) { if (o.kind === 'radio' && o.form === f.form && o.name === f.name) values[j] = j === i; });
                marks();
              } });
            c.setAttribute('data-n', i);
          } else {
            c = f.kind === 'area' ? ui.grows(h('textarea', { cls: 'input', rows: 4, placeholder: f.hint || '' })) : ui.input('', f.hint || '', f.kind === 'password' ? 'password' : 'text');
            c.value = f.value;
            c.setAttribute('aria-label', f.hint || f.name || 'Text');
            c.addEventListener('input', function () { values[i] = c.value; }, false);
            c.addEventListener('keyup', function (e) { values[i] = c.value; if (e.keyCode === 13 && f.kind !== 'area') { c.blur(); send(f.form, null); } }, false);
          }
          el.className += ' f-' + f.kind;
          el.appendChild(c);
        }
        function marks() {
          var all = text.querySelectorAll('.wb-check');
          for (var i = 0; i < all.length; i++) U.toggleClass(all[i], 'on', !!values[+all[i].getAttribute('data-n')]);
        }
        function textFor(f, val) { var t = val; U.each(f.options || [], function (o) { if (o.value === val) { t = o.text; return false; } }); return t || '—'; }
        function choose(i, c) {
          var f = d.fields[i];
          ui.menu(f.hint || 'Choose', (f.options || []).map(function (o) {
            return { icon: o.value === values[i] ? 'check' : '', label: o.text || '—', onclick: function () {
              values[i] = o.value;
              c.querySelector('span').textContent = o.text || '—';
              c.setAttribute('aria-label', (f.hint || f.name || 'Choice') + ': ' + o.text);
            } };
          }));
        }
        // button: the one that was tapped; null: Enter in a field, so the form's first
        function send(form, button) {
          var fm = d.forms[form], out = [], secret = false;
          U.each(d.fields, function (f, i) {
            if (f.form !== form) return;
            if (f.kind === 'button') {
              if (button === null) button = i;
              if (i === button && f.name) out.push([f.name, f.value]);
              return;
            }
            if (f.kind === 'password' && values[i]) secret = true;
            if (!f.name) return;
            if (f.kind === 'check' || f.kind === 'radio') { if (values[i]) out.push([f.name, f.value]); } else out.push([f.name, String(values[i])]);
          });
          function go() { my.go({ url: fm.action, form: { url: fm.action, method: fm.method, enc: fm.enc || '', fields: out } }); }
          if (secret && /^http:/i.test(fm.action)) return ui.confirm('Send the password?', siteOf(fm.action) + ' has no protected connection: others on the same network could read it.', 'Send', go, true);
          go();
        }

        // -------------------------------------------------- back

        function close() { my.live = false; asked++; view.stop(); }
        vp.onBack = function () {
          if (!my.live || trail.length < 2) return false;
          trail.pop();
          my.go(here(), true);
          return true;
        };
        vp.onClose = close;
        vp.onShow = function () { vp.refreshPager(); };
        my.at = function () { return { url: d && d.url, trail: trail.length, part: d ? d.part : 0, data: d }; };
        KOS.web.now = my.at; // for the self-test
        return my;
      }

      p.onShow = function () { if (dirty) render(); };
      render();
      var want = ctx.params || {};
      if (want.url) return visit(want.url); // that page alone: Back goes where the person was
      ctx.show(p);
      under = true;
      if (want.q) { q.value = want.q; search(want.q); }
    }
  });
})(window.KOS);

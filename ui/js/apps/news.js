/*
 * News — the sites a person follows, the newest articles of all of them in
 * one list, each one whole and kept on the Kindle to read without Wi-Fi.
 *
 * The kernel asks the feeds and cleans the articles (kernel/news.go); an
 * article is drawn by the Browser's page view (KOS.web.view). kv "news":
 *   feeds   the kernel's: [{id, name, url, site, whole, count, updated, error}]
 *   read    { '<article>': when }
 *   kept    [{id, title, feed, name, at}]: they stay when their site drops them
 *   tab     'new' | 'all' | 'kept'
 * Settings: news.hours (how often the sites are asked), news.ahead (articles
 * fetched whole before they are opened).
 *
 * Opens with params {id} (an article, alone), {feed} (one site's articles) or
 * {follow: address} (from the Browser).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var STEP = 40; // rows drawn at once

  // Sites that send whole articles or let them be read, and answer a Kindle
  var IDEAS = [
    ['BBC News', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'World news'],
    ['NPR', 'https://feeds.npr.org/1001/rss.xml', 'News from the US'],
    ['ANSA', 'https://www.ansa.it/sito/ansait_rss.xml', 'News in Italian'],
    ['Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index', 'Technology'],
    ['Hacker News', 'https://hnrss.org/frontpage', 'What programmers read'],
    ['Quanta Magazine', 'https://www.quantamagazine.org/feed/', 'Science and mathematics'],
    ['Nature', 'https://www.nature.com/nature.rss', 'Science'],
    ['NASA', 'https://www.nasa.gov/feed/', 'Space']
  ];

  function db() { return KOS.kv('news'); }
  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function count(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function when(at) {
    var d = KOS.time.of(at), now = KOS.time.now();
    if (U.ymd(d) === U.ymd(now)) return KOS.time.clock(d);
    if (U.ymd(d) === U.ymd(new Date(now.getTime() - 86400000))) return 'Yesterday';
    return KOS.time.dateShort(d);
  }
  function readMap() { return db().peek('read', {}) || {}; }
  function setRead(ids, on) {
    var m = U.extend({}, readMap()), k = [], id;
    U.each(ids, function (i) { if (on) m[i] = Date.now(); else delete m[i]; });
    for (id in m) k.push(id);
    if (k.length > 2500) { // the oldest are long gone from every feed
      k.sort(function (a, b) { return m[b] - m[a]; });
      U.each(k.slice(2000), function (i) { delete m[i]; });
    }
    db().put('read', m);
  }

  // The list as last asked: for Home's widget and Find
  var last = null, asked = 0, calls = 0, newest = 0;
  function load(cb) {
    var mine = ++calls;
    KOS.get('/api/news', function (err, d) {
      if (!err && d && mine > newest) { newest = mine; last = d; asked = Date.now(); } // (an older answer that comes later is no news)
      if (cb) cb(err, last);
    });
  }
  function unread() {
    var m = readMap();
    return ((last && last.items) || []).filter(function (it) { return !m[it.id]; });
  }
  KOS.events.on('news', function (d) { if (d && !d.busy) asked = 0; });

  KOS.news = { follow: function (url) { KOS.shell.launch('news', { follow: url }, { stack: true }); }, unread: unread };

  KOS.find.register(function (term, add) {
    if (!last) { load(function () { if (KOS.find.refresh) KOS.find.refresh(); }); last = { feeds: [], items: [] }; }
    U.each(last.items, function (it) {
      if (it.title.toLowerCase().indexOf(term) > -1) add({ group: 'News', icon: 'news', title: it.title, sub: when(it.at) + '  ·  ' + nameOf(last, it.feed), app: 'news', params: { id: it.id } });
    });
  });
  function nameOf(d, feed) {
    var n = '';
    U.each((d && d.feeds) || [], function (f) { if (f.id === feed) n = f.name; });
    return n;
  }

  KOS.widgets.register({
    id: 'news', apps: ['news'], name: 'News', icon: 'news', description: 'The newest article of the sites you follow',
    open: function () {
      var l = unread();
      KOS.shell.launch('news', l.length ? { id: l[0].id } : {});
    },
    render: function (box) {
      function draw() {
        var l = unread(), any = last && last.feeds.length, it = l[0];
        KOS.widgets.fill(box, 'news', it ? nameOf(last, it.feed) : 'News', it ? it.title : any ? 'All read' : 'Follow a site',
          it ? [when(it.at) + ' · ' + l.length + ' to read', l.length + ' to read'] : any ? ['The next articles come by themselves', 'More to come'] : ['Its articles come here', 'Tap to add']);
      }
      draw();
      if (!last || Date.now() - asked > 300000) load(draw);
    }
  });

  KOS.apps.register({
    id: 'news', name: 'News', icon: 'news', category: 'reading',
    description: 'The sites you follow, to read without Wi-Fi',
    open: function (ctx) {
      var store = db(), want = ctx.params || {}, tab = store.peek('tab', 'new') || 'new';
      var data = last || { feeds: [], items: [] }, ready = !!last, busy = false,
        sent = false, // “Look for news” is on its way to the kernel
        late = 0;     // lists asked for that will hold more than this one: until they come nothing is “All read”
      var offers = null; // the Follow page draws its suggestions anew when the list has come
      var session = {}; // read since the page opened: they stay in New, no longer bold

      function feedOf(id) { for (var i = 0; i < data.feeds.length; i++) if (data.feeds[i].id === id) return data.feeds[i]; return null; }
      function kept() { return store.peek('kept', []) || []; }
      function isKept(id) { return kept().some(function (k) { return k.id === id; }); }

      // ---------------------------------------------------------- the list

      var p = ui.page({ title: 'News', actions: actions() }), box = h('div'), shown = STEP, dirty = false;
      p.body.appendChild(box);
      function actions() {
        return [{ icon: 'more', label: 'More', onclick: menu }, { icon: 'refresh', label: 'Look for news', onclick: refresh }, { icon: 'plus', label: 'Follow a site', onclick: function () { followPage(); } }];
      }
      function menu() {
        var left = unread();
        ui.menu('News', [
          { icon: 'rss', label: 'Sites', onclick: sitesPage },
          left.length > 0 && { icon: 'check', label: 'Mark all as read', onclick: function () {
            var ids = left.map(function (it) { return it.id; });
            setRead(ids, true);
            render();
            ui.toast(count(ids.length, 'article') + ' marked as read', { action: 'Undo', onaction: function () { setRead(ids, false); render(); } });
          } },
          { icon: 'settings', label: 'Options', onclick: options }
        ]);
      }
      function options() {
        ui.sheet('Options', function (el) {
          el.appendChild(h('div', { cls: 'caps section-title', text: 'Look for news every' }));
          el.appendChild(ui.seg([{ value: 1, label: '1 h' }, { value: 3, label: '3 h' }, { value: 6, label: '6 h' }, { value: 12, label: '12 h' }], KOS.settings.get('news.hours', 3), function (v) { KOS.settings.set('news.hours', v); }));
          var l = h('div', { cls: 'list boxed', style: 'margin-top:1rem' });
          l.appendChild(ui.row({ title: 'Read without Wi-Fi', sub: 'Fetches the newest articles before you open them', wrap: true, end: ui.switchEl(KOS.settings.get('news.ahead', true) !== false, function (v) { KOS.settings.set('news.ahead', v); }) }));
          el.appendChild(l);
        });
      }
      function refresh() {
        if (!data.feeds.length) return followPage();
        busy = sent = true;
        head();
        KOS.api('POST', '/api/news/refresh', {}, function (err) {
          sent = false;
          if (!err) return;
          busy = false;
          head();
          ui.toast(err.message);
        });
      }
      function head(d) {
        var n = unread().length;
        p.setTitle('News', busy || late ? 'Looking for news…' + (d && d.total > 3 ? ' ' + d.done + ' of ' + d.total : '') :
          data.feeds.length ? (n ? n + ' to read' : 'All read') + (data.updated ? '  ·  looked ' + (U.ymd(KOS.time.of(data.updated)) === U.ymd(KOS.time.now()) ? 'at ' + when(data.updated) : when(data.updated).replace('Yesterday', 'yesterday')) : '') : '');
      }
      function row(it, list, site) {
        var isNew = !readMap()[it.id];
        return ui.row({ title: it.title, titleWrap: true, sub: when(it.at) + (site ? '' : '  ·  ' + (it.name || nameOf(data, it.feed))), cls: 'nw-row' + (isNew ? '' : ' seen'),
          onclick: function () { article(it, list); } });
      }
      // rows, STEP at a time: hundreds at once keep the Kindle busy for seconds
      function fill(el, list, site, page) {
        var l = h('div', { cls: 'list bare' }), n = 0;
        function more() {
          var old = l.querySelector('.nw-more');
          if (old) l.removeChild(old);
          U.each(list.slice(n, n + STEP), function (it) { l.appendChild(row(it, list, site)); });
          n = Math.min(list.length, n + STEP);
          if (n < list.length) l.appendChild(ui.row({ icon: 'down', title: 'Show more', sub: count(list.length - n, 'older article'), cls: 'nw-more', onclick: function () { more(); page.refreshPager(); } }));
        }
        more();
        while (n < shown && n < list.length) more();
        el.appendChild(l);
      }
      function render() {
        dirty = false;
        head();
        ui.clear(box);
        if (!ready) { box.appendChild(ui.empty('news', 'Opening…', '')); return p.refreshPager(); }
        if (!data.feeds.length && !kept().length) {
          box.appendChild(ui.empty('news', 'The news you choose', 'Follow the sites you like: their articles come here by themselves, whole, and can be read without Wi-Fi.',
            { icon: 'plus', label: 'Follow a site', onclick: function () { followPage(); } }));
          return p.refreshPager();
        }
        var m = readMap(), l = tab === 'kept' ? kept() : tab === 'all' ? data.items : data.items.filter(function (it) { return !m[it.id] || session[it.id]; });
        box.appendChild(ui.seg([{ value: 'new', label: 'New' }, { value: 'all', label: 'All' }, { value: 'kept', label: 'Kept' }], tab, function (v) {
          tab = v; shown = STEP; session = {};
          store.put('tab', v);
          p.scroller.scrollTop = 0;
          render();
        }));
        var bad = data.feeds.filter(function (f) { return f.error; });
        if (bad.length && tab !== 'kept') {
          box.appendChild(h('div', { cls: 'list boxed', style: 'margin-top:0.7rem' }, ui.row({ icon: 'info', title: bad.length === 1 ? bad[0].name + ' didn’t answer' : count(bad.length, 'site') + ' didn’t answer', titleWrap: true, sub: bad.length === 1 ? bad[0].error : 'Tap to see which', wrap: true, chevron: true, onclick: sitesPage })));
        }
        if (l.length) fill(box, l, false, p);
        else if (tab === 'kept') box.appendChild(ui.empty('bookmark', 'Nothing kept', 'The bookmark at the top of an article keeps it here, also when its site has dropped it.'));
        else if ((busy || late) && !data.items.length) box.appendChild(ui.empty('news', 'Getting the articles…', ''));
        else if (tab === 'all') box.appendChild(ui.empty('rss', 'No articles', 'The sites you follow have sent nothing yet.'));
        else box.appendChild(ui.empty('check', 'All read', data.items.length ? 'The next articles come by themselves.' : 'The sites you follow have sent nothing yet.'));
        p.refreshPager();
      }

      // ---------------------------------------------------------- sites

      function sitesPage() {
        var sp = ui.page({ title: 'Sites', actions: [{ icon: 'plus', label: 'Follow a site', onclick: function () { followPage(); } }] });
        function draw() {
          ui.clear(sp.body);
          sp.setTitle('Sites', data.feeds.length ? count(data.feeds.length, 'site') + ' followed' : '');
          if (!data.feeds.length) { sp.body.appendChild(ui.empty('rss', 'No sites yet', 'Follow the sites whose articles you want here.', { icon: 'plus', label: 'Follow a site', onclick: function () { followPage(); } })); return sp.refreshPager(); }
          var l = h('div', { cls: 'list bare' });
          U.each(data.feeds, function (f) {
            l.appendChild(ui.row({ icon: f.error ? 'info' : 'rss', title: f.name, sub: f.error ? f.error : f.site + '  ·  ' + count(f.count, 'article'), wrap: !!f.error, onclick: function () { sitePage(f.id); },
              end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options for ' + f.name, onclick: function (e) { if (e && e.stopPropagation) e.stopPropagation(); siteMenu(f); } }), endCls: 'narrow' }));
          });
          sp.body.appendChild(l);
          sp.refreshPager();
        }
        function siteMenu(f) {
          ui.menu(f.name, [
            { icon: 'edit', label: 'Rename', onclick: function () {
              ui.prompt('Rename', { value: f.name, ok: 'Save' }, function (v) { if (trim(v)) KOS.api('POST', '/api/news/feed', { id: f.id, name: trim(v) }, again); });
            } },
            { icon: 'text', label: 'Whole articles: ' + (f.whole ? 'on' : 'off'), onclick: function () {
              KOS.api('POST', '/api/news/feed', { id: f.id, whole: !f.whole }, function (err) {
                again(err);
                if (!err) ui.toast(f.whole ? 'Articles as the site sends them' : 'Articles are fetched from their pages');
              });
            } },
            { icon: 'info', label: 'Address', onclick: function () { ui.alert('Address', f.url); } },
            { icon: 'trash', label: 'Stop following', onclick: function () {
              ui.confirm('Stop following ' + f.name + '?', 'Its articles leave the Kindle, except those you kept.', 'Stop following', function () { KOS.api('POST', '/api/news/remove', { id: f.id }, again); }, true);
            } }
          ]);
        }
        function again(err) {
          if (err) return ui.alert('That didn’t work', err.message);
          reload(draw);
        }
        sp.onShow = draw;
        draw();
        ctx.show(sp);
      }
      function sitePage(id) {
        var f = feedOf(id);
        if (!f) return;
        var fp = ui.page({ title: f.name, subtitle: f.site, whole: true }), list = null;
        function draw() {
          ui.clear(fp.body);
          if (f.error) fp.body.appendChild(h('div', { cls: 'list boxed', style: 'margin-bottom:0.7rem' }, ui.row({ icon: 'info', title: 'It didn’t answer', sub: f.error, wrap: true })));
          if (!list) fp.body.appendChild(ui.empty('news', 'Opening…', ''));
          else if (list.length) fill(fp.body, list, true, fp);
          else fp.body.appendChild(ui.empty('rss', 'No articles', f.site + ' has sent nothing yet.'));
          fp.refreshPager();
        }
        KOS.get('/api/news?feed=' + id, function (err, d) { list = (d && d.items) || []; draw(); });
        fp.onShow = function () { if (list) draw(); };
        draw();
        ctx.show(fp);
      }
      function followPage(address) {
        var fp = ui.page({ title: 'Follow a site' }), going = '';
        offers = draw;
        fp.onClose = function () { offers = null; };
        var add = ui.adder('A site, like nasa.gov', function (v) { follow(v, ''); });
        fp.body.appendChild(add);
        fp.body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'News finds the site’s feed by itself. The address of an RSS, Atom or JSON feed works too.' }));
        var rest = fp.body.appendChild(h('div', { style: 'padding-top:1.2rem' }));
        function followed(url) { return data.feeds.some(function (f) { return f.url === url; }); }
        function draw() {
          ui.clear(rest);
          function part(name, l) {
            l = l.filter(function (x) { return !followed(x[1]); });
            if (!l.length) return;
            rest.appendChild(h('div', { cls: 'caps section-title', text: name }));
            var el = rest.appendChild(h('div', { cls: 'list' }));
            U.each(l, function (x) {
              el.appendChild(ui.row({ icon: 'rss', title: x[0], sub: going === x[1] ? 'Getting its articles…' : x[2], onclick: function () { follow(x[1], x[0]); },
                end: h('button', { cls: 'btn-ic', html: KOS.icon('plus'), 'aria-label': 'Follow ' + x[0], onclick: function (e) { if (e && e.stopPropagation) e.stopPropagation(); follow(x[1], x[0]); } }), endCls: 'narrow' }));
            });
          }
          part('From the News Reader', older);
          part('Suggestions', IDEAS);
          fp.refreshPager();
        }
        function follow(url, name) {
          if (going) return;
          going = url;
          draw();
          if (!name) ui.toast('Asking ' + url + '…', 20000);
          KOS.api('POST', '/api/news/add', { url: url, name: name }, function (err, f) {
            going = '';
            if (err) { draw(); if (!name) { ui.toast('It didn’t work', 1); add.querySelector('input').value = url; } return ui.alert('Couldn’t follow it', err.message); }
            newest = calls; // (a list asked for before this doesn't know the site)
            if (!followed(f.url)) data.feeds = data.feeds.concat([f]); // (its articles come with the next answer)
            ui.toast('Following ' + f.name + ': ' + count(f.count, 'article'));
            fresh(draw);
          }, { timeout: 90000 });
        }
        // the sites of the old News Reader from the Store, when it was used
        var older = [];
        KOS.get('/api/kv/com.andrythebeast.rss/feeds', function (err, l) {
          if (err || !l || !l.length) return;
          older = l.filter(function (f) { return f && f.url; }).map(function (f) { return [f.title || f.url, f.url, f.url.replace(/^https?:\/\/(www\.)?/, '')]; });
          draw();
        });
        draw();
        ctx.show(fp);
        if (address) follow(address, '');
      }

      // ---------------------------------------------------------- an article

      function article(it, list) {
        var ap = ui.page({ title: 'News', lines: true });
        var text = h('div', { cls: 'nw-art' }), body = null, view = null, a = null, live = true;
        ap.body.appendChild(text);
        ui.words(text, { page: ap, lang: function () { return (a && a.lang) || ''; }, from: function () { return a ? a.title + ', ' + a.name : ''; } });
        function head() { ap.setTitle((a && a.name) || it.name || nameOf(data, it.feed) || 'News', a || it.title ? when((a || it).at) : ''); }
        function size() { text.style.fontSize = KOS.web.size() + 'rem'; }
        function acts() {
          var on = isKept(it.id);
          ap.setActions([
            { icon: 'more', label: 'More', onclick: function () {
              ui.menu(a ? a.title : it.title, [
                a && a.link && { icon: 'web', label: 'Open its page in the Browser', onclick: function () { KOS.web.open(a.link); } },
                a && a.link && { icon: 'book', label: 'Save to the Library', onclick: function () { KOS.web.save(a.link); } },
                { icon: 'text', label: 'Text size', onclick: function () { KOS.web.textSize(function () { size(); if (view) view.pictures(); setTimeout(function () { ap.refreshPager(); if (view) view.nearby(); }, 0); }); } },
                { icon: 'undo', label: 'Mark as unread', onclick: function () { setRead([it.id], false); delete session[it.id]; dirty = true; ctx.back(); } }
              ]);
            } },
            { icon: 'bookmark', label: on ? 'Stop keeping it' : 'Keep this article', on: on, onclick: function () {
              var l = kept().filter(function (k) { return k.id !== it.id; });
              if (!on) l.unshift({ id: it.id, title: a ? a.title : it.title, feed: it.feed || (a && a.feed), name: (a && a.name) || it.name || nameOf(data, it.feed), at: it.at });
              store.put('kept', l);
              dirty = true;
              ui.toast(on ? 'No longer kept' : 'Kept');
              acts();
            } }
          ]);
        }
        function next() { for (var i = 0; list && i < list.length - 1; i++) if (list[i].id === it.id) return list[i + 1]; return null; }
        function get() {
          var id = it.id;
          if (view) { view.stop(); view = null; }
          ui.clear(text);
          text.appendChild(ui.empty('news', 'Opening…', ''));
          ap.refreshPager();
          KOS.get('/api/news/article?id=' + it.id, function (err, d) {
            if (!live || id !== it.id) return;
            ui.clear(text);
            if (err) { text.appendChild(ui.empty(err.refused ? 'news' : 'wifiOff', 'Couldn’t open it', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: get })); return ap.refreshPager(); }
            a = d;
            head();
            draw();
          }, { timeout: 60000 });
        }
        function draw() {
          var n = next(), min = Math.max(1, Math.round(a.words / 230));
          text.appendChild(h('h1', { cls: 'nw-title', text: a.title }));
          text.appendChild(h('div', { cls: 'nw-by', text: ui.facts([a.by, a.name, KOS.time.dateShort(KOS.time.of(a.at)) + ', ' + KOS.time.clock(KOS.time.of(a.at)), a.words > 60 ? min + ' min read' : '']) }));
          body = text.appendChild(h('div', { cls: 'wb-page' }));
          body.innerHTML = a.html || ''; // cleaned by the kernel (bookread/web.go)
          ui.lists(body);
          U.each([].slice.call(body.querySelectorAll('.wf')), function (f) { f.parentNode.removeChild(f); });
          view = KOS.web.view(ap, body, { pics: function () { return a.pics; }, links: function () { return a.links; }, open: function (url, el) {
            KOS.web.open(url);
            setTimeout(function () { U.removeClass(el, 'on'); }, 600);
          } });
          view.pictures();
          if (a.short) {
            text.appendChild(h('div', { cls: 'list boxed nw-end' }, ui.row({ icon: 'wifi', title: 'This is only its beginning', sub: (a.why || 'The site didn’t send the rest.') + ' Tap to try again.', wrap: true, onclick: get })));
          }
          if (n) text.appendChild(h('div', { cls: 'list boxed nw-end' }, ui.row({ title: n.title, titleWrap: true, sub: 'Next  ·  ' + (n.name || nameOf(data, n.feed)), chevron: true, onclick: function () {
            it = n; a = null; // in this page: Back goes to the list
            head();
            acts();
            get();
          } })));
          if (!readMap()[it.id]) { setRead([it.id], true); session[it.id] = true; dirty = true; }
          ap.refreshPager();
          ap.scroller.scrollTop = 0;
          view.nearby();
          KOS.screen.changed(1);
        }
        head();
        size();
        acts();
        ap.onClose = function () { live = false; if (view) view.stop(); };
        ctx.show(ap);
        get();
      }

      // ---------------------------------------------------------- start

      function got(d) {
        if (d) { data = d; ready = true; busy = d.busy || sent; }
        dirty = true;
        if (p.el.offsetWidth) render();
        if (offers) offers();
      }
      function reload(cb) { load(function (err, d) { got(d); if (cb) cb(); }); }
      function fresh(cb) { late++; head(); load(function (err, d) { late--; got(d); if (cb) cb(); }); } // (there is something new in it)
      function onNews(d) {
        if (!d) return;
        busy = d.busy;
        if (busy) return head(d);
        fresh();
      }
      KOS.events.on('news', onNews);
      p.onClose = function () { KOS.events.off('news', onNews); };
      p.onShow = function () { if (dirty) render(); };
      if (want.id) { // that article alone: Back goes where the person was
        p.onClose();
        var first = null;
        U.each(data.items.concat(kept()), function (x) { if (x.id === want.id && !first) first = x; });
        return article(first || { id: want.id, title: '', at: 0 }, unread());
      }
      render();
      ctx.show(p);
      reload();
      if (want.feed) sitePage(want.feed);
      if (want.follow) followPage(want.follow);
    }
  });
})(window.KOS);

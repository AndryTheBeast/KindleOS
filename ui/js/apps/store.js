/*
 * Store — browse, install, update and remove community apps.
 *
 * Kernel API:
 *   GET  /api/store/catalog[?refresh=1]  merged registry
 *   GET  /api/store/shot?id=&n=[&small=1] picture n of an app's page, a PNG
 *   GET  /api/store/installed            [manifest]
 *   POST /api/store/install {id}         → manifest
 *   POST /api/store/uninstall {id, keepData}
 *   GET  /api/wiki/packs                 the offline Wikipedia packs on the Kindle
 *
 * An entry of kind "wikipack" is an offline Wikipedia pack (kernel/wikipack.go):
 * one download with its progress shown, opened in the Wikipedia app, removed
 * without the "keep my data" question. Opens with params {app: id} (that
 * entry's page) or {kind: 'wikipack'} (the list of packs).
 * KOReader (kind "program", kernel/kopackage.go) is always offered: not an app
 * of the catalog but a program of its own, from its own releases on GitHub.
 * Added, it is a tile on Home; its version and size are shown before anything
 * is downloaded.
 * After an install/uninstall the kernel emits 'apps' and the shell reloads
 * the Home grid by itself.
 *
 * Everything in the catalog is untrusted remote data: it only ever reaches
 * the page through textContent or U.esc().
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var CSS = [
    '.sto-row .r-ic { width: 4.5rem; }',
    '.sto-row .st-ic { width: 3.4rem; height: 3.4rem; line-height: 3.2rem; }',
    '.sto-row .r-sub { line-height: 1.25; }', // read whole: a cut at two lines ended KOReader’s in the middle, at a comma
    'body.big-text .sto-row .r-title { white-space: normal; }', // names read whole
    '.sto-row .r-end { width: 6.4rem; }', '.list.boxed .sto-row .r-end { width: 7.3rem; }',
    '.sto-hero { display: table; width: 100%; table-layout: fixed; }',
    '.sto-hero > div { display: table-cell; vertical-align: middle; }',
    '.sto-hero .sto-hic { width: 6.4rem; }',
    'body.big-text .sto-hero .sto-hic { width: 5.4rem; }', 'body.big-text .sto-hero .st-ic.lg { width: 4.6rem; height: 4.6rem; line-height: 4.4rem; }', // “essentials:” ran over the card’s side in Mono
    '.sto-hero h2 { margin: 0.1rem 0 0.2rem; }',
    '.sto-hero .btn { margin-top: 0.7rem; background: #fff; color: #000; border-color: #fff; }',
    '.sto-tiles { font-size: 0; margin: 0 -0.3rem; }',
    '.sto-tile { display: inline-block; width: 33.33%; padding: 0.3rem; font-size: 1rem; vertical-align: top; }',
    '.sto-even .sto-tile { width: 50%; }', // two or four of them: no tile alone in its row
    // built like the Quick settings tiles (os.css): no fixed height with the
    // contents hung from the top, but equal space above the pictogram's ink
    // and under the label's baseline
    '.sto-tile > div { border: 2px solid #000; border-radius: 0.55rem; text-align: center; padding: 0.93rem 0.2rem 1.07rem; }',
    '.sto-tile > div > div { line-height: 0; }',
    '.sto-tile .ic { display: block; margin: 0 auto; width: 1.7rem; height: 1.7rem; }',
    '.sto-tile span { display: block; font-size: 0.8rem; line-height: 1; font-weight: bold; margin: 0.45rem 0 -0.12em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 0.3rem 0.12em; }', // 0.12em: the tails' room
    'body.big-text .sto-tile span { font-size: 0.7rem; padding-left: 0; padding-right: 0; }', // "Productivity"
    '.sto-tile:active > div { background: #000; color: #fff; }',
    '.sto-desc { white-space: pre-wrap; word-wrap: break-word; line-height: 1.45; }',
    '.sto-info { width: 100%; border-collapse: collapse; table-layout: fixed; }',
    '.sto-info td { border-bottom: 1px dotted #777; padding: 0.55rem 0; vertical-align: top; }',
    '.sto-info td.k { color: #444; width: 38%; padding-right: 0.4rem; }',
    'body.big-text .sto-info td.k { width: 42%; }', // "Newest version" stood 15 px from its date
    '.sto-info td.v { text-align: right; font-weight: bold; word-wrap: break-word; }',
    '.sto-log { margin: 0.3rem 0 0 1.3rem; }',
    '.sto-log li { margin-bottom: 0.2rem; }',
    // the app's pictures, two side by side: frames of a screen's shape, so
    // nothing moves when a picture comes in
    '.sto-shots { display: table; width: 100%; table-layout: fixed; }',
    '.sto-shots > div { display: table-cell; width: 50%; vertical-align: top; }',
    '.sto-shots > div:first-child { padding-right: 0.45rem; }',
    '.sto-shots > div:last-child { padding-left: 0.45rem; }',
    '.sto-shots.one { width: 50%; margin: 0 auto; }', '.sto-shots.one > div { width: 100%; padding: 0; }',
    '.sto-pic { position: relative; height: 0; padding-bottom: 135.07%; border: 2px solid #000; border-radius: 0.55rem; background: #fff; overflow: hidden; }',
    '.sto-pic img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; border-radius: 0.45rem; }',
    '.sto-pic .sto-none { position: absolute; left: 0; right: 0; top: 50%; height: 5rem; margin-top: -2.5rem; padding: 0 0.6rem; text-align: center; color: #444; font-size: 0.8rem; line-height: 1.3; }',
    '.sto-pic .sto-none .ic { display: block; width: 2rem; height: 2rem; margin: 0 auto 0.4rem; }',
    '.sto-cap { margin-top: 0.45rem; text-align: center; font-size: 0.8rem; line-height: 1.25; color: #444; }',
    // "Pictures   ‹ 1–2 of 3 ›" on one line: the arrows are taller than it and
    // reach into the empty room around it, so the title stays as every other
    '.sto-pics > .section-title:first-child { margin-top: 1.4rem; }',
    '.sto-turn { float: right; margin-right: -0.7rem; white-space: nowrap; }',
    '.sto-turn .btn-ic { margin: -1rem 0; font-size: 1rem; }', 'body.a-big .sto-turn .btn-ic { margin: -1.3rem 0; }',
    '.sto-turn span { display: inline-block; min-width: 4.4rem; text-align: center; }',
    '.sto-feat { margin: 0 0 0 1.3rem; }', '.sto-feat li { margin-bottom: 0.3rem; line-height: 1.35; }', '.sto-feat li:last-child { margin-bottom: 0; }',
    '.sto-fn { padding: 0.55rem 0; border-bottom: 1px dotted #777; line-height: 1.35; }', '.sto-fn:first-child { padding-top: 0; }', '.sto-fn:last-child { border-bottom: 0; padding-bottom: 0; }',
    '.sto-warn { border-style: dashed; }',
    '.sto-src { word-wrap: break-word; white-space: normal; }',
    'body.t-ink .sto-tile > div { border-color: #fff; }',
    'body.t-ink .sto-tile:active > div { background: #fff; color: #000; }',
    'body.t-ink .sto-pic { background: #000; border-color: #fff; }', 'body.t-ink .sto-cap, body.t-ink .sto-pic .sto-none { color: #bbb; }',
    'body.t-ink .sto-info td { border-bottom-color: #777; }',
    'body.t-ink .sto-info td.k { color: #bbb; }',
    'body.t-ink .sto-hero .btn { background: #000; color: #fff; border-color: #000; }'
  ].join('\n');

  function injectStyle() {
    if (document.getElementById('sto-style')) return;
    var s = document.createElement('style');
    s.id = 'sto-style';
    s.appendChild(document.createTextNode(CSS));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  function str(v) { return v === undefined || v === null ? '' : String(v); }
  function trim(s) { return str(s).replace(/^\s+|\s+$/g, ''); }

  // Dotted version compare: 1.10.0 > 1.9.3. Returns -1, 0 or 1.
  function cmpVer(a, b) {
    var x = str(a).replace(/^v/i, '').split('.'), y = str(b).replace(/^v/i, '').split('.');
    var n = Math.max(x.length, y.length);
    for (var i = 0; i < n; i++) {
      var p = parseInt(x[i], 10), q = parseInt(y[i], 10);
      if (isNaN(p)) p = 0;
      if (isNaN(q)) q = 0;
      if (p !== q) return p > q ? 1 : -1;
    }
    return 0;
  }

  function humanSize(n) {
    n = +n || 0;
    if (n <= 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (Math.round(n / 104857.6) / 10) + ' MB';
  }

  var PACK = 'wikipack'; // an offline Wikipedia pack
  var PROGRAM = 'program';
  var KO = {
    id: 'koreader', name: 'KOReader', kind: PROGRAM, icon: 'koreader', category: 'reading', author: 'The KOReader community',
    summary: 'Reads PDF, DjVu, comics and many more, beside KindleOS.',
    description: 'KOReader is a free program made by its own community, not a part of KindleOS. It opens almost every kind of book file, and has a setting for nearly everything.\n\n' +
      'KindleOS gives it a tile on Home and waits underneath while it is open. To come back, open KOReader\u2019s menu and choose Exit. Books you open in KindleOS still open in KindleOS.',
    features: ['PDF and DjVu, with cropped margins and text that flows', 'EPUB, MOBI, FB2, comics (CBZ) and more', 'Its own dictionaries, highlights and statistics'],
    license: 'AGPL 3.0', homepage: 'koreader.rocks', repo: 'koreader/koreader'
  };

  var IMG_RE = /\.(png|svg|jpg|jpeg|gif)$/i;
  var SAFE_REPO = /^[A-Za-z0-9_.\-]+\/[A-Za-z0-9_.\-]+$/;
  var SAFE_PART = /^[A-Za-z0-9_.\-\/]*$/;

  // Icon element: an icon name from icons.js, or an image file in the app's repo.
  function iconEl(app, big) {
    var box = h('span', { cls: 'st-ic' + (big ? ' lg' : '') });
    var ic = str(app && app.icon);
    if (IMG_RE.test(ic) && app.repo && SAFE_REPO.test(app.repo) && SAFE_PART.test(ic) &&
        SAFE_PART.test(str(app.path)) && SAFE_PART.test(str(app.ref)) && (ic + str(app.path) + str(app.ref)).indexOf('..') < 0) {
      var path = str(app.path).replace(/^\/+|\/+$/g, '');
      var src = 'https://raw.githubusercontent.com/' + app.repo + '/' + (app.ref || 'main') + '/' + (path ? path + '/' : '') + ic.replace(/^\/+/, '');
      var img = h('img', { src: src, alt: '' });
      img.onerror = function () { box.innerHTML = KOS.icon('puzzle'); };
      box.appendChild(img);
    } else {
      box.innerHTML = KOS.icon(KOS.icons[ic] ? ic : 'puzzle');
    }
    return box;
  }

  KOS.apps.register({
    id: 'store', name: 'Store', icon: 'store', category: 'system',
    description: 'Get apps, games and widgets',
    open: function (ctx) {
      injectStyle();
      var catalog = null, catErr = null, installed = [], instMap = {};
      var loading = false, tab = 'discover';
      var busy = {}; // id → true while installing

      var p = ui.page({
        title: 'Store',
        actions: [
          { icon: 'search', label: 'Search', onclick: function () { openSearch(); } },
          { icon: 'more', label: 'More', onclick: storeMenu }
        ]
      });
      p.onShow = function () { current = render; render(); };

      function onApps() { loadInstalled(function () { if (current) current(); }); }
      KOS.events.on('apps', onApps);
      p.onClose = function () { KOS.events.off('apps', onApps); KOS.events.off('koget', onGet); };

      // current() re-renders whichever page is on top (detail, list…)
      var current = null;

      // ---------------------------------------------------------- data

      function setInstalled(list) {
        installed = list instanceof Array ? list : [];
        instMap = {};
        U.each(installed, function (m) { if (m && m.id) instMap[m.id] = m; });
      }

      // apps, and the offline packs (which are not apps: Home never lists them)
      function loadInstalled(cb) {
        KOS.get('/api/store/installed', function (err, list) {
          KOS.get('/api/wiki/packs', function (perr, d) {
            if (!err) {
              var all = (list instanceof Array ? list : []).slice();
              U.each(!perr && d && d.packs instanceof Array ? d.packs : [], function (pk) {
                all.push({ id: pk.id, name: pk.name, version: pk.version, kind: PACK, icon: 'wiki', articles: pk.articles, size: pk.size });
              });
              setInstalled(all);
            }
            KOS.readers.check(function (there, d) {
              ko = d || {};
              if (there) setInstalled(installed.concat([{ id: KO.id, name: KO.name, version: ko.version, kind: PROGRAM, icon: KO.icon }]));
              if (cb) cb();
            });
          });
        });
      }

      // KOReader: what is on the Kindle (ko), and its newest release (rel)
      var ko = {}, rel = null, relErr = '';
      function askRelease(cb) {
        relErr = '';
        KOS.get('/api/koreader/release' + (cb ? '?refresh=1' : ''), function (err, d) {
          rel = err ? null : d;
          relErr = err ? err.message : '';
          KO.version = rel ? rel.version : '';
          KO.size = rel ? rel.size : 0;
          if (current) current();
        }, { timeout: 60000 });
      }
      function onGet(d) {
        ko.busy = d && !d.state || d.state === 'unpacking';
        ko.done = d.done; ko.total = d.total; ko.state = d.state;
        if (ko.busy) { if (koTell) koTell(); return; }
        loadInstalled(function () {
          if (d.state === 'installed') { KOS.readers.tile(true); ui.toast('KOReader is on Home'); rel = null; askRelease(); }
          if (d.state === 'failed') ui.alert('Couldn\u2019t get KOReader', d.error);
          if (current) current();
        });
      }
      KOS.events.on('koget', onGet);
      var koTell = null; // the page that shows how far the download is

      function load(force) {
        loading = true;
        catErr = null;
        render();
        var pending = 2;
        function done() {
          if (--pending) return;
          loading = false;
          render();
          if (current && current !== render) current();
          showAsked();
        }
        KOS.get('/api/store/catalog' + (force ? '?refresh=1' : ''), function (err, data) {
          if (err || !data || !(data.apps instanceof Array)) {
            catErr = err ? err.message : 'The catalog couldn’t be read';
            if (!catalog) catalog = null;
          } else {
            catalog = data;
            if (!(catalog.categories instanceof Array)) catalog.categories = [];
            catalog.apps.push(KO);
            if (force && catalog.stale) ui.toast('Not refreshed. ' + catalog.stale);
          }
          done();
        }, { timeout: 90000 });
        loadInstalled(done);
      }

      // Opened for one app (Settings › Manage apps › View in Store): its page,
      // once the catalog is in
      var asked = ctx.params && ctx.params.app;
      var askedKind = ctx.params && ctx.params.kind;
      function showAsked() {
        if (askedKind && catalog) { var kind = askedKind; askedKind = null; openKind(kind); }
        if (!asked) return;
        var id = asked;
        asked = null;
        var a = byId(id);
        if (a || id === KO.id) openDetail(a || KO);
        else if (catalog) ui.toast('This app isn\u2019t in the Store\u2019s catalog');
      }

      function apps() { return catalog ? catalog.apps : []; }
      function byId(id) {
        var a = apps();
        for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === id) return a[i];
        return null;
      }
      function catName(id) {
        var cats = catalog ? catalog.categories : [];
        for (var i = 0; i < cats.length; i++) if (cats[i].id === id) return str(cats[i].name || id);
        for (var j = 0; j < KOS.categories.length; j++) if (KOS.categories[j].id === id) return KOS.categories[j].name;
        return str(id) || 'Other';
      }
      function hasUpdate(app) {
        var m = app && instMap[app.id];
        if (app === KO) return !!(m && rel && rel.newer);
        return !!(m && cmpVer(app.version, m.version) > 0);
      }
      function updates() {
        var out = [];
        U.each(apps(), function (a) { if (a !== KO && hasUpdate(a)) out.push(a); }); // (KOReader's is offered on its own page: it asks first)
        return out;
      }
      function launchable(kind) { return kind !== 'addon' && kind !== 'widget' && kind !== 'theme'; }
      function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); } // the catalog's own words, as a value on a page
      function kindName(kind) { return kind === PACK ? 'Offline pack' : kind === PROGRAM ? 'Program' : capital(str(kind || 'app')); }

      function openApp(id) {
        if (instMap[id] && instMap[id].kind === PACK) return KOS.shell.launch('wiki', { pack: id });
        if (KOS.apps.get(id)) return KOS.shell.launch(id);
        KOS.apps.loadInstalled(function () {
          if (KOS.apps.get(id)) KOS.shell.launch(id);
          else ui.toast('This item has no app to open');
        });
      }

      // ---------------------------------------------------------- actions

      function install(app, btn, cb) {
        if (busy[app.id]) return;
        var update = !!instMap[app.id];
        busy[app.id] = true;
        if (btn) { btn.disabled = true; btn.textContent = update ? 'Updating…' : 'Installing…'; }
        // a pack is one long download: say how far it is (the kernel tells
        // every two seconds, slow enough for E-Ink)
        function progress(d) {
          if (!d || d.id !== app.id || !btn || !d.total || d.state) return;
          btn.textContent = 'Downloading… ' + Math.min(99, Math.floor(d.done / d.total * 100)) + '%';
        }
        if (app.kind === PACK) {
          if (btn) btn.textContent = 'Downloading…';
          KOS.events.on('wikipack', progress);
        }
        KOS.post('/api/store/install', { id: app.id }, function (err, m) {
          busy[app.id] = false;
          KOS.events.off('wikipack', progress);
          if (m && app.kind === PACK) m = { id: m.id, name: m.name, version: m.version, kind: PACK, icon: 'wiki' };
          if (err) {
            ui.alert(update ? 'Update failed' : app.kind === PACK ? 'Couldn’t download' : 'Couldn’t install', err.message);
            if (cb) cb(err);
            return;
          }
          if (m && m.id) instMap[m.id] = m;
          loadInstalled(function () { if (cb) cb(null, m); });
          ui.toast(str(app.name) + (update ? ' updated' : ' installed') + (launchable(app.kind) ? ': tap Open' : ''));
        }, { timeout: 300000 });
      }

      function uninstall(id, name, cb) {
        if (instMap[id] && instMap[id].kind === PACK) {
          return ui.confirm('Remove this pack?', 'Its articles will need Wi‑Fi again. You can download it again from the Store.', 'Remove', function () {
            KOS.post('/api/store/uninstall', { id: id }, function (err) {
              if (err) return ui.alert('Couldn’t remove', err.message);
              delete instMap[id];
              ui.toast(name + ' removed');
              loadInstalled(function () { if (cb) cb(); });
            });
          }, true);
        }
        ui.sheet('Uninstall ' + name + '?', function (el, close) {
          var keep = true;
          el.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:0.8rem', text: 'The app is removed from this Kindle. You can install it again from the Store.' }));
          el.appendChild(h('div', { cls: 'list boxed', style: 'margin-bottom:1rem' }, [ui.row({
            icon: 'folder', title: 'Keep my data', sub: 'Saved notes, scores and settings of this app',
            end: ui.switchEl(keep, function (on) { keep = on; })
          })]));
          el.appendChild(h('div', { cls: 'btn-row' }, [
            h('button', { cls: 'btn', text: 'Cancel', onclick: function () { close(); } }),
            h('button', { cls: 'btn primary danger', text: 'Uninstall', onclick: function () {
              close();
              KOS.post('/api/store/uninstall', { id: id, keepData: keep }, function (err) {
                if (err) return ui.alert('Couldn’t uninstall', err.message);
                delete instMap[id];
                ui.toast(name + ' removed');
                loadInstalled(function () { if (cb) cb(); });
              });
            } })
          ]));
        });
      }

      // ---------------------------------------------------------- shared rows

      function statusText(app) {
        if (app === KO) return ko.busy ? 'Getting…' : !ko.there ? 'Get' : hasUpdate(app) ? 'Update' : KOS.apps.get(KO.id) ? 'On Home' : 'Add';
        if (busy[app.id]) return app.kind === PACK ? 'Getting…' : 'Installing…';
        if (hasUpdate(app)) return 'Update';
        if (instMap[app.id]) return 'Installed';
        return humanSize(app.size) === '—' ? 'Get' : humanSize(app.size);
      }

      function appRow(app) {
        var sub = [str(app.summary) || catName(app.category)];
        return ui.row({
          cls: 'sto-row', left: iconEl(app), title: str(app.name) || str(app.id),
          sub: sub.join(''), wrap: true, end: statusText(app), chevron: true,
          onclick: function () { openDetail(app); }
        });
      }

      function appList(list) {
        var el = h('div', { cls: 'list' });
        U.each(list, function (a) { if (a && a.id) el.appendChild(appRow(a)); });
        return el;
      }

      function errorState(b) {
        // an answer, even a no, means the Wi-Fi is fine
        var no = / answered with error (\d{3})\b/.exec(catErr || ''), busy = /too many questions/.test(catErr || ''), gone = /^open /.test(catErr || ''); // (a file:// source)
        b.appendChild(ui.empty(no || gone || busy ? 'store' : 'wifiOff', busy ? 'Not now' : no || gone ? 'The Store isn’t there' : 'Can’t reach the Store',
          no ? 'Its address answered with error ' + no[1] + '. Try again later, or look at ⋯ › Sources.' :
          gone ? 'Its file isn’t on this Kindle. Look at ⋯ › Sources.' :
          /[.?]$/.test(catErr || '') ? catErr : 'Check that Wi-Fi is on, then try again.' + (catErr ? ' (' + catErr + ')' : ''),
          { icon: 'refresh', label: 'Try again', onclick: function () { load(true); } }));
      }

      // ---------------------------------------------------------- main page

      function render() {
        var b = ui.clear(p.body);
        var nUp = updates().length;
        p.setTitle('Store', catalog && catalog.name ? str(catalog.name) : '');
        b.appendChild(ui.seg([
          { value: 'discover', label: 'Discover' }, { value: 'categories', label: 'Categories' },
          { value: 'updates', label: nUp ? 'Updates (' + nUp + ')' : 'Updates' }, { value: 'installed', label: 'Installed' }
        ], tab, function (v) { tab = v; render(); p.pager.top(); }));
        b.appendChild(h('div', { cls: 'sp' }));

        if (loading && !catalog && tab !== 'installed') {
          b.appendChild(ui.empty('store', 'Loading the Store…', ''));
        } else if (tab === 'installed') {
          renderInstalled(b);
        } else if (!catalog) {
          errorState(b);
        } else if (tab === 'discover') {
          renderDiscover(b);
        } else if (tab === 'categories') {
          renderCategories(b);
        } else if (tab === 'updates') {
          renderUpdates(b);
        }
        p.refreshPager();
      }

      function renderDiscover(b) {
        var all = apps();
        if (!all.length) {
          b.appendChild(ui.empty('store', 'Nothing here yet', 'This catalog has no apps.', { icon: 'refresh', label: 'Refresh', onclick: function () { load(true); } }));
          return;
        }
        var hero = null;
        U.each(all, function (a) { if (a && a.featured) { hero = a; return false; } });
        if (!hero) hero = all[0];
        if (hero) {
          var heroBtn = h('button', { cls: 'btn small', text: instMap[hero.id] ? 'Open' : 'View' });
          var card = h('div', { cls: 'st-hero' }, [h('div', { cls: 'sto-hero' }, [
            h('div', { cls: 'sto-hic' }, iconEl(hero, true)),
            h('div', null, [
              h('div', { cls: 'caps muted', text: hero.featured ? 'Featured' : 'Try this' }),
              h('h2', { text: str(hero.name) }),
              h('div', { cls: 'muted', text: str(hero.summary) }),
              heroBtn
            ])
          ])]);
          ui.tap(card, function () { openDetail(hero); });
          ui.tap(heroBtn, function (e) {
            e.stopPropagation();
            if (instMap[hero.id] && launchable(hero.kind)) openApp(hero.id); else openDetail(hero);
          });
          b.appendChild(card);
        }

        var cats = shelves();
        if (cats.length) {
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Categories' }));
          var tiles = h('div', { cls: 'sto-tiles' + (cats.length === 2 || cats.length === 4 ? ' sto-even' : '') });
          U.each(cats.slice(0, 6), function (c) { tiles.appendChild(catTile(c)); });
          b.appendChild(tiles);
          if (cats.length > 6) b.appendChild(h('button', { cls: 'btn small', style: 'margin-top:0.6rem', text: 'All categories', onclick: function () { tab = 'categories'; render(); } }));
        }

        var recent = all.slice().sort(function (x, y) {
          var dx = x.changelog && x.changelog[0] ? str(x.changelog[0].date) : '';
          var dy = y.changelog && y.changelog[0] ? str(y.changelog[0].date) : '';
          return dx < dy ? 1 : dx > dy ? -1 : 0;
        }).slice(0, 10);
        b.appendChild(h('div', { cls: 'caps section-title', text: 'New & updated' }));
        b.appendChild(appList(recent));
      }

      // the categories with something in them (an empty one is a tap for nothing)
      function shelves() { return catalog.categories.filter(function (c) { return catCount(c.id) > 0; }); }

      function catCount(id) {
        var n = 0;
        U.each(apps(), function (a) { if (a && a.category === id) n++; });
        return n;
      }

      function catTile(c) {
        var ic = KOS.icons[str(c.icon)] ? str(c.icon) : 'grid';
        var t = h('div', { cls: 'sto-tile' }, [h('div', null, [
          h('div', { html: KOS.icon(ic) }), h('span', { text: str(c.name || c.id) })
        ])]);
        ui.tap(t, function () { openCategory(c); });
        return t;
      }

      function renderCategories(b) {
        var cats = shelves();
        if (!cats.length) {
          b.appendChild(ui.empty('grid', 'No categories', 'Browse all apps instead.'));
          b.appendChild(appList(apps()));
          return;
        }
        var l = h('div', { cls: 'list' });
        U.each(cats, function (c) {
          var n = catCount(c.id);
          l.appendChild(ui.row({
            icon: KOS.icons[str(c.icon)] ? str(c.icon) : 'grid', title: str(c.name || c.id),
            sub: n + (n === 1 ? ' item' : ' items'), chevron: true, onclick: function () { openCategory(c); }
          }));
        });
        b.appendChild(l);
      }

      function renderUpdates(b) {
        var ups = updates();
        if (!ups.length) {
          b.appendChild(ui.empty('check', 'Everything is up to date', 'Updates for apps you installed from the Store show up here.',
            { icon: 'refresh', label: 'Check again', onclick: function () { load(true); } }));
          return;
        }
        var allBtn = h('button', { cls: 'btn primary block', style: 'margin:0 0 1rem', text: 'Update all (' + ups.length + ')' });
        ui.tap(allBtn, function () { updateAll(ups, allBtn); });
        b.appendChild(allBtn);
        var l = h('div', { cls: 'list' });
        U.each(ups, function (a) {
          var m = instMap[a.id];
          var btn = h('button', { cls: 'btn small', text: 'Update' });
          ui.tap(btn, function (e) { e.stopPropagation(); install(a, btn, function () { render(); }); });
          l.appendChild(ui.row({
            cls: 'sto-row', left: iconEl(a), title: str(a.name),
            sub: str(m.version) + ' → ' + str(a.version), end: btn,
            onclick: function () { openDetail(a); }
          }));
        });
        b.appendChild(l);
      }

      function updateAll(list, btn) {
        var i = 0, failed = 0;
        btn.disabled = true;
        function next() {
          if (i >= list.length) {
            ui.toast(failed ? failed + ' update(s) failed' : 'All apps updated');
            render();
            return;
          }
          var a = list[i++];
          btn.textContent = 'Updating ' + i + ' of ' + list.length + '…';
          if (busy[a.id]) return next(); // already being updated on its own
          busy[a.id] = true;
          KOS.post('/api/store/install', { id: a.id }, function (err, m) {
            busy[a.id] = false;
            if (err) failed++;
            else if (m && m.id) instMap[m.id] = m;
            next();
          }, { timeout: 300000 });
        }
        next();
        loadInstalled();
      }

      function renderInstalled(b) {
        if (!installed.length) {
          b.appendChild(ui.empty('store', 'No Store apps yet', 'Apps, games and widgets you install show up here.',
            catalog ? { icon: 'search', label: 'Discover apps', onclick: function () { tab = 'discover'; render(); } } : null));
          return;
        }
        var l = h('div', { cls: 'list' });
        U.each(installed, function (m) {
          var cat = byId(m.id);
          var rm = h('button', { cls: 'btn small', text: m.kind === PROGRAM ? 'View' : 'Remove' });
          ui.tap(rm, function (e) { e.stopPropagation(); if (m.kind === PROGRAM) openDetail(KO); else uninstall(m.id, str(m.name || m.id), render); });
          var left = h('span', { cls: 'st-ic', html: KOS.appIcon({ id: m.id, icon: str(m.icon), store: true }) });
          l.appendChild(ui.row({
            cls: 'sto-row', left: left, title: str(m.name || m.id),
            sub: (m.version ? 'Version ' + str(m.version) + '  ·  ' : '') + '' + kindName(m.kind).toLowerCase() + (cat && hasUpdate(cat) ? '  ·  Update available' : ''),
            end: rm,
            onclick: function () {
              if (m.kind === PROGRAM) openDetail(KO);
              else if (cat) openDetail(cat);
              else if (launchable(m.kind)) openApp(m.id);
            }
          }));
        });
        b.appendChild(l);
      }

      // ---------------------------------------------------------- sub-pages

      function openCategory(c) {
        var cp = ui.page({ title: str(c.name || c.id) });
        function draw() {
          var b = ui.clear(cp.body);
          var list = [];
          U.each(apps(), function (a) { if (a && a.category === c.id) list.push(a); });
          if (!list.length) b.appendChild(ui.empty(KOS.icons[str(c.icon)] ? str(c.icon) : 'grid', 'Nothing here yet', 'No apps in this category.'));
          else b.appendChild(appList(list));
          cp.refreshPager();
        }
        cp.onShow = function () { current = draw; draw(); };
        draw();
        current = draw;
        ctx.show(cp);
      }

      // every entry of one kind (the Wikipedia app's "Offline packs")
      function openKind(kind) {
        var kp = ui.page({ title: kind === PACK ? 'Offline packs' : kindName(kind) });
        function draw() {
          var b = ui.clear(kp.body);
          var list = [];
          U.each(apps(), function (a) { if (a && a.kind === kind) list.push(a); });
          if (kind === PACK) b.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'A small Wikipedia that lives on your Kindle: its articles open in the Wikipedia app with Wi‑Fi off.' }));
          if (!list.length) b.appendChild(ui.empty('wiki', 'Nothing here yet', 'This catalog has none.', { icon: 'refresh', label: 'Refresh', onclick: function () { load(true); } }));
          else b.appendChild(appList(list));
          kp.refreshPager();
        }
        kp.onShow = function () { current = draw; draw(); };
        draw();
        current = draw;
        ctx.show(kp);
      }

      function openSearch() {
        var sp = ui.page({ title: 'Search' });
        var q = ui.input('', 'Search apps and games');
        sp.body.appendChild(ui.searchField(q));
        var res = h('div', { style: 'margin-top:1rem' });
        sp.body.appendChild(res);
        function draw() {
          ui.clear(res);
          var term = trim(q.value).toLowerCase();
          if (!catalog) { errorState(res); sp.refreshPager(); return; }
          if (!term) {
            res.appendChild(ui.empty('search', 'Search the Store', 'Type a name, a word from the description or an author.'));
            sp.refreshPager();
            return;
          }
          var found = [];
          U.each(apps(), function (a) {
            if (!a) return;
            var hay = (str(a.name) + ' ' + str(a.summary) + ' ' + str(a.author) + ' ' + str(a.id) + ' ' + str(a.category)).toLowerCase();
            if (hay.indexOf(term) > -1) found.push(a);
          });
          if (!found.length) res.appendChild(ui.empty('search', 'No matches', 'Nothing matches “' + trim(q.value) + '”.'));
          else res.appendChild(appList(found));
          sp.refreshPager();
        }
        q.addEventListener('keyup', U.debounce(draw, 400), false);
        sp.onShow = function () { current = draw; draw(); };
        draw();
        current = draw;
        ctx.show(sp);
        setTimeout(function () { try { q.focus(); } catch (e) {} }, 80);
      }

      function infoRow(t, k, v) {
        t.appendChild(h('tr', null, [h('td', { cls: 'k', text: k }), h('td', { cls: 'v', html: ui.breaks(v) })]));
      }

      function changelogEntry(c) {
        var box = h('div', { style: 'margin-bottom:0.9rem' }, [
          h('div', { cls: 'bold', text: 'Version ' + str(c.version) + (c.date ? '  ·  ' + str(c.date) : '') })
        ]);
        if (c.notes instanceof Array && c.notes.length) {
          var ul = h('ul', { cls: 'sto-log' });
          U.each(c.notes, function (n) { ul.appendChild(h('li', { text: str(n) })); });
          box.appendChild(ul);
        }
        return box;
      }

      // A picture of the app: small for its page, or as large as the screen.
      function shotSrc(app, n, small) {
        return KOS.url('/api/store/shot?id=' + encodeURIComponent(app.id) + '&n=' + n + (small ? '&small=1' : '') + '&v=' + encodeURIComponent(str(app.version)));
      }

      // Its frame. Not the screen's shape: shown whole, in the frame's middle.
      function shotEl(app, shot, n) {
        var pic = h('div', { cls: 'sto-pic', 'data-kind': 'a picture of the app', 'aria-label': 'Picture ' + n + (shot.caption ? ': ' + str(shot.caption) : '') });
        var failed = false;
        function put() {
          failed = false;
          ui.clear(pic);
          var img = h('img', { alt: '' });
          img.onload = function () {
            var w = img.naturalWidth, t = img.naturalHeight;
            if (!w || !t) return;
            var k = Math.min(1072 / w, 1448 / t), fw = w * k / 10.72, ft = t * k / 14.48; // in % of the frame
            if (fw > 99 && ft > 99) return;
            img.style.width = fw + '%'; img.style.left = (100 - fw) / 2 + '%';
            img.style.height = ft + '%'; img.style.top = (100 - ft) / 2 + '%';
          };
          img.onerror = function () {
            failed = true;
            ui.clear(pic).appendChild(h('div', { cls: 'sto-none', html: KOS.icon('image') + 'This picture didn\u2019t come. Tap to try again.' }));
          };
          img.src = shotSrc(app, n, true);
          pic.appendChild(img);
        }
        put();
        ui.tap(pic, function () { if (failed) put(); else openShots(app, n - 1); });
        return h('div', null, [pic, shot.caption ? h('div', { cls: 'sto-cap', text: ui.lastTwo(str(shot.caption)) }) : null]);
      }

      // One picture at a time, as large as fits
      function openShots(app, at) {
        ctx.show(ui.pictures({
          list: app.screenshots, at: at, fit: true,
          title: function () { return str(app.name); },
          sub: function (s) { return str(s.caption); },
          src: function (s) { return shotSrc(app, app.screenshots.indexOf(s) + 1); },
          failed: { title: 'This picture didn\u2019t come', text: 'Check that Wi\u2011Fi is on, then open it again.' }
        }));
      }

      // Two pictures side by side; more: the arrows beside the title turn to
      // the next two. at.n: the first shown, kept while the page is drawn again.
      function shotsBlock(app, at) {
        var all = app.screenshots, box = h('div', { cls: 'sto-pics' });
        function draw() {
          ui.clear(box);
          var two = h('div', { cls: 'sto-shots' + (all.length === 1 ? ' one' : '') });
          U.each(all.slice(at.n, at.n + 2), function (s, i) { two.appendChild(shotEl(app, s, at.n + i + 1)); });
          function arrow(icon, label, to, on) {
            return h('button', { cls: 'btn-ic', html: KOS.icon(icon), 'aria-label': label, style: on ? '' : 'visibility:hidden', onclick: function () { at.n = to; draw(); KOS.screen.changed(); } });
          }
          if (all.length < 3) box.appendChild(h('div', { cls: 'caps section-title', text: 'Pictures' }));
          else box.appendChild(h('div', { cls: 'caps section-title' }, [
            h('div', { cls: 'sto-turn' }, [
              arrow('back', 'Previous pictures', Math.max(0, at.n - 2), at.n > 0),
              h('span', { text: (at.n + 1) + '\u2013' + (at.n + 2) + ' of ' + all.length }),
              arrow('forward', 'Next pictures', Math.min(all.length - 2, at.n + 2), at.n + 2 < all.length)
            ]),
            h('span', { text: 'Pictures' })
          ]));
          box.appendChild(two);
        }
        draw();
        return box;
      }

      function openDetail(app) {
        var dp = ui.page({ title: str(app.name) || str(app.id) }), shotAt = { n: 0 };

        function draw() {
          var b = ui.clear(dp.body);
          var inst = instMap[app.id];
          var upd = hasUpdate(app);

          b.appendChild(h('div', { cls: 'app-head' }, [
            h('div', { cls: 'ah-ic' }, iconEl(app, true)),
            h('div', null, [
              h('h2', { text: str(app.name) || str(app.id) }),
              h('div', { cls: 'muted', text: str(app.author) }),
              h('div', { cls: 'small', style: 'margin-top:0.25rem', text: str(app.summary) })
            ])
          ]));

          if (app.minOS && cmpVer(app.minOS, KOS.version) > 0) {
            b.appendChild(h('div', { cls: 'card sto-warn', text: 'Needs KindleOS ' + str(app.minOS) + ' or newer (you have ' + KOS.version + '). It may not work correctly.' }));
            b.appendChild(h('button', { cls: 'btn block sto-up', html: KOS.icon('download') + 'Update KindleOS', onclick: function () { KOS.shell.launch('settings', { section: 'update', only: true }); } }));
          }

          if (app === KO) return drawKO(b);
          var main = h('button', { cls: 'btn primary block' });
          var pack = app.kind === PACK;
          if (busy[app.id]) { main.disabled = true; main.textContent = pack ? 'Downloading…' : inst ? 'Updating…' : 'Installing…'; }
          else if (upd) main.innerHTML = KOS.icon('download') + U.esc('Update to ' + str(app.version));
          else if (inst && launchable(app.kind)) main.innerHTML = KOS.icon('play') + 'Open';
          else if (inst) { main.disabled = true; main.textContent = 'Installed'; }
          else main.innerHTML = KOS.icon('download') + (pack ? 'Download' : 'Install') + (app.size ? U.esc('  ·  ' + humanSize(app.size)) : '');
          ui.tap(main, function () {
            if (main.disabled) return;
            if (inst && !upd) return openApp(app.id);
            install(app, main, function () { draw(); });
          });
          b.appendChild(main);
          if (inst && upd && launchable(app.kind)) {
            b.appendChild(h('button', { cls: 'btn block', html: KOS.icon('play') + 'Open', onclick: function () { openApp(app.id); } }));
          }

          function section(title) { b.appendChild(h('div', { cls: 'caps section-title', text: title })); }
          if (app.screenshots instanceof Array && app.screenshots.length) b.appendChild(shotsBlock(app, shotAt));
          if (app.features instanceof Array && app.features.length) {
            section('Features');
            var feats = h('ul', { cls: 'sto-feat' });
            U.each(app.features, function (f) { feats.appendChild(h('li', { text: str(f) })); });
            b.appendChild(feats);
          }
          if (app.functions instanceof Array && app.functions.length) {
            section('What it can do');
            var fns = h('div');
            U.each(app.functions, function (f) {
              fns.appendChild(h('div', { cls: 'sto-fn' }, [h('div', { cls: 'bold', text: str(f.title) }), f.text ? h('div', { text: str(f.text) }) : null]));
            });
            b.appendChild(fns);
          }
          if (app.description || app.summary) {
            section('About');
            b.appendChild(h('div', { cls: 'sto-desc', text: str(app.description || app.summary) }));
          }

          var log = app.changelog instanceof Array ? app.changelog : [];
          if (log.length) {
            section('What’s new');
            b.appendChild(changelogEntry(log[0]));
            if (log.length > 1) {
              b.appendChild(h('div', { cls: 'list boxed' }, [ui.row({
                icon: 'clock', title: 'Version history', sub: log.length + ' releases', chevron: true,
                onclick: function () { openHistory(app); }
              })]));
            }
          }

          section('Information');
          var t = h('table', { cls: 'sto-info' });
          var tb = h('tbody');
          t.appendChild(tb);
          infoRow(tb, 'Version', str(app.version) + (inst && upd ? ' (you have ' + str(inst.version) + ')' : ''));
          if (app.author) infoRow(tb, 'Author', str(app.author));
          infoRow(tb, 'Size', humanSize(app.size));
          infoRow(tb, 'Kind', kindName(app.kind));
          infoRow(tb, 'Category', catName(app.category));
          if (app.minOS) infoRow(tb, 'Requires', 'KindleOS ' + str(app.minOS));
          if (pack) {
            // a pack is text, not a program: no permissions to show
            if (app.articles) infoRow(tb, 'Articles', str(app.articles));
            if (app.lang) infoRow(tb, 'Language', KOS.wiki ? KOS.wiki.langName(str(app.lang)) : str(app.lang));
            if (app.license) infoRow(tb, 'Licence', str(app.license));
          } else {
            var perms = app.permissions instanceof Array ? app.permissions : [];
            var permText = [];
            U.each(perms, function (x) { permText.push(str(x)); });
            infoRow(tb, 'Permissions', permText.length ? capital(permText.join(', ')) : 'None');
          }
          if (app.repo) infoRow(tb, 'Source', str(app.repo));
          if (app.homepage) infoRow(tb, 'Website', str(app.homepage));
          b.appendChild(t);

          if (inst) {
            b.appendChild(h('div', { cls: 'sp' }));
            b.appendChild(h('button', { cls: 'btn danger block', html: KOS.icon('trash') + (pack ? 'Remove from this Kindle' : 'Uninstall'), onclick: function () {
              uninstall(app.id, str(app.name || app.id), function () { draw(); });
            } }));
          }
          dp.refreshPager();
        }

        // KOReader's buttons, and what it says under them
        function drawKO(b) {
          var here = !!ko.there, home = !!KOS.apps.get(KO.id);
          function btn(cls, icon, text, fn) {
            var x = h('button', { cls: 'btn block ' + cls, html: (icon ? KOS.icon(icon) : '') + U.esc(text) });
            if (fn) ui.tap(x, fn); else x.disabled = true;
            b.appendChild(x);
            return x;
          }
          function note(text) { b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.7rem', text: text })); }
          koTell = null;
          if (ko.busy) {
            var bar = btn('primary', '', far());
            koTell = function () { var t = far(); if (bar.textContent !== t) bar.textContent = t; };
            btn('', 'stop', 'Stop', function () { KOS.post('/api/koreader/stop', {}, function () {}); });
          } else if (here) {
            if (home) btn('primary', 'play', 'Open', function () { KOS.shell.launch(KO.id); });
            else btn('primary', 'plus', 'Add to Home', function () { KOS.readers.tile(true); ui.toast('KOReader is on Home'); draw(); });
            if (rel && rel.newer) btn('', 'download', 'Update to ' + rel.version + '  ·  ' + humanSize(rel.size), function () { ask(true); });
          } else if (rel) {
            btn('primary', 'download', 'Download  ·  ' + humanSize(rel.size), function () { ask(false); });
          } else if (relErr) {
            btn('primary', 'refresh', 'Try again', function () { askRelease(true); draw(); });
            note(relErr);
          } else btn('primary', '', 'Looking for its newest version…');

          function section(title) { b.appendChild(h('div', { cls: 'caps section-title', text: title })); }
          section('Features');
          var feats = h('ul', { cls: 'sto-feat' });
          U.each(KO.features, function (f) { feats.appendChild(h('li', { text: f })); });
          b.appendChild(feats);
          section('About');
          b.appendChild(h('div', { cls: 'sto-desc', text: KO.description }));
          section('Information');
          var tb = h('tbody');
          if (here && ko.version) infoRow(tb, 'On this Kindle', ko.version);
          if (rel) infoRow(tb, 'Newest version', rel.version + (rel.at ? ' ' + ui.glue('(' + KOS.time.day(rel.at) + ')') : ''));
          if (rel) infoRow(tb, 'Download', humanSize(rel.size));
          infoRow(tb, 'Author', KO.author);
          infoRow(tb, 'Kind', 'Program, beside KindleOS');
          infoRow(tb, 'Licence', KO.license);
          infoRow(tb, 'Source', 'github.com/' + KO.repo);
          infoRow(tb, 'Website', KO.homepage);
          b.appendChild(h('table', { cls: 'sto-info' }, [tb]));
          if (here && !ko.busy) {
            b.appendChild(h('div', { cls: 'sp' }));
            if (home) btn('', 'exit', 'Take off Home', function () { KOS.readers.tile(false); ui.toast('KOReader is off Home. It is still on the Kindle.'); draw(); });
            if (ko.ours) btn('danger', 'trash', 'Remove from this Kindle', removeKO);
          }
          dp.refreshPager();
        }
        function far() {
          if (ko.state === 'unpacking') return 'Unpacking…';
          return 'Downloading…' + (ko.total ? ' ' + Math.min(99, Math.floor(ko.done / ko.total * 100)) + '%' : '');
        }
        function ask(update) {
          ui.confirm(update ? 'Update KOReader?' : 'Download KOReader?',
            'Version ' + rel.version + ', ' + humanSize(rel.size) + ', from KOReader\u2019s own releases on GitHub. It goes into the Kindle\u2019s koreader folder, outside KindleOS. ' +
            (update ? 'Its settings and your places in books stay.' : 'If settings of KOReader are there already, they stay.'), update ? 'Update' : 'Download', function () {
              KOS.post('/api/koreader/install', {}, function (err) {
                if (err) return ui.alert('Couldn\u2019t get KOReader', err.message);
                ko.busy = true; ko.done = 0; ko.total = rel.size; ko.state = '';
                draw();
              });
            });
        }
        function removeKO() {
          ui.confirm('Remove KOReader?', 'The program goes. Its settings, dictionaries and your places in books stay in the koreader folder, for the day you want it back.', 'Remove', function () {
            KOS.post('/api/koreader/remove', {}, function (err) {
              if (err) return ui.alert('Couldn\u2019t remove', err.message);
              KOS.readers.tile(false);
              ui.toast('KOReader removed');
              loadInstalled(function () { draw(); });
            });
          }, true);
        }

        dp.onShow = function () { current = draw; draw(); };
        dp.onClose = function () { koTell = null; };
        draw();
        current = draw;
        ctx.show(dp);
        if (app === KO && !rel) askRelease();
      }

      function openHistory(app) {
        var hp = ui.page({ title: 'Version history', subtitle: str(app.name), name: true });
        U.each(app.changelog || [], function (c) { if (c) hp.body.appendChild(changelogEntry(c)); });
        ctx.show(hp);
      }

      function openSources() {
        var sp = ui.page({ title: 'Sources' });
        function draw() {
          var b = ui.clear(sp.body);
          var main = KOS.settings.get('store.registry', '');
          var extra = KOS.settings.get('store.sources', []);
          if (!(extra instanceof Array)) extra = [];
          b.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'The Store merges apps from these registries. Only add sources you trust: their apps run on your Kindle.' }));
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Official' }));
          var l1 = h('div', { cls: 'list boxed' }), failed = catalog && catalog.failed || {};
          // a source that can't be read is left out of the Store: said here
          function source(o, u) {
            var r = ui.row(o);
            if (failed[u]) r.querySelector('.r-main').appendChild(h('div', { cls: 'r-sub wrap', text: 'Left out: ' + ui.said(failed[u]) }));
            return r;
          }
          l1.appendChild(source({ icon: 'store', title: 'KindleOS Store', sub: str(main) || 'Not set', wrap: true }, main));
          b.appendChild(l1);
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Community' }));
          if (!extra.length) b.appendChild(h('div', { cls: 'muted small', text: 'No extra sources.' }));
          else {
            var l2 = h('div', { cls: 'list boxed' });
            U.each(extra, function (u, i) {
              var del = h('button', { cls: 'btn-ic', html: KOS.icon('trash'), 'aria-label': 'Remove' });
              ui.tap(del, function (e) {
                e.stopPropagation();
                ui.confirm('Remove source?', str(u), 'Remove', function () {
                  var next = extra.slice();
                  next.splice(i, 1);
                  KOS.settings.set('store.sources', next, function () { load(true); });
                  draw();
                }, true);
              });
              l2.appendChild(source({ icon: 'rss', title: str(u).replace(/^https?:\/\//, '').split('/')[0], sub: str(u), wrap: true, end: del, endCls: 'narrow' }, u));
            });
            b.appendChild(l2);
          }
          b.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.2rem', html: KOS.icon('plus') + 'Add source', onclick: function () {
            ui.prompt('Add source', { placeholder: 'https://…/registry.json', ok: 'Add', type: 'url',
              message: 'Paste the address of a KindleOS registry.json file.',
              check: function (v) { v = trim(v); return !/^https?:\/\/[^\s]+$/i.test(v) ? 'Enter a full http(s) address' : v === main || extra.indexOf(v) > -1 ? 'That source is already added' : ''; } }, function (v) {
              v = trim(v);
              var next = extra.concat([v]);
              KOS.settings.set('store.sources', next, function () { load(true); });
              ui.toast('Source added: refreshing the Store');
              draw();
            });
          } }));
          sp.refreshPager();
        }
        sp.onShow = function () { current = draw; draw(); };
        current = draw; // and again once the catalog has come
        draw();
        ctx.show(sp);
      }

      // An app folder on the computer, served by `kosbridge dev <folder>`:
      // the kernel installs every save and the open app reloads.
      function openLive() {
        var lp = ui.page({ title: 'Live from your computer' });
        var st = null;
        function draw() {
          var b = ui.clear(lp.body);
          b.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'Make a Store app on your computer and see it here as you work: each time you save, the Kindle installs it again and the open app reloads. What the app logs shows on the computer.' }));
          var l1 = h('div', { cls: 'list boxed' });
          l1.appendChild(ui.row({ icon: 'refresh', title: 'Live reload', sub: 'Turns itself off after 2 hours',
            end: ui.switchEl(!!(st && st.live), function (on) {
              if (!on) return KOS.settings.set('dev.live', false, function () { refresh(); });
              needPc(function () { KOS.settings.set('dev.live', true, function () { refresh(); }); pull(true); }, draw);
            }), endCls: 'narrow' }));
          b.appendChild(l1);
          b.appendChild(h('div', { cls: 'caps section-title', text: 'From kosbridge' }));
          var l2 = h('div', { cls: 'list boxed' });
          if (st && !st.paired) l2.appendChild(ui.row({ icon: 'laptop', title: 'No computer connected', sub: 'Connect the one you write the app on', wrap: true, chevron: true, onclick: function () { needPc(refresh); } }));
          else if (st && st.id) {
            l2.appendChild(ui.row({ icon: 'puzzle', title: st.name || st.id, sub: st.id + '  ·  updated ' + KOS.time.clock(KOS.time.of(st.at)), chevron: true,
              onclick: function () { KOS.shell.launch(st.id); } }));
          } else l2.appendChild(ui.row({ icon: 'info', title: 'Nothing served yet', sub: st && st.error ? st.error : 'Run kosbridge dev on the computer', wrap: true }));
          if (st && st.id && st.error) l2.appendChild(ui.row({ icon: 'info', title: 'The last try', sub: st.error, wrap: true }));
          b.appendChild(l2);
          b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.2rem', html: KOS.icon('download') + 'Get it now', onclick: function () { pull(); } }));
          b.appendChild(h('div', { cls: 'caps section-title', text: 'On the computer' }));
          b.appendChild(h('pre', { cls: 'small', style: 'white-space:pre-wrap', text: 'kosbridge dev path/to/your-app' }));
          b.appendChild(h('p', { cls: 'small muted', text: 'The folder needs a manifest.json with an id such as com.you.app, and an index.html that loads /sdk/kos-sdk.js. Ctrl+C on the computer stops serving it.' }));
          lp.refreshPager();
        }
        function refresh() { KOS.get('/api/dev', function (err, s) { if (!err) { st = s; draw(); } }); }
        function needPc(then, no) { KOS.computer.need({ what: 'Live reload', no: no, icon: 'code', line: 'kosbridge, a small program there, serves the app you write, and hears what it logs.' }, then); }
        function pull(there) {
          if (!there) return needPc(function () { pull(true); });
          KOS.post('/api/dev/pull', {}, function (err, r) {
            if (err) ui.toast(err.message);
            else ui.toast(r.changed ? 'Installed ' + r.name : r.name + ' is up to date');
            refresh();
          });
        }
        function onDev() { refresh(); }
        KOS.events.on('dev', onDev);
        lp.onClose = function () { KOS.events.off('dev', onDev); };
        lp.onShow = refresh;
        draw();
        refresh();
        ctx.show(lp);
      }

      function storeMenu() {
        ui.menu('Store', [
          { icon: 'refresh', label: 'Refresh catalog', onclick: function () { load(true); } },
          { icon: 'download', label: 'Updates', onclick: function () { tab = 'updates'; render(); } },
          { icon: 'list', label: 'Installed', onclick: function () { tab = 'installed'; render(); } },
          { icon: 'rss', label: 'Sources', onclick: openSources },
          { icon: 'code', label: 'Live from your computer', onclick: openLive }
        ]);
      }

      current = render;
      render();
      ctx.show(p);
      load(false);
    }
  });
})(window.KOS);

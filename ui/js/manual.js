/*
 * The manual on the Kindle: its chapters (Settings › Manual), and one page
 * per built-in app (Settings › Manage apps › How it works), like the page a
 * Store app has in the Store. The text is docs/MANUAL.md, cut into pages by
 * tools/manual-pages.js; the kernel hands them out:
 *   GET /api/manual              [{page, title, app}]
 *   GET /api/manual?page=notes   {page, text}   text in Markdown
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h, U = KOS.util;

  // What is only true on some Kindles is marked with comments nobody sees on
  // GitHub, in the words of KOS.can: <!--if warm-->…<!--end--> (they may lie in
  // one another), and a whole line, a table's row too, that ends with
  // <!--only warm-->.
  // ('bluetooth': not only that the Kindle has it, but that KindleOS may use it there)
  function can(what) { return what === 'bluetooth' ? KOS.bluetooth.can() : KOS.can(what); }
  function forThis(text) {
    var out = text.replace(/^(.*?) *<!--only (\w+)-->\n?/gm, function (all, line, what) { return can(what) ? line + '\n' : ''; }), was;
    do { // the inner ones first
      was = out;
      out = out.replace(/<!--if (\w+)-->((?:(?!<!--)[\s\S])*)<!--end-->/g, function (all, what, t) { return can(what) ? t : ''; });
    } while (out !== was);
    return out;
  }

  function fill(p, box, page) {
    KOS.get('/api/manual?page=' + encodeURIComponent(page), function (err, d) {
      ui.clear(box);
      if (err || !d) box.appendChild(ui.empty('info', 'This page isn\u2019t here', err ? ui.whole(err.message) : ''));
      else box.innerHTML = ui.markdown(forThis(d.text)); // escaped by ui.markdown
      p.refreshPager();
    });
  }

  KOS.manual = {
    forThis: forThis,
    // A chapter by its name in ui/manual/
    chapter: function (ctx, page, title) {
      var p = ui.page({ title: 'Manual' });
      p.body.appendChild(h('h2', { style: 'margin-bottom:0.6rem', text: title })); // too long for the bar: "Backup, restore and Copy off the Kindle"
      var box = h('div', { cls: 'md' });
      p.body.appendChild(ui.words(box, { page: p, lang: 'en', from: 'KindleOS manual, ' + title }));
      fill(p, box, page);
      ctx.show(p);
    },
    // A built-in app's page: what it is, Open, and how it works
    app: function (ctx, a) {
      var p = ui.page({ title: a.name });
      p.body.appendChild(h('div', { cls: 'app-head' }, [
        h('div', { cls: 'ah-ic' }, h('span', { cls: 'st-ic lg', html: KOS.icon(a.icon) })),
        h('div', null, [
          h('h2', { text: a.name }),
          h('div', { cls: 'muted', text: 'Part of KindleOS ' + KOS.version }),
          a.description ? h('div', { cls: 'small', style: 'margin-top:0.25rem', text: a.description }) : null
        ])
      ]));
      p.body.appendChild(h('button', { cls: 'btn primary block', html: KOS.icon('play') + 'Open', onclick: function () { KOS.shell.launch(a.id); } }));
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'How it works' }));
      var box = h('div', { cls: 'md' });
      p.body.appendChild(ui.words(box, { page: p, lang: 'en', from: 'KindleOS manual, ' + a.name }));
      fill(p, box, a.id);
      ctx.show(p);
    },
    // Every chapter, the apps' together
    contents: function (ctx) {
      var p = ui.page({ title: 'Manual' });
      KOS.get('/api/manual', function (err, list) {
        if (err || !(list instanceof Array)) {
          p.body.appendChild(ui.empty('info', 'The manual isn\u2019t here', err ? ui.whole(err.message) : ''));
          return p.refreshPager();
        }
        var parts = [['Using KindleOS', []], ['The apps', []], ['More', []]], at = 0;
        U.each(list, function (c) {
          if (c.app && c.page !== 'settings') at = 2;
          parts[c.app && c.page !== 'settings' ? 1 : at][1].push(c);
        });
        U.each(parts, function (g) {
          if (!g[1].length) return;
          p.body.appendChild(h('div', { cls: 'caps section-title', text: g[0] }));
          var l = h('div', { cls: 'list boxed' });
          U.each(g[1], function (c) {
            var a = c.app && KOS.apps.get(c.page);
            var row = ui.row({ icon: a ? a.icon : 'info', title: c.title, chevron: true, wrap: true, onclick: function () { KOS.manual.chapter(ctx, c.page, c.title); } });
            row.setAttribute('data-kind', 'a chapter of the manual');
            l.appendChild(row);
          });
          p.body.appendChild(l);
        });
        p.refreshPager();
      });
      ctx.show(p);
    }
  };
})(window.KOS);

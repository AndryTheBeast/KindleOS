/*
 * Welcome — first-run setup: name, look, city, lock screen. Hidden from Home.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;

  KOS.apps.register({
    id: 'welcome', name: 'Welcome', icon: 'star', category: 'system', hidden: true, fullscreen: true,
    open: function (ctx) {
      var step = 0;
      var data = { owner: S.get('owner', ''), theme: S.get('theme', 'paper'), location: null, prop: S.get('lockscreen.propertyText', '') };
      var p = ui.page({ noBar: true });
      var steps = [intro, name, look, place, lock, done];

      function nav(nextLabel, onNext) {
        return h('div', { cls: 'wc-nav', style: 'position:absolute;left:1.1rem;right:1.1rem;bottom:1.4rem' }, [
          h('div', { cls: 'btn-row' }, [
            step > 0 ? h('button', { cls: 'btn', text: 'Back', onclick: function () { step--; render(); } }) : h('span'),
            h('button', { cls: 'btn primary', text: nextLabel || 'Continue', onclick: function () { if (!onNext || onNext() !== false) { step++; render(); } } })
          ]),
          h('div', { cls: 'home-dots', style: 'margin-top:1rem', html: dots() })
        ]);
      }
      function dots() {
        var s = '';
        for (var i = 0; i < steps.length; i++) s += '<i class="' + (i === step ? 'on' : '') + '"></i>';
        return s;
      }
      function render() {
        ui.clear(p.body);
        p.body.style.paddingTop = '2.5rem';
        steps[step](p.body);
        fitNav();
        KOS.screen.changed(1);
      }
      // The buttons stand at the foot of the page. With larger text, or with
      // the keyboard up, the page needs that room: its top goes up first, and
      // if that isn't enough they come after it (they lay over the third look
      // and over the name's own field; the dots ended at the screen's edge).
      function fitNav() {
        var bar = p.body.querySelector('.wc-nav'), before = bar && bar.previousSibling;
        if (!bar || !p.scroller.clientHeight) return;
        var gap = parseFloat(window.getComputedStyle(document.documentElement).fontSize) * 0.8, tops = U.hasClass(document.body, 'kb-on') ? ['1rem'] : ['2.5rem', '1rem'];
        bar.style.cssText = 'position:absolute;left:1.1rem;right:1.1rem;bottom:1.4rem';
        bar.lastChild.style.display = '';
        p.body.style.paddingBottom = '';
        for (var i = 0; i < tops.length; i++) {
          p.body.style.paddingTop = tops[i];
          if (!before || before.getBoundingClientRect().bottom + gap <= bar.getBoundingClientRect().top) return;
        }
        p.body.style.paddingTop = '0.7rem';
        p.body.style.paddingBottom = '1rem';
        bar.style.cssText = 'position:static;margin-top:0.8rem';
        // (while a name is typed the dots stood half a hair from the keyboard's line)
        if (U.hasClass(document.body, 'kb-on')) bar.lastChild.style.display = 'none';
      }
      // called when the keyboard comes and goes, and when a list grows
      var again = p.refreshPager;
      p.refreshPager = function () { fitNav(); again(); };

      function intro(b) {
        b.appendChild(h('div', { style: 'font-size:4.5rem;margin:0 0 0.6rem -0.82rem', html: KOS.icon('kindleos') }));
        b.appendChild(h('h1', { text: 'Welcome to KindleOS' }));
        b.appendChild(h('p', { cls: 'big muted', style: 'margin-top:0.8rem', text: 'A calm, fast home for your Kindle: apps, widgets, a live lock screen, an app store and AI assistants. Let’s set it up in a minute.' }));
        b.appendChild(nav('Get started'));
      }
      function name(b) {
        b.appendChild(h('h1', { text: 'What should we call you?' }));
        var i = ui.input(data.owner, 'Your name');
        b.appendChild(h('div', { cls: 'sp' }));
        b.appendChild(i);
        b.appendChild(nav('Continue', function () { data.owner = i.value.replace(/^\s+|\s+$/g, ''); }));
      }
      function look(b) {
        b.appendChild(h('h1', { text: 'Pick a look' }));
        b.appendChild(h('p', { cls: 'muted', style: 'margin:0.6rem 0 1.2rem', text: 'You can change this anytime in Settings.' }));
        var opts = [['paper', 'Paper', 'Black on white, like a page'], ['ink', 'Ink', 'White on black, great at night'], ['contrast', 'Contrast', 'Bold and extra sharp']];
        var l = h('div', { cls: 'list boxed ticks' });
        U.each(opts, function (o) {
          var c = h('span', { cls: 'check round' + (data.theme === o[0] ? ' on' : ''), html: KOS.icon('check') });
          l.appendChild(ui.row({ left: c, title: o[1], sub: o[2], onclick: function () {
            data.theme = o[0];
            S.set(o[0] === 'contrast' ? { theme: 'paper', contrast: 5 } : { theme: o[0], contrast: 2 });
            render();
          } }));
        });
        b.appendChild(l);
        b.appendChild(nav());
      }
      function place(b) {
        b.appendChild(h('h1', { text: 'Where are you?' }));
        b.appendChild(h('p', { cls: 'muted', style: 'margin:0.6rem 0 1rem', text: 'For weather on Home and the lock screen, and your time zone.' }));
        b.appendChild(ui.citySearch(function (pl) {
          data.location = pl;
          render(); // shows the choice, and the button now says Continue
        }, { changed: p.refreshPager, max: 5 }));
        if (data.location) b.appendChild(h('div', { cls: 'bold', style: 'margin-top:0.6rem', text: '✓ ' + data.location.label }));
        b.appendChild(nav(data.location ? 'Continue' : 'Skip'));
      }
      function lock(b) {
        b.appendChild(h('h1', { text: 'Your lock screen' }));
        b.appendChild(h('p', { cls: 'muted', style: 'margin:0.6rem 0 1rem', text: 'Shown when the Kindle sleeps: the time, weather, today’s tasks and a line of your own.' }));
        var i = ui.input(data.prop || ((data.owner || 'My') + '\u2019s Kindle'), 'e.g. Sam’s Kindle');
        b.appendChild(ui.field('Name label', i));
        b.appendChild(nav('Continue', function () { data.prop = i.value; }));
      }
      function done(b) {
        var patch = { setupDone: true, owner: data.owner, theme: data.theme, lockscreen: { propertyText: data.prop } };
        if (data.owner) patch.deviceName = data.owner + '\u2019s Kindle';
        if (data.location) {
          patch.location = { name: data.location.name, lat: data.location.lat, lon: data.location.lon, zone: data.location.timezone || '' };
          if (data.location.timezone) patch.timezone = data.location.timezone;
        }
        S.set(patch);
        b.appendChild(h('div', { style: 'font-size:4.5rem', html: KOS.icon('check') }));
        b.appendChild(h('h1', { text: 'All set' + (data.owner ? ', ' + data.owner : '') + '!' }));
        b.appendChild(h('p', { cls: 'big muted', style: 'margin-top:0.8rem', text: 'Tip: tap the clock in the status bar for quick settings, and the house icon to come back Home.' }));
        b.appendChild(h('div', { cls: 'wc-nav', style: 'position:absolute;left:1.1rem;right:1.1rem;bottom:1.4rem' }, [
          h('button', { cls: 'btn primary block', text: 'Start using KindleOS', onclick: function () { KOS.shell.home(); KOS.screen.clean(); } })
        ]));
      }

      render();
      ctx.show(p);
    }
  });
})(window.KOS);

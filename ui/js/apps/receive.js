/*
 * Receive — send books, notes and links to this Kindle from a phone on the
 * same Wi‑Fi. While this screen is open the kernel serves a small page at
 * http://<kindle-ip>:8017/drop, protected by the PIN shown here (the QR code
 * carries the PIN too). Leaving the screen stops it; so do 15 minutes
 * without use and 5 wrong PINs (kernel/drop.go).
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  function injectCss() {
    if (document.getElementById('rc-css')) return;
    var css =
      '.rc-card{display:table;width:100%;table-layout:fixed}' +
      '.rc-card>div{display:table-cell;vertical-align:middle}' +
      '.rc-qrcell{width:9.7rem;padding:0.1rem 0}' +
      '.rc-qr{display:block;width:8.6rem;height:8.6rem;background:#fff}' +
      '.rc-url{font-weight:bold;word-wrap:break-word;margin:0.15rem 0 0.5rem}' +
      '.rc-pin{font-size:2rem;font-weight:bold;letter-spacing:0.08em;line-height:1.1;margin-top:0.1rem}' +
      'body.big-text .rc-card,body.big-text .rc-card>div{display:block;width:auto;text-align:center}' +
      'body.big-text .rc-card .caps{margin-right:-0.08em}' + // (centred: not with the white after its last letter)
      'body.big-text .rc-qr{margin:0 auto 0.6rem}' +
      '.rc-status{margin:0.7rem 0 0;text-align:center}' +
      '.rc-quiet .r-title{font-weight:normal;color:#444}' +
      'body.t-ink .rc-quiet .r-title{color:#bbb}';
    var s = document.createElement('style');
    s.id = 'rc-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  var ICONS = { book: 'book', note: 'notes', article: 'text', calendar: 'calendar', recipe: 'cook', deck: 'cards', list: 'share', kindle: 'send' };

  function qrSvg(qr) {
    // two modules of quiet zone, white under the code in every theme
    var n = qr.size + 4;
    return '<svg class="rc-qr" viewBox="-2 -2 ' + n + ' ' + n + '" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="-2" y="-2" width="' + n + '" height="' + n + '" fill="#fff"/><path fill="#000" d="' + qr.path + '"/></svg>';
  }
  function spacedPin(pin) { return pin.slice(0, 3) + ' ' + pin.slice(3); }

  KOS.apps.register({
    id: 'receive', name: 'Receive', icon: 'download', category: 'productivity',
    description: 'Send books, notes and links from your phone',
    open: function (ctx) {
      injectCss();
      var p = ui.page({ title: 'Receive', subtitle: 'From your phone' });
      var closed = false, wifiTimer = null;

      function section(title) { p.body.appendChild(h('div', { cls: 'caps section-title', text: title })); }

      function receivedList(items) {
        section('Received');
        var l = h('div', { cls: 'list' });
        if (!items.length) {
          var q = ui.row({ icon: 'download', title: 'Nothing yet', wrap: true, sub: 'Books go to the Library, notes to Notes' });
          q.className += ' rc-quiet';
          l.appendChild(q);
        }
        U.each(items, function (it) {
          l.appendChild(ui.row({ icon: ICONS[it.kind] || 'file', title: it.name,
            sub: it.info + '  ·  ' + KOS.time.clock(KOS.time.of(it.at)), chevron: true,
            onclick: function () { openItem(it); } }));
        });
        p.body.appendChild(l);
      }

      function openItem(it) {
        if (it.kind === 'note') return KOS.shell.launch('notes', null, { stack: true });
        if (it.kind === 'calendar') return KOS.shell.launch('calendar', null, { stack: true });
        if (it.kind === 'recipe') return KOS.shell.launch('cook', { id: it.id, only: true }, { stack: true });
        if (it.kind === 'list') return KOS.shell.launch('todo', { list: it.name }, { stack: true });
        if (it.kind === 'kindle') return KOS.shell.launch('settings', { section: 'kindles', only: true }, { stack: true });
        if (it.kind === 'deck') return KOS.shell.launch('cards', { id: it.id, only: true }, { stack: true });
        KOS.shell.launch('library', { open: { path: it.path, title: it.name.replace(/\.[a-z0-9]+$/i, '') } }, { stack: true });
      }

      function paint(s) {
        if (closed) return;
        ui.clear(p.body);
        if (!s) {
          p.body.appendChild(ui.empty('download', 'Can’t start receiving', 'KindleOS didn’t answer. Try again in a moment.',
            { label: 'Try again', onclick: start }));
          return p.refreshPager();
        }
        if (s.error) {
          var wifiOff = !!s.offline;
          p.body.appendChild(ui.empty(wifiOff ? 'wifiOff' : 'download', wifiOff ? 'Not on Wi‑Fi' : 'Can’t start receiving',
            wifiOff ? 'Your phone reaches the Kindle over Wi‑Fi. Connect to the same network as your phone.' : s.error,
            wifiOff ? { icon: 'wifi', label: 'Turn on Wi‑Fi', onclick: wifiOn } : { label: 'Try again', onclick: start }));
          return p.refreshPager();
        }
        if (!s.on) {
          p.body.appendChild(ui.empty('download', 'Receiving stopped', s.reason || 'Start again to send from your phone.',
            { label: 'Start again', onclick: start }));
          if (s.items.length) receivedList(s.items);
          return p.refreshPager();
        }

        var pin, enter;
        p.body.appendChild(h('div', { cls: 'card' }, [
          h('div', { cls: 'rc-card' }, [
            h('div', { cls: 'rc-qrcell', html: s.qr ? qrSvg(s.qr) : '' }),
            h('div', null, [
              h('div', { cls: 'caps', text: 'On your phone' }),
              h('div', { cls: 'small muted', style: 'margin-top:0.35rem', text: 'Scan the code, or open' }),
              h('div', { cls: 'rc-url', html: ui.breaks(s.url.replace(/^http:\/\//, '')) }),
              enter = h('div', { cls: 'small muted', text: 'and enter the PIN' }),
              pin = h('div', { cls: 'rc-pin', text: spacedPin(s.pin) })
            ])
          ])
        ]));
        var until = KOS.time.clock(KOS.time.of(s.until));
        ui.midInk(pin);
        if (window.getComputedStyle(pin).textAlign !== 'center') ui.leftInk(pin, enter);
        var say = p.body.appendChild(h('div', { cls: 'small muted rc-status',
          text: ui.facts([s.phones ? (s.phones === 1 ? 'A phone is connected' : s.phones + ' phones are connected') : 'Waiting for your phone', 'open until ' + until]) }));
        ui.midInk(say);

        receivedList(s.items);
        p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem',
          text: 'Only phones on the same Wi‑Fi can open the page, and only with this PIN. Receiving stops when you leave this screen, after 15 minutes without use, or after 5 wrong PINs.' }));
        p.refreshPager();
      }

      function start() {
        KOS.post('/api/drop/start', {}, function (err, s) { paint(err ? null : s); });
      }
      function wifiOn() {
        KOS.post('/api/system/wifi', { on: true }, function () {
          ui.toast('Turning on Wi‑Fi…');
          var tries = 0;
          // wait for a network, then start
          wifiTimer = setInterval(function () {
            KOS.get('/api/system', function (err, st) {
              if (closed) return;
              if (st && st.online) { clearInterval(wifiTimer); wifiTimer = null; start(); }
              else if (++tries >= 10) { clearInterval(wifiTimer); wifiTimer = null; start(); }
            });
          }, 3000);
        });
      }

      function onDrop(s) { paint(s); }
      KOS.events.on('drop', onDrop);
      p.onClose = function () {
        closed = true;
        KOS.events.off('drop', onDrop);
        if (wifiTimer) clearInterval(wifiTimer);
        KOS.post('/api/drop/stop', {}, function () {});
      };

      p.body.appendChild(h('div', { cls: 'muted center', style: 'padding:2rem', text: 'Starting…' }));
      ctx.show(p);
      start();
    }
  });
})(window.KOS);

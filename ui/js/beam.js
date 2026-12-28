/*
 * Beam: send a note, a deck, a recipe or a book to another KindleOS on the
 * same Wi-Fi (kernel/beam.go). The other Kindle opens Receive, which shows
 * its address and a PIN; this page asks for both and sends.
 *
 * KOS.beam(ctx, kind, id, title): kind 'note' | 'highlight' | 'list' | 'deck' | 'recipe' | 'book'
 * (a list is shared, not sent: both Kindles keep it in step; id is its name)
 * (a highlight lands as a note: the book, the passage, where it's from)
 * (for a book, id is its path, such as documents/Dune.epub).
 * The last address is kept (kv beam/last), so the next beam needs only the PIN.
 * Known Kindles (kernel/peers.go): "Remember this Kindle" pairs the two on a
 * beam with the PIN; a known Kindle is then a row at the top, and one tap
 * sends, with no address and no PIN. Settings › Known Kindles forgets one.
 * KOS.beam.can(): false in the Kids profile, where the entries are hidden.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, h = ui.h;
  var WHAT = { note: 'note', highlight: 'highlight', list: 'list', deck: 'deck', recipe: 'recipe', book: 'book' };

  KOS.beam = function (ctx, kind, id, title) {
    var db = KOS.kv('beam');
    var share = kind === 'list';
    var p = ui.page({ title: share ? 'Share' : 'Beam', subtitle: title, name: true });
    var addr = ui.input(db.peek('last', '') || '', '192.168.1.20:8017');
    var pin = ui.input('', '6-digit PIN', 'tel');
    var busy = false;
    p.body.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: (share ?
      'Share this list with another Kindle with KindleOS on the same Wi-Fi: a task added, ticked or deleted on one shows on both. ' :
      'Send this ' + (WHAT[kind] || 'item') + ' to another Kindle with KindleOS on the same Wi-Fi. ') +
      'On that Kindle, open Receive: it shows an address and a PIN.' }));
    // the known Kindles first: one tap sends
    var known = h('div');
    p.body.appendChild(known);
    function sent(err, r) {
      busy = false;
      go.disabled = false;
      if (err) return ui.alert(share ? 'Not shared' : 'Not sent', err.message);
      ui.toast((share ? 'Shared with ' : 'Sent to ') + (r.to || 'the other Kindle'));
      KOS.shell.back();
    }
    KOS.get('/api/peers', function (err, r) {
      var l = (!err && r && r.list) || [];
      if (!l.length) return;
      known.appendChild(h('div', { cls: 'caps section-title', text: 'Known Kindles' }));
      var list = h('div', { cls: 'list' });
      KOS.util.each(l, function (k) {
        list.appendChild(ui.row({ icon: share ? 'share' : 'send', title: k.name, titleWrap: true, sub: share ? 'Share with one tap, no PIN' : 'Send with one tap, no PIN', chevron: true, onclick: function () {
          if (busy) return;
          busy = true;
          go.disabled = true;
          ui.toast(share ? 'Sharing…' : 'Beaming…');
          KOS.post('/api/beam', { to: k.id, kind: kind, id: id }, sent, { timeout: 600000 });
        } }));
      });
      known.appendChild(list);
      known.appendChild(h('div', { cls: 'caps section-title', text: 'Another Kindle' }));
      p.refreshPager();
    });
    p.body.appendChild(ui.field('Address', addr));
    p.body.appendChild(ui.field('PIN', pin));
    var remember = db.peek('remember', true) !== false;
    var remList = h('div', { cls: 'list boxed', style: 'margin-top:1rem' });
    remList.appendChild(ui.row({ title: 'Remember this Kindle', sub: 'Next time one tap sends, either way, with no PIN', wrap: true, endCls: 'narrow',
      end: ui.switchEl(remember, function (v) { remember = v; db.put('remember', v); }) }));
    p.body.appendChild(remList);
    var go = h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', html: KOS.icon(share ? 'share' : 'send') + (share ? 'Share it' : 'Beam it') });
    ui.tap(go, function () {
      if (busy) return;
      var a = addr.value.replace(/^\s+|\s+$/g, ''), code = pin.value.replace(/\D/g, '');
      if (!a) return ui.need(addr, 'Type the address the other Kindle shows');
      if (!code) return ui.need(pin, 'Type the PIN the other Kindle shows');
      busy = true;
      go.disabled = true;
      ui.toast(share ? 'Sharing…' : 'Beaming…');
      KOS.post('/api/beam', { address: a, pin: code, kind: kind, id: id, remember: remember }, function (err, r) {
        if (!err) db.put('last', a);
        sent(err, r);
      }, { timeout: 600000 });
    });
    p.body.appendChild(go);
    p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: share ? 'A shared list never goes through the internet: only between Kindles on your home network.' :
      'Beam never sends anything to the internet: only to an address on your home network.' }));
    ctx.show(p);
    setTimeout(function () { try { (addr.value ? pin : addr).focus(); } catch (e) {} }, 100);
  };
  // the Kids profile can't beam (the kernel refuses it too)
  KOS.beam.can = function () { return !(KOS.kids && KOS.kids.on()); };
})(window.KOS);

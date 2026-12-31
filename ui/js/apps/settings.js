/*
 * Settings — everything about KindleOS is customisable from here:
 * appearance, Home, lock screen (with live preview), weather location,
 * time, display refresh, AI keys, store, system info.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;

  KOS.apps.register({
    id: 'settings', name: 'Settings', icon: 'settings', category: 'system',
    description: 'Make KindleOS yours',
    sections: function () { var l = [], k; for (k in sections) if (sections.hasOwnProperty(k)) l.push(k); return l; }, // (each opens alone by { section, only: true })
    open: function (ctx) {
      var p = ui.page({ title: 'Settings' });
      // back from a section, the summaries show what was just changed
      p.onShow = function () { draw(); p.refreshPager(); garden(); computer(); };
      draw();
      garden();
      computer();
      // Whether a companion waits in Recently deleted is the kernel's to say:
      // asked once a look, and the line is drawn again only if it says something else.
      function garden() {
        var was = gardenIs();
        KOS.pet.garden.list(function (err) { if (!err && was !== gardenIs()) { draw(); p.refreshPager(); } });
      }
      // The same for the computer that is connected (kernel/computer.go): its name on the line.
      function computer() { KOS.computer.known(function (d, changed) { if (changed && ctx.front(p)) { draw(); p.refreshPager(); } }); }
      // { section } opens that section over Settings; with only: true (Find,
      // Notifications) the section alone, so Back returns to where it came from
      // (a section nobody knows, from an old note or a wrong name: Settings itself, never a page that isn't there)
      if (!(sections.hasOwnProperty(ctx.params.section) && ctx.params.only)) ctx.show(p);
      if (ctx.params.section) section(ctx, ctx.params.section);

      function draw() {
        var b = ui.clear(p.body);
        var status = KOS.shell.status || {};

        // Profile card
        // (its facts through ui.line, each whole on its line: “KindleOS 0.3.0-” stood over “dev”
        // in Mono at 140 % with larger targets, parted at its hyphen; the sweep of 28 Dec 2026)
        var facts = h('div', { cls: 'small muted' });
        ui.line(facts, (status.model || 'Kindle') + (status.firmware ? '  ·  FW\u00a0' + status.firmware : '') + '  ·  KindleOS\u00a0' + KOS.version);
        var card = h('div', { cls: 'card fill' }, [
          h('div', { cls: 'big bold', text: S.get('deviceName', 'My Kindle') }),
          facts
        ]);
        ui.tap(card, function () { section(ctx, 'profile'); });
        b.appendChild(card);

        var groups = [
          ['Personalise', [
            ['profile', 'user', 'Name & device', S.get('owner')],
            ['appearance', 'palette', 'Appearance', themeName()],
            ['access', 'access', 'Accessibility', accessSummary()],
            ['keyboard', 'keyboard', 'Keyboard', keyboardSummary()],
            ['home', 'grid', 'Home screen', ''],
            ['lockscreen', 'lock', 'Lock screen', S.get('lockscreen.enabled', true) ? ({ tab: 'Tab', classic: 'Classic', minimal: 'Minimal', big: 'Big clock', ink: 'Dark', word: 'Word', picture: 'Picture' }[S.get('lockscreen.style', 'tab')] || 'On') : 'Off']
          ]],
          ['Device', [
            ['display', 'light', 'Display & refresh', S.get('fullRefreshEvery', 12) ? (S.get('cleanMode', 'quiet') === 'flash' ? 'Flash' : 'Clean') + ' every ' + S.get('fullRefreshEvery', 12) : 'Never cleaned'],
            ['night', 'moon', 'Night light', nightSummary()],
            ['time', 'clock', 'Date & time', S.get('clock24h', true) ? '24-hour' : '12-hour'],
            ['weather', 'cloud-sun', 'Weather & location', S.get('location.name') || 'Not set'],
            ['network', 'wifi', 'Wi-Fi', status.online ? (status.ssid || 'Connected') : 'Offline'],
            ['bluetooth', 'bluetooth', 'Bluetooth', KOS.bluetooth.summary()],
            ['computer', 'laptop', 'Your computer', KOS.computer.summary()]
          ]],
          ['Apps', [
            ['ai', 'sparkle', 'AI assistants', ''],
            ['companion', 'pet', 'Companion', KOS.pet.summary()],
            ['kids', 'kids', 'Kids profile', kidsSummary()],
            ['applock', 'lock', 'App lock', lockSummary()],
            ['storeset', 'store', 'Store', ''],
            ['kindles', 'send', 'Known Kindles', ''],
            ['apps', 'widgets', 'Manage apps', '']
          ]],
          ['System', [
            ['notify', 'bell', 'Notifications', notifySummary()],
            ['battery', 'battery', 'Battery', S.get('batterySaver.enabled', false) ? 'Saver on' : (status.battery !== undefined ? status.battery + '%' : '')],
            ['backup', 'download', 'Backup & restore', S.get('autoBackup', true) ? 'Daily' : 'Off'],
            ['files', 'folder', 'Your files', ''],
            ['mdsync', 'refresh', 'Markdown folder', S.get('mdsync.on', false) ? 'On' : 'Off'],
            ['bin', 'trash', 'Recently deleted', binSummary()],
            ['manual', 'book', 'Manual', ''],
            ['support', 'send', 'Support', ''],
            ['about', 'info', 'About', KOS.update.status() && KOS.update.status().found ? 'Update' : ''],
            ['advanced', 'cpu', 'Advanced', '']
          ]]
        ];
        U.each(groups, function (g) {
          b.appendChild(h('div', { cls: 'caps section-title', text: g[0] }));
          var list = h('div', { cls: 'list boxed' });
          U.each(g[1], function (it) {
            if (it[0] === 'bluetooth' && !KOS.bluetooth.can()) return;
            list.appendChild(ui.row({ icon: it[1], title: it[2], end: it[3] || '', chevron: true, onclick: function () { section(ctx, it[0]); } }));
          });
          b.appendChild(list);
        });
      }
    }
  });

  // Find searches the settings too: each section by its name and the words
  // of what is in it ("dark", "QR", "time zone"), and opens that section.
  var FIND = [
    ['profile', 'user', 'Name & device', 'your name owner device name greeting'],
    ['appearance', 'palette', 'Appearance', 'theme look paper ink dark high low contrast font sans serif mono app icons outline filled reduce flashing motion'],
    ['access', 'access', 'Accessibility', 'text size bigger smaller larger contrast tap targets one-hand left hand right hand thumb swipe gestures'],
    ['keyboard', 'keyboard', 'Keyboard', 'on-screen keyboard typing layout qwerty qwertz azerty suggestions word completion capital letters accents learned words size'],
    ['home', 'grid', 'Home screen', 'start with today layout grid list columns widgets dock bottom bar favourites arrange apps order'],
    ['live', 'timer', 'Top bar', 'top bar status running timer stopwatch focus alarm event soon download going on activity'],
    ['categories', 'grid', 'Home categories', 'category own new folder group rename order apps home screen'],
    ['lockscreen', 'lock', 'Lock screen', 'screensaver lock now live clock style property text name label if found return qr code bottom card quote countdown highlights now reading book progress cover morning brief day ahead picture background backgrounds wallpaper gemini claude drawing'],
    ['night', 'moon', 'Night light', 'night light {light:dim} {warm:warm warmth amber} sunset sunrise evening bedtime wind down sleep dark ink schedule'],
    ['display', 'light', 'Display & refresh', 'e-ink ghosting scrolling page by page follow finger full refresh flash {light:front light brightness} standby charging desk clock bedside wall dashboard'],
    ['time', 'clock', 'Date & time', '24-hour 12-hour clock week starts monday sunday time zone'],
    ['weather', 'cloud-sun', 'Weather & location', 'city location place units celsius fahrenheit metric imperial'],
    ['network', 'wifi', 'Wi-Fi', 'wifi wireless network internet online offline stay connected while locked lock screen fresh weather background refresh'],
    ['bluetooth', 'bluetooth', 'Bluetooth', 'headphones speaker earbuds sound pair pairing connect wireless audio bell'],
    ['computer', 'laptop', 'Your computer', 'kosbridge bridge connect connection disconnect pair pairing code pc laptop desktop address claude local ai test the line last seen'],
    ['ai', 'sparkle', 'AI assistants', 'claude gemini api key kosbridge translate translation language ask question'],
    ['aikindle', 'kindleai', 'This Kindle’s own AI', 'local offline model understand request sentence find by meaning speaking small tiny download remove memory'],
    ['companion', 'pet', 'Companion', 'pet companion quiet voice model answers home widget lock screen card today focus habits journal question weather umbrella where it shows up reading along book who is who quiz words foot of the page suggestions suggest morning word evening look back'],
    ['kids', 'kids', 'Kids profile', 'children child pin parental'],
    ['applock', 'lock', 'App lock', 'pin lock private privacy password protect hide journal notes secret'],
    ['storeset', 'store', 'Store', 'catalog registry github token'],
    ['kindles', 'send', 'Known Kindles', 'beam share send another kindle pair paired remember forget one tap pin shared lists'],
    ['apps', 'widgets', 'Manage apps', 'installed apps clear app data how it works'],
    ['notify', 'bell', 'Notifications', 'alerts reminders due tasks overdue events soon timer done backup failed claude finished lock screen banner wake dot unread quiet hours do not disturb dnd silent mute night sleep'],
    ['battery', 'battery', 'Battery', 'battery saver charge idle wi-fi off'],
    ['batterymore', 'battery', 'Battery details', 'capacity mah voltage temperature charger cable health age wear milliamps power used'],
    ['backup', 'download', 'Backup & restore', 'backups back up restore copy webdav github daily automatic'],
    ['folder', 'folder', 'Your folder', 'my kindle folder on the computer pc laptop send books pictures documents calendars sync kosbridge transfer copy wireless'],
    ['files', 'folder', 'Your files', 'files folder where books documents pictures screenshots sketches articles lie storage move remove uninstall delete kindleos take out'],
    ['mdsync', 'refresh', 'Markdown folder', 'sync obsidian vault markdown folder computer notes tasks kosbridge'],
    ['bin', 'trash', 'Recently deleted', 'trash bin deleted removed undelete restore put back recover notes tasks events journal sketches habits empty companion pet goodbye garden call back'],
    ['manual', 'book', 'Manual', 'help how to how do i guide instructions user guide questions troubleshooting faq glossary'],
    ['support', 'send', 'Support', 'report a problem bug crash idea feature request contact developer feedback help'],
    ['about', 'info', 'About', 'version firmware model storage uptime kernel'],
    ['kindle', 'cpu', 'What this Kindle has', 'hardware features model front light warm light sensor pen page buttons bluetooth mobile network color speaker screen size dots'],
    ['update', 'download', 'Update KindleOS', 'new version update upgrade release what’s new go back older previous'],
    ['memory', 'cpu', 'Memory', 'free memory ram amazon home screen stop programs slow'],
    ['advanced', 'cpu', 'Advanced', 'stay on top start with the kindle boot startup automatically run setup again reset all settings reload restart']
  ];
  // The words between { } are only for a Kindle that has that (KOS.can).
  function words(f) {
    return (f[2] + ' ' + f[3].replace(/\{(\w+):([^}]*)\} /g, function (all, what, w) { return KOS.can(what) ? w + ' ' : ''; })).toLowerCase();
  }
  KOS.find.register(function (term, add) {
    U.each(FIND, function (f) {
      if (f[0] === 'bluetooth' && !KOS.bluetooth.can()) return;
      if (words(f).indexOf(term) > -1) {
        add({ group: 'Settings', icon: f[1], title: f[2], sub: 'Settings', app: 'settings', params: { section: f[0], only: true } });
      }
    });
  });

  // "Text 110% · Big targets · Right hand"
  function accessSummary() {
    var bits = [Math.round((S.get('textScale', 1) || 1) * 100) + '%'];
    if ((S.get('textScale', 1) || 1) >= 1.2) return bits[0]; // no room beside the name
    if (S.get('bigTargets', false)) bits.push('Big targets');
    var oh = S.get('oneHand', 'off');
    if (oh === 'left' || oh === 'right') bits.push(oh === 'left' ? 'Left hand' : 'Right hand');
    return bits.join(' · ');
  }
  // "QWERTY", or the Kindle's own when ours is off
  function keyboardSummary() {
    if (S.get('keyboard.on', true) === false) return 'Kindle\u2019s own';
    return KOS.keyboard.layoutNames[S.get('keyboard.layout', 'qwerty')] || 'QWERTY';
  }
  // "All on", "3 of 5", "Off"; "Quiet 22:00–07:00" while quiet hours are set
  var NOTIFY_SOURCES = ['tasks', 'events', 'timers', 'backups', 'folder', 'claude'];
  function notifySummary() {
    if (S.get('notify.quiet', false)) return 'Quiet ' + S.get('notify.quietFrom', '22:00') + '\u2013' + S.get('notify.quietTo', '07:00');
    var n = 0;
    U.each(NOTIFY_SOURCES, function (k) { if (S.get('notify.' + k, true) !== false) n++; });
    return n === NOTIFY_SOURCES.length ? 'All on' : n ? n + ' of ' + NOTIFY_SOURCES.length : 'Off';
  }
  // "3 items", "Empty"
  // (a companion that said goodbye waits there too: with nothing else deleted the line names it)
  function binSummary() {
    var n = KOS.bin.list().length, g = KOS.pet.garden.count();
    if (n) return n + (n === 1 ? ' item' : ' items');
    // (behind the App lock nobody is named)
    return g === 1 ? (KOS.appLock.locked('pet') ? '1 companion' : KOS.pet.garden.name()) : g ? g + ' companions' : 'Empty';
  }
  function gardenIs() { return KOS.pet.garden.count() + ' ' + KOS.pet.garden.name(); }
  function liveSummary() {
    var on = 0, all = KOS.live.kinds();
    U.each(all, function (k) { if (KOS.live.on(k)) on++; });
    return on ? on + ' of ' + all.length + ' kinds of things shown' : 'Nothing is shown';
  }
  function nightSummary() {
    var m = S.get('nightLight.mode', 'off'), w = S.get('nightLight.windDown', false);
    var s = m === 'sun' ? 'Sunset to sunrise' : m === 'custom' ? S.get('nightLight.from', '21:00') + ' to ' + S.get('nightLight.to', '07:00') : 'Off';
    return w ? (m === 'off' ? 'Wind-down' : s + ', wind-down') : s;
  }
  function lockSummary() {
    var n = KOS.appLock.apps().length;
    return !KOS.appLock.hasPin ? 'Off' : n ? n + (n === 1 ? ' app' : ' apps') : 'No apps';
  }
  function kidsSummary() {
    var n = (S.get('kids.apps', []) || []).length;
    return n ? n + (n === 1 ? ' app' : ' apps') : 'Not set up';
  }
  // (the theme alone: with the contrast beside it "Appearance" itself read "Appe…" at 140 %, 30 Dec 2026)
  function themeName() { return S.get('theme', 'paper') === 'ink' ? 'Ink' : 'Paper'; }

  // pushSummary describes the backup push setup and its last result.
  function pushSummary(st, long) {
    var t = S.get('backupPush.target', 'off');
    if (t === 'off') return long ? '' : 'Off';
    var name = t === 'webdav' ? 'WebDAV' : 'GitHub';
    if (!st) return name;
    function at(ms) { var d = new Date(ms + KOS.time.offsetMs); return KOS.time.dateShort(d) + ', ' + KOS.time.clock(d); }
    if (st.lastError && st.lastTry && (!st.lastOk || st.lastTry > st.lastOk)) {
      return long ? 'Last try failed (' + at(st.lastTry) + '): ' + st.lastError : name + ' · last try failed';
    }
    if (st.lastOk && st.target === t) return long ? 'Last copied ' + at(st.lastOk) + ' to ' + st.where : name + ' · copied ' + at(st.lastOk);
    return long ? 'Nothing copied yet.' : name + ' · nothing copied yet';
  }
  // the shell's clock follows the kernel's time zone
  function syncClock(cb) {
    KOS.get('/api/system/time', function (e, t) {
      if (!e && t) KOS.time.set((t.offsetMin + new Date().getTimezoneOffset()) * 60000);
      if (cb) cb(e ? null : t);
    });
  }
  function lockPage(ctx, pin) {
    var p = ui.page({ title: 'App lock' });
    var b = p.body;
    var chosen = KOS.appLock.apps().slice();
    b.appendChild(h('p', { cls: 'muted', text: 'A locked app asks for the PIN each time it opens. What\u2019s in it stays off Home\u2019s widgets, Today, Find and the lock screen, and Notifications only say that something is due.' }));
    var body = h('div', { style: 'margin-top:1.4rem' }); // its first heading has no space of its own
    b.appendChild(body);
    function paint() {
      ui.clear(body);
      heading(body, 'PIN');
      var pl = h('div', { cls: 'list boxed' });
      pl.appendChild(ui.row({ icon: 'lock', title: 'PIN', sub: pin ? 'Set. Tap to change it.' : 'Not set yet: 4 to 8 digits', chevron: true, onclick: choosePin }));
      body.appendChild(pl);
      if (!pin) {
        body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Set a PIN, then pick the apps to lock.' }));
        return p.refreshPager();
      }
      heading(body, 'Locked apps');
      var l = h('div', { cls: 'list boxed' });
      U.each(KOS.apps.list(function (a) { return KOS.appLock.never.indexOf(a.id) < 0 && !a.fullscreen; }), function (a) {
        l.appendChild(ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, endCls: 'narrow',
          end: ui.switchEl(chosen.indexOf(a.id) > -1, function (v) {
            var i = chosen.indexOf(a.id);
            if (v && i < 0) chosen.push(a.id);
            if (!v && i > -1) chosen.splice(i, 1);
            KOS.post('/api/applock/apps', { pin: pin, apps: chosen }, function (err2, out) {
              if (err2) return ui.toast(err2.message);
              KOS.settings.apply({ appLock: { apps: out.apps } });
              ui.toast(a.name + (v ? ' is locked' : ' is unlocked'));
            });
          }) }));
      });
      body.appendChild(l);
      body.appendChild(h('div', { style: 'margin-top:1.1rem' }, [h('button', { cls: 'btn block', text: 'Turn off App lock', onclick: turnOff })]));
      body.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Forgets the PIN and unlocks every app.' }));
      p.refreshPager();
    }
    function choosePin() {
      ui.pinPad({ title: pin ? 'Choose a new PIN' : 'Choose a PIN', message: '4 to 8 digits. You\u2019ll need it to open a locked app.', ok: 'Next' }, function (first, res) {
        res.done();
        ui.pinPad({ title: 'Enter it again', message: 'The same PIN once more, to be sure.', ok: 'Save' }, function (again, res2) {
          if (again !== first) return res2.fail('That doesn\u2019t match the first one.', 0);
          KOS.post('/api/applock/pin', { pin: first, old: pin || '' }, function (err) {
            if (err) return res2.fail(err.message, 0);
            res2.done();
            pin = first;
            KOS.appLock.hasPin = true;
            paint();
            ui.toast('PIN saved');
          });
        });
      });
    }
    function turnOff() {
      ui.confirm('Turn off App lock?', 'The PIN is forgotten and every app opens without it.', 'Turn off', function () {
        KOS.post('/api/applock/off', { pin: pin }, function (err) {
          if (err) return ui.toast(err.message);
          KOS.appLock.hasPin = false;
          KOS.settings.apply({ appLock: { apps: [] } });
          pin = null;
          chosen = [];
          paint();
          ui.toast('App lock is off');
        });
      });
    }
    paint();
    ctx.show(p);
  }

  // Bars side by side ({pct, chg: outlined}, or null for an empty place), and the words under both ends and the middle.
  function batteryBars(bars, axis) {
    var row = h('tr');
    U.each(bars, function (x) {
      row.appendChild(h('td', null, h('div', { cls: 'bt-col' }, x ? h('i', { cls: x.chg ? 'chg' : '', style: 'height:' + Math.max(2, Math.round(x.pct)) + '%' }) : null)));
    });
    return h('div', null, [h('table', { cls: 'bt-chart' }, h('tbody', null, row)), h('div', { cls: 'bt-axis' }, axis.map(function (a) { return h('span', { text: a }); }))]);
  }
  function heading(b, text) { b.appendChild(h('div', { cls: 'caps section-title', text: text })); }
  function injectBatteryCss() {
    if (document.getElementById('bt-css')) return;
    // The same bar style as Focus's chart.
    var css =
      '.bt-chart{width:100%;border-collapse:collapse;table-layout:fixed}' +
      '.bt-chart td{vertical-align:bottom;padding:0 0.1rem}' +
      '.bt-col{position:relative;height:6rem;border-bottom:2px solid #000}' +
      '.bt-col i{position:absolute;left:8%;right:8%;bottom:0;background:#000;border-radius:0.2rem 0.2rem 0 0}' +
      '.bt-col i.chg{background:#fff;border:2px solid #000;border-bottom:0}' +
      '.bt-axis{display:table;width:100%;table-layout:fixed;font-size:0.72rem;font-weight:bold;color:#444;padding-top:0.3rem}' +
      '.bt-axis span{display:table-cell;text-align:center}' +
      '.bt-axis span:first-child{text-align:left}' +
      '.bt-axis span:last-child{text-align:right}' +
      '.bt-note{margin-top:0.6rem}' +
      '.seg + div > div > .bt-chart{margin-top:0.8rem}' +
      '.bt-more{margin-top:0.9rem}' +
      'body.t-ink .bt-col{border-color:#fff}' +
      'body.t-ink .bt-col i{background:#fff}' +
      'body.t-ink .bt-col i.chg{background:#000;border-color:#fff}' +
      'body.t-ink .bt-axis{color:#bbb}';
    var s = document.createElement('style');
    s.id = 'bt-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  // A time setting ("21:30") as a field that opens the clock to tap;
  // after() once saved.
  function timeInput(label, path, def, after) {
    return ui.field(label, ui.pickField({ kind: 'time', label: label, value: S.get(path, def) }, function (v) { S.set(path, v, after); }));
  }

  // Share this Wi-Fi (Settings › Wi-Fi): the network's name, security and
  // password, typed once (the password goes to the kernel's secrets and never
  // comes back), then, after a warning, its QR code (KOS.qrView), which the
  // kernel makes itself. after(): the Wi-Fi page repaints its row.
  function shareWifi(ctx, after) {
    KOS.get('/api/wifi/share', function (err, w) {
      if (err) return ui.alert('Share this Wi-Fi', err.message);
      if (w.saved) warnThenShow(w.ssid);
      else edit(w, false);
    });
    function warnThenShow(ssid) {
      ui.confirm('Show the password?', 'The QR code holds the password of “' + ssid + '”: anyone who can see the screen can scan it.', 'Show', function () {
        KOS.qrView(ctx, {
          title: 'Wi-Fi', sub: ssid, caption: 'Scan with a phone’s camera to join “' + ssid + '”',
          load: function (cb) { KOS.post('/api/wifi/qr', {}, cb); },
          actions: [{ icon: 'edit', label: 'Change', onclick: function () { KOS.get('/api/wifi/share', function (e, w) { if (!e) edit(w, true); }); } }]
        });
      });
    }
    function edit(w, fromQR) {
      var p = ui.page({ title: 'Share this Wi-Fi' });
      var sec = w.security || 'WPA', hidden = !!w.hidden;
      var name = ui.input(w.ssid || w.current || '', 'Network name');
      var pw = ui.input('', 'Password', 'password');
      var pwField = ui.field('Password', pw);
      p.body.appendChild(ui.field('Network', name));
      p.body.appendChild(ui.field('Security', ui.seg([{ value: 'WPA', label: 'WPA' }, { value: 'WEP', label: 'WEP' }, { value: 'nopass', label: 'None' }], sec,
        function (v) { sec = v; pwField.style.display = v === 'nopass' ? 'none' : ''; })));
      p.body.appendChild(pwField);
      if (sec === 'nopass') pwField.style.display = 'none';
      // the note belongs to the field, like a saved key's (secretField)
      if (w.saved && sec !== 'nopass') pwField.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.3rem', text: 'Saved on this Kindle. Type a new one to replace it.' }));
      var l = h('div', { cls: 'list boxed', style: 'margin-top:0.4rem' }); // 1rem under the field, as between fields
      l.appendChild(ui.row({ title: 'Hidden network', sub: 'Not in a phone’s list of networks', end: ui.switchEl(hidden, function (v) { hidden = v; }), endCls: 'narrow' }));
      p.body.appendChild(l);
      p.body.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', html: KOS.icon('qr') + 'Save and show', onclick: function () {
        var ssid = name.value.replace(/^\s+|\s+$/g, '');
        if (!ssid) return ui.need(name, 'Type the network’s name');
        KOS.post('/api/wifi/share', { ssid: ssid, security: sec, password: pw.value, hidden: hidden }, function (err) {
          if (err) return ui.alert('Not saved', err.message);
          pw.value = '';
          if (after) after();
          ctx.back();
          if (fromQR) ctx.back();
          warnThenShow(ssid);
        });
      } }));
      if (w.saved) {
        p.body.appendChild(h('button', { cls: 'btn block danger', text: 'Forget this network', onclick: function () {
          ui.confirm('Forget the network?', 'Its name and password go from this Kindle. The Kindle stays on its Wi-Fi.', 'Forget', function () {
            KOS.post('/api/wifi/share', { forget: true }, function (err) {
              if (err) return ui.alert('Not forgotten', err.message);
              if (after) after();
              ctx.back();
              if (fromQR) ctx.back();
              ui.toast('Forgotten');
            });
          }, true);
        } }));
      }
      p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'The password stays on this Kindle: it is never shown as text, only inside the QR code.' }));
      ctx.show(p);
    }
  }

  // The kinds of suggestion the Companion makes, as kernel/petsuggest.go
  // names them (petTipKinds), with what Settings calls each.
  var TIP_KINDS = [
    ['alarm', 'An early day', 'Tomorrow starts early, and no alarm is set'],
    ['overdue', 'A task that has waited', 'Three days or more past its day'],
    ['habit', 'A habit near its week', 'Six days in a row: today makes seven'],
    ['book', 'A book left lying', 'Three days without the book you are in'],
    ['journal', 'The journal', 'A week without a page'],
    ['backup', 'Backups', 'The daily one is off, and the last is old']
  ];

  // What the Companion may look at to know its owner, as kernel/petcurious.go names it
  // (petSeesKinds), and whether it does so unless told otherwise.
  var PET_LOOKS = [
    ['reading', 'Reading', 'Your books, when you read, who wrote them', true],
    ['habits', 'Habits', 'Which you keep, and for how long', true],
    ['focus', 'Focus', 'Which days you work on', true],
    ['tasks', 'To-Do', 'When you get things done', true],
    ['calendar', 'Calendar', 'Your fuller days, and how something went', true],
    ['games', 'Games', 'What you two play most', true],
    ['notes', 'Notes', 'What you wrote about yourself there', false],
    ['journal', 'Journal', 'What you wrote about yourself there', false]
  ];

  function switchRow(list, title, sub, path, def, after) {
    list.appendChild(ui.row({ title: title, sub: sub, end: ui.switchEl(S.get(path, def), function (v) { S.set(path, v); if (after) after(v); }), endCls: 'narrow' }));
  }

  // Something of the computer's own AI is switched on: with no computer yet that one is connected
  // first (js/pc.js), and no() puts the switch back until then. One that sleeps now will do.
  function needPc(what, line, then, no) {
    KOS.computer.need({ what: what, asleep: true, icon: 'pcai', no: no, line: line + ' No account, no key, and it goes no further than the computer.' }, then);
  }
  function briefNeeds(then, no) { needPc('The morning brief', 'kosbridge, a small program there, has a small AI on the computer write the line in sentences.', then, no); }

  // The morning brief in sentences (kernel/aibrief.go): the line that is kept
  // for the next morning, and a way to have it written now. below: where the
  // explanation goes; after: when a new line was written.
  function briefLine(list, below, after) {
    var busy = false;
    var r = ui.row({ icon: 'pcai', title: 'Write it now', sub: 'Looking…', wrap: true, onclick: function () {
      if (busy) return;
      busy = true;
      says('Local AI is writing…');
      KOS.post('/api/ai/brief', {}, function (e, d) { busy = false; told(e, d); if (!e && d && d.text && after) after(); }, { timeout: 200000 });
    } });
    function says(t) { var sub = r.querySelector('.r-sub'); if (sub) ui.line(sub, t); }
    function told(e, d) {
      if (!r.parentNode) return;
      // (the day of the time zone chosen in Date & time, as the kernel counts
      // it: with the device's own, somebody ahead of it read "Tomorrow morning"
      // over this morning's line; seen in the self-test, 26 Dec 2026)
      var when = d && d.day === U.ymd(KOS.time.now()) ? 'This morning' : 'Tomorrow morning';
      says(e ? ui.said(e.message) : d.error ? ui.said(d.error) : d.text && d.fits ? when + ': “' + d.text + '”'
        : d.text ? 'The day has changed since “' + d.text + '” was written' : 'No line yet: it is written while the Kindle is awake');
    }
    list.appendChild(r);
    below.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'The line stays on the Kindle: in the morning it needs neither your computer nor Wi-Fi. Only the day’s forecast, its first event and how many tasks are due go to your computer. If the day changes afterwards, the plain line is shown.' }));
    KOS.get('/api/ai/brief', function (e, d) { if (!busy) told(e, d); });
  }

  // ------------------------------------------------------------ sections

  function section(ctx, id) {
    var fn = sections[id];
    if (fn) fn(ctx);
  }

  var sections = {
    // Your computer: connected or not, what it does here, the line to it (js/pc.js)
    computer: function (ctx) { KOS.computer.about(ctx); },
    // Headphones and speakers, through Amazon's own service (js/bluetooth.js)
    bluetooth: function (ctx) { KOS.bluetooth.about(ctx); },
    // The folder on the computer whose files come here, and the user's own files (js/yours.js)
    folder: function (ctx) { KOS.yours.folder(ctx); },
    files: function (ctx) { KOS.yours.files(ctx); },

    profile: function (ctx) {
      var p = ui.page({ title: 'Name & device' });
      var owner = ui.input(S.get('owner'), 'Your name');
      var dev = ui.input(S.get('deviceName'), 'Device name');
      p.body.appendChild(ui.field('Your name (used in greetings)', owner));
      p.body.appendChild(ui.field('Device name (seen by your phone and computer)', dev));
      p.body.appendChild(h('button', { cls: 'btn primary block', text: 'Save', onclick: function () {
        S.set({ owner: owner.value, deviceName: dev.value });
        ui.toast('Saved');
        ctx.back();
      } }));
      ctx.show(p.form());
    },

    appearance: function (ctx) {
      var p = ui.page({ title: 'Appearance' });
      var b = p.body;
      heading(b, 'Theme');
      b.appendChild(ui.seg([{ value: 'paper', label: 'Paper' }, { value: 'ink', label: 'Ink' }],
        S.get('theme', 'paper'), function (v) { S.set('theme', v); KOS.screen.clean(); }));
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Ink is a dark theme: white on black, easy on the eyes at night.' }));
      b.appendChild(KOS.tone.level());
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'High is for bright sunlight or tired eyes: everything bold, no gray words. Low is the softest.' }));
      heading(b, 'Font');
      b.appendChild(ui.seg([{ value: 'sans', label: 'Sans' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }],
        S.get('font', 'sans'), function (v) { S.set('font', v); }));
      heading(b, 'App icons');
      b.appendChild(ui.seg([{ value: 'outline', label: 'Outline' }, { value: 'filled', label: 'Filled' }],
        S.get('iconStyle', 'outline'), function (v) { S.set('iconStyle', v); }));
      ctx.show(p);
    },

    access: function (ctx) {
      var p = ui.page({ title: 'Accessibility' });
      var b = p.body;
      heading(b, 'Text size');
      b.appendChild(ui.stepper(S.get('textScale', 1), { min: 0.8, max: 1.4, step: 0.05, format: function (v) { return Math.round(v * 100) + '%'; } },
        U.debounce(function (v) { S.set('textScale', v); KOS.screen.clean(); }, 600)));
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Everything grows or shrinks together: text, icons, buttons and spacing.' }));
      b.appendChild(KOS.tone.level());
      heading(b, 'Tapping');
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'Larger tap targets', 'Bigger buttons, rows and switches', 'bigTargets', false, function () { KOS.screen.clean(); });
      // gestures.js
      switchRow(l, 'Swipe gestures', 'Up: Home. Down: quick settings. From the left: back.', 'gestures', true);
      b.appendChild(l);
      heading(b, 'One-hand mode');
      b.appendChild(ui.seg([{ value: 'off', label: 'Off' }, { value: 'left', label: 'Left hand' }, { value: 'right', label: 'Right hand' }],
        S.get('oneHand', 'off'), function (v) { S.set('oneHand', v); KOS.screen.clean(); }));
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Back and page up/down take the favourites’ place in the bottom bar, on the side of the hand holding the Kindle, and dialogs open low, within reach of your thumb.' }));
      ctx.show(p);
    },

    keyboard: function (ctx) {
      var p = ui.page({ title: 'Keyboard' });
      var b = p.body, KB = KOS.keyboard;
      heading(b, 'On-screen keyboard');
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'KindleOS keyboard', 'Off: the Kindle\u2019s own keyboard opens instead', 'keyboard.on', true, function () { sync(); });
      b.appendChild(l);
      // the rest only means something while our keyboard is on: hidden, not
      // wrapped, so the section titles keep their spacing
      var parts = [];
      function part(el) { parts.push(el); b.appendChild(el); return el; }
      function title(text) { return part(h('div', { cls: 'caps section-title', text: text })); }
      title('Layout');
      part(ui.seg([{ value: 'qwerty', label: 'QWERTY' }, { value: 'qwertz', label: 'QWERTZ' }, { value: 'azerty', label: 'AZERTY' }],
        S.get('keyboard.layout', 'qwerty'), function (v) { S.set('keyboard.layout', v); }));
      title('Key size');
      part(ui.seg([{ value: 'compact', label: 'Compact' }, { value: 'normal', label: 'Normal' }, { value: 'tall', label: 'Tall' }],
        S.get('keyboard.size', 'normal'), function (v) { S.set('keyboard.size', v); }));
      part(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Hold a key for accents and more (é, ñ, ß, “ ”, €). Hold ⌫ to delete whole words, and Shift for capitals.' }));
      title('Typing');
      var tl = part(h('div', { cls: 'list boxed' }));
      switchRow(tl, 'Suggestions', 'Finish words with a tap, from what you type most', 'keyboard.suggest', true);
      switchRow(tl, 'Capital letters', 'At the start of a sentence', 'keyboard.autoCaps', true);
      switchRow(tl, 'Fast key refresh', 'A quick redraw of only the key and the field', 'keyboard.fast', true);
      title('Learned words');
      var note = part(h('div', { cls: 'small muted' }));
      var forget = part(h('button', { cls: 'btn small', style: 'margin-top:0.5rem', text: 'Forget learned words' }));
      function paintLearned() {
        var n = KB.learnedCount();
        note.textContent = ui.lastTwo(n ? n + (n === 1 ? ' word' : ' words') + ' learned from what you type on this Kindle (never from passwords). Suggestions put them first.'
          : 'None yet. Words you type often come first in the suggestions (never from passwords).');
        forget.style.display = n ? '' : 'none';
      }
      ui.tap(forget, function () {
        ui.confirm('Forget learned words?', 'Suggestions go back to the built-in word list.', 'Forget', function () {
          KB.forget();
          paintLearned();
          ui.toast('Forgotten');
        }, true);
      });
      title('Try it');
      var tryIt = ui.input('', 'Try the keyboard here');
      part(tryIt);
      function sync() {
        var on = S.get('keyboard.on', true) !== false;
        U.each(parts, function (el) { el.style.display = on ? '' : 'none'; });
        if (on) paintLearned();
        p.refreshPager();
      }
      sync();
      p.onShow = sync;
      // words typed in Try it are counted as soon as the keyboard goes away
      var offKb = KB.onChange(function (on) {
        if (document.body.contains(note) && !on && S.get('keyboard.on', true) !== false) { paintLearned(); p.refreshPager(); }
      });
      p.onClose = offKb;
      ctx.show(p);
    },

    // What the top bar tells of (live.js): each kind of thing by itself.
    live: function (ctx) {
      var p = ui.page({ title: 'Top bar' });
      p.body.appendChild(h('p', { cls: 'muted', text: 'What goes on while you are elsewhere stands in the bar at the top. Tap it to open it; hold it to pause or stop it.' }));
      var l = h('div', { cls: 'list boxed' });
      U.each(KOS.live.kinds(), function (k) {
        if (KOS.apps.get(k.app) || k.app === 'settings') switchRow(l, k.name, '', 'live.' + k.id, !k.off);
      });
      p.body.appendChild(l);
      ctx.show(p);
    },

    home: function (ctx) {
      var p = ui.page({ title: 'Home screen' });
      var b = p.body;
      heading(b, 'Start');
      var sl = h('div', { cls: 'list boxed' });
      switchRow(sl, 'Start with Today', 'Before noon, open the daily page instead of Home', 'todayFirst', false);
      b.appendChild(sl);
      heading(b, 'Layout');
      b.appendChild(ui.seg([{ value: 'grid', label: 'Grid' }, { value: 'list', label: 'List' }], S.get('homeLayout', 'grid'), function (v) { S.set('homeLayout', v); }));
      heading(b, 'Columns');
      b.appendChild(ui.stepper(S.get('homeColumns', 4), { min: 3, max: 6 }, function (v) { S.set('homeColumns', v); }));
      heading(b, 'Widgets');
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'Show widgets', 'Small live tiles under the clock', 'homeWidgets', true);
      b.appendChild(l);
      var chosen = S.get('homeWidgetIds', ['weather', 'agenda', 'tasks']).slice();
      var wl = h('div', { style: 'margin-top:0.8rem' });
      function renderW() {
        ui.clear(wl);
        U.each(KOS.widgets.all(), function (w) {
          var on = chosen.indexOf(w.id) > -1;
          wl.appendChild(h('span', { cls: 'chip' + (on ? ' on' : ''), text: w.name, onclick: function () {
            if (on) chosen.splice(chosen.indexOf(w.id), 1);
            else if (chosen.length < 3) chosen.push(w.id);
            else return ui.toast('Up to 3 widgets fit on Home');
            S.set('homeWidgetIds', chosen.slice());
            renderW();
          } }));
        });
      }
      renderW();
      b.appendChild(wl);
      b.appendChild(h('div', { cls: 'small muted', text: 'Pick up to 3, in the order you tap them.' }));

      heading(b, 'Top bar');
      b.appendChild(h('div', { cls: 'list boxed' }, [ui.row({ title: 'What is going on', sub: liveSummary(), chevron: true, onclick: function () {
        KOS.shell.launch('settings', { section: 'live', only: true }, { stack: true });
      } })]));

      heading(b, 'Bottom bar');
      var dock = S.get('dock', ['notes', 'todo', 'calendar', 'store']).slice();
      var dl = h('div', { cls: 'chips-cut' });
      function renderD() {
        ui.clear(dl);
        U.each(KOS.apps.list(), function (a) {
          var on = dock.indexOf(a.id) > -1;
          dl.appendChild(h('span', { cls: 'chip' + (on ? ' on' : ''), text: a.name, onclick: function () {
            if (on) dock.splice(dock.indexOf(a.id), 1);
            else if (dock.length < 4) dock.push(a.id);
            else return ui.toast('The bottom bar holds 4 favourite apps');
            S.set('dock', dock.slice());
            if (KOS.shell.refreshFavs) KOS.shell.refreshFavs();
            renderD();
            fitD();
          } }));
        });
      }
      renderD();
      b.appendChild(dl);
      // (with the largest text and targets none of them had room, and nothing said so: 25 Dec 2026)
      var dh = b.appendChild(h('div', { cls: 'small muted' }));
      function fitD() {
        var hand = /^(left|right)$/.test(S.get('oneHand', 'off')), n = document.querySelectorAll('#silk .sk-fav').length;
        ui.line(dh, 'Pick up to 4, in the order you tap them.' + (hand ? ' One-hand mode has its own buttons in their place.' :
          n >= dock.length ? '' : n ? ' There is room for ' + n + ' now.' : ' This text size leaves no room for them: they are on Home.'));
      }
      fitD();

      heading(b, 'Categories');
      b.appendChild(h('button', { cls: 'btn', text: 'Edit categories', onclick: function () { section(ctx, 'categories'); } }));
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Your own ones, their order, and the apps in each. Hold an app on Home to move it.' }));

      heading(b, 'App order');
      b.appendChild(h('div', { cls: 'btns' }, [h('button', { cls: 'btn', text: 'Arrange apps', onclick: function () { arrangeApps(ctx); } }),
        h('button', { cls: 'btn', text: 'Reset order', onclick: function () { S.set('homeApps', []); ui.toast('Default order restored'); } })]));
      ctx.show(p);
    },

    // Home's categories (KOS.cats, shell.js): a row each, in their order
    categories: function (ctx) {
      var p = ui.page({ title: 'Categories', actions: [{ icon: 'plus', label: 'New category', onclick: function () { KOS.cats.ask(function (id) { draw(); categoryPage(ctx, id); }); } }] });
      p.onShow = function () { draw(); };
      function draw() {
        var b = ui.clear(p.body), l = h('div', { cls: 'list boxed' }), all = KOS.cats.list();
        U.each(all, function (c, i) {
          var names = KOS.cats.apps(c.id).map(function (a) { return a.name; });
          function mover(d, icon, label) {
            var off = i + d < 0 || i + d >= all.length;
            return h('button', { cls: 'btn-ic' + (off ? ' off' : ''), html: KOS.icon(icon), 'aria-label': label, onclick: function (e) {
              e.stopPropagation();
              if (KOS.cats.move(c.id, d)) draw();
            } });
          }
          l.appendChild(ui.row({ title: c.name, wrap: true, sub: names.length ? names.length + (names.length === 1 ? ' app: ' : ' apps: ') + names.join(', ') : 'No apps: not offered on Home',
            end: h('span', null, [mover(-1, 'up', 'Move up'), mover(1, 'down', 'Move down')]), onclick: function () { categoryPage(ctx, c.id); } }));
        });
        b.appendChild(l);
        if ((S.get('homeCats', []) || []).length) {
          b.appendChild(h('div', { style: 'margin-top:1.1rem' }, [h('button', { cls: 'btn', text: 'Back to the built-in ones', onclick: function () {
            ui.confirm('Back to the built-in categories?', 'Your own categories go, and every app returns to the one it came with. No app is removed.', 'Reset', function () { KOS.cats.reset(); draw(); }, true);
          } })]));
        }
        p.refreshPager();
      }
      draw();
      ctx.show(p);
    },

    // The styles and the preview side by side: a style is chosen while looking
    // at it. Under them, only what the chosen style draws (kernel/lockscreen*.go).
    lockscreen: function (ctx) {
      var p = ui.page({ title: 'Lock screen' });
      var b = p.body;
      var STYLES = [{ value: 'tab', label: 'Tab' }, { value: 'classic', label: 'Classic' }, { value: 'minimal', label: 'Minimal' }, { value: 'big', label: 'Big' }, { value: 'ink', label: 'Dark' }, { value: 'word', label: 'Word' }, { value: 'picture', label: 'Picture' }];
      function style() { return S.get('lockscreen.style', 'tab'); }
      var img = h('img', { cls: 'lk-img', alt: 'What it looks like now' });
      function preview() { img.src = KOS.url('/api/lockscreen/preview.png?w=500&t=' + Date.now()); }
      var refreshPreview = U.debounce(preview, 700);
      preview();
      heading(b, 'Style');
      var styles = h('td', { cls: 'lk-styles' }), show = h('td', { cls: 'lk-show' }, [img,
        h('button', { cls: 'btn block lk-now', html: KOS.icon('lock') + 'Lock now', onclick: function () { KOS.shell.lock(); } })]);
      b.appendChild(h('table', { cls: 'lk-top' }, h('tbody', null, h('tr', null, [styles, show]))));
      function paintStyles() {
        var seg = ui.seg(STYLES, style(), function (v) { S.set('lockscreen.style', v, preview); paint(); }, true);
        ui.clear(styles).appendChild(seg);
        level();
      }
      // as tall as the preview and its button beside them, when that is taller
      function level() {
        var w = img.offsetWidth, l = styles.querySelectorAll('.seg > button');
        if (!w || !l.length) return;
        img.style.height = Math.round(w * 1448 / 1072) + 'px';
        U.each(l, function (x) { x.style.height = ''; x.style.lineHeight = ''; });
        var more = Math.floor((show.lastChild.offsetTop + show.lastChild.offsetHeight - img.offsetTop - styles.firstChild.offsetHeight) / l.length);
        if (more > 0) U.each(l, function (x) { var cs = window.getComputedStyle(x), line = parseFloat(cs.lineHeight) || 1.3 * parseFloat(cs.fontSize); x.style.lineHeight = Math.round(line + more) + 'px'; });
      }

      var ml = h('div', { cls: 'list boxed', style: 'margin-top:1.1rem' });
      switchRow(ml, 'KindleOS lock screen', 'Off: the Kindle’s own screensaver', 'lockscreen.enabled', true, function () { paint(); refreshPreview(); });
      var rest = b.appendChild(h('div'));

      function paint() {
        ui.clear(rest).appendChild(ml);
        var pic = style() === 'picture';
        if (S.get('lockscreen.enabled', true)) {
          if (pic) picture();
          else {
            var l = shows();
            if (full()) { bottomCard(); l = rest.appendChild(box(null, '0.8rem')); }
            brief(l);
          }
          if (!pic || S.get('lockscreen.pictureClock', false)) clock();
          if (!pic) { label(); found(); }
        }
        p.refreshPager();
      }
      function box(l, gap) { return h('div', { cls: 'list boxed', style: gap ? 'margin-top:' + gap : null }); }
      function say(text) { return h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: text }); }

      // "Picture": only a background, edge to edge (kernel/backgrounds.go)
      function picture() {
        heading(rest, 'Picture');
        var l = box();
        l.appendChild(ui.row({ title: 'Backgrounds', sub: 'Choose the picture, or have one made', chevron: true, onclick: function () { KOS.backgrounds.page(ctx); } }));
        switchRow(l, 'Show the clock', 'The time and date on a white card', 'lockscreen.pictureClock', false, function () { paint(); refreshPreview(); });
        l.appendChild(ui.row({ title: 'Black and white only', sub: 'Dots instead of the 16 grays', endCls: 'narrow',
          end: ui.switchEl(S.get('lockscreen.pictureMode', 'gray') === 'bw', function (v) { S.set('lockscreen.pictureMode', v ? 'bw' : 'gray'); refreshPreview(); }) }));
        rest.appendChild(l);
        rest.appendChild(say(S.get('lockscreen.picture', '') ? 'The picture is shown alone, without events, tasks or a label.' : 'No picture is chosen yet: the lock screen keeps the Tab style until one is.'));
      }

      // Minimal, Word and Picture have no events, tasks or card
      function full() { return !/minimal|word|picture/.test(style()); }
      function shows() {
        heading(rest, 'What it shows');
        var l = box();
        function sw(title, sub, key) { switchRow(l, title, sub, 'lockscreen.' + key, true, refreshPreview); }
        sw('Weather', 'Now, and the day’s highest and lowest', 'showWeather');
        if (full()) {
          sw('Events', style() === 'tab' ? 'Today, the week strip and what’s coming up' : 'Today’s, and what’s coming up', 'showEvents');
          sw('Tasks', 'Open tasks, overdue ones in bold', 'showTasks');
        }
        sw('Battery', 'How full it is', 'showBattery');
        return rest.appendChild(l);
      }

      function bottomCard() {
        heading(rest, 'Bottom card');
        // Days: the date and what it is, kept as one text ("2027-06-01 Summer holidays")
        var cd = /^(\d{4}-\d{2}-\d{2})\s*(.*)$/.exec(S.get('lockscreen.widgetText') || '') || ['', '', ''];
        var wt = ui.input('', 'Anything you like');
        wt.style.marginTop = '0.6rem';
        var cdDate = ui.pickField({ kind: 'date', label: 'The day', value: cd[1] }, keepText);
        cdDate.style.marginTop = '0.6rem';
        function keepText() {
          var text = String(wt.value).replace(/^\s+|\s+$/g, '');
          if (S.get('lockscreen.widget', 'quote') === 'countdown') text = cdDate.get() ? cdDate.get() + (text ? ' ' + text : '') : text;
          S.set('lockscreen.widgetText', text);
          refreshPreview();
        }
        var hint = say('');
        // Quote can show the highlight of the day (Highlights app) instead
        var ql = box(null, '0.6rem');
        switchRow(ql, 'From my highlights', 'The highlight of the day from your books', 'lockscreen.quoteHighlights', false, function () { refreshPreview(); });
        // the text field only matters for "My text" and "Countdown"
        function syncField(v) {
          ql.style.display = v === 'quote' ? '' : 'none';
          var show = v === 'text' || v === 'countdown';
          wt.style.display = show ? '' : 'none';
          cdDate.style.display = v === 'countdown' ? '' : 'none';
          wt.setAttribute('placeholder', v === 'countdown' ? 'Summer holidays' : 'Anything you like');
          var t = S.get('lockscreen.widgetText') || '', m = /^\d{4}-\d{2}-\d{2}\s*(.*)$/.exec(t);
          wt.value = v === 'countdown' ? (m ? m[1] : '') : t;
          // (ui.line: the last two words stay together. "…and how far you / are." at 140 % in High contrast, 28 Dec 2026)
          ui.line(hint, { countdown: 'Counts the days to that day, with what it is.', reading: 'The book you’re in: its cover and how far you are.', habits: 'Today’s habits.', word: 'A word of the day, with what it means.', pet: 'Your Companion: a word in the morning, a look back in the evening, asleep at night. Without the live clock the Kindle wakes for it at most three times a day.' }[v] || '');
          hint.style.display = hint.textContent ? '' : 'none';
        }
        rest.appendChild(ui.seg([{ value: 'quote', label: 'Quote' }, { value: 'text', label: 'Text' }, { value: 'countdown', label: 'Days' }, { value: 'reading', label: 'Book' }, { value: 'habits', label: 'Habits' }, { value: 'word', label: 'Word' }, { value: 'pet', label: 'Pet' }, { value: 'none', label: 'None' }],
          S.get('lockscreen.widget', 'quote'), function (v) { S.set('lockscreen.widget', v); syncField(v); refreshPreview(); p.refreshPager(); }, false, 4)); // (eight of them: four to a line)
        wt.addEventListener('blur', keepText, false);
        rest.appendChild(ql);
        rest.appendChild(cdDate);
        rest.appendChild(wt);
        rest.appendChild(hint);
        syncField(S.get('lockscreen.widget', 'quote'));
      }

      // the morning brief takes the bottom card's place until noon
      // (kernel/lockscreen_brief.go)
      function brief(l) {
        var at = h('div');
        switchRow(l, 'Morning brief', full() ? 'Until noon, instead of the card: weather, events, tasks' : 'Until noon: the weather, first event, tasks due', 'lockscreen.brief', false, function () { paintBrief(); refreshPreview(); });
        rest.appendChild(at);
        brief.paint = paintBrief;
        function paintBrief() {
          ui.clear(at);
          if (S.get('lockscreen.brief', false)) {
            at.appendChild(h('div', { cls: 'cols tight', style: 'margin-top:0.8rem' }, [
              h('div', null, timeInput('Starts at', 'lockscreen.briefFrom', '07:00', refreshPreview)), h('div')]));
            at.appendChild(say('On a day with an alarm before noon, it starts with that alarm. An alert still comes first.'));
            // in sentences, by the computer's own model (kernel/aibrief.go)
            var bl = at.appendChild(box(null, '0.8rem'));
            bl.appendChild(ui.row({ title: 'In sentences', sub: 'Local AI writes the line the evening before', end: ui.switchEl(S.get('lockscreen.briefAI', false), function (v) {
              // (back from the page that connects the computer this page has drawn itself anew: brief.paint is its own)
              function put() { S.set('lockscreen.briefAI', v); brief.paint(); refreshPreview(); }
              if (v) briefNeeds(put, function () { brief.paint(); }); else put();
            }), endCls: 'narrow' }));
            if (S.get('lockscreen.briefAI', false)) briefLine(bl, at, refreshPreview);
          }
          p.refreshPager();
        }
        paintBrief();
      }

      function clock() {
        heading(rest, 'Clock');
        var l = box(), more = h('div');
        switchRow(l, 'Live clock', 'The Kindle wakes for a moment to update the time', 'lockscreen.liveClock', true, function () { paintMore(); refreshPreview(); });
        rest.appendChild(l);
        rest.appendChild(more);
        function paintMore() {
          ui.clear(more);
          if (S.get('lockscreen.liveClock', true)) {
            more.appendChild(h('div', { cls: 'caps section-title', style: 'margin-top:1.4rem', text: 'Update clock every' }));
            more.appendChild(ui.seg([{ value: 1, label: '1 min' }, { value: 5, label: '5 min' }, { value: 15, label: '15 min' }, { value: 30, label: '30 min' }],
              S.get('lockscreen.wakeMinutes', 1), function (v) { S.set('lockscreen.wakeMinutes', v); }));
            var sl = box(null, '0.8rem');
            switchRow(sl, 'Smart updates', 'Every minute when charging, 15 min on low battery', 'lockscreen.smartWake', true);
            more.appendChild(sl);
          }
          p.refreshPager();
        }
        paintMore();
      }

      function label() {
        heading(rest, 'Name label');
        var prop = ui.input(S.get('lockscreen.propertyText'), 'e.g. Sam’s Kindle');
        prop.addEventListener('blur', function () { S.set('lockscreen.propertyText', prop.value); refreshPreview(); }, false);
        rest.appendChild(prop);
        rest.appendChild(say(style() === 'tab' || style() === 'word' ? 'Shown in the tab at the top.' : 'Shown at the foot.'));
      }

      function found() {
        heading(rest, 'If found');
        var fl = box();
        var qrText = ui.input(S.get('lockscreen.qrText'), 'Name, phone or e-mail');
        qrText.style.marginTop = '0.6rem';
        var qrHint = say('Up to 80 letters (40 in Greek), with a code any phone camera can read.' + (full() ? ' It takes the bottom card’s place.' : ''));
        function syncQr(on) { qrText.style.display = qrHint.style.display = on ? '' : 'none'; p.refreshPager(); }
        switchRow(fl, 'Return QR code', '“If found, please return to…”', 'lockscreen.qr', false, function (v) { syncQr(v); refreshPreview(); });
        rest.appendChild(fl);
        // the code holds 80 bytes of text (Greek and accented letters take two)
        function bytes(t) { return unescape(encodeURIComponent(t)).length; }
        qrText.addEventListener('blur', function () {
          var t = qrText.value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
          if (bytes(t) > 80) {
            // drop whole characters: an emoji is two UTF-16 units
            while (bytes(t) > 80) t = t.slice(0, /[\udc00-\udfff]$/.test(t) ? -2 : -1);
            t = t.replace(/[\s·,;:\-]+$/, '');   // no dangling separator
            qrText.value = t;
            ui.toast('Shortened to fit the code');
          }
          S.set('lockscreen.qrText', t);
          refreshPreview();
        }, false);
        rest.appendChild(qrText);
        rest.appendChild(qrHint);
        syncQr(S.get('lockscreen.qr', false));
      }

      paint();
      // back from Backgrounds: the picture, and maybe the style, changed there
      p.onShow = function () { paintStyles(); paint(); preview(); };
      ctx.show(p);
      paintStyles();
    },

    // Night light: warmer and dimmer at night, wind-down before bed
    // (kernel/nightlight.go does it; this only sets it).
    night: function (ctx) {
      var p = ui.page({ title: 'Night light' });
      var b = p.body;
      var now = h('p', { cls: 'small muted', style: 'margin-top:0.2rem', text: ' ' });
      var amber = KOS.can('warm'), steps = KOS.can('light');
      b.appendChild(h('p', { cls: 'muted', text: steps ? 'At night the light turns ' + (amber ? 'warmer and ' : '') + 'dimmer, slowly. In the morning it is back as it was.'
        : 'This Kindle has no light of its own. At night the theme can turn dark, and bedtime can be announced.' }));
      b.appendChild(now);
      heading(b, 'Schedule');
      var modeBox = h('div');
      b.appendChild(ui.seg([{ value: 'off', label: 'Off' }, { value: 'sun', label: 'Sunset to sunrise' }, { value: 'custom', label: 'Custom' }], S.get('nightLight.mode', 'off'), function (v) {
        S.set('nightLight.mode', v, refresh);
        paintMode();
      }));
      b.appendChild(modeBox);
      function timeField(label, path, def) { return timeInput(label, path, def, refresh); }
      function paintMode() {
        ui.clear(modeBox);
        var m = S.get('nightLight.mode', 'off');
        if (m === 'custom') {
          modeBox.appendChild(h('div', { cls: 'cols tight', style: 'margin-top:0.8rem' }, [
            h('div', null, timeField('From', 'nightLight.from', '21:00')), h('div', null, timeField('To', 'nightLight.to', '07:00'))]));
        } else if (m === 'sun' && !(S.get('location.lat') || S.get('location.lon'))) {
          modeBox.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Set your location in Weather & location first: the times follow its sunset and sunrise.' }));
        }
        p.refreshPager();
      }
      paintMode();

      heading(b, 'At night');
      if (amber) b.appendChild(ui.level('Warmth', S.get('nightLight.warmth', 18), { max: amber, icon: 'thermo', head: 'small muted' }, function (v) { S.set('nightLight.warmth', v); }));
      if (steps) b.appendChild(ui.level('Light, at most (never brighter than it is)', S.get('nightLight.level', 6), { max: steps, head: 'small muted' }, function (v) { S.set('nightLight.level', v); }));
      var l = h('div', { cls: 'list boxed', style: steps ? 'margin-top:1.1rem' : '' });
      switchRow(l, 'Ink theme at night', 'White on black; back to your theme in the morning', 'nightLight.ink', false);
      b.appendChild(l);

      heading(b, 'Wind-down');
      var wl = h('div', { cls: 'list boxed' });
      switchRow(wl, 'Wind-down', '30 min before bedtime: a reminder' + (steps ? ' and a low' + (amber ? ', warm' : '') + ' light' : ''), 'nightLight.windDown', false, function () { paintWind(); refresh(); });
      b.appendChild(wl);
      var windBox = h('div');
      b.appendChild(windBox);
      function paintWind() {
        ui.clear(windBox);
        if (!S.get('nightLight.windDown', false)) return p.refreshPager();
        windBox.appendChild(h('div', { style: 'margin-top:0.8rem' }, timeField('Bedtime', 'nightLight.bedtime', '23:00')));
        if (steps) windBox.appendChild(ui.level('Light, at most', S.get('nightLight.windLevel', 2), { max: steps, head: 'small muted' }, function (v) { S.set('nightLight.windLevel', v); }));
        p.refreshPager();
      }
      paintWind();

      // what the kernel says now: the phase and tonight's times
      function refresh() {
        KOS.get('/api/nightlight', function (err, st) {
          if (err || !st) return;
          var m = S.get('nightLight.mode', 'off');
          ui.line(now, st.phase === 'wind' ? 'Now: winding down.' : st.phase === 'night' ? 'Now: night, until ' + st.to + '.'
            : st.from ? 'Tonight from ' + st.from + ' to ' + st.to + '.' : m === 'off' ? 'The schedule is off.' : '');
          p.refreshPager();
        });
      }
      refresh();
      ctx.show(p);
    },

    display: function (ctx) {
      var p = ui.page({ title: 'Display & refresh' });
      var b = p.body;
      b.appendChild(h('p', { cls: 'muted', text: 'E-Ink keeps faint “ghosts” of old screens. KindleOS uses fast partial refreshes and cleans the whole screen every few screen changes, without the black flash.' }));
      heading(b, 'Scrolling');
      b.appendChild(ui.seg([{ value: 'finger', label: 'Follow finger' }, { value: 'pages', label: 'Page by page' }], S.get('scrollMode', 'finger'), function (v) {
        S.set('scrollMode', v);
        ui.toast(v === 'pages' ? 'Swipe or use ▲▼ to turn the page' : 'Drag to scroll');
        KOS.shell.launch('settings', { section: 'display' });
      }));
      b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'Lists, texts, Wikipedia, the Browser and books all scroll this way. Page by page redraws the least.' }));
      heading(b, 'Clean the screen after');
      b.appendChild(ui.stepper(S.get('fullRefreshEvery', 12), { min: 0, max: 40, step: 2, format: function (v) { return v === 0 ? 'Never' : v + ' changes'; } },
        function (v) { S.set('fullRefreshEvery', v); }));
      heading(b, 'Cleaning');
      b.appendChild(ui.seg([{ value: 'quiet', label: 'No flash' }, { value: 'flash', label: 'Flash' }], S.get('cleanMode', 'quiet'), function (v) { S.set('cleanMode', v); }));
      b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'A flash cleans a little more, but you see it. “Refresh the screen now” always flashes.' }));
      b.appendChild(h('button', { cls: 'btn block', html: KOS.icon('refresh') + 'Refresh the screen now', onclick: function () { KOS.screen.flash(); } }));
      KOS.shell.lightLevels(b);

      // a desk clock on the charger (standby.js, kernel/standby.go)
      heading(b, 'Standby while charging');
      var sl = h('div', { cls: 'list boxed' });
      var afterBox = h('div');
      function paintAfter() {
        ui.clear(afterBox);
        if (!S.get('standby.on', false)) return;
        afterBox.appendChild(h('div', { cls: 'small muted', style: 'margin:0.8rem 0 0.4rem', text: 'Shown after' }));
        afterBox.appendChild(ui.stepper(S.get('standby.after', 2), { min: 1, max: 30, format: function (v) { return v + (v === 1 ? ' minute' : ' minutes') + ' untouched'; } },
          function (v) { S.set('standby.after', v); }));
        afterBox.appendChild(h('div', { cls: 'small muted', style: 'margin:0.8rem 0 0.4rem', text: 'Show' }));
        var wallHint = h('div', { cls: 'small muted', style: 'margin-top:0.4rem' });
        function syncShow(v) {
          ui.line(wallHint, v === 'wall' ? 'The Wall app’s tiles, weather, events and tasks. Taps work its tiles; its menu leaves it.' : v === 'pet' ? 'The time, and your companion living its day under it. Without one, or with it on Quiet, it is the desk clock.' : 'A big clock, the next event, the weather and the charge. A tap leaves it.');
        }
        afterBox.appendChild(ui.seg([{ value: 'clock', label: 'Desk clock' }, { value: 'wall', label: 'The Wall' }, { value: 'pet', label: 'Companion' }], S.get('standby.show', 'clock'),
          function (v) { S.set('standby.show', v); syncShow(v); }));
        afterBox.appendChild(wallHint);
        syncShow(S.get('standby.show', 'clock'));
        p.refreshPager();
      }
      switchRow(sl, 'Standby', 'Awake on the charger, with a desk clock or the Wall', 'standby.on', false, paintAfter);
      b.appendChild(sl);
      b.appendChild(afterBox);
      paintAfter();
      ctx.show(p);
    },

    time: function (ctx) {
      var p = ui.page({ title: 'Date & time' });
      var b = p.body;
      var l = h('div', { cls: 'list boxed' });
      // the switch shows the time in the format it picks
      var clockRow = ui.row({ title: '24-hour clock', sub: KOS.time.clock(), endCls: 'narrow', end: ui.switchEl(S.get('clock24h', true), function (v) {
        S.set('clock24h', v);
        ui.put(clockRow.querySelector('.r-sub'), KOS.time.clock());
      }) });
      l.appendChild(clockRow);
      b.appendChild(l);
      heading(b, 'Week starts on');
      b.appendChild(ui.seg([{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }], S.get('weekStart', 1), function (v) { S.set('weekStart', v); }));
      heading(b, 'Time zone');
      var zl = h('div', { cls: 'list boxed' });
      function zoneRow() {
        var z = S.get('timezone', 'system'), known = z !== 'system' && KOS.zones.byId(z);
        ui.clear(zl).appendChild(ui.row({ icon: 'globe', title: z === 'system' ? 'The Kindle’s own' : known ? known[1] : z.replace(/^.*\//, '').replace(/_/g, ' '),
          sub: z === 'system' ? 'Tap to choose another' : z.replace(/_/g, ' '), chevron: true, onclick: pickZone }));
      }
      function setZone(id) {
        S.set('timezone', id, function () { zoneRow(); syncClock(function (t) { ui.toast('Time zone: ' + (t ? t.zone : id)); }); });
      }
      function pickZone() {
        KOS.zones.page(ctx, { title: 'Time zone', on: S.get('timezone', 'system'), onpick: function (z) { setZone(z[0]); },
          first: [ui.row({ title: 'The Kindle’s own', sub: 'As set in the Kindle’s settings', onclick: function () { ctx.back(); setZone('system'); } })] });
      }
      zoneRow();
      b.appendChild(zl);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Choosing your city in Weather & location sets it too, wherever you are.' }));
      ctx.show(p);
    },

    weather: function (ctx) {
      var p = ui.page({ title: 'Weather & location' });
      var b = p.body;
      var cur = h('div', { cls: 'card' }, [h('div', { cls: 'caps', text: 'Current location' }), h('div', { cls: 'big bold', text: S.get('location.name') || 'Not set' })]);
      b.appendChild(cur);
      b.appendChild(h('div', { style: 'margin-top:0.6rem' }, ui.citySearch(function (pl) {
        KOS.setCity(pl);
        ui.toast(pl.name + ' saved');
        ctx.back();
      }, { changed: p.refreshPager })));
      heading(b, 'Units');
      b.appendChild(ui.seg([{ value: 'metric', label: '°C, km/h' }, { value: 'imperial', label: '°F, mph' }], S.get('units', 'metric'), function (v) { S.set('units', v); }));
      b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'Weather by Open-Meteo. No account or key needed.' }));
      ctx.show(p);
    },

    network: function (ctx) {
      var p = ui.page({ title: 'Wi-Fi' });
      var s = KOS.shell.status || {};
      var l = h('div', { cls: 'list boxed' });
      function wifiLine(st) { return st.online && st.wifiOn !== false ? 'Connected to ' + (st.ssid || 'a network') : 'Not connected'; }
      var wifiSw = ui.switchEl(s.wifiOn !== false, function (v) { KOS.post('/api/system/wifi', { on: v }); });
      var wifiRow = ui.row({ icon: 'wifi', title: 'Wi-Fi', sub: wifiLine(s), end: wifiSw, endCls: 'narrow' });
      l.appendChild(wifiRow);
      // The row follows the Kindle: the saver, the quick settings and Receive
      // turn Wi-Fi off and on too, and joining a network takes its seconds.
      // Drawn once, the switch stayed on over a Wi-Fi that was off (the first
      // tap did nothing) and the line said "Not connected" for good.
      var wifiWas = s.ssid || '';
      function wifiFollow(st) {
        if (!st) return;
        wifiSw.setOn(st.wifiOn !== false);
        var sub = wifiRow.querySelector('.r-sub');
        if (sub) ui.line(sub, wifiLine(st));
        if ((st.ssid || '') !== wifiWas) { wifiWas = st.ssid || ''; paintShare(); } // another network: another code
      }
      KOS.events.on('system', wifiFollow);
      p.onClose = function () { KOS.events.off('system', wifiFollow); };
      // locked, the Kindle sleeps and its Wi-Fi with it: kosd joins the network
      // for a moment every half hour (kernel/lockonline.go)
      l.appendChild(ui.row({ icon: 'lock', title: 'Stay online while locked', wrap: true,
        sub: 'New weather, news and calendars every half hour. Uses about 1 to 3% more battery a day.',
        end: ui.switchEl(S.get('lockscreen.online', false), function (v) { S.set('lockscreen.online', v); }), endCls: 'narrow' }));
      p.body.appendChild(l);
      p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'To join a new network, use the Kindle’s own Wi-Fi settings (Leave KindleOS › Settings › Wi-Fi). KindleOS will use it automatically.' }));
      // Share this Wi-Fi: a QR code a phone scans to join (kernel/wifishare.go)
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Share' }));
      var sl = h('div', { cls: 'list boxed' });
      var shareRow = ui.row({ icon: 'qr', title: 'Share this Wi-Fi', sub: 'Checking…', chevron: true, onclick: function () { shareWifi(ctx, paintShare); } });
      sl.appendChild(shareRow);
      p.body.appendChild(sl);
      function paintShare() {
        KOS.get('/api/wifi/share', function (err, w) {
          var sub = shareRow.querySelector('.r-sub');
          if (sub) ui.line(sub, err ? err.message : w.saved ? 'A QR code for “' + w.ssid + '”' : 'A QR code a phone scans to join');
        });
      }
      paintShare();
      ctx.show(p);
    },

    // Who can answer (kernel/aidoor.go): the computer's own model, Claude
    // through the computer, Gemini with a key; "Only my computer" shuts the
    // two clouds out everywhere; who is asked first for marked words; the
    // morning brief in sentences; a test question with the time it took, and
    // how much the computer was asked this week.
    ai: function (ctx) {
      var p = ui.page({ title: 'AI assistants' });
      var OFF = 'Off: only your computer is asked', ORDER = { computer: 0, gemini: 1, claude: 2 };
      var ai = null, claude = null, gemini = null, stop = null, gone = false;
      function only() { return !!S.get('ai.only', false); }
      function who(icon, title, app) { return l.appendChild(ui.row({ icon: icon, title: title, sub: 'Checking…', chevron: true, onclick: function () { KOS.shell.launch(app); } })); }
      function sub(r, t) { var s = r.querySelector('.r-sub'); if (s) ui.line(s, t); }
      var l = p.body.appendChild(h('div', { cls: 'list boxed' }));
      var pr = who('localai', 'Local AI', 'computer'), cr = who('sparkle', 'Claude', 'claude'), gr = who('star4', 'Gemini', 'gemini');
      // its own small AI (kernel/tinyai.go): a page of Settings, not an app
      var kr = l.appendChild(ui.row({ icon: 'kindleai', title: 'This Kindle', sub: 'Checking…', wrap: true, chevron: true, onclick: function () { section(ctx, 'aikindle'); } }));
      function lookKindle() {
        KOS.get('/api/tiny', function (e, d) {
          if (gone || e || !d) return;
          // (a sentence, its last two words together: as "… a request · offline" the one word stood alone
          // on the second line in Mono at 140 %, 28 Dec 2026)
          sub(kr, 'Understands a request' + (d.words.length ? ', finds by meaning' : '') + (d.talk.length ? ', writes short answers' : '') + (d.words.length || d.talk.length ? ', all offline' : ', offline'));
        });
      }
      function paintWho() {
        if (ai) sub(pr, KOS.computer.aiLine(ai.computer || {}));
        if (claude) sub(cr, only() ? OFF : claude.paired ? 'On your computer, with your own Claude Code' : 'Not connected yet');
        if (claude) sub(yr, claude.paired ? (KOS.computer.summary() || 'Connected') : 'Not connected yet: Local AI and Claude run there');
        if (gemini) sub(gr, only() ? OFF : gemini.set ? 'API key set (' + gemini.hint + ')' : 'No API key yet');
        paintWeek();
      }
      function look(fresh) {
        KOS.get('/api/ai' + (fresh ? '?fresh=1' : ''), function (e, d) { if (d) { ai = d; paintWho(); paintTest(); } });
      }
      function lookPc() { KOS.computer.known(function (st) { if (!gone) { claude = st || {}; paintWho(); } }); }
      KOS.get('/api/secrets/gemini', function (e, s) { gemini = s || {}; paintWho(); });

      var ol = p.body.appendChild(h('div', { cls: 'list boxed', style: 'margin-top:0.8rem' }));
      var yr = ol.appendChild(ui.row({ icon: 'laptop', title: 'Your computer', sub: 'Checking…', wrap: true, chevron: true, onclick: function () { section(ctx, 'computer'); } }));
      ol.appendChild(ui.row({ icon: 'lock', title: 'Only my computer', sub: 'Nothing is ever sent to Gemini or Claude', end: ui.switchEl(only(), function (v) {
        S.set('ai.only', v, function () { KOS.ask.look(paintAsk); }); // (once the kernel knows it: it is the kernel that says who can be asked)
        paintWho();
      }), endCls: 'narrow' }));

      // Translate and Ask, for marked words (ask.js)
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Translate and Ask' }));
      var ask = p.body.appendChild(h('div', { cls: 'list boxed' })), first = p.body.appendChild(h('div'));
      function paintAsk() {
        ui.clear(ask);
        ask.appendChild(ui.row({ icon: 'translate', title: 'Translate into', sub: KOS.ask.lang() ? KOS.ask.langName(KOS.ask.lang()) : 'Asked the first time', chevron: true, onclick: function () { KOS.ask.pickLang(paintAsk); } }));
        var w = KOS.ask.ways();
        ui.clear(first);
        if (w.length > 1) {
          first.appendChild(h('div', { cls: 'caps section-title', style: 'margin-top:1.4rem', text: 'Who is asked first' }));
          first.appendChild(ui.seg(w.slice().sort(function (a, b) { return ORDER[a.id] - ORDER[b.id]; }).map(function (x) { return { value: x.id, label: x.name }; }), w[0].id, function (v) { S.set('ask.way', v); }));
        }
        p.refreshPager();
      }
      paintAsk();
      KOS.ask.look(paintAsk);

      // the computer's own model: a question to try it with, and this week's count
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Local AI' }));
      var tl = p.body.appendChild(h('div', { cls: 'list boxed' })), said = 'How long your computer takes to answer';
      var tr = tl.appendChild(ui.row({ icon: 'ask', title: 'Ask it a test question', sub: said, wrap: true, onclick: test }));
      var wr = tl.appendChild(ui.row({ icon: 'graph', title: 'Asked this week', sub: 'Checking…' }));
      function secs(ms) { var s = ms / 1000; return (s < 10 ? Math.round(s * 10) / 10 : Math.round(s)) + ' s'; }
      function paintTest() {
        var t = tr.querySelector('.r-title');
        if (t) ui.line(t, stop ? 'Stop' : 'Ask it a test question');
        sub(tr, said);
        p.refreshPager();
      }
      function test() {
        if (stop) { stop(); stop = null; said = 'Stopped'; return paintTest(); }
        var t0 = Date.now(), t1 = 0;
        said = 'Asking…';
        stop = KOS.ask.door({ kind: 'sentence', 'for': 'test', brain: 'computer', text: 'Say hello to the person who is reading on an E-Ink reader, in one short sentence.', max: 40 }, function () {
          if (!t1) t1 = Date.now() - t0;
        }, function (err, text) {
          if (gone) return;
          stop = null;
          var all = Date.now() - t0;
          said = err ? err : '“' + text.replace(/'/g, '’') + '” · ' + (t1 && all - t1 > 400 ? 'first words after ' + secs(t1) + ', all in ' + secs(all) : 'in ' + secs(all));
          paintTest();
          look();
        }, function (stage, ahead) {
          if (gone || !stop) return;
          said = stage === 'waiting' ? (ahead > 1 ? ahead + ' questions are before this one…' : 'One question is before this one…') : stage === 'loading' ? 'The model is starting on your computer…' : 'Asking…';
          paintTest();
        });
        paintTest();
      }
      function paintWeek() {
        if (!ai) return;
        var a = ai.week && ai.week.asked && ai.week.asked.computer || [0, 0], w = ai.waiting || 0;
        // (what can wait is kept on the Kindle until the computer is there: kernel/ailater.go)
        sub(wr, (!a[0] ? 'Nothing yet' : a[0] + (a[0] === 1 ? ' question, ' : ' questions, ') + a[1] + (a[1] === 1 ? ' word' : ' words') + ' written') +
          (w ? ' · ' + w + (w === 1 ? ' waits' : ' wait') + ' for your computer' : ''));
      }

      // the morning brief in sentences (kernel/aibrief.go)
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'The morning brief' }));
      var bl = p.body.appendChild(h('div', { cls: 'list boxed' })), bmore = p.body.appendChild(h('div'));
      function paintBrief() {
        ui.clear(bl);
        ui.clear(bmore);
        var on = !!S.get('lockscreen.brief', false) && !!S.get('lockscreen.briefAI', false);
        bl.appendChild(ui.row({ title: 'In sentences', sub: 'On the lock screen until noon, written by your computer', end: ui.switchEl(on, function (v) {
          function put() { S.set({ lockscreen: v ? { brief: true, briefAI: true } : { briefAI: false } }); paintBrief(); }
          if (v) briefNeeds(put, paintBrief); else put();
        }), endCls: 'narrow' }));
        if (on) briefLine(bl, bmore);
        p.refreshPager();
      }
      paintBrief();

      p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'Local AI runs on your computer’s own processor, through kosbridge: no account, no key. ' + KOS.localAI.says('far') + ' Claude runs there too, with your own Claude Code sign-in: the Kindle keeps only a pairing token. The Gemini key stays on your Kindle (config/secrets.json) and is only sent to Google.' }));
      p.onShow = function () { look(true); lookKindle(); lookPc(); KOS.ask.look(paintAsk); };
      p.onClose = function () { gone = true; if (stop) stop(); stop = null; };
      look();
      lookKindle();
      lookPc();
      ctx.show(p);
    },

    // This Kindle's own small AI (kernel/tinyai.go, tinyfind.go, tinystore.go):
    // what it does, a sentence to try it with, the models that lie on the
    // Kindle with their size and Remove, the memory they need and what is free,
    // and the list to download one from. Nothing here is fetched before a tap.
    aikindle: function (ctx) {
      var p = ui.page({ title: 'This Kindle', subtitle: 'Its own small AI' });
      var st = null, gone = false, stop = null, lines = {}, tried = null, said = '';
      // (a small file in KB: "0 MB" says nothing)
      function mb(x) { return x < 0.95 ? Math.max(1, Math.round(x * 1024)) + ' KB' : (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + ' MB'; }
      function bytes(n) { return mb(n / 1048576); }
      function kind(file) { return /\.ktm/.test(file) ? 'Writes short answers' : 'Finds by meaning'; }
      function nice(file) { return file.replace(/\.(ktm|kte)(\.part)?$/, ''); }
      function load(then) {
        KOS.get('/api/tiny', function (e, d) {
          if (gone) return;
          if (d) st = d;
          draw();
          if (then) then();
        });
      }
      function changed() { KOS.shell.meaningChanged(); load(); }
      var does = p.body.appendChild(h('div', { cls: 'list boxed' }));
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Try it' }));
      var q = ui.input('', 'Write a request');
      q.setAttribute('aria-label', 'Write a request');
      q.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); understand(); } }, false);
      p.body.appendChild(h('div', { cls: 'adder' }, [h('div', null, q), h('div', { cls: 'a-plus' }, h('button', { cls: 'btn-ic on', html: KOS.icon('send'), 'aria-label': 'Try it', onclick: understand }))]));
      var tl = p.body.appendChild(h('div', { cls: 'list boxed', style: 'margin-top:0.8rem' }));
      p.body.appendChild(h('div', { cls: 'caps section-title', text: 'Models on this Kindle' }));
      var jobsEl = p.body.appendChild(h('div')), ml = p.body.appendChild(h('div')), foot = p.body.appendChild(h('div'));

      // what Find would offer for a sentence: shown, never done
      function understand() {
        var text = q.value.replace(/^\s+|\s+$/g, '');
        if (!text) return;
        KOS.post('/api/tiny/understand', { text: text }, function (e, u) {
          if (gone) return;
          tried = e ? { err: e.message } : { u: u, text: text };
          drawTry();
        });
      }
      function sure(u) { return Math.min(99, Math.round(u.sure * 100)) + '% sure'; } // (never "100%": no model knows that)
      function drawTry() {
        ui.clear(tl);
        var c = tried && tried.u && KOS.understand.command(tried.u, tried.text), u = tried && tried.u;
        if (!tried) tl.appendChild(ui.row({ icon: 'search', title: 'What it makes of a sentence', sub: 'Such as “remind me to call the dentist tomorrow at 9”. Nothing is done here: Find offers it, and the tap is the yes.', wrap: true }));
        else if (tried.err) tl.appendChild(ui.row({ icon: 'info', title: 'It couldn’t read that', sub: ui.said(tried.err), wrap: true }));
        else if (u.ask) tl.appendChild(ui.row({ icon: 'info', title: 'Not sure', sub: 'Only ' + sure(u) + ', and below ' + Math.round((st ? st.understand.sure : 0.6) * 100) + '% it offers nothing. Find then only searches.', wrap: true }));
        else if (c) tl.appendChild(ui.row({ icon: c.icon, title: c.title, titleWrap: true, sub: (c.sub ? c.sub + ' · ' : '') + sure(u), wrap: true }));
        else tl.appendChild(ui.row({ icon: 'search', title: u.intent === 'find' ? 'A search' + (u.what ? ' for “' + u.what + '”' : '') : u.intent === 'chat' ? 'Talk, with nothing to do in it' : 'Understood, and nothing here can do it',
          sub: sure(u) + ' · Find searches, and offers nothing to do', wrap: true }));
        if (st && st.talk.length) tl.appendChild(ui.row({ icon: 'ask', title: stop ? 'Stop' : 'Ask it a test question', sub: said || 'How long this Kindle takes to write a sentence', wrap: true, onclick: test }));
        p.refreshPager();
      }
      function secs(ms) { var s = ms / 1000; return (s < 10 ? Math.round(s * 10) / 10 : Math.round(s)) + ' s'; }
      function test() {
        if (stop) { stop(); stop = null; said = 'Stopped'; return drawTry(); }
        var t0 = Date.now(), t1 = 0;
        said = 'Thinking… a small model on a small processor takes its time';
        stop = KOS.ask.door({ kind: 'sentence', 'for': 'test', brain: 'kindle', text: 'Say hello in one short sentence.', max: 24 }, function () {
          if (!t1) t1 = Date.now() - t0;
        }, function (err, text) {
          if (gone) return;
          stop = null;
          var all = Date.now() - t0;
          said = err ? err : '“' + text.replace(/'/g, '’') + '” · ' + (t1 && all - t1 > 400 ? 'first words after ' + secs(t1) + ', all in ' + secs(all) : 'in ' + secs(all));
          load();
        });
        drawTry();
      }

      function draw() {
        if (!st) return;
        var words = st.words[0], talk = st.talk[0];
        ui.clear(does);
        does.appendChild(ui.row({ icon: 'search', title: 'Understands a request', sub: 'In Find: a sentence becomes something to tap · ' + st.understand.kinds + ' kinds of request · a part of KindleOS, nothing to add', wrap: true }));
        does.appendChild(ui.row({ icon: 'link', title: 'Finds by meaning', sub: words ? 'In Find, under “By meaning” · ' + nice(words.file) + ', ' + mb(words.mb) : 'Needs a model of meanings: “my teeth” then finds the note about the dentist', wrap: true }));
        does.appendChild(ui.row({ icon: 'chat', title: 'Writes short answers', sub: talk ? nice(talk.file) + ', ' + mb(talk.mb) + ' · in Local AI’s chat without the computer, and where you ask for it by name; gone from memory a minute later' : 'Needs a speaking model, and its size and ' + st.spare + ' MB more of memory free while it writes', wrap: true }));
        drawTry();
        // a download as a card (its line and bar move without a redraw)
        ui.clear(jobsEl);
        lines = {};
        U.each(st.jobs || [], function (j) {
          var bad = j.state === 'failed', say = h('div', { cls: 'small' + (bad ? ' bold' : ' muted'), text: jobLine(j) });
          var c = h('div', { cls: 'card', style: 'margin-bottom:0.8rem' }, [h('div', { cls: 'bold', text: j.name }), say]);
          if (!bad) {
            var fill = h('i', { style: 'width:' + part(j) + '%' });
            c.appendChild(h('div', { cls: 'meter', style: 'margin-top:0.8rem' }, [fill]));
            lines[j.id] = { say: say, fill: fill, job: j };
            c.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', text: 'Stop', onclick: function () { getOr(j.id, true, 'Download stopped'); } }));
          } else {
            c.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:0.8rem' }, [
              h('button', { cls: 'btn', text: 'Close', onclick: function () { getOr(j.id, true); } }),
              h('button', { cls: 'btn primary', text: 'Try again', onclick: function () { getOr(j.id, false); } })
            ]));
          }
          jobsEl.appendChild(c);
        });
        ui.clear(ml);
        var files = [];
        U.each(st.talk, function (f) { files.push({ f: f }); });
        U.each(st.words, function (f) { files.push({ f: f }); });
        U.each(st.partial, function (f) { files.push({ f: f, half: true }); });
        if (files.length) {
          var l = ml.appendChild(h('div', { cls: 'list boxed' }));
          U.each(files, function (x, i) {
            // (the first of a kind is the one that is used)
            var used = !x.half && (x.f === st.talk[0] || x.f === st.words[0]);
            l.appendChild(ui.row({ icon: x.half ? 'download' : 'brain', title: nice(x.f.file), titleWrap: true,
              sub: x.half ? 'A fetch that never ended · ' + mb(x.f.mb) + ' of it are here' : kind(x.f.file) + ' · ' + mb(x.f.mb) + (used ? '' : ' · not used: another of its kind comes first'),
              wrap: true, chevron: true, onclick: function () { model(x); } }));
          });
        } else if (!(st.jobs || []).length) {
          ml.appendChild(h('p', { cls: 'small muted', style: 'margin:0', text: 'None yet. Understanding a request needs none: it is a part of KindleOS itself.' }));
        }
        ui.clear(foot);
        foot.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.1rem', html: KOS.icon('download') + 'Get a model', onclick: getModels }));
        foot.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: (st.free.memMB ? st.free.memMB + ' MB of memory are free now' + (st.free.diskMB ? ', and ' + (st.free.diskMB >= 1024 ? Math.round(st.free.diskMB / 102.4) / 10 + ' GB' : st.free.diskMB + ' MB') + ' of storage. ' : '. ') : '') +
          'All of this runs on this Kindle’s own processor, with the computer and Wi-Fi off, and nothing it reads leaves the Kindle. What it would do is shown first, and done only on your tap.' }));
        p.refreshPager();
      }
      function part(j) { return j.total > 0 ? Math.min(100, Math.floor(j.done / j.total * 100)) : 0; }
      function jobLine(j) { return j.state === 'failed' ? ui.said(j.error || 'The download has failed') : j.state === 'checking' ? 'Checking it…' : bytes(j.done) + ' of ' + bytes(j.total); }
      function getOr(id, halt, then) {
        KOS.post('/api/tiny/get', halt ? { id: id, stop: true } : { id: id }, function (err) {
          if (err) ui.alert(halt ? 'Can’t stop' : 'Can’t download', err.message);
          else if (then) ui.toast(then);
          load();
        });
      }
      function model(x) {
        var f = x.f;
        ui.sheet(nice(f.file), function (el, close) {
          el.appendChild(h('p', { cls: 'muted', text: x.half ? 'A model that was being fetched and never arrived whole: ' + mb(f.mb) + ' of it lie on the Kindle and are of no use as they are.'
            : kind(f.file) + '. It takes ' + mb(f.mb) + ' of storage, and ' + (/\.ktm/.test(f.file) ? st.room.talk : st.room.words) + ' MB of memory must be free while it works; it leaves the memory again a minute after its last answer.' }));
          el.appendChild(h('button', { cls: 'menu-item hang', html: KOS.icon('trash') + 'Remove it', onclick: function () {
            close();
            ui.confirm(x.half ? 'Remove what was fetched?' : 'Remove this model?', '“' + nice(f.file) + '” leaves the Kindle and frees ' + mb(f.mb) + '.' + (x.half ? '' : ' You can get it again.'), 'Remove', function () {
              KOS.post('/api/tiny/remove', { file: f.file }, function (err) {
                if (err) ui.alert('Can’t remove', err.message); else ui.toast(x.half ? 'Removed' : 'Model removed');
                changed();
              });
            }, true);
          } }));
        });
      }

      // the list to download from: asked for only here, on the tap
      function getModels() {
        var gp = ui.page({ title: 'Get a model' }), list = null, err = null, free = 0, shut = false;
        gp.onClose = function () { shut = true; };
        function ask() {
          list = null; err = null;
          paint();
          KOS.get('/api/tiny/offers?fresh=1', function (e, d, status) {
            if (shut) return;
            err = e;
            if (err) err.none = status === 404;
            list = err || !d ? null : d.models || [];
            free = d && d.freeMB || 0;
            if (list && !list.length) { list = null; err = { none: true, message: 'The list of models is empty.' }; }
            paint();
          }, { timeout: 45000 });
        }
        function paint() {
          var b = ui.clear(gp.body);
          if (!list) {
            if (!err) b.appendChild(h('div', { cls: 'list' }, [ui.row({ icon: 'download', title: 'Getting the list…', cls: 'quiet' })]));
            else if (err.none) b.appendChild(ui.empty('brain', 'None to download yet', ui.whole(err.message) + ' Understanding a request works without one.'));
            else b.appendChild(ui.empty('wifiOff', 'Couldn’t get the list', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: ask }));
            return gp.refreshPager();
          }
          gp.setTitle('Get a model', list.length + (list.length === 1 ? ' model' : ' models'));
          var l = b.appendChild(h('div', { cls: 'list' }));
          U.each(list, function (o) {
            l.appendChild(ui.row({ icon: o.installed ? 'check' : 'brain', title: o.name, titleWrap: true, sub: (o.does ? o.does + ' · ' : '') + (o.langs ? o.langs + ' · ' : '') + bytes(o.size) + (o.installed ? ' · on this Kindle' : ''), wrap: true, chevron: true,
              onclick: function () { offer(o); } }));
          });
          if (free) b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1.1rem', text: (free >= 1024 ? Math.round(free / 102.4) / 10 + ' GB' : free + ' MB') + ' free on this Kindle.' }));
          gp.refreshPager();
        }
        function offer(o) {
          ui.sheet(o.name, function (el, close) {
            // what must be free while it works is this Kindle's own rule, not the list's word:
            // a speaking model its size and the spare beside it, one of meanings its fixed room
            var mem = st && st.free.memMB || 0;
            var need = !st ? 0 : /\.ktm$/.test(o.file) ? Math.ceil(o.size / 1048576) + st.spare : st.room.words;
            el.appendChild(h('p', { cls: 'muted', text: (o.does ? o.does + '. ' : '') + (o.langs ? o.langs + '. ' : '') + bytes(o.size) + ' to download' + (need ? ', and ' + need + ' MB of memory must be free while it works' + (mem && mem < need ? ' (' + mem + ' MB are free right now)' : '') : '') + '.' }));
            // (where it is from and its licence: a line of facts of its own)
            if (o.source) { var from = el.appendChild(h('p', { cls: 'small muted' })); ui.line(from, 'From ' + o.source + (o.license ? ' · ' + o.license : '')); }
            if (o.installed) el.appendChild(h('p', { cls: 'small muted', text: 'It is on this Kindle already.' }));
            else el.appendChild(h('button', { cls: 'btn primary block', html: KOS.icon('download') + 'Download ' + bytes(o.size), onclick: function () {
              close();
              KOS.post('/api/tiny/get', { id: o.id }, function (e) {
                if (e) return ui.alert('Can’t download', e.message);
                ui.toast('The download has begun');
                KOS.shell.back(); // (to the page that shows it coming)
              });
            } }));
          });
        }
        ctx.show(gp);
        ask();
      }

      // a step of a download moves one line; anything else is asked anew
      function onTiny(d) {
        if (gone || !d) return;
        var l = lines[d.id];
        if (l && (d.state === 'getting' || d.state === 'checking')) {
          l.job.state = d.state; l.job.done = d.done; l.job.total = d.total || l.job.total;
          var text = jobLine(l.job), w = part(l.job) + '%';
          if (l.say.textContent !== text) l.say.textContent = text;
          if (l.fill.style.width !== w) l.fill.style.width = w;
          return;
        }
        if (d.state === 'installed') { ui.toast('The model is on this Kindle'); return changed(); }
        load();
      }
      KOS.events.on('tiny', onTiny);
      p.onShow = function () { load(); };
      p.onClose = function () { gone = true; KOS.events.off('tiny', onTiny); if (stop) stop(); stop = null; };
      ctx.show(p);
      load();
    },

    storeset: function (ctx) {
      var p = ui.page({ title: 'Store' });
      p.body.appendChild(ui.field('Main catalog', h('div', { cls: 'small', style: 'word-wrap:break-word', html: ui.breaks(S.get('store.registry')) })));
      var tok = ui.input('', 'Optional: a higher limit', 'password');
      p.body.appendChild(ui.field('GitHub token', tok));
      p.body.appendChild(h('button', { cls: 'btn block', text: 'Save token', onclick: function () {
        KOS.api('PUT', '/api/secrets/github', { value: tok.value }, function (e) { ui.toast(e ? e.message : 'Saved'); });
      } }));
      p.body.appendChild(h('button', { cls: 'btn primary block', text: 'Open Store', onclick: function () { KOS.shell.launch('store'); } }));
      ctx.show(p);
    },

    // The pet outside its room (ui/js/petaround.js, kernel/petaround.go): where
    // it may say a word, and Quiet, which keeps it to its room.
    companion: function (ctx) {
      var p = ui.page({ title: 'Companion' }), b = p.body, rest = h('div', { cls: 'level' }), voiceCan = null, noPc = false; // (voiceCan: which models can write for it, once the kernel has said)
      var ql = h('div', { cls: 'list boxed' });
      switchRow(ql, 'Quiet', 'It keeps to its room: nothing of it anywhere else', 'pet.quiet', false, function () { paint(); });
      b.appendChild(ql);
      b.appendChild(rest);
      function paint() {
        ui.clear(rest);
        if (S.get('pet.quiet', false)) {
          rest.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'In its room it is as ever, and it lives on by the clock. Its Home widget says “Quiet”, and its card on the lock screen stays empty.' }));
          return p.refreshPager();
        }
        heading(rest, 'In your apps');
        var l = h('div', { cls: 'list boxed' });
        switchRow(l, 'Today', 'How it is, and the way to its room', 'pet.today', true);
        switchRow(l, 'Focus', 'It works beside you, and is proud afterwards', 'pet.focus', true);
        switchRow(l, 'Habits', 'It does them with you', 'pet.habits', true);
        switchRow(l, 'Journal', 'Today’s question comes from it', 'pet.journal', true);
        switchRow(l, 'Weather', 'What it makes of the day: an umbrella, or none', 'pet.weather', true);
        switchRow(l, 'Find', 'Ask it there: “notes from last week”, “what’s tomorrow”', 'pet.find', true, function () { paint(); });
        // its interest in its owner (kernel/petcurious.go): one question a day, and what it may look at
        switchRow(l, 'Its question of the day', 'One a day at most, in your talk with it', 'pet.asks', true);
        var looksOn = 0;
        U.each(PET_LOOKS, function (k) { if (S.get('pet.sees.' + k[0], k[3]) !== false) looksOn++; });
        l.appendChild(ui.row({ title: 'What it looks at', sub: 'To know you better: your reading, habits, calendar', wrap: true, end: looksOn + ' of ' + PET_LOOKS.length, chevron: true, onclick: function () { section(ctx, 'petlooks'); } }));
        // its suggestions are made on its Ask page, and nowhere else (kernel/petsuggest.go)
        var kindsOn = 0;
        U.each(TIP_KINDS, function (k) { if (S.get('pet.suggestKinds.' + k[0], true) !== false) kindsOn++; });
        l.appendChild(ui.row({ title: 'Suggestions', sub: S.get('pet.find', true) === false ? 'Made where you ask it: “Find” above is off' : 'One a day at most, where you ask it; each only once',
          end: S.get('pet.suggest', true) === false || S.get('pet.find', true) === false ? 'Off' : kindsOn === TIP_KINDS.length ? 'On' : kindsOn + ' of ' + TIP_KINDS.length, chevron: true,
          onclick: function () { section(ctx, 'suggestions'); } }));
        rest.appendChild(l);
        // Where else it shows itself (kernel/petlife.go): each with its switch
        heading(rest, 'Beside you');
        var bl = h('div', { cls: 'list boxed' });
        switchRow(bl, 'In the top bar', 'Its face, and in a word what it would like', 'live.companion', true);
        switchRow(bl, 'On Home', 'It looks over the edge of a widget now and then', 'pet.peek', true);
        switchRow(bl, 'On the lock screen', 'Beside the clock, in another pose by the hour', 'pet.clock', true);
        switchRow(bl, 'Notes in the Journal', 'After a hard day, or when a book has ended', 'pet.notes', true);
        bl.appendChild(ui.row({ title: 'Beside the clock on the charger', sub: 'Its own day under the time, instead of the desk clock', wrap: true, end: S.get('standby.on', false) && S.get('standby.show', 'clock') === 'pet' ? 'On' : 'Off', chevron: true, onclick: function () { section(ctx, 'display'); } }));
        rest.appendChild(bl);
        // Its voice (kernel/petsay.go): who writes what its rules have no answer to. Never a cloud.
        heading(rest, 'Its voice');
        var vl = h('div', { cls: 'list boxed', style: 'margin-bottom:0.8rem' });
        switchRow(vl, 'A thought of its own', 'This Kindle\u2019s own model may end a sentence for it', 'pet.talkModel', true);
        rest.appendChild(vl);
        rest.appendChild(h('div', { cls: 'small muted', style: 'margin-bottom:0.5rem', text: 'Where you ask it (Find), for what its rules can\u2019t answer:' }));
        var voice = S.get('pet.voice', 'rules'), note = h('div', { cls: 'small muted', style: 'margin-top:0.6rem' });
        if (voice !== 'kindle' && voice !== 'computer') voice = 'rules';
        function voiceNote(v) {
          var can = !voiceCan || voiceCan[v] !== false; // (not known yet: nothing is said to be missing)
          note.textContent = ui.said(v === 'kindle' ? 'What its rules can\u2019t answer, this Kindle\u2019s own model writes when you tap \u201CWhat do you think?\u201D where you ask it. A sentence takes about a minute, and nothing leaves the Kindle.' +
              (can ? '' : ' There is no model on this Kindle yet: Settings \u203a AI assistants \u203a This Kindle.')
            : v === 'computer' ? 'What its rules can\u2019t answer, your computer\u2019s own model writes when you tap \u201CWhat do you think?\u201D where you ask it. It is given the question and how your companion is: nothing of your notes, books or calendar, and nothing you told it.' +
              (can ? '' : noPc ? ' No computer is connected: Settings \u203a Your computer.' : ' Your computer has no local AI yet: the app Local AI says how to get it.')
            : 'There it answers by its own rules: at once, with the computer and Wi-Fi off, and nothing is written by a model.');
        }
        rest.appendChild(ui.seg([{ value: 'rules', label: 'Its own rules' }, { value: 'kindle', label: 'This Kindle\u2019s model' }, { value: 'computer', label: 'Local AI' }], voice, function (v) {
          function put() { S.set('pet.voice', v); voiceNote(v); p.refreshPager(); }
          if (v !== 'computer') return put();
          needPc('Its voice', 'kosbridge, a small program there, has a small AI on the computer write what its rules can’t answer.', function () { voiceCan = null; S.set('pet.voice', v, paint); }, paint);
        }, true));
        voiceNote(voice);
        rest.appendChild(note);
        if (!voiceCan) {
          KOS.get('/api/pet/voice?all=1', function (err, v) {
            if (err || !v || !v.can) return;
            KOS.computer.state(function (d) {
              noPc = !!d && !d.paired;
              voiceCan = v.can;
              voiceNote(S.get('pet.voice', 'rules'));
              p.refreshPager();
            });
          });
        }
        heading(rest, 'In your books');
        var r = h('div', { cls: 'list boxed' });
        switchRow(r, 'Reading along', 'Who is who, questions and the words you look up', 'pet.reader', true, function () { paint(); });
        if (S.get('pet.reader', true) !== false) switchRow(r, 'Under the page', 'It sits there, with a word at a chapter’s end', 'pet.foot', true);
        rest.appendChild(r);
        heading(rest, 'Home and lock screen');
        var ids = S.get('homeWidgetIds', null), onHome = S.get('homeWidgets', true) !== false && !!ids && ids.indexOf('pet') >= 0;
        var onLock = S.get('lockscreen.enabled', true) && S.get('lockscreen.widget', 'quote') === 'pet';
        var m = h('div', { cls: 'list boxed' });
        m.appendChild(ui.row({ title: 'Home', sub: 'A widget: how it is, one tap to its room', end: onHome ? 'On' : 'Off', chevron: true, onclick: function () { section(ctx, 'home'); } }));
        m.appendChild(ui.row({ title: 'Lock screen', sub: 'The bottom card: asleep at night, with you by day', end: onLock ? 'On' : 'Off', chevron: true, onclick: function () { section(ctx, 'lockscreen'); } }));
        // what its card says at the two ends of the day (kernel/petaround.go); only where the card is shown
        if (onLock) {
          switchRow(m, 'Morning word', S.get('lockscreen.brief', false) ? 'The morning brief has its place while that is on' : 'Until noon: the weather, the first event, what is due', 'pet.morning', true);
          switchRow(m, 'Evening look back', 'From eight in the evening: the day that was, and tomorrow', 'pet.evening', true);
        }
        rest.appendChild(m);
        rest.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'One line where it has to do with what you do. It asks for nothing outside its room, and never comes over a page by itself.' }));
        p.refreshPager();
      }
      p.onShow = paint;
      paint();
      ctx.show(p);
    },

    // What the Companion may look at to know its owner (kernel/petcurious.go,
    // petSeesKinds): a switch each. Notes and the journal are off until wanted.
    petlooks: function (ctx) {
      var p = ui.page({ title: 'What it looks at' }), b = p.body;
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-bottom:0.9rem', text: 'What your companion notices there stands on its page \u201CWhat I know\u201D, and each line can be struck out. Switched off, it says no more about it.' }));
      var l = h('div', { cls: 'list boxed' });
      U.each(PET_LOOKS.slice(0, 6), function (k) { switchRow(l, k[1], k[2], 'pet.sees.' + k[0], k[3]); });
      b.appendChild(l);
      heading(b, 'What you write');
      var m = h('div', { cls: 'list boxed' });
      U.each(PET_LOOKS.slice(6), function (k) { switchRow(m, k[1], k[2], 'pet.sees.' + k[0], k[3]); });
      b.appendChild(m);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'There it looks for sentences about you (\u201CMy sister is called Ana\u201D), and asks before it keeps one. All of it happens on this Kindle; no computer and no cloud gets any of it, and in the Kids profile it learns nothing.' }));
      p.refreshPager();
      ctx.show(p);
    },

    // The Companion's quiet suggestions (kernel/petsuggest.go): all of them, and
    // each kind. "Not this kind again" on its Ask page switches a kind off here.
    suggestions: function (ctx) {
      var p = ui.page({ title: 'Suggestions' }), b = p.body, rest = h('div', { cls: 'level' });
      var top = h('div', { cls: 'list boxed' });
      switchRow(top, 'Suggestions', 'Something it noticed in your own things', 'pet.suggest', true, function () { paint(); });
      b.appendChild(top);
      b.appendChild(rest);
      function paint() {
        ui.clear(rest);
        if (S.get('pet.suggest', true) !== false) {
          heading(rest, 'What it may suggest');
          var l = h('div', { cls: 'list boxed' });
          U.each(TIP_KINDS, function (k) { switchRow(l, k[1], k[2], 'pet.suggestKinds.' + k[0], true); });
          rest.appendChild(l);
        }
        rest.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'One a day at most, each only once, and only on its “Ask” page while nothing is typed: no notice, nothing on the lock screen. It opens the place, and changes nothing itself. By rules on this Kindle; nothing is sent anywhere.' }));
        p.refreshPager();
      }
      p.onShow = paint;
      paint();
      ctx.show(p);
    },

    // Known Kindles (kernel/peers.go): the Kindles paired on a Beam; forget one here.
    kindles: function (ctx) {
      var p = ui.page({ title: 'Known Kindles' });
      function paint() {
        KOS.get('/api/peers', function (err, r) {
          ui.clear(p.body);
          if (err) { p.body.appendChild(ui.empty('send', 'Can’t read the known Kindles', 'KindleOS didn’t answer. Try again in a moment.')); return p.refreshPager(); }
          var l = r.list || [];
          if (!l.length) {
            p.body.appendChild(ui.empty('send', 'No known Kindles', 'Beam something to another Kindle with KindleOS and leave “Remember this Kindle” on: after that, one tap sends, either way, with no PIN.'));
            return p.refreshPager();
          }
          p.body.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'These Kindles send to this one, and this one to them, with one tap and no PIN. Only on your home network.' }));
          var list = h('div', { cls: 'list' });
          U.each(l, function (k) {
            list.appendChild(ui.row({ icon: 'send', title: k.name, titleWrap: true, sub: 'Since ' + KOS.time.dateShort(KOS.time.of(k.since)) + '  ·  ' + k.addr.replace(/:\d+$/, ''), chevron: true, onclick: function () {
              ui.confirm('Forget ' + k.name + '?', 'Neither Kindle sends to the other without a PIN any more. Lists you share stay shared.', 'Forget', function () {
                KOS.post('/api/peers/forget', { id: k.id }, function (e) {
                  if (e) return ui.alert('Not forgotten', e.message);
                  ui.toast('Forgot ' + k.name);
                  paint();
                });
              }, true);
            } }));
          });
          p.body.appendChild(list);
          p.body.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'This Kindle is “' + ((r.me && r.me.name) || 'Kindle') + '”. Tap a Kindle to forget it.' }));
          p.refreshPager();
        });
      }
      paint();
      ctx.show(p);
    },

    // The Kids profile is set up here and started here; it's left with the PIN
    // from quick settings (KOS.shell.leaveKids), never from Settings, which the
    // profile hides.
    // App lock: the PIN first (when there is one), then the apps to lock.
    applock: function (ctx) {
      KOS.appLock.refresh(function (err, st) {
        if (err) return ui.toast(err.message);
        if (!st.hasPin) return lockPage(ctx, null);
        KOS.appLock.ask('App lock', 'Enter the App lock PIN to change it.', function (pin) { lockPage(ctx, pin); });
      });
    },

    kids: function (ctx) {
      var p = ui.page({ title: 'Kids profile' });
      var b = p.body;
      var chosen = (S.get('kids.apps', []) || []).slice();
      var hasPin = false;
      b.appendChild(h('p', { cls: 'muted', text: 'Hand the Kindle to a child: only the apps you pick, without the Store, Settings, Today (it would tick off your tasks and habits), Wallet and Cooking (your cards and recipes), the Wall (it works things at home), the Browser and News (the open web) or the Kindle\u2019s own home screen. Leaving takes your PIN: tap the clock in the bottom bar, then Leave Kids.' }));

      heading(b, 'Apps');
      var l = h('div', { cls: 'list boxed' });
      U.each(KOS.apps.list(function (a) { return KOS.kids.never.indexOf(a.id) < 0; }), function (a) {
        l.appendChild(ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, endCls: 'narrow',
          end: ui.switchEl(chosen.indexOf(a.id) > -1, function (v) {
            var i = chosen.indexOf(a.id);
            if (v && i < 0) chosen.push(a.id);
            if (!v && i > -1) chosen.splice(i, 1);
            S.set('kids.apps', chosen.slice());
            paint();
          }) }));
      });
      b.appendChild(l);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.4rem', text: 'An app shows what\u2019s already in it: with Notes on, a child can read your notes.' }));

      heading(b, 'PIN');
      var pl = h('div', { cls: 'list boxed' });
      var pinRow = ui.row({ icon: 'lock', title: 'PIN', sub: 'Checking\u2026', end: '', chevron: true, onclick: choosePin });
      pl.appendChild(pinRow);
      b.appendChild(pl);

      var start = h('button', { cls: 'btn primary block', text: 'Start the Kids profile', onclick: startKids });
      var why = h('div', { cls: 'small muted', style: 'margin-top:0.4rem' });
      b.appendChild(h('div', { style: 'margin-top:1.1rem' }, [start]));
      b.appendChild(why);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'Holding the power button to restart still returns to the Kindle\u2019s own screen. To lock the Kindle Store and the browser there too, also turn on the Kindle\u2019s Parental Controls.' }));

      function paint() {
        ui.line(pinRow.querySelector('.r-sub'), hasPin ? 'Set. Tap to change it.' : 'Not set yet: 4 to 8 digits');
        start.disabled = !hasPin || !chosen.length;
        ui.line(why, !chosen.length && !hasPin ? 'Pick at least one app and set a PIN.' : !chosen.length ? 'Pick at least one app.' : !hasPin ? 'Set a PIN first.' : chosen.length + (chosen.length === 1 ? ' app' : ' apps') + ' will be on the Kindle.');
        p.refreshPager();
      }
      function choosePin() {
        ui.pinPad({ title: 'Choose a PIN', message: '4 to 8 digits. You\u2019ll need it to leave the Kids profile.', ok: 'Next' }, function (first, res) {
          res.done();
          ui.pinPad({ title: 'Enter it again', message: 'The same PIN once more, to be sure.', ok: 'Save' }, function (again, res2) {
            if (again !== first) return res2.fail('That doesn\u2019t match the first one.', 0);
            KOS.post('/api/kids/pin', { pin: first }, function (err) {
              if (err) return res2.fail(err.message, 0);
              res2.done();
              hasPin = true;
              paint();
              ui.toast('PIN saved');
            });
          });
        });
      }
      function startKids() {
        var n = chosen.length;
        ui.confirm('Start the Kids profile?', 'Only ' + (n === 1 ? 'one app' : n + ' apps') + ' will be on the Kindle until someone enters the PIN.', 'Start', function () {
          KOS.post('/api/kids/start', { apps: chosen }, function (err, out) {
            if (err) return ui.toast(err.message);
            KOS.settings.apply({ kids: { on: true, apps: out.apps } });
          });
        });
      }
      KOS.get('/api/kids', function (err, st) {
        hasPin = !!(st && st.hasPin);
        paint();
      });
      paint();
      ctx.show(p);
    },

    apps: function (ctx) {
      var p = ui.page({ title: 'Manage apps' });
      var l = h('div', { cls: 'list' });
      U.each(KOS.apps.list(), function (a) {
        l.appendChild(ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, sub: a.store ? 'From the Store · v' + a.manifest.version : 'Built in',
          chevron: true, onclick: function () {
            ui.menu(a.name, [
              { icon: 'forward', label: 'Open', onclick: function () { KOS.shell.launch(a.id); } },
              !a.store && { icon: 'info', label: 'How it works', onclick: function () { KOS.manual.app(ctx, a); } },
              a.store && { icon: 'store', label: 'View in Store', onclick: function () { KOS.shell.launch('store', { app: a.id }); } },
              { icon: 'trash', label: 'Clear app data', onclick: function () {
                ui.confirm('Clear data?', 'Deletes everything ' + a.name + ' has saved. This can’t be undone.', 'Clear', function () {
                  KOS.get('/api/kv/' + a.id, function (e, keys) {
                    U.each(keys || [], function (k) { KOS.kv(a.id).del(k); });
                    ui.toast(a.name + ' data cleared');
                  });
                }, true);
              } }
            ]);
          } }));
      });
      p.body.appendChild(l);
      ctx.show(p);
    },

    manual: function (ctx) { KOS.manual.contents(ctx); },
    update: function (ctx) { KOS.update.page(ctx); },
    support: function (ctx) { KOS.report.page(ctx); },
    report: function (ctx) { KOS.report.form(ctx, ctx.params); }, // (the notification after a crash)

    about: function (ctx) {
      var p = ui.page({ title: 'About' });
      var b = p.body;
      b.appendChild(h('div', { cls: 'center ab-top' }, [
        h('div', { html: KOS.icon('kindleos') }),
        h('h1', { text: 'KindleOS' }),
        h('div', { cls: 'muted', text: 'Version ' + KOS.version + ' · by AndryTheBeast' })
      ]));
      var up = KOS.update.status(), ul = h('div', { cls: 'list boxed' });
      ul.appendChild(ui.row({ icon: 'download', title: 'Update KindleOS', sub: up && up.found ? 'Version ' + up.found.version + ' is out' : 'New versions, over Wi-Fi', chevron: true, onclick: function () { KOS.update.page(ctx); } }));
      b.appendChild(ul);
      var l = h('div', { cls: 'list boxed' });
      KOS.get('/api/system', function (e, s) {
        s = s || {};
        function r(t, v) { l.appendChild(ui.row({ title: t, end: String(v), endCls: 'wide flow' })); }
        r('Device', s.model || '—');
        l.appendChild(ui.row({ title: 'What this Kindle has', chevron: true, onclick: function () { section(ctx, 'kindle'); } }));
        r('Firmware', s.firmware || '—');
        r('Battery', s.battery + '%');
        r('Storage free', s.totalMB ? (s.freeMB / 1024).toFixed(1) + ' of ' + (s.totalMB / 1024).toFixed(1) + ' GB' : '—');
        r('Uptime', s.uptime ? Math.floor(s.uptime / 3600) + ' h ' + Math.floor(s.uptime % 3600 / 60) + ' min' : '—');
        KOS.get('/api/ping', function (e2, ping) { r('Kernel', ping ? 'kosd ' + ping.version + (ping.sim ? ' (simulator)' : '') : 'not running'); p.refreshPager(); });
      });
      b.appendChild(l);
      b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: 'Source code: github.com/AndryTheBeast/KindleOS' }));
      ctx.show(p);
    },

    // What was found on this Kindle (kernel/can.go), and what KindleOS does with it
    kindle: function (ctx) {
      var p = ui.page({ title: 'What this Kindle has' });
      var b = p.body;
      b.appendChild(h('p', { cls: 'muted', text: 'KindleOS asked the Kindle when it started. It only offers what is here.' }));
      var l = h('div', { cls: 'list boxed', style: 'margin-top:0.8rem' });
      b.appendChild(l);
      KOS.get('/api/system', function (e, s) {
        var c = s && s.can;
        if (!c) { l.appendChild(ui.row({ title: 'Nothing known', sub: e ? ui.whole(e.message) : '' })); return p.refreshPager(); }
        // (a short answer leaves the room to the words; the Kindle's name may take two lines)
        function r(title, has, sub) { l.appendChild(ui.row({ title: title, sub: has && sub || '', end: has === true ? 'Yes' : has || 'No', endCls: String(has).length > 12 ? 'wide flow' : '' })); }
        r('Kindle', (s.model || 'Kindle').replace(/^Simulator \((.*)\)$/, '$1'));
        r('Screen', c.width ? c.width + ' × ' + c.height : 'Not known', c.width ? 'Dots, in 16 grays' + (c.color ? ' and color' : '') : '');
        r('Front light', c.light ? c.light + ' steps' : 'No', c.light ? 'Quick settings, Night light, alarms' : '');
        r('Warm light', c.warm ? c.warm + ' steps' : 'No', c.warm ? 'Quick settings, Night light, alarms' : '');
        r('Light sensor', c.sensor, 'Not used by KindleOS');
        r('Pen', c.pen, 'Works as a finger does');
        r('Page buttons', c.buttons, 'Not used by KindleOS yet');
        r('Bluetooth', c.bluetooth, KOS.bluetooth.can() ? KOS.bluetooth.known().step < 5 ? 'Experimental: on and off' : 'Headphones and speakers' : 'Not used by KindleOS yet');
        r('Mobile network', c.cellular, 'Not used by KindleOS');
        r('Speaker', false);
        p.refreshPager();
      });
      ctx.show(p);
    },

    // Battery: the last 24 hours as E-Ink bars (kernel log, one sample every
    // 10 minutes) and the battery saver (Wi-Fi off after N idle minutes).
    notify: function (ctx) {
      var p = ui.page({ title: 'Notifications' });
      var b = p.body;
      function seeText() {
        var n = KOS.notify.items().length, u = KOS.notify.unread(), q = KOS.notify.quiet();
        return (n ? n + (n === 1 ? ' notification' : ' notifications') + (u ? ', ' + u + ' new' : '') : 'Nothing right now') + (q ? '  \u00b7  quiet until ' + q : '');
      }
      var see = h('div', { cls: 'list boxed' });
      see.appendChild(ui.row({ icon: 'bell', title: 'See notifications', sub: seeText(), chevron: true, onclick: function () { KOS.shell.openNotify(); } }));
      b.appendChild(see);
      function seeLine() { ui.line(see.querySelector('.r-sub'), seeText()); }
      heading(b, 'Notify me about');
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'Tasks', 'Due today and overdue', 'notify.tasks', true);
      switchRow(l, 'Events', 'Timed events starting within the hour', 'notify.events', true);
      switchRow(l, 'Timers', 'When the Clock\u2019s timer runs out', 'notify.timers', true);
      switchRow(l, 'Backups', 'When a copy off the Kindle fails', 'notify.backups', true);
      switchRow(l, 'Claude', 'When a task on your computer finishes', 'notify.claude', true);
      switchRow(l, 'Files from your computer', 'When some have come from your folder there', 'notify.folder', true);
      switchRow(l, 'Shared lists', 'When another Kindle stops sharing a list', 'notify.shared', true);
      b.appendChild(l);
      heading(b, 'Alert before an event');
      b.appendChild(ui.seg([{ value: 5, label: '5 min' }, { value: 10, label: '10 min' }, { value: 15, label: '15 min' }, { value: 30, label: '30 min' }],
        S.get('notify.lead', 15), function (v) { S.set('notify.lead', v); }));
      heading(b, 'Lock screen');
      var lk = h('div', { cls: 'list boxed' });
      switchRow(lk, 'Show alerts', 'An event about to start, a finished timer', 'notify.lock', true);
      switchRow(lk, 'Wake for alerts', 'Even with the live clock off; costs a little battery', 'notify.wake', true);
      b.appendChild(lk);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'An alert takes the place of the lock screen\u2019s bottom card until the event has started.' }));
      // quiet hours: no event alerts or wake-ups (kernel/notify.go)
      heading(b, 'Quiet hours');
      var ql = h('div', { cls: 'list boxed' });
      switchRow(ql, 'Quiet hours', 'No alerts or wake-ups for events; they wait in the list', 'notify.quiet', false, function () { paintQuiet(); seeLine(); });
      b.appendChild(ql);
      var quietBox = h('div');
      b.appendChild(quietBox);
      function paintQuiet() {
        ui.clear(quietBox);
        if (S.get('notify.quiet', false)) {
          quietBox.appendChild(h('div', { cls: 'cols tight', style: 'margin-top:0.8rem' }, [
            h('div', null, timeInput('From', 'notify.quietFrom', '22:00', seeLine)), h('div', null, timeInput('To', 'notify.quietTo', '07:00', seeLine))]));
          quietBox.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Alarms and the Clock\u2019s timer still ring: you set those yourself.' }));
        }
        p.refreshPager();
      }
      paintQuiet();
      var off = KOS.notify.onChange(seeLine);
      p.onClose = off;
      ctx.show(p);
    },

    // Recently deleted (bin.js): what was deleted in the last 30 days, by app;
    // ⋯ → Put back / Delete now; Empty. { app } (from an app) shows only that
    // app's. A companion that said goodbye waits here too, under its own
    // heading (kernel/petaway.go): Call back / Let it stay; Empty leaves it.
    // Notes and tasks with a folder of Markdown files on the computer
    // (kernel/mdsync.go, through kosbridge sync <folder>)
    mdsync: function (ctx) {
      var p = ui.page({ title: 'Markdown folder' });
      var st = null;
      function ago(ms) { var d = new Date(ms + KOS.time.offsetMs); return KOS.time.dateShort(d) + ', ' + KOS.time.clock(d); }
      function paint() {
        var b = ui.clear(p.body);
        b.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:1rem', text: 'Keep your notes and tasks in step with a folder of Markdown files on your computer, such as an Obsidian vault. Each note is a file; the tasks are in “KindleOS Tasks.md”. A change on either side reaches the other; when both change a note, the computer’s version becomes a note of its own, so nothing is lost.' }));
        var l1 = h('div', { cls: 'list boxed' });
        l1.appendChild(ui.row({ icon: 'refresh', title: 'Sync', sub: 'Every 5 minutes, and soon after a change',
          end: ui.switchEl(S.get('mdsync.on', false), function (v) {
            if (!v) return S.set('mdsync.on', false);
            needPc(function () { S.set('mdsync.on', true, function () { sync(); }); }, true, paint);
          }), endCls: 'narrow' }));
        b.appendChild(l1);
        heading(b, 'Folder');
        var l2 = h('div', { cls: 'list boxed' });
        if (st && !st.paired) l2.appendChild(ui.row({ icon: 'laptop', title: 'No computer connected', sub: 'Connect the one with your folder', wrap: true, chevron: true, onclick: function () { needPc(load, true); } }));
        else if (st && st.folder) l2.appendChild(ui.row({ icon: 'folder', title: st.folder, sub: st.notes + (st.notes === 1 ? ' note' : ' notes') + '  ·  ' + st.tasks + (st.tasks === 1 ? ' task' : ' tasks') + (st.at ? '  ·  ' + ago(st.at) : '') }));
        else l2.appendChild(ui.row({ icon: 'folder', title: 'Not synced yet', sub: 'Run kosbridge sync on the computer', wrap: true }));
        if (st && st.error) l2.appendChild(ui.row({ icon: 'info', title: 'The last sync', sub: st.error, wrap: true }));
        b.appendChild(l2);
        b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:1.2rem', html: KOS.icon('refresh') + 'Sync now', onclick: now }));
        heading(b, 'On the computer');
        b.appendChild(h('pre', { cls: 'small', style: 'white-space:pre-wrap;margin-bottom:0.4rem', text: 'kosbridge sync path/to/your/vault' }));
        b.appendChild(h('p', { cls: 'small muted', text: 'Nothing is deleted on the computer: a note deleted on the Kindle moves its file into .kindleos-trash in the folder. A file deleted on the computer puts its note in Recently deleted.' }));
        p.refreshPager();
      }
      function load() { KOS.get('/api/mdsync', function (err, s) { if (!err) { st = s; paint(); } }); }
      function needPc(then, asleep, no) {
        KOS.computer.need({ what: 'The Markdown folder', head: 'The folder is on your computer', asleep: asleep, no: no, icon: 'folder', line: 'kosbridge, a small program there, reads and writes the files in the folder you choose, and nothing outside it.' }, then);
      }
      function now() { needPc(sync); }
      function sync() {
        ui.toast('Syncing…');
        KOS.post('/api/mdsync/now', {}, function (err, r) {
          if (err) ui.toast(err.message);
          else ui.toast('Synced: ' + r.notes + (r.notes === 1 ? ' note, ' : ' notes, ') + r.tasks + (r.tasks === 1 ? ' task' : ' tasks'));
          load();
        }, { timeout: 60000 });
      }
      p.onShow = load;
      paint();
      load();
      ctx.show(p);
    },

    bin: function (ctx) {
      var only = ctx.params && ctx.params.section === 'bin' && KOS.bin.app(ctx.params.app) ? ctx.params.app : null;
      var p = ui.page({ title: 'Recently deleted', short: 'Deleted' });
      function ago(at) {
        var d = Math.floor((U.parseYmd(U.ymd(KOS.time.now())) - U.parseYmd(U.ymd(KOS.time.of(at)))) / 86400000);
        return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
      }
      function appName(id) { var a = KOS.apps.get(id); return a ? a.name : id; }
      var opened = {}; // a locked app's things show after its PIN
      function putBack(e) {
        KOS.bin.restore(e, function (err) {
          if (err) return ui.toast(err.message || 'Couldn’t put it back');
          ui.toast('Put back in ' + appName(e.app));
          draw();
        });
      }
      function forget(e) {
        ui.confirm('Delete for good?', '“' + (e.title || 'Untitled') + '” can’t be put back after this.', 'Delete', function () {
          KOS.bin.forget(e.id, draw);
        }, true);
      }
      function menu(e) {
        ui.menu(e.title || 'Untitled', [
          { icon: 'undo', label: 'Put back', onclick: function () { putBack(e); } },
          { icon: 'trash', label: 'Delete now', onclick: function () { forget(e); } }
        ]);
      }
      // Companions in a friend's garden: the kernel's list, asked for when the page opens and after each change.
      var gone = [], goneAll = 30;
      function pets() {
        if (only) return;
        KOS.pet.garden.list(function (err, l, all) {
          if (err || !p.body.parentNode) return;
          var was = gone.length + ':' + gone.map(function (o) { return o.id + '.' + o.days; }).join();
          gone = l;
          goneAll = all;
          if (was !== gone.length + ':' + gone.map(function (o) { return o.id + '.' + o.days; }).join()) draw();
        });
      }
      function petMenu(o) {
        ui.menu(o.name, [
          { icon: 'door', label: 'Call back', onclick: function () { KOS.pet.garden.back(o, pets); } },
          { icon: 'trash', label: 'Let it stay', onclick: function () { KOS.pet.garden.stay(o, pets); } }
        ]);
      }
      function draw() {
        var list = KOS.bin.list(only), b = ui.clear(p.body);
        var A = KOS.bin.app(only);
        p.setTitle('Recently deleted', only ? A.name : list.length ? list.length + (list.length === 1 ? ' item' : ' items') : '');
        p.setActions(list.length ? [{ text: 'Empty', label: 'Empty', onclick: function () {
          ui.confirm(only ? 'Empty deleted ' + A.name.toLowerCase() + '?' : 'Empty Recently deleted?',
            (list.length === 1 ? 'This item goes' : 'These ' + list.length + ' items go') + ' for good. This can’t be undone.' +
            // (a companion is no item: Empty leaves it, and says so)
            (gone.length === 1 ? ' ' + (!opened.pet && KOS.appLock.locked('pet') ? 'Your companion' : gone[0].name) + ' stays in its friend’s garden.' : gone.length ? ' Your companions stay in their friend’s garden.' : ''), 'Empty', function () {
              KOS.bin.empty(only, draw);
            }, true);
        } }] : []);
        if (!list.length && !gone.length) {
          b.appendChild(ui.empty('trash', 'Nothing deleted', only ? 'Deleted ' + A.name.toLowerCase() + ' stay here for 30 days.' : 'Deleted notes, tasks, events, journal entries, sketches, habits, passes, recipes and decks stay here for 30 days.'));
          return p.refreshPager();
        }
        b.appendChild(h('div', { cls: 'small muted', style: 'margin-bottom:' + (only ? '0.6rem' : '0.2rem'), text: 'Each one stays for 30 days, then goes for good.' }));
        U.each(KOS.bin.ORDER, function (app) {
          var mine = list.filter(function (e) { return e.app === app; });
          if (!mine.length) return;
          if (!only) b.appendChild(h('div', { cls: 'caps section-title', text: KOS.bin.app(app).name }));
          var l = h('div', { cls: 'list' });
          if (!only && !opened[app] && KOS.appLock.locked(app)) {
            l.appendChild(ui.row({ icon: 'lock', title: appName(app) + ' is locked', sub: mine.length + (mine.length === 1 ? ' item' : ' items') + '  ·  tap to enter the PIN', chevron: true, onclick: function () {
              KOS.appLock.ask(appName(app) + ' is locked', 'Enter the App lock PIN to see what was deleted.', function () { opened[app] = true; draw(); });
            } }));
            return b.appendChild(l);
          }
          U.each(mine, function (e) {
            var left = KOS.bin.left(e);
            l.appendChild(ui.row({
              icon: KOS.bin.app(app).icon, title: e.title || 'Untitled',
              sub: 'Deleted ' + ago(e.at) + '  ·  ' + (left === 1 ? 'last day' : left + ' days left'), wrap: true,
              end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (ev) { ev.stopPropagation(); menu(e); } }),
              endCls: 'narrow',
              onclick: function () { menu(e); }
            }));
          });
          b.appendChild(l);
        });
        if (gone.length) {
          b.appendChild(h('div', { cls: 'caps section-title', text: appName('pet') }));
          var lp = h('div', { cls: 'list' });
          if (!opened.pet && KOS.appLock.locked('pet')) {
            lp.appendChild(ui.row({ icon: 'lock', title: appName('pet') + ' is locked', sub: (gone.length === 1 ? '1 companion' : gone.length + ' companions') + '  ·  tap to enter the PIN', chevron: true, onclick: function () {
              KOS.appLock.ask(appName('pet') + ' is locked', 'Enter the App lock PIN to see who said goodbye.', function () { opened.pet = true; draw(); });
            } }));
          } else U.each(gone, function (o) {
            lp.appendChild(ui.row({
              icon: KOS.face.of(o.kind), title: o.name,
              sub: 'Said goodbye ' + KOS.pet.garden.ago(o, goneAll) + '  ·  ' + KOS.pet.garden.left(o), wrap: true,
              end: h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'Options', onclick: function (ev) { ev.stopPropagation(); petMenu(o); } }),
              endCls: 'narrow',
              onclick: function () { petMenu(o); }
            }));
          });
          b.appendChild(lp);
        }
        p.refreshPager();
      }
      draw();
      pets();
      ctx.show(p);
    },

    battery: function (ctx) {
      injectBatteryCss();
      var p = ui.page({ title: 'Battery' });
      var b = p.body;
      var stats = h('div'), chart = h('div'), note = h('div', { cls: 'small muted bt-note' });
      b.appendChild(stats);
      var span = 1, last = null, days = null, since = h('div', { cls: 'caps section-title', text: 'Last 24 hours' });
      b.appendChild(since);
      b.appendChild(ui.seg([{ value: 1, label: '24 hours' }, { value: 7, label: '7 days' }, { value: 30, label: '30 days' }], 1, function (v) {
        span = v;
        ui.put(since, v === 1 ? 'Last 24 hours' : 'Last ' + v + ' days');
        draw();
      }));
      b.appendChild(chart);
      b.appendChild(h('div', { cls: 'list boxed bt-more' }, [
        ui.row({ icon: 'battery', title: 'Battery details', sub: 'Capacity, power, temperature, what used it', wrap: true, chevron: true, onclick: function () { section(ctx, 'batterymore'); } })
      ]));
      heading(b, 'Battery saver');
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'Turn Wi-Fi off when idle', 'Untouched for the time below, not when charging', 'batterySaver.enabled', false, load);
      switchRow(l, 'Turn Wi-Fi back on', 'When you use the Kindle again', 'batterySaver.restoreWifi', true);
      b.appendChild(l);
      heading(b, 'Idle time');
      b.appendChild(ui.stepper(S.get('batterySaver.idleMinutes', 15), {
        min: 5, max: 60, step: 5, format: function (v) { return v + ' minutes'; }
      }, function (v) { S.set('batterySaver.idleMinutes', v); }));
      b.appendChild(note);

      function stat(label, value) {
        return h('div', null, [h('div', { cls: 'card stat' }, [h('b', { text: value }), h('div', { cls: 'caps', text: label })])]);
      }
      // The unit goes in the label, so every value fits on one line.
      function timeLeft(r) {
        var n = r.hoursLeft;
        if (r.charging || r.plugged || n === undefined || n === null) return stat('Time left', '—');
        return n >= 48 ? stat('Days left', String(Math.round(n / 24))) : stat('Hours left', String(n));
      }

      function draw() {
        if (span === 1) { if (last) drawChart(last); return p.refreshPager(); }
        if (days) { drawDays(days); return p.refreshPager(); }
        KOS.get('/api/system/battery/details', function (err, d) {
          if (err || !d) { ui.clear(chart).appendChild(h('div', { cls: 'small muted bt-note', text: 'Couldn’t read the battery’s record.' })); return p.refreshPager(); }
          days = d;
          if (span !== 1) draw();
        });
      }

      // One bar per day: how much was used. Days without a record stay empty;
      // a day on which it was charged to full is outlined.
      function drawDays(d) {
        var by = {}, bars = [], most = 0, used = 0, seen = 0, fulls = 0, day = KOS.time.now();
        U.each(d.days || [], function (x) { by[x.day] = x; });
        for (var i = span - 1; i >= 0; i--) {
          var at = new Date(day.getFullYear(), day.getMonth(), day.getDate() - i, 12), x = by[at.getFullYear() + '-' + U.pad(at.getMonth() + 1) + '-' + U.pad(at.getDate())];
          bars.push(x || null);
          if (!x) continue;
          seen++; used += x.used; fulls += x.fulls || 0; most = Math.max(most, x.used);
        }
        var top = most <= 10 ? 10 : most <= 25 ? 25 : most <= 50 ? 50 : most <= 100 ? 100 : Math.ceil(most / 100) * 100;
        barChart(bars.map(function (x) { return x ? { pct: x.used / top * 100, chg: !!x.fulls } : null; }),
          span === 7 ? ['6 days ago', '3 days ago', 'Today'] : ['29 days ago', '2 weeks ago', 'Today'],
          !seen ? 'KindleOS counts from today on: come back tomorrow.' :
            'Used ' + used + '% in ' + seen + (seen === 1 ? ' day' : ' days') + (seen > 1 ? ', about ' + Math.round(used / seen) + '% a day' : '') + '. ' +
            (fulls ? 'Charged to full ' + (fulls === 1 ? 'once' : fulls === 2 ? 'twice' : fulls + ' times') + ' (outlined days). ' : '') +
            'Full height is ' + top + '%.' + (d.sim ? ' Simulated record.' : ''));
      }

      // The bars, what stands under their ends and middle, and a sentence.
      function barChart(bars, axis, said) {
        ui.clear(chart);
        chart.appendChild(batteryBars(bars, axis));
        chart.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: ui.lastTwo(said) }));
      }

      // One bar per hour: the last level seen in that hour. Hours with no
      // sample (the Kindle was off) stay empty; charging hours are outlined.
      function drawChart(r) {
        var end = r.now, start = end - 24 * 3600, hours = [];
        for (var i = 0; i < 24; i++) hours.push(null);
        U.each(r.samples || [], function (s) {
          var i = Math.floor((s.t - start) / 3600);
          if (i < 0 || i > 23) return;
          var cur = hours[i] || { pct: 0, chg: false };
          hours[i] = { pct: s.pct, chg: cur.chg || s.chg };
        });
        barChart(hours, ['24 h ago', '12 h ago', 'Now'], 'Each bar is one hour; full height is 100%. Outlined bars: charging.' + (r.sim ? ' Simulated history.' : ''));
      }

      function load() {
        KOS.get('/api/system/battery', function (err, r) {
          ui.clear(stats);
          if (err || !r) {
            stats.appendChild(h('div', { cls: 'muted', text: 'Couldn’t read the battery log.' }));
            return p.refreshPager();
          }
          stats.appendChild(h('div', { cls: 'cols' }, [
            stat(r.charging ? 'Charging' : 'Now', r.battery + '%'),
            stat('Used in 24 h', (r.usedPct || 0) + '%'),
            timeLeft(r)
          ]));
          last = r;
          draw();
          var d = r.offAt ? new Date(r.offAt * 1000 + KOS.time.offsetMs) : null;
          ui.put(note, ui.lastTwo(r.offBySaver && d ? 'Wi-Fi was turned off at ' + KOS.time.clock(d) + ' to save battery.' :
            'Time left is an estimate from how fast the charge dropped in the last 24 hours.'));
          p.refreshPager();
        });
      }
      load();
      ctx.show(p);
    },

    // What the battery's own chip says now, and what KindleOS counted over the
    // days (kernel/batterylife.go). A row is there only where this Kindle has an answer.
    batterymore: function (ctx) {
      injectBatteryCss();
      var p = ui.page({ title: 'Battery details' }), b = p.body, shown = [], box = h('div'), foot = h('div', { cls: 'small muted bt-note' }), asking = false;
      b.appendChild(box);
      b.appendChild(foot);
      b.appendChild(h('button', { cls: 'btn block', style: 'margin-top:0.8rem', text: 'Read it again', onclick: load }));

      function mAh(v) { return Math.round(v) + '\u00a0mAh'; }
      function mA(v) { var n = Math.abs(v); return (n < 10 ? Math.round(n * 10) / 10 : Math.round(n)) + '\u00a0mA'; }
      function flow(v) { return mA(v) + (v < 0 ? ' out' : v > 0 ? ' in' : ''); }
      function hours(min) { return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h' + (min % 60 && min < 6000 ? ' ' + min % 60 + ' min' : ''); }
      function lasts(v) { return 'about ' + (v < 1 ? Math.max(1, Math.round(v * 60)) + ' min' : v < 48 ? Math.round(v) + ' h' : Math.round(v / 24) + ' days'); }
      function day(t) { var d = KOS.time.of(t * 1000); return d.getDate() + '\u00a0' + KOS.time.MONTHS[d.getMonth()]; }

      function cable(c, d) {
        var from = c.kind === 'charger' ? 'A wall charger' : c.kind === 'computer' ? 'A computer’s USB' : 'A cable';
        if (c.volts) from += ', ' + c.volts.toFixed(1) + ' V';
        if (c.state === 'full') return ['Full', from + '. It charges again when it has gone down a little.'];
        if (c.state === 'nothing') return ['Not charging', from + ', and nothing comes in. If it stays so, try another charger or cable.'];
        if (c.state === 'slow') return ['Slow', from + ', and only ' + mA(d.maAvg) + ' comes in. Try another charger or cable.'];
        return ['Charging', from + '.' + (c.fullAt ? ' Full at about ' + KOS.time.clock(KOS.time.of(c.fullAt * 1000)) + '.' : '')];
      }

      // [heading, [title, value, explanation], …]
      function parts(d) {
        var now = ['Now'], own = ['The battery itself'], use = ['What used it in 7 days'], c;
        now.push(['Charge', d.mah !== undefined ? mAh(d.mah) + ' (' + d.battery + '%)' : d.battery + '%']);
        if (d.cable) { c = cable(d.cable, d); now.push(['On the cable', c[0], c[1]]); }
        if (d.maNow !== undefined) {
          now.push(['Right now', flow(d.maNow), [d.mw ? 'About ' + d.mw + '\u00a0mW' : '', d.maAvg !== undefined ? flow(d.maAvg) + ' on average' : ''].filter(function (x) { return x; }).join(', ')]);
        }
        if (d.lasts) now.push(['At this rate it lasts', lasts(d.lasts)]);
        if (d.volts) now.push(['Voltage', d.volts.toFixed(2) + ' V']);
        if (d.tempC !== undefined) now.push(['Temperature', S.get('units', 'metric') === 'imperial' ? Math.round(d.tempC * 9 / 5 + 32) + ' °F' : Math.round(d.tempC) + ' °C']);

        if (d.full) {
          own.push(['Holds when full', mAh(d.full), d.fullMoves || !d.since ? '' : d.now - d.since < 28 * 86400 ? 'Watched since ' + day(d.since) + '. An age comes once it has moved.' :
            'The same since ' + day(d.since) + '. It may be a fixed figure, so no age is made from it yet.']);
        }
        if (d['new']) own.push(['When new', mAh(d['new']), 'By its maker']);
        if (d.age) own.push(['Age', d.age + '% of new', 'What it holds now, of what it held when new']);
        if (d.cycles) own.push(['Times charged', String(d.cycles)]);
        if (d.run) {
          own.push(['Counted by KindleOS', mAh(d.run.mah), 'From ' + d.run.from + '% down to ' + d.run.to + '%, so a whole battery gives about ' + mAh(d.run.mah / (d.run.from - d.run.to) * 100) + '.']);
        } else if (d.running && d.running.mah > 0) {
          own.push(['Counted by KindleOS', mAh(d.running.mah), 'From ' + d.running.from + '% down to ' + d.running.to + '% so far. A long use without the cable makes a figure.']);
        }

        var from = new Date(KOS.time.now().getTime() - 6 * 864e5), first = from.getFullYear() + '-' + U.pad(from.getMonth() + 1) + '-' + U.pad(from.getDate()), sum = {};
        U.each(d.days || [], function (x) {
          if (x.day < first) return;
          for (var id in x.uses || {}) { var s = sum[id] = sum[id] || { min: 0, mah: 0 }; s.min += x.uses[id].min; s.mah += x.uses[id].mah; }
        });
        U.each([['light', 'In use, light on'], ['dark', KOS.can('light') ? 'In use, light off' : 'In use'], ['locked', 'Locked or asleep']], function (u) {
          var s = sum[u[0]];
          if (s && s.min > 0) use.push([u[1], mAh(Math.max(0, s.mah)), hours(s.min) + (s.mah > 0 ? ', about ' + mA(s.mah / (s.min / 60)) : '')]);
        });
        return [now, own, use].filter(function (x) { return x.length > 1; });
      }

      function row(r) { return ui.row({ title: r[0], end: r[1], sub: r[2] || '', wrap: true, titleWrap: true }); }

      // Read anew each minute: only a row that says something else is drawn again.
      function paint(d) {
        var now = parts(d), same = now.length === shown.length;
        for (var i = 0; same && i < now.length; i++) {
          same = now[i].length === shown[i].what.length;
          for (var j = 1; same && j < now[i].length; j++) same = now[i][j][0] === shown[i].what[j][0];
        }
        if (same) {
          U.each(now, function (g, i) {
            for (var j = 1; j < g.length; j++) {
              if (g[j].join('|') === shown[i].what[j].join('|')) continue;
              shown[i].list.replaceChild(row(g[j]), shown[i].list.childNodes[j - 1]);
            }
            shown[i].what = g;
          });
        } else {
          ui.clear(box);
          shown = [];
          U.each(now, function (g) {
            heading(box, g[0]);
            var l = box.appendChild(h('div', { cls: 'list boxed' }));
            for (var j = 1; j < g.length; j++) l.appendChild(row(g[j]));
            shown.push({ what: g, list: l });
          });
          weeks(d);
        }
        ui.put(foot, ui.lastTwo((d.maNow !== undefined ? 'Out is what the Kindle uses, in is what the cable gives. ' : '') + 'Read at ' + KOS.time.clock(KOS.time.of(d.now * 1000)) + ', and again each minute while this page is open.' + (d.sim ? ' Simulated figures.' : '')));
        p.refreshPager();
      }

      // What it held when full, week by week: only once that figure has moved.
      function weeks(d) {
        var f = (d.fulls || []).slice(-24), top = d['new'] || 0;
        if (!d.fullMoves || f.length < 2) return;
        U.each(f, function (x) { top = Math.max(top, x.mah); });
        heading(box, 'What it held when full');
        box.appendChild(batteryBars(f.map(function (x) { return { pct: x.mah / top * 100 }; }), [day(f[0].t), '', day(f[f.length - 1].t)]));
        box.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: ui.lastTwo('One bar a week, and one for each change. Full height is ' + mAh(top) + '.') }));
      }

      function load() {
        if (asking) return;
        asking = true;
        KOS.get('/api/system/battery/details', function (err, d) {
          asking = false;
          if (err || !d) {
            if (!shown.length) ui.put(foot, 'Couldn’t read the battery.');
            return p.refreshPager();
          }
          paint(d);
        });
      }
      ctx.show(p);
      p.onClose = KOS.time.everyMinute(function () { if (!document.body.contains(box)) return; load(); });
    },

    backup: function (ctx) {
      var p = ui.page({ title: 'Backup & restore' });
      var b = p.body;
      var KIND = { manual: 'Manual', auto: 'Automatic', update: 'Before an update', 'before-restore': 'Before a restore' };
      var opts = h('div', { cls: 'list boxed' });
      switchRow(opts, 'Back up every day', 'Keeps the last 7 automatic backups', 'autoBackup', true);
      var pushRow = ui.row({ title: 'Copy off the Kindle', sub: 'Checking…', chevron: true, onclick: function () { section(ctx, 'backuppush'); } });
      opts.appendChild(pushRow);
      function loadPush() {
        KOS.get('/api/backups/push', function (e, st) {
          var sub = pushRow.querySelector('.r-sub');
          if (sub) ui.line(sub, pushSummary(st));
        });
      }
      loadPush();
      p.onShow = function () { loadPush(); load(); }; // back from the copy page
      b.appendChild(opts);
      var now = h('button', { cls: 'btn primary block', style: 'margin-top:1.1rem', html: KOS.icon('download') + 'Back up now' });
      b.appendChild(now);
      b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'A backup holds your settings and every app’s data: notes, tasks, events, habits, journal and more. API keys are not included. Backups are files in the kindleos/backups folder, so you can also copy them to a computer over USB.' }));
      heading(b, 'Backups');
      var list = h('div');
      b.appendChild(list);

      function when(ms) {
        var d = new Date(ms + KOS.time.offsetMs); // in KindleOS's time zone
        return KOS.time.dateShort(d) + (d.getFullYear() !== KOS.time.now().getFullYear() ? ' ' + d.getFullYear() : '') + ', ' + KOS.time.clock(d);
      }
      function size(n) { return n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
      function load() {
        KOS.get('/api/backups', function (err, res) {
          ui.clear(list);
          var all = (res && res.backups) || [];
          if (err) { list.appendChild(h('div', { cls: 'muted', text: 'Couldn’t read the backups folder.' })); return; }
          if (!all.length) { list.appendChild(ui.empty('download', 'No backups yet', 'Tap Back up now, or leave daily backups on and one appears within a day.')); p.refreshPager(); return; }
          var l = h('div', { cls: 'list boxed' });
          U.each(all, function (bk) {
            l.appendChild(ui.row({
              icon: bk.kind === 'auto' ? 'refresh' : bk.kind === 'before-restore' || bk.kind === 'update' ? 'undo' : 'download',
              title: when(bk.created),
              sub: (KIND[bk.kind] || bk.kind) + ' · ' + bk.items + ' items · ' + size(bk.size),
              chevron: true,
              onclick: function () { open(bk); }
            }));
          });
          list.appendChild(l);
          p.refreshPager();
        });
      }
      function open(bk) {
        ui.menu(when(bk.created), [
          { icon: 'undo', label: 'Restore this backup', onclick: function () {
            ui.confirm('Restore this backup?', 'Settings and the data of ' + bk.apps + (bk.apps === 1 ? ' app' : ' apps') + ' go back to ' + when(bk.created) + '. What you have now is backed up first, so you can undo this.', 'Restore', function () {
              KOS.post('/api/backups/restore', { name: bk.name }, function (err) {
                if (err) { ui.alert('Restore failed', String(err.message || err)); return; }
                ui.toast('Restored');
                KOS.kvForget();
                setTimeout(function () { location.reload(); }, 800);
              });
            }, true);
          } },
          { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete this backup?', 'The file is removed from the Kindle. This can’t be undone.', 'Delete', function () {
              KOS.api('DELETE', '/api/backups/' + encodeURIComponent(bk.name), null, function (err) {
                if (err) { ui.toast('Couldn’t delete it'); return; }
                ui.toast('Deleted');
                load();
              });
            }, true);
          } }
        ]);
      }
      ui.tap(now, function () {
        now.disabled = true;
        KOS.post('/api/backups', {}, function (err, info) {
          now.disabled = false;
          if (err) { ui.alert('Backup failed', String(err.message || err)); return; }
          ui.toast('Backed up ' + info.items + ' items');
          load();
        });
      });
      load();
      ctx.show(p);
    },

    // Copy backups to a WebDAV folder or a private GitHub repository.
    // The password and token go to the secrets store and never come back.
    backuppush: function (ctx) {
      var p = ui.page({ title: 'Copy off the Kindle' });
      var b = p.body;
      var target = S.get('backupPush.target', 'off');
      b.appendChild(h('p', { cls: 'muted', style: 'margin-top:0', text: 'Keep a copy of each backup somewhere safe, so losing the Kindle doesn’t lose your notes and journal.' }));
      heading(b, 'Where');
      b.appendChild(ui.seg([{ value: 'off', label: 'Off' }, { value: 'webdav', label: 'WebDAV' }, { value: 'github', label: 'GitHub' }], target, function (v) {
        S.set('backupPush.target', v); target = v; sync();
      }));

      // a settings text field that saves on blur
      function textField(label, key, placeholder) {
        var i = ui.input(S.get(key), placeholder);
        i.setAttribute('autocapitalize', 'off');
        i.setAttribute('autocorrect', 'off');
        i.addEventListener('blur', function () { S.set(key, i.value.replace(/^\s+|\s+$/g, '')); }, false);
        return ui.field(label, i);
      }
      // a write-only secret: the field never shows the saved value
      // showHint: a token's first and last 4 characters identify it; a
      // password shows nothing
      function secretField(label, name, placeholder, showHint) {
        var i = ui.input('', placeholder, 'password');
        var f = ui.field(label, i);
        f.style.marginBottom = '0'; // the note and button belong to the field
        var note = h('div', { cls: 'small muted', style: 'margin-top:0.3rem' });
        var forget = h('button', { cls: 'btn small', style: 'margin-top:0.5rem', text: 'Forget it' });
        function show(st) {
          var set = st && st.set;
          ui.line(note, set ? 'Saved on this Kindle' + (showHint && st.hint ? ' (' + st.hint + ')' : '') + '. Type a new one to replace it.' : 'Not saved yet.');
          forget.style.display = set ? '' : 'none';
        }
        KOS.get('/api/secrets/' + name, function (e, st) { show(st); });
        i.addEventListener('blur', function () {
          var v = i.value;
          if (!v) return;
          KOS.api('PUT', '/api/secrets/' + name, { value: v }, function (e) {
            if (e) { ui.toast('Couldn’t save it'); return; } // (what was typed stays: leaving the field tries again)
            if (i.value === v) i.value = '';
            ui.toast('Saved');
            KOS.get('/api/secrets/' + name, function (e2, st) { show(st); });
          });
        }, false);
        ui.tap(forget, function () {
          KOS.api('DELETE', '/api/secrets/' + name, null, function () { show(null); ui.toast('Forgotten'); });
        });
        return h('div', { style: 'margin-bottom:1rem' }, [f, note, forget]);
      }

      var dav = h('div', null, [
        textField('Folder address', 'backupPush.url', 'https://cloud.example.com/remote.php/dav/files/me/Kindle'),
        textField('User', 'backupPush.user', ''),
        secretField('Password', 'backup-webdav-password', 'An app password is best'),
        h('p', { cls: 'small muted', text: 'Works with Nextcloud, ownCloud, most NAS boxes and other WebDAV storage. Each backup is saved as its own file.' })
      ]);
      var gh = h('div', null, [
        textField('Repository', 'backupPush.repo', 'you/kindle-backups'),
        secretField('Token', 'backup-github-token', 'github_pat_…', true),
        h('p', { cls: 'small muted', text: 'Make a private repository, then a fine-grained token with “Contents: read and write” for that repository only. Each push updates kindleos/backup.json; the history keeps every version. Public repositories are refused.' })
      ]);
      // one title for whichever target is chosen (a title at the top of a
      // wrapper would lose its margin to .section-title:first-child)
      var where = h('div', { cls: 'caps section-title' });
      b.appendChild(where);
      b.appendChild(dav);
      b.appendChild(gh);

      // the rest only matters with a target; kept as direct children of the
      // page so every section title keeps its normal top margin
      var more = [];
      function add(el) { more.push(el); b.appendChild(el); return el; }
      add(h('div', { cls: 'caps section-title', text: 'When' }));
      var al = add(h('div', { cls: 'list boxed' }));
      switchRow(al, 'Copy each new backup', 'Tries again every hour until it works', 'backupPush.auto', true);
      var go = add(h('button', { cls: 'btn primary block', style: 'margin-top:1.1rem', html: KOS.icon('upload') + 'Copy the newest backup now' }));
      var status = add(h('p', { cls: 'small muted', style: 'margin-top:0.6rem' }));
      add(h('p', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'The password and token stay on this Kindle (config/secrets.json). They are never in a backup, never shown again, and only sent to the server you set here.' }));

      function showStatus(st) { ui.line(status, pushSummary(st, true)); }
      function sync() {
        where.textContent = target === 'github' ? 'Private GitHub repository' : 'WebDAV folder';
        where.style.display = target === 'off' ? 'none' : '';
        dav.style.display = target === 'webdav' ? '' : 'none';
        gh.style.display = target === 'github' ? '' : 'none';
        U.each(more, function (el) { el.style.display = target === 'off' ? 'none' : ''; });
        if (p.refreshPager) p.refreshPager();
      }
      ui.tap(go, function () {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // save a field being typed in
        go.disabled = true;
        ui.line(status, 'Copying…');
        setTimeout(function () {
          KOS.post('/api/backups/push', {}, function (err, res) {
            go.disabled = false;
            if (err) { ui.line(status, String(err.message || err)); return; }
            showStatus(res.status);
            ui.toast(res.ok ? 'Copied' : 'Not copied');
          });
        }, 300); // let the blur's save land first
      });
      KOS.get('/api/backups/push', function (e, st) { showStatus(st); });
      sync();
      ctx.show(p);
    },

    // What the Kindle's memory holds, and the choice to stop Amazon's
    // programs while KindleOS is open (kernel/stock.go).
    memory: function (ctx) {
      var p = ui.page({ title: 'Memory' });
      var b = p.body, stats = h('div'), fault = h('p', { cls: 'small', style: 'margin-top:0.6rem;display:none' });
      b.appendChild(stats);
      heading(b, 'Free memory');
      var l = h('div', { cls: 'list boxed' });
      var sw = ui.switchEl(S.get('freeMemory', true), function (v) {
        KOS.post('/api/stock', { on: v }, function (err, st) {
          if (err) { sw.setOn(!v); return ui.alert('Couldn’t change it', err.message); }
          S.apply({ freeMemory: v });
          draw(st);
        });
      });
      l.appendChild(ui.row({ title: 'Stop Amazon’s Home', sub: 'While KindleOS is open', end: sw, endCls: 'narrow' }));
      b.appendChild(l);
      b.appendChild(fault);
      b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'KindleOS gets the memory of Amazon’s programs, about half of what the Kindle has, and they stay stopped for as long as KindleOS is open. Going back to the Kindle then takes about a minute. Nothing is removed: restarting the Kindle brings everything back.' }));
      heading(b, 'Amazon’s programs');
      var parts = h('div', { cls: 'list boxed' });
      b.appendChild(parts);
      function stat(label, n) {
        return h('div', null, [h('div', { cls: 'card stat' }, [h('b', { text: n ? String(n) : n === 0 ? '0' : '—' }), h('div', { cls: 'caps', text: label })])]);
      }
      function words(x) {
        if (x.state === 'stopped') return x.mb ? 'Freed ' + x.mb + ' MB' : 'Not running';
        if (x.state === 'stays') return 'Stays: ' + x.why;
        if (x.state === 'absent') return 'Not running';
        return 'Holds ' + x.mb + ' MB';
      }
      var last = '';
      function draw(st) {
        var key = JSON.stringify(st);
        if (key === last) return; // nothing new to draw on the E-Ink
        last = key;
        ui.clear(stats);
        stats.appendChild(h('div', { cls: 'cols' }, [stat('MB free', st && st.availMB), stat('MB in all', st && st.totalMB), stat('MB freed', st && st.freedMB)]));
        ui.clear(parts);
        U.each(st && st.parts || [], function (x) {
          var now = st.busy && st.step === x.name ? (st.busy === 'starting' ? 'Starting' : 'Stopping') :
            { stopped: 'Stopped', stays: 'Running', absent: 'Off' }[x.state] || 'Running';
          parts.appendChild(ui.row({ title: x.name, sub: words(x), wrap: x.state === 'stays', end: now }));
        });
        ui.line(fault, st && st.fault || '');
        fault.style.display = st && st.fault ? '' : 'none';
        if (st && sw) sw.setOn(st.on);
        p.refreshPager();
      }
      function load() {
        KOS.get('/api/stock', function (err, st) {
          if (err || !st) { ui.clear(stats); stats.appendChild(h('div', { cls: 'muted', text: 'Couldn’t read the memory.' })); return p.refreshPager(); }
          draw(st);
        });
      }
      KOS.events.on('stock', draw);
      p.onClose = function () { KOS.events.off('stock', draw); };
      p.onShow = load;
      draw(null);
      load();
      ctx.show(p);
    },

    advanced: function (ctx) {
      var p = ui.page({ title: 'Advanced' });
      var b = p.body;
      var l = h('div', { cls: 'list boxed' });
      switchRow(l, 'Full screen', 'Hide the Kindle’s own status bar while KindleOS is open', 'fullScreen', true);
      switchRow(l, 'Stay on top', 'KindleOS comes back over the Kindle’s own Home (beta)', 'sticky', false);
      l.appendChild(bootRow());
      l.appendChild(ui.row({ title: 'Memory', sub: S.get('freeMemory', true) ? 'Amazon’s programs stay stopped while KindleOS is open' : 'What is free, and how to free more', chevron: true, onclick: function () { section(ctx, 'memory'); } }));
      b.appendChild(l);
      heading(b, 'Danger zone');
      b.appendChild(h('button', { cls: 'btn block', text: 'Run setup again', onclick: function () { S.set('setupDone', false); KOS.shell.launch('welcome'); } }));
      b.appendChild(h('button', { cls: 'btn block', text: 'Reset all settings', onclick: function () {
        ui.confirm('Reset settings?', 'Theme, Home, lock screen, your name and every other preference go back to defaults, and setup runs again. Your notes, tasks, backups and apps are kept.', 'Reset', function () {
          KOS.post('/api/settings/reset', {}, function () { location.reload(); });
        }, true);
      } }));
      b.appendChild(h('button', { cls: 'btn block', text: 'Reload KindleOS', onclick: function () { location.reload(); } }));
      b.appendChild(h('button', { cls: 'btn block danger', text: 'Restart Kindle', onclick: function () {
        ui.confirm('Restart the Kindle?', 'It takes about a minute.', 'Restart', function () { KOS.post('/api/system/reboot', {}); }, true);
      } }));
      ctx.show(p);
    }
  };

  // Start with the Kindle: one small job in the Kindle's system folder
  // (kernel/boot.go), so it asks before it writes there.
  function bootRow() {
    var row, sw = ui.switchEl(false, function (v) {
      if (!v) return put(false);
      sw.setOn(false); // until it's done
      ui.confirm('Start with the Kindle?', 'After a restart, KindleOS opens by itself. This adds one small file to the Kindle’s system folder. Nothing of Amazon’s is changed, and turning it off removes the file.', 'Turn on', function () { put(true); });
    });
    function sub(st) {
      return st.held === 'tries' ? 'Waiting: its last starts didn’t go well. Turn it off and on to try again.' :
        st.held === 'file' ? 'Waiting: the file NOBOOT is in the kindleos folder' : 'Open KindleOS after a restart (beta)';
    }
    function show(st) { sw.setOn(st.on); ui.line(row.querySelector('.r-sub'), sub(st)); }
    function put(v) {
      KOS.post('/api/boot', { on: v }, function (err, st) {
        if (err) { sw.setOn(!v); return ui.alert('Couldn’t change it', err.message); }
        show(st);
        ui.toast(v ? 'KindleOS starts with the Kindle' : 'KindleOS no longer starts by itself');
      });
    }
    row = ui.row({ title: 'Start with the Kindle', sub: 'Open KindleOS after a restart (beta)', wrap: true, end: sw, endCls: 'narrow' });
    KOS.get('/api/boot', function (err, st) { if (!err && st) show(st); });
    return row;
  }

  // one category: its name, and a switch for every app
  function categoryPage(ctx, id) {
    var me = null;
    U.each(KOS.cats.list(), function (c) { if (c.id === id) me = c; });
    if (!me) return;
    var p = ui.page({ title: me.name, actions: [
      { icon: 'edit', label: 'Rename', onclick: function () {
        ui.prompt('Rename the category', { value: KOS.cats.name(id), placeholder: 'Name', max: KOS.cats.MAX, check: function (v) { return KOS.cats.wrong(v, id); } }, function (v) {
          KOS.cats.rename(id, v);
          p.setTitle(KOS.cats.name(id));
        });
      } },
      me.own && { icon: 'trash', label: 'Delete', onclick: function () {
        ui.confirm('Delete \u201c' + KOS.cats.name(id) + '\u201d?', 'Its apps go back to the categories they came with. No app is removed.', 'Delete', function () { KOS.cats.remove(id); ctx.back(); }, true);
      } }
    ].filter(function (a) { return a; }) });
    p.body.appendChild(h('p', { cls: 'muted', text: 'An app is in one category at a time: switch it on here and it leaves the other.' }));
    // those already here first; the order stays while switches change
    var mine = KOS.cats.apps(id), l = h('div', { cls: 'list boxed' });
    U.each(mine.concat(KOS.apps.list(function (a) { return mine.indexOf(a) < 0; })), function (a) {
      var row = ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, sub: ' ', endCls: 'narrow', end: ui.switchEl(mine.indexOf(a) > -1, function (on) {
        // switched off where it belongs by itself: only All has it then
        KOS.cats.put(a, on ? id : KOS.cats.usual(a) === id ? 'none' : '');
        where();
      }) });
      function where() {
        var c = KOS.cats.of(a);
        row.querySelector('.r-sub').textContent = c === id ? 'Here' : c === 'none' ? 'Only in All' : 'In ' + KOS.cats.name(c);
      }
      where();
      l.appendChild(row);
    });
    p.body.appendChild(l);
    ctx.show(p);
  }

  function arrangeApps(ctx) {
    // as Home shows them: the arranged apps still there (each once), then any
    // app added since (a Store install) in the usual order, so none is missing
    var order = [];
    U.each(S.get('homeApps') || [], function (id) { if (KOS.apps.get(id) && order.indexOf(id) < 0) order.push(id); });
    U.each(KOS.apps.list(), function (a) { if (order.indexOf(a.id) < 0) order.push(a.id); });
    var p = ui.page({ title: 'Arrange apps', actions: [{ text: 'Done', onclick: function () { S.set('homeApps', order); ctx.back(); } }] });
    var l = h('div', { cls: 'list' });
    function render() {
      ui.clear(l);
      U.each(order, function (id, i) {
        var a = KOS.apps.get(id);
        if (!a) return;
        var ctrls = h('span', {}, [
          h('button', { cls: 'btn-ic', html: KOS.icon('up'), 'aria-label': 'Move up', onclick: function (e) { e.stopPropagation(); move(i, -1); } }),
          h('button', { cls: 'btn-ic', html: KOS.icon('down'), 'aria-label': 'Move down', onclick: function (e) { e.stopPropagation(); move(i, 1); } })
        ]);
        l.appendChild(ui.row({ left: h('span', { html: KOS.appIcon(a) }), title: a.name, end: ctrls }));
      });
      p.refreshPager();
    }
    function move(i, d) {
      var j = i + d;
      if (j < 0 || j >= order.length) return;
      var t = order[i]; order[i] = order[j]; order[j] = t;
      render();
    }
    p.body.appendChild(l);
    render();
    ctx.show(p);
  }
})(window.KOS);

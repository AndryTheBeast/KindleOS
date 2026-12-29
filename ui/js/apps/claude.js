/*
 * Claude — Claude Code on your computer, from the Kindle.
 *
 * Nothing here talks to Anthropic. kosbridge (bridge/) runs on your computer,
 * where Claude Code is signed in with your own account; it answers chat with
 * `claude -p` and relays your Claude Code sessions and their permission
 * requests. The kernel pairs with the bridge and proxies /api/claude/b/* to
 * it, so this page never holds the bridge token.
 *
 * Tabs: Chat · Sessions · Approvals · Tasks
 * State arrives by long-poll (/state?since=v); views update in place and the
 * streaming reply is redrawn at most every ~1.2 s to spare the E-Ink panel.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;
  var B = '/api/claude/b', following = null; // following: ends the look at an answer whose page was left

  var css =
    '.cl-tabs{padding:0.7rem 1.1rem 0.5rem}' +
    '.cl-pane{padding:0.2rem 1.1rem 1.2rem}' +
    '.cl-note{border:2px dashed #000;border-radius:0.55rem;padding:0.7rem 0.9rem;margin-bottom:0.8rem}' +
    '.cl-appr{border:2px solid #000;border-radius:0.55rem;margin-bottom:0.8rem;overflow:hidden}' +
    '.cl-appr .cl-ah{background:#000;color:#fff;border-radius:0.45rem 0.45rem 0 0;font-weight:bold;padding:0.35rem 0.9rem;font-size:0.8rem}' +
    '.cl-appr .cl-ab{padding:0.7rem 0.9rem}' +
    '.cl-appr pre{font-family:"Courier New",monospace;font-size:0.8rem;line-height:1.4;white-space:pre-wrap;word-wrap:break-word;margin:0.3rem 0 0.7rem;max-height:11.2em;overflow:hidden}' +
    '.cl-st{display:inline-block;border:2px solid #000;border-radius:0.4rem;padding:0 0.35rem;font-size:0.72rem;font-weight:bold;text-transform:uppercase;vertical-align:middle}' +
    '.cl-st.working{background:#000;color:#fff}' +
    '.cl-st.waiting{border-style:dashed}' +
    '.cl-bars{display:table;width:100%;table-layout:fixed;height:5rem;margin-top:0.4rem}' +
    '.cl-bars>div{display:table-cell;vertical-align:bottom;text-align:center;font-size:0.72rem}' +
    '.cl-bars i{display:block;margin:0 auto 0.2rem;width:60%;background:#000}' +
    '.cl-typing{color:#444;font-style:italic}' +
    '.cl-step .r-title{font-weight:normal;white-space:normal}' +
    '.cl-code{font-family:"Courier New",monospace;font-weight:bold;border:2px solid #000;border-radius:0.4rem;padding:0.1rem 0.4rem}' +
    'body.t-ink .cl-note,body.t-ink .cl-appr,body.t-ink .cl-st,body.t-ink .cl-code{border-color:#fff}' +
    'body.t-ink .cl-appr .cl-ah,body.t-ink .cl-st.working{background:#fff;color:#000}' +
    'body.t-ink .cl-bars i{background:#fff}' +
    'body.t-ink .cl-typing{color:#bbb}' +
    // what a reply did on the Kindle, above its text
    '.cl-did{font-size:0.85rem;margin:0 0 0.5rem}' +
    '.cl-did div{padding:0.1rem 0 0.1rem 1.5rem;position:relative}' +
    '.cl-did svg{position:absolute;left:0;top:0.15rem;width:1.05rem;height:1.05rem}' +
    // (the confirm dialog's styles are with the dialog, in claudetools.js: the computer's chat shows it too)
    '';
  var styled = false;
  function injectStyle() {
    if (styled) return;
    styled = true;
    var st = document.createElement('style');
    st.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(st);
  }

  function ago(ms) {
    if (!ms) return '';
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'just now';
    return dur(ms) + ' ago';
  }
  // how long since ms, without "ago": "5 min", "2 h", "3 d"
  function dur(ms) {
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'under a minute';
    if (s < 3600) return Math.floor(s / 60) + ' min';
    if (s < 86400) return Math.floor(s / 3600) + ' h';
    return Math.floor(s / 86400) + ' d';
  }
  var stateWord = { working: 'Working', waiting: 'Needs you', idle: 'Idle', ended: 'Ended' };

  // ------------------------------------------------------------ connect

  // The computer is found on the Wi-Fi (kernel/bridgelook.go), so only the
  // code is typed. Its address can be typed too: Tailscale, or a network that
  // lets nobody look around.
  // o: the page's own words, for another guest of the same computer (the
  // local AI: computer.js) {title, head, text, icon}.
  function connectPage(ctx, onDone, o) {
    o = o || {};
    var p = ui.page({ title: o.title || 'Connect Claude' });
    var b = p.body;
    b.appendChild(h('h2', { text: o.head || 'Claude runs on your computer' }));
    b.appendChild(h('p', { cls: 'muted', style: 'margin:0.4rem 0 1rem', text: o.text ||
      'kosbridge, a small program there, uses Claude Code with your own sign-in: no API key, and nothing about your account on the Kindle.' }));
    var steps = h('div', { cls: 'list boxed', style: 'margin-bottom:1.1rem' });
    U.each([
      ['1', 'On your computer, download kosbridge from the KindleOS releases page and open it.'],
      ['2', 'It shows a 6\u2011digit code: type it here. Both on the same Wi\u2011Fi.']
    ], function (s) {
      steps.appendChild(ui.row({ left: h('span', { cls: 'badge', text: s[0] }), title: s[1], wrap: true, cls: 'cl-step' }));
    });
    b.appendChild(steps);
    b.appendChild(h('div', { cls: 'caps section-title', text: 'Your computer' }));
    var where = h('div', { style: 'margin-bottom:1.1rem' });
    b.appendChild(where);
    var addr = ui.input(KOS.settings.get('claude.bridge', '') || '', '192.168.1.20:8018');
    var code = ui.input('', '123456', 'tel'); // digits only: the keyboard opens on 123
    code.setAttribute('maxlength', '6');
    var typed = false, pick = '', mine = false, st = { looking: true, found: [] }, drawn = '';

    function draw() {
      // (only what changed: the list comes in while somebody types the code)
      var sig = JSON.stringify([typed, pick, st]);
      if (sig === drawn) return;
      drawn = sig;
      ui.clear(where);
      if (typed) {
        where.appendChild(ui.field('Address', addr));
        where.appendChild(h('button', { cls: 'btn block cl-find', html: KOS.icon('search') + 'Look on the Wi\u2011Fi', onclick: function () { typed = false; look(); } }));
        return p.refreshPager();
      }
      var l = h('div', { cls: 'list boxed ticks' });
      U.each(st.found, function (c) {
        l.appendChild(ui.row({ left: h('span', { cls: 'check round' + (c.address === pick ? ' on' : ''), html: KOS.icon('check'), role: 'radio' }),
          title: c.host || 'A computer', titleWrap: true, sub: c.address + (c.open ? '' : ', no code yet'), onclick: function () { pick = c.address; mine = true; draw(); } }));
      });
      if (!st.found.length) {
        l.appendChild(ui.row(st.looking ? { icon: 'wifi', title: 'Looking on your Wi\u2011Fi\u2026', sub: 'It takes a few seconds' }
          : { icon: 'wifiOff', title: 'No computer found', sub: 'Is kosbridge open on it, on the same Wi\u2011Fi?', wrap: true }));
      }
      if (!st.looking) l.appendChild(ui.row({ icon: 'refresh', title: 'Look again', onclick: look }));
      l.appendChild(ui.row({ icon: 'keyboard', title: 'Type the address', chevron: true, onclick: function () { typed = true; draw(); } }));
      where.appendChild(l);
      p.refreshPager();
    }
    function take(s) {
      if (!s || !s.found) return;
      st = s;
      var there = false;
      U.each(s.found, function (c) { if (c.address === pick) there = true; });
      // The one that shows a code; the only one in any case, once all have had
      // their time to answer. A choice made by hand stays.
      if (!there || !mine) {
        mine = false;
        pick = s.found.length && (s.found[0].open || s.found.length === 1 && !s.looking) ? s.found[0].address : '';
      }
      draw();
    }
    function look() {
      st = { looking: true, found: [] };
      draw();
      KOS.post('/api/claude/find', {}, function (err, s) { take(err ? { looking: false, found: [] } : s); });
    }
    KOS.events.on('bridges', take);
    p.onClose = function () { KOS.events.off('bridges', take); };
    // the kernel keeps the last bridge address (pairing saves it there, not in
    // this page's copy of the settings): offer it again after a disconnect
    KOS.get('/api/claude/status', function (err, s) {
      if (!err && s && s.bridge && !addr.value) addr.value = s.bridge;
    });
    look();

    b.appendChild(ui.field('Pairing code', code));
    var go = h('button', { cls: 'btn primary block', html: KOS.icon(o.icon || 'sparkle') + 'Connect' });
    b.appendChild(go);
    b.appendChild(h('p', { cls: 'small muted', style: 'margin-top:0.9rem', text:
      'A code lasts 10 minutes and works once. \u201cNew code\u201d on the computer makes another.' }));
    ui.tap(go, function () {
      var to = typed ? addr.value.replace(/\s/g, '') : pick;
      if (!to && typed) return ui.need(addr, 'Enter the address kosbridge shows');
      if (!to) return ui.toast(st.found.length ? 'Choose your computer first' : st.looking ? 'Still looking for your computer' : 'No computer found yet: look again, or type its address');
      if (!code.value.replace(/\s/g, '')) return ui.need(code, 'Enter the 6\u2011digit code kosbridge shows');
      go.disabled = true;
      go.innerHTML = 'Connecting\u2026';
      KOS.post('/api/claude/pair', { address: to, code: code.value }, function (err) {
        go.disabled = false;
        go.innerHTML = KOS.icon(o.icon || 'sparkle') + 'Connect';
        if (err) return ui.alert('Couldn\u2019t connect', err.message);
        ui.toast('Connected to your computer');
        onDone();
      }, { timeout: 15000 });
    });
    return p;
  }

  /** The page that pairs this Kindle with a computer: onDone() once it is. */
  KOS.connectComputer = function (ctx, onDone, o) { injectStyle(); return connectPage(ctx, onDone, o); };

  // ------------------------------------------------------------ main

  KOS.apps.register({
    id: 'claude', name: 'Claude', icon: 'sparkle', category: 'ai',
    description: 'Claude Code on your computer: chat, sessions and approvals',
    open: function (ctx) {
      injectStyle();
      KOS.get('/api/claude/status', function (err, st) {
        if (!err && st && st.paired) return ctx.show(mainPage(ctx));
        ctx.show(connectPage(ctx, function () { ctx.replace(mainPage(ctx)); }));
      });
    }
  });

  function mainPage(ctx) {
    var S = null;              // last state from the bridge
    var tab = ctx.params.tab || 'chat';
    var alive = true, polling = null, offline = false;

    var p = ui.page({ title: 'Claude', subtitle: 'connecting…', padded: false });
    var tabsBox = h('div', { cls: 'cl-tabs' });
    var pane = h('div', { cls: 'cl-pane' });
    p.body.appendChild(tabsBox);
    p.body.appendChild(pane);

    // Composer (chat tab only): pinned to the bottom of the page.
    var input = h('textarea', { cls: 'input', placeholder: 'Message Claude…', rows: 2 });
    var sendBtn = h('button', { cls: 'btn-ic', html: KOS.icon('send'), 'aria-label': 'Send' });
    var composer = ui.composer(p, input, sendBtn);
    composer.show(false);
    if (ctx.params.draft) { // words to go on with (Ask's "Go on in Claude"): sent when you say so
      input.value = String(ctx.params.draft);
      ctx.params.draft = null;
      setTimeout(composer.grow, 400);
    }

    function setActions() {
      var away = S && S.away;
      p.setActions([
        { icon: away ? 'bell' : 'pin', on: !!away, label: away ? 'Away is on' : 'Away is off', onclick: toggleAway },
        { icon: 'more', label: 'More', onclick: moreMenu }
      ]);
    }
    function subtitle() {
      if (offline) return 'bridge offline';
      if (!S) return 'connecting…';
      // (what it does first: with little room the computer's name goes, not that it is thinking)
      return (S.busy ? 'thinking · ' : '') + (S.away ? 'away · ' : '') + (S.host || 'computer');
    }

    function api(method, path, body, cb) {
      KOS.api(method, B + path, body, function (err, d) {
        // (kosbridge puts a word for programs first: “busy: stop the answer first”)
        if (err) ui.toast(ui.said(err.message.replace(/^busy: */, '')));
        if (cb) cb(err, d);
      }, { timeout: 20000 });
    }

    function toggleAway() {
      var on = !(S && S.away);
      api('POST', '/away', { on: on }, function (err) {
        if (!err) ui.toast(on ? 'Away: permission requests will come to the Kindle' : 'At the desk: Claude Code asks on the computer');
      });
    }

    function moreMenu() {
      ui.menu('Claude', [
        { icon: 'plus', label: 'New chat', onclick: function () {
          if (S && S.busy) return ui.toast('Wait for the answer, or stop it first');
          api('POST', '/chat/new', {});
        } },
        { icon: S && S.away ? 'pin' : 'bell', label: S && S.away ? 'I’m at the desk (Away off)' : 'I’m away (send approvals here)', onclick: toggleAway },
        { icon: toolsOn() ? 'lock' : 'unlock', label: toolsOn() ? 'Stop Claude using my tasks, events and notes' : 'Let Claude use my tasks, events and notes', onclick: function () {
          var on = !toolsOn();
          KOS.settings.set('claude.tools', on);
          ui.toast(on ? 'Claude can read your tasks, events and notes, and asks before changing them' : 'Claude can no longer see your tasks, events and notes');
        } },
        { icon: 'info', label: 'How this works', onclick: function () {
          ui.alert('Claude via your computer',
            'kosbridge runs Claude Code on ' + ((S && S.host) || 'your computer') + ' with your own sign-in. ' +
            'Chat answers come from "claude -p". Sessions shows the Claude Code sessions running there. ' +
            'With Away on, their permission requests wait for you here: Allow or Deny. ' +
            'Tasks hands work to a project folder you configured in kosbridge. ' +
            'Claude can read your tasks, events and notes while this app is open, and every change waits for you to confirm it here.');
        } },
        { icon: 'exit', label: 'Disconnect this Kindle', onclick: function () {
          ui.confirm('Disconnect?', 'You’ll need a new pairing code to connect again.', 'Disconnect', function () {
            // (no more asking: “not connected” would be news to the page, and its alert in the way)
            var was = polling;
            alive = false;
            polling = null;
            if (was) try { was.abort(); } catch (e) {}
            KOS.post('/api/claude/unpair', {}, function (err) {
              if (!err) return KOS.shell.back();
              if (!p.el.parentNode) return;
              alive = true;
              poll();
              ui.alert('Couldn’t disconnect', err.message);
            });
          }, true);
        } }
      ]);
    }

    // ---------------------------------------------------------- tabs

    var segEl = null;
    function buildTabs() {
      ui.clear(tabsBox);
      var n = S && S.approvals ? S.approvals.length : 0;
      segEl = ui.seg([
        { value: 'chat', label: 'Chat' },
        { value: 'sessions', label: 'Sessions' },
        { value: 'approvals', label: n ? 'Approve (' + n + ')' : 'Approve' },
        { value: 'tasks', label: 'Tasks' }
      ], tab, function (v) { tab = v; render(true); KOS.screen.changed(); });
      tabsBox.appendChild(segEl);
    }
    var lastApprovalCount = -1;

    function render(full) {
      p.setTitle('Claude', subtitle());
      setActions();
      var n = S && S.approvals ? S.approvals.length : 0;
      if (full || n !== lastApprovalCount) { buildTabs(); lastApprovalCount = n; }
      composer.show(tab === 'chat');
      if (tab === 'chat') renderChat(full);
      else if (tab === 'sessions') renderSessions();
      else if (tab === 'approvals') renderApprovals();
      else renderTasks();
      p.refreshPager();
    }

    // ---------------------------------------------------------- chat

    var chatBox = null, partialEl = null, chatCount = -1, chatSession = null, chatErr = '', partialShown = '', partialTimer = null;
    function msgEl(m) {
      var body = h('div', { cls: 'm-body' + (m.role === 'claude' ? ' md' : '') });
      if (m.role === 'claude') body.innerHTML = ui.markdown(m.text || '');
      else body.textContent = m.text;
      if (m.role === 'claude' && m.tools && m.tools.length) {
        var did = h('div', { cls: 'cl-did' });
        U.each(m.tools, function (t) { did.appendChild(h('div', { html: KOS.icon('check') + U.esc(t) })); });
        body.insertBefore(did, body.firstChild);
        if (!m.text) did.style.marginBottom = '0';
      }
      return h('div', { cls: 'msg ' + (m.role === 'claude' ? 'ai' : 'user') }, [
        h('div', { cls: 'm-who', text: m.role === 'claude' ? 'Claude' : 'You' }), body]);
    }
    function renderChat(full) {
      var c = (S && S.chat) || { messages: [] };
      var msgs = c.messages || [];
      // an error can arrive (or clear) without a new message: redraw for it too
      if (full || !chatBox || chatBox.parentNode !== pane || msgs.length !== chatCount || c.session !== chatSession || (c.error || '') !== chatErr) {
        ui.clear(pane);
        chatBox = ui.words(h('div', { cls: 'chat', style: 'padding:0' }), { page: p, from: 'Claude' });
        pane.appendChild(chatBox);
        if (!msgs.length && !(S && S.busy)) {
          chatBox.appendChild(ui.empty('sparkle', 'Ask Claude anything',
            'Answers come from Claude Code on ' + ((S && S.host) || 'your computer') + '. It can search the web' +
            ((S && S.projects && S.projects.length) ? ', read your projects (' + S.projects.join(', ') + ') and hand work to them.' : '.')));
        }
        U.each(msgs.slice(-30), function (m) { chatBox.appendChild(msgEl(m)); });
        if (c.error) chatBox.appendChild(h('div', { cls: 'cl-note', text: c.error }));
        partialEl = h('div', { cls: 'msg ai hidden' }, [h('div', { cls: 'm-who', text: 'Claude' }), h('div', { cls: 'm-body md' })]);
        chatBox.appendChild(partialEl);
        chatCount = msgs.length;
        chatSession = c.session;
        chatErr = c.error || '';
        partialShown = null;
        setTimeout(function () { p.pager && p.pager.last && p.pager.last(); }, 0);
      }
      showPartial();
      sendBtn.innerHTML = KOS.icon(S && S.busy ? 'stop' : 'send');
    }
    // Throttled: E-Ink can't keep up with token-by-token updates.
    function showPartial() {
      if (partialTimer) return;
      partialTimer = setTimeout(function () {
        partialTimer = null;
        if (!partialEl) return;
        var busy = S && S.busy, txt = (S && S.chat && S.chat.partial) || '', doing = callsDoing();
        var want = busy ? (txt + '\u0001' + doing || '\u0000') : '';
        if (want === partialShown) return;
        partialShown = want;
        U.toggleClass(partialEl, 'hidden', !busy);
        var bodyEl = partialEl.lastChild;
        var typing = '<span class="cl-typing">' + U.esc(doing || 'Thinking') + '…</span>';
        if (txt) bodyEl.innerHTML = ui.markdown(txt) + (doing ? '<p>' + typing + '</p>' : '');
        else bodyEl.innerHTML = typing;
        p.refreshPager();
        if (p.pager && p.pager.last) p.pager.last();
      }, partialShown === null ? 0 : 1200);
    }
    function send() {
      var t = input.value.replace(/^\s+|\s+$/g, '');
      if (!t) return;
      if (S && S.busy) return ui.toast('Claude is still answering');
      input.value = '';
      composer.grow();
      input.blur();
      api('POST', '/chat', { text: t }, function (err) {
        if (!err) return;
        input.value = input.value ? t + '\n' + input.value : t; // (back in the box, before what was typed since)
        composer.grow();
      });
    }
    ui.tap(sendBtn, function () {
      if (S && S.busy) api('POST', '/chat/stop', {});
      else send();
    });

    // ---------------------------------------------------------- sessions

    function renderSessions() {
      ui.clear(pane);
      var list = (S && S.sessions) || [];
      if (!list.length) {
        pane.appendChild(ui.empty('code', 'No Claude Code sessions',
          'Sessions you start on ' + ((S && S.host) || 'your computer') + ' appear here with what they are doing. ' +
          'Restart sessions that were open before kosbridge was installed.'));
      } else {
        var l = h('div', { cls: 'list bare' });
        U.each(list, function (s) {
          l.appendChild(ui.row({
            icon: s.state === 'waiting' ? 'bell' : s.state === 'working' ? 'cpu' : 'code',
            title: s.name || s.cwd || 'session',
            sub: s.last || s.prompt || '',
            end: h('span', {}, [h('span', { cls: 'cl-st ' + s.state, text: stateWord[s.state] || s.state }), h('div', { cls: 'tiny muted', style: 'margin-top:0.2rem', text: ago(s.updated) })]),
            onclick: function () { sessionSheet(s); }
          }));
        });
        pane.appendChild(l);
      }
      var usage = (S && S.usage) || [];
      if (usage.length) {
        pane.appendChild(h('div', { cls: 'caps section-title', text: 'Tool calls, last 7 days' }));
        var max = 1;
        U.each(usage, function (d) { if (d.calls > max) max = d.calls; });
        var bars = h('div', { cls: 'cl-bars' });
        U.each(usage, function (d) {
          // (not new Date('2026-12-21T12:00:00'): the Kindle's WebKit can't read that)
          var day = U.parseYmd(d.day) || new Date(NaN);
          // up to 3.6rem; a day without calls is a thin sliver, not a bar
          var hrem = Math.max(0.15, Math.round(3.6 * d.calls / max * 10) / 10);
          bars.appendChild(h('div', {}, [h('i', { style: 'height:' + hrem + 'rem' }), h('span', { text: isNaN(day) ? d.day.slice(5) : KOS.time.DAYS[day.getDay()].slice(0, 2) })]));
        });
        pane.appendChild(bars);
      }
    }
    function sessionSheet(s) {
      ui.sheet(s.name || 'Session', function (el) {
        el.appendChild(h('div', { cls: 'small muted', text: s.cwd || '' }));
        el.appendChild(h('div', { style: 'margin:0.6rem 0' }, [h('span', { cls: 'cl-st ' + s.state, text: stateWord[s.state] || s.state }), h('span', { cls: 'small muted', text: '  updated ' + ago(s.updated) })]));
        if (s.prompt) {
          el.appendChild(h('div', { cls: 'caps section-title', text: 'Last prompt' }));
          el.appendChild(h('p', { text: s.prompt }));
        }
        if (s.last) {
          el.appendChild(h('div', { cls: 'caps section-title', text: 'Last step' }));
          el.appendChild(h('p', { text: s.last }));
        }
      });
    }

    // ---------------------------------------------------------- approvals

    function renderApprovals() {
      ui.clear(pane);
      if (S && !S.away) {
        var note = h('div', { cls: 'cl-note' }, [
          h('div', { cls: 'bold', text: 'Away is off' }),
          h('div', { cls: 'small', style: 'margin:0.2rem 0 0.6rem', text: 'Claude Code asks for permission on the computer. Turn Away on and requests wait here for you instead.' }),
          h('button', { cls: 'btn small', html: KOS.icon('bell') + 'Turn Away on', onclick: toggleAway })
        ]);
        pane.appendChild(note);
      }
      var list = (S && S.approvals) || [];
      if (!list.length) {
        pane.appendChild(ui.empty('check', 'Nothing to approve', 'When a session wants to run a command or change a file, it shows up here.'));
        return;
      }
      U.each(list, function (a) {
        var deny = h('button', { cls: 'btn', text: 'Deny' });
        var allow = h('button', { cls: 'btn primary', text: 'Allow' });
        function decide(d) {
          deny.disabled = allow.disabled = true;
          api('POST', '/approve', { id: a.id, decision: d }, function (err) {
            if (err) { deny.disabled = allow.disabled = false; return; }
            ui.toast(d === 'allow' ? 'Allowed' : 'Denied');
          });
        }
        ui.tap(deny, function () { decide('deny'); });
        ui.tap(allow, function () { decide('allow'); });
        pane.appendChild(h('div', { cls: 'cl-appr' }, [
          h('div', { cls: 'cl-ah', text: (a.tool || 'Tool') + ' · ' + (a.name || 'session') }),
          h('div', { cls: 'cl-ab' }, [
            a.desc ? h('div', { cls: 'bold', style: 'margin-bottom:0.4rem', text: a.desc }) : null,
            h('pre', { text: a.summary || '' }),
            h('div', { cls: 'small muted', style: 'margin:-0.3rem 0 0.6rem', text: 'Asked ' + ago(a.at) }),
            h('div', { cls: 'btn-row' }, [deny, allow])
          ])
        ]));
      });
    }

    // ---------------------------------------------------------- tasks

    function renderTasks() {
      ui.clear(pane);
      var projects = (S && S.projects) || [];
      var add = h('button', { cls: 'btn primary block', style: 'margin:0 0 1rem', html: KOS.icon('plus') + 'New task for a project' });
      ui.tap(add, newTask);
      if (projects.length) pane.appendChild(add);
      else pane.appendChild(h('div', { cls: 'cl-note' }, [
        h('div', { cls: 'bold', text: 'No projects yet' }),
        h('div', { cls: 'small', text: 'Add project folders to “projects” in kosbridge’s config.json on the computer. Then you can hand work to Claude Code in that folder from here or from chat.' })
      ]));
      var list = (S && S.tasks) || [];
      if (!list.length) return;
      var l = h('div', { cls: 'list' });
      U.each(list.slice().reverse(), function (t) {
        l.appendChild(ui.row({
          icon: t.state === 'running' ? 'cpu' : t.state === 'done' ? 'check' : 'close',
          title: t.task, sub: t.project + ' · ' + (t.state === 'running' ? 'running for ' + dur(t.started) : t.state + ' ' + ago(t.ended)),
          chevron: true,
          onclick: function () { taskPage(t); }
        }));
      });
      pane.appendChild(l);
    }
    function newTask() {
      var projects = (S && S.projects) || [];
      function ask(project) {
        ui.prompt('Task for ' + project, { multiline: true, placeholder: 'What should Claude Code do?', ok: 'Start' }, function (v) {
          if (!v) return;
          api('POST', '/delegate', { project: project, task: v }, function (err) { if (!err) ui.toast('Started in ' + project); });
        });
      }
      if (projects.length === 1) return ask(projects[0]);
      var items = [];
      U.each(projects, function (pr) { items.push({ icon: 'folder', label: pr, onclick: function () { ask(pr); } }); });
      ui.menu('Which project?', items);
    }
    function taskPage(t) {
      var tp = ui.page({ title: t.project, subtitle: t.state });
      tp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Task' }));
      tp.body.appendChild(h('p', { text: t.task }));
      tp.body.appendChild(h('div', { cls: 'caps section-title', text: 'Result' }));
      var r = h('div', { cls: 'md' });
      r.innerHTML = t.result ? ui.markdown(t.result) : '<p class="muted">' + (t.state === 'running' ? 'Still working. Permission requests appear under Approve while Away is on.' : 'No output.') + '</p>';
      tp.body.appendChild(r);
      ui.words(tp.body, { page: tp, from: 'Claude, ' + t.project });
      ctx.show(tp);
    }

    // ---------------------------------------------------------- polling

    function poll() {
      if (!alive) return;
      var v = S ? S.v : 0;
      polling = KOS.get(B + '/state?since=' + v + '&wait=25', function (err, d, status) {
        polling = null;
        if (!alive) return;
        if (err) {
          if (status === 409 || status === 401) {
            alive = false;
            ui.alert('Not connected', err.message);
            return ctx.replace(connectPage(ctx, function () { ctx.replace(mainPage(ctx)); }));
          }
          var again = offline ? 8000 : 1500; // one missed answer isn't a computer that is off
          if (!offline) { offline = true; p.setTitle('Claude', subtitle()); }
          return setTimeout(poll, again);
        }
        var wasOffline = offline;
        offline = false;
        var first = !S;
        var prevAppr = {};
        U.each((S && S.approvals) || [], function (a) { prevAppr[a.id] = true; });
        if (d && typeof d === 'object' && d.v !== undefined) S = d;
        // A new permission request deserves attention: flash once. (By id: a
        // request answered and a new one arriving together keep the count.)
        var fresh = false;
        U.each((S && S.approvals) || [], function (a) { if (!prevAppr[a.id]) fresh = true; });
        if (!first && fresh) KOS.screen.clean();
        // (asked again before this answer is drawn: a drawing that throws, or that the Kindle's
        // browser ends after ten seconds, doesn't leave the page deaf to the computer; kos.js, KOS.events)
        setTimeout(poll, 150);
        render(first || wasOffline);
        handleCalls();
      }, { timeout: 40000 });
    }

    // ---------------------------------------------------------- KindleOS tools

    // Claude's tool calls (kosbridge relays them): reads are answered at once,
    // changes wait for the confirm dialog, one at a time.
    var T = KOS.claudeTools, seenCalls = {}, askQueue = [], asking = null;
    var OFF = 'The user has turned off Claude’s access to their KindleOS tasks, events and notes (Claude, More on the Kindle). Tell them if it matters.';
    function toolsOn() { return KOS.settings.get('claude.tools') !== false; }
    function callsDoing() {
      var c = (S && S.calls) || [];
      return c.length ? c[c.length - 1].doing || 'Working' : '';
    }
    function answer(c, a) {
      KOS.api('POST', B + '/kos/answer', { id: c.id, ok: !!a.ok, text: a.text || '', done: a.done || '' }, function () {}, { timeout: 20000 });
    }
    function handleCalls() {
      var calls = (S && S.calls) || [], live = {};
      U.each(calls, function (c) {
        live[c.id] = true;
        if (seenCalls[c.id]) return;
        seenCalls[c.id] = true;
        if (!toolsOn()) return answer(c, { ok: false, text: OFF });
        if (!T.isChange(c.tool)) return T.read(c.tool, c.args, function (a) { answer(c, a); });
        askQueue.push(c);
      });
      // calls that ended without the user (timed out, the answer was stopped)
      askQueue = askQueue.filter(function (c) { return live[c.id]; });
      if (asking && !live[asking.call.id]) {
        asking.done = true;
        asking.close();
        asking = null;
        ui.toast('Claude withdrew the request');
      }
      next();
    }
    function next() {
      if (asking || !askQueue.length || !alive) return;
      var c = askQueue.shift(), rec = { call: c, close: function () {}, done: false };
      asking = rec;
      T.change(c.tool, c.args, function (a) {
        if (rec.done) return; // withdrawn, already answered
        rec.done = true;
        if (asking === rec) asking = null;
        answer(c, a);
        setTimeout(next, 0);
      }, function (close) {
        rec.close = close;
        if (rec.done || asking !== rec) return close(); // withdrawn while the data loaded
        KOS.screen.clean(); // a dialog the user must answer: a clean full refresh
      });
    }

    // The page is left while Claude answers: the answer goes on, on the computer, and the top bar says
    // so (KOS.live.ai) until this app is opened again. What Claude wants to read is answered as ever; a
    // change waits for the page (no dialog comes over another one).
    function follow(v) {
      var on = true, fails = 0, was = '';
      function say(state) {
        if (state !== was) KOS.live.ai.set('claude', { app: 'claude', title: 'Claude', state: was = state, open: function () { KOS.shell.launch('claude'); } });
      }
      following = function () { on = false; following = null; };
      say('writing');
      (function again() {
        if (!on) return;
        KOS.get(B + '/state?since=' + v + '&wait=25', function (err, d, status) {
          if (!on) return;
          if (err) {
            // (not connected any more, or the computer is off: nothing is known of the answer)
            if (status === 409 || status === 401 || ++fails > 6) { following(); return KOS.live.ai.clear('claude'); }
            return setTimeout(again, 8000);
          }
          fails = 0;
          if (d && typeof d === 'object' && d.v !== undefined) {
            var asks = false;
            v = d.v;
            U.each(d.calls || [], function (c) {
              if (seenCalls[c.id]) return;
              if (toolsOn() && T.isChange(c.tool)) { asks = true; return; }
              seenCalls[c.id] = true;
              if (!toolsOn()) return answer(c, { ok: false, text: OFF });
              T.read(c.tool, c.args, function (a) { answer(c, a); });
            });
            if (!d.busy) { following(); return say(d.chat && d.chat.error ? 'failed' : 'done'); }
            say(asks ? 'asks' : 'writing');
          }
          setTimeout(again, 150);
        }, { timeout: 40000 });
      })();
    }

    p.onClose = function () {
      alive = false;
      var goesOn = S && S.busy && !offline && !asking && !askQueue.length;
      // nothing was changed: tell Claude instead of letting the call time out
      var left = { ok: false, text: 'The user closed the Claude app on the Kindle before answering, so nothing was changed.' };
      if (asking) { asking.done = true; asking.close(); answer(asking.call, left); asking = null; }
      U.each(askQueue, function (c) { answer(c, left); });
      askQueue = [];
      if (polling) try { polling.abort(); } catch (e) {}
      if (partialTimer) clearTimeout(partialTimer);
      if (goesOn) follow(S.v);
    };
    if (following) following();
    KOS.live.ai.clear('claude');
    render(true);
    poll();
    return p;
  }
})(window.KOS);

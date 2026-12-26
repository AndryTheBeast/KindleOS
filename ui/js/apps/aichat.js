/*
 * AI chat component — aichat.js
 *
 * The Gemini app's chat: KOS.aiChat(ctx, cfg) (Claude has its own: claude.js)
 *   cfg = { provider: 'gemini', appName, icon, secretName,
 *           keyHelp, settingModelPath, defaultModel }
 *
 * Storage (ctx.kv):
 *   convos   [{id, title, updated, model}]
 *   c-<id>   {messages: [{role: 'user'|'assistant', text, at, error?, usage?}]}
 *   prefs    {webSearch, persona, customSystem}
 *
 * Replies stream into a kernel job that we poll every 1.2 s. Each poll
 * rewrites only the last assistant bubble: one partial E-Ink refresh.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var CSS = [
    '.aic-more { float: right; width: 2.4rem; height: 1.9rem; line-height: 1.9rem; text-align: center; border-radius: 0.4rem; margin-top: -0.45rem; }',
    '.aic-more .ic { width: 1.2rem; height: 1.2rem; }',
    '.aic-more:active { background: #000; color: #fff; }',
    '.aic-think { color: #444; font-style: italic; }',
    '.aic-err { font-weight: bold; margin-top: 0.4rem; }',
    '.aic-usage { font-size: 0.8rem; color: #767676; margin-top: 0.3rem; }',
    '.aic-onb h3 { margin: 0.3rem 0 0.4rem; }',
    '.aic-onb p { margin-bottom: 0.8rem; }',
    '.aic-onb > div > .ic { width: 2rem; height: 2rem; }', // the card's own mark, not its button's icon
    '.aic-help { font-size: 0.8rem; color: #444; margin: 0.4rem 0 0.2rem; }',
    '.aic-prev { font-size: 0.8rem; color: #444; white-space: pre-wrap; word-wrap: break-word; margin-top: 0.4rem; }',
    'body.t-ink .aic-think, body.t-ink .aic-help, body.t-ink .aic-prev { color: #bbb; }',
    'body.t-ink .aic-more:active { background: #fff; color: #000; }'
  ].join('\n');

  function injectStyle() {
    if (document.getElementById('aic-style')) return;
    var s = document.createElement('style');
    s.id = 'aic-style';
    s.appendChild(document.createTextNode(CSS));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  var PERSONAS = [
    { id: 'default', name: 'Default', text: '' },
    { id: 'tutor', name: 'Tutor', text: 'Act as a patient tutor. Explain ideas step by step with simple examples, check understanding, and end with one short question for the learner.' },
    { id: 'summarizer', name: 'Summarizer', text: 'Summarize whatever the user gives you. Start with a one-sentence summary, then list the key points as short bullets. Do not add opinions.' },
    { id: 'coach', name: 'Writing coach', text: 'Act as a supportive writing coach. Give specific feedback on clarity, structure, tone and word choice, and suggest concrete rewrites of weak sentences.' },
    { id: 'translator', name: 'Translator', text: 'Act as a translator. Translate the user’s text into English; if it is already English, translate it into the language the user asks for (ask if unclear). Reply with the translation only, keeping the original formatting.' }
  ];

  function trim(s) { return String(s || '').replace(/^\s+|\s+$/g, ''); }
  function num(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function when(ts) {
    var d = new Date((ts || 0) + KOS.time.offsetMs), n = KOS.time.now();
    if (U.ymd(d) === U.ymd(n)) return KOS.time.clock(d);
    return KOS.time.dateShort(d) + (d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  function indexOf(arr, x) { for (var i = 0; i < arr.length; i++) if (arr[i] === x) return i; return -1; }

  KOS.aiChat = function (ctx, cfg) {
    injectStyle();
    var db = ctx.kv;
    var convos = db.peek('convos', []);
    if (!(convos instanceof Array)) convos = [];
    var prefs = U.extend({ webSearch: false, persona: 'default', customSystem: '' }, db.peek('prefs', {}));
    var modelNames = db.peek('modelNames', {}) || {};
    var keyState = null; // {set, hint} once known

    function savePrefs() { db.put('prefs', prefs); }
    function currentModel() { return KOS.settings.get(cfg.settingModelPath, cfg.defaultModel || '') || cfg.defaultModel || ''; }
    function modelLabel(id) { return (id && modelNames[id]) || id || ''; }
    function persona() {
      if (prefs.persona === 'custom') return { id: 'custom', name: 'Custom', text: prefs.customSystem || '' };
      for (var i = 0; i < PERSONAS.length; i++) if (PERSONAS[i].id === prefs.persona) return PERSONAS[i];
      return PERSONAS[0];
    }

    function checkKey(cb) {
      KOS.get('/api/secrets/' + cfg.secretName, function (err, d) {
        if (!err && d) keyState = { set: !!d.set, hint: d.hint || '' };
        if (cb) cb();
      });
    }

    function pasteKey(cb) {
      ui.prompt(cfg.appName + ' API key', {
        placeholder: 'Paste your API key', ok: 'Save',
        message: 'The key is stored only on this Kindle and is never shown again.'
      }, function (v) {
        v = trim(v);
        if (!v) return;
        KOS.api('PUT', '/api/secrets/' + cfg.secretName, { value: v }, function (err) {
          v = null;
          if (err) return ui.toast('Couldn’t save the key: ' + err.message);
          ui.toast('API key saved');
          checkKey(cb);
        });
      });
    }

    // ------------------------------------------------------------ conversation list

    var p = ui.page({
      title: cfg.appName,
      actions: [
        { icon: 'settings', label: 'Settings', onclick: function () { openSettings(); } },
        { icon: 'plus', label: 'New chat', onclick: function () { openChat(null); } }
      ]
    });
    p.onShow = function () { renderList(); };
    // {chat: id}: that chat at once (Ask's "Go on in Gemini"); Back is the list
    if (ctx.params && ctx.params.chat) setTimeout(function () {
      convos = db.peek('convos', []) || [];
      U.each(convos, function (c) { if (c.id === ctx.params.chat) openChat(c); });
      ctx.params.chat = null;
    }, 0);

    function saveConvos() { db.put('convos', convos); }

    function upsertConvo(meta) {
      for (var i = convos.length - 1; i >= 0; i--) if (convos[i].id === meta.id) convos.splice(i, 1);
      convos.unshift(meta);
      saveConvos();
    }

    function deleteConvo(meta) {
      for (var i = convos.length - 1; i >= 0; i--) if (convos[i].id === meta.id) convos.splice(i, 1);
      saveConvos();
      db.del('c-' + meta.id);
    }

    function onboardingCard() {
      return h('div', { cls: 'card aic-onb' }, [
        h('div', { html: KOS.icon(cfg.icon) }),
        h('h3', { text: 'Connect ' + cfg.appName }),
        h('p', { text: cfg.keyHelp }),
        h('button', { cls: 'btn primary', html: KOS.icon('keyboard') + 'Paste API key', onclick: function () { pasteKey(renderList); } })
      ]);
    }

    function convoMenu(meta) {
      ui.menu(meta.title || 'Chat', [
        { icon: 'edit', label: 'Rename', onclick: function () {
          ui.prompt('Rename chat', { value: meta.title }, function (v) {
            v = trim(v);
            if (!v) return;
            meta.title = v.slice(0, 80);
            saveConvos();
            renderList();
          });
        } },
        { icon: 'trash', label: 'Delete', onclick: function () {
          ui.confirm('Delete chat?', '\u201C' + meta.title + '\u201D will be removed from this Kindle.', 'Delete', function () { deleteConvo(meta); renderList(); }, true);
        } }
      ]);
    }

    function renderList() {
      var b = ui.clear(p.body);
      p.setTitle(cfg.appName, modelLabel(currentModel()));
      if (keyState && !keyState.set) b.appendChild(onboardingCard());
      if (!convos.length) {
        b.appendChild(ui.empty(cfg.icon, 'No chats yet', 'Ask ' + cfg.appName + ' anything. Replies are formatted for this screen.',
          { icon: 'plus', label: 'New chat', onclick: function () { openChat(null); } }));
        extras(b);
        p.refreshPager();
        return;
      }
      b.appendChild(h('button', { cls: 'btn primary block', style: 'margin:0 0 1rem', html: KOS.icon('plus') + 'New chat', onclick: function () { openChat(null); } }));
      var list = h('div', { cls: 'list' });
      var sorted = convos.slice().sort(function (a, c) { return (c.updated || 0) - (a.updated || 0); });
      U.each(sorted, function (meta) {
        var more = h('button', { cls: 'btn-ic', html: KOS.icon('more'), 'aria-label': 'More' });
        ui.tap(more, function (e) { e.stopPropagation(); convoMenu(meta); });
        list.appendChild(ui.row({
          icon: 'chat', title: meta.title || 'New chat',
          sub: when(meta.updated) + (meta.model ? '  ·  ' + modelLabel(meta.model) : ''),
          end: more, endCls: 'narrow',
          onclick: function () { openChat(meta); }
        }));
      });
      b.appendChild(list);
      extras(b);
      p.refreshPager();
    }
    // what else the app does, under the chats (cfg.extras: rows for ui.row,
    // onclick(ctx)): Gemini's "Make a background"
    function extras(b) {
      if (!cfg.extras || !cfg.extras.length) return;
      var l = h('div', { cls: 'list boxed aic-extras', style: 'margin-top:1rem' });
      U.each(cfg.extras, function (x) {
        l.appendChild(ui.row({ icon: x.icon, title: x.title, sub: x.sub, chevron: true, onclick: function () { x.onclick(ctx); } }));
      });
      b.appendChild(l);
    }

    // ------------------------------------------------------------ chat page

    function openChat(existing) {
      var isNew = !existing;
      var meta = existing || { id: U.uid(), title: 'New chat', updated: Date.now(), model: currentModel() };
      var stored = isNew ? null : db.peek('c-' + meta.id, null);
      var msgs = (stored && stored.messages instanceof Array) ? stored.messages : [];

      var running = false, jobId = null, cancelled = false, timer = null, closed = false;
      var buffer = '', offset = 0, failures = 0, aiMsg = null, aiEl = null, aiBody = null, lastH = 0;
      var usageEl = null, hintEl = null;

      var cp = ui.page({
        title: meta.title, subtitle: modelLabel(meta.model || currentModel()), padded: false,
        actions: [{ icon: 'more', label: 'Chat options', onclick: chatMenu }]
      });
      var chatEl = ui.words(h('div', { cls: 'chat' }), { from: cfg.appName, when: function () { return msgs.length > 0; } });
      cp.body.appendChild(chatEl);

      var ta = h('textarea', { cls: 'input', placeholder: 'Message ' + cfg.appName + '…' });
      var sendBtn = h('button', { cls: 'btn-ic', html: KOS.icon('send'), 'aria-label': 'Send' });
      ui.tap(sendBtn, function () { if (running) stop(); else send(); });
      var composer = ui.composer(cp, ta, sendBtn); // keeps the messages clear of it

      cp.onShow = function () { cp.setTitle(meta.title, modelLabel(meta.model || currentModel())); };
      cp.onClose = function () {
        closed = true;
        clearTimeout(timer);
        if (running) {
          if (jobId) KOS.api('DELETE', '/api/ai/jobs/' + jobId, null, null);
          cancelled = true;
          finish({ stopped: true });
        }
      };

      function scrollToEnd() {
        cp.refreshPager();
        cp.scroller.scrollTop = cp.scroller.scrollHeight;
        lastH = cp.scroller.scrollHeight;
      }

      function setRunning(on) {
        running = on;
        sendBtn.innerHTML = KOS.icon(on ? 'stop' : 'send');
        sendBtn.setAttribute('aria-label', on ? 'Stop' : 'Send');
      }

      function usageText(u) {
        if (!u) return '';
        var parts = [];
        if (u.model) parts.push(modelLabel(u.model));
        if (u.inputTokens || u.outputTokens) parts.push(num(u.inputTokens) + ' in · ' + num(u.outputTokens) + ' out tokens');
        return parts.join('  ·  ');
      }

      function bodyHtml(m) {
        var html = m.text ? ui.markdown(m.text) : '';
        if (m.local) html += '<p class="aic-usage">Worked out on this Kindle. To ask ' + U.esc(cfg.appName) + ' instead: ⋯, then Retry.</p>';
        if (m.stopped) html += '<p class="aic-usage">Stopped</p>';
        if (m.error) html += '<p class="aic-err">' + U.esc(m.error) + '</p>';
        return html || '<p class="aic-think">(empty reply)</p>';
      }

      function msgEl(m) {
        var el;
        if (m.role === 'user') {
          el = h('div', { cls: 'msg user' }, [
            h('div', { cls: 'm-who', text: 'You' }),
            h('div', { cls: 'm-body', text: m.text })
          ]);
          return el;
        }
        var more = h('button', { cls: 'aic-more', html: KOS.icon('more'), 'aria-label': 'Message options' });
        var body = h('div', { cls: 'm-body md', html: bodyHtml(m) });
        el = h('div', { cls: 'msg ai' }, [h('div', { cls: 'm-who' }, [more, cfg.appName]), body]);
        ui.tap(more, function (e) { e.stopPropagation(); messageMenu(m); });
        el.bodyEl = body;
        return el;
      }

      function showUsage(el, m) {
        if (usageEl && usageEl.parentNode) usageEl.parentNode.removeChild(usageEl);
        usageEl = null;
        var t = usageText(m.usage);
        if (!t) return;
        usageEl = h('div', { cls: 'aic-usage', text: t });
        el.appendChild(usageEl);
      }

      function renderMessages() {
        ui.clear(chatEl);
        usageEl = null; hintEl = null;
        if (!msgs.length) {
          var pers = persona();
          hintEl = ui.empty(cfg.icon, 'Ask ' + cfg.appName + ' anything',
            (pers.id !== 'default' ? 'Persona: ' + pers.name + '  ·  ' : '') + modelLabel(currentModel()) + (prefs.webSearch ? '  ·  Web search on' : ''));
          chatEl.appendChild(hintEl);
          if (keyState && !keyState.set) chatEl.appendChild(onboardingCard());
          return;
        }
        var lastAi = null, lastAiMsg = null;
        U.each(msgs, function (m) {
          var el = msgEl(m);
          chatEl.appendChild(el);
          if (m.role === 'assistant') { lastAi = el; lastAiMsg = m; }
        });
        if (lastAi && lastAiMsg === msgs[msgs.length - 1]) showUsage(lastAi, lastAiMsg);
      }

      function save() {
        meta.updated = Date.now();
        if (meta.title === 'New chat') {
          for (var i = 0; i < msgs.length; i++) {
            if (msgs[i].role === 'user' && msgs[i].text) {
              var t = trim(msgs[i].text.replace(/\s+/g, ' '));
              meta.title = t.length > 40 ? t.slice(0, 40) + '…' : t;
              break;
            }
          }
          cp.setTitle(meta.title, modelLabel(meta.model || currentModel()));
        }
        upsertConvo(meta);
        db.put('c-' + meta.id, { messages: msgs });
      }

      // Messages for the API: skip empty/failed turns, merge same-role runs,
      // and start with a user turn.
      function apiMessages() {
        var out = [];
        U.each(msgs, function (m) {
          if (m === aiMsg || !m.text) return;
          var role = m.role === 'assistant' ? 'assistant' : 'user';
          if (out.length && out[out.length - 1].role === role) out[out.length - 1].text += '\n\n' + m.text;
          else out.push({ role: role, text: m.text });
        });
        while (out.length && out[0].role !== 'user') out.shift();
        return out;
      }

      function send() {
        if (running) return;
        var text = trim(ta.value);
        if (!text) return ui.need(ta, 'Type a message first');
        // a sum, an equation or a graph: worked out right here (Retry asks the AI)
        var here = KOS.graph.reply(text);
        if (!here && keyState && !keyState.set) {
          return pasteKey(function () { if (keyState && keyState.set) send(); });
        }
        ta.value = '';
        composer.grow();
        try { ta.blur(); } catch (e) {}
        if (hintEl && hintEl.parentNode) { ui.clear(chatEl); hintEl = null; }
        var m = { role: 'user', text: text, at: Date.now() };
        msgs.push(m);
        chatEl.appendChild(msgEl(m));
        save();
        if (here) {
          var am = { role: 'assistant', text: here, at: Date.now(), local: true };
          msgs.push(am);
          chatEl.appendChild(msgEl(am));
          save();
          return scrollToEnd();
        }
        start();
      }

      function start() {
        var req = apiMessages();
        if (!req.length || req[req.length - 1].role !== 'user') return ui.toast('Nothing to send');
        if (usageEl && usageEl.parentNode) usageEl.parentNode.removeChild(usageEl);
        usageEl = null;
        aiMsg = { role: 'assistant', text: '', at: Date.now() };
        msgs.push(aiMsg);
        aiEl = msgEl(aiMsg);
        aiBody = aiEl.bodyEl;
        aiBody.innerHTML = '<p class="aic-think">Thinking…</p>';
        chatEl.appendChild(aiEl);
        buffer = ''; offset = 0; failures = 0; jobId = null; cancelled = false;
        setRunning(true);
        scrollToEnd();

        var model = currentModel();
        meta.model = model;
        KOS.post('/api/ai/chat', {
          provider: cfg.provider, model: model, system: system(req[req.length - 1].text),
          messages: req, webSearch: !!prefs.webSearch
        }, function (err, d) {
          if (closed && !running) return;
          if (err || !d || !d.id) return finish({ error: err ? err.message : 'No reply from the KindleOS service' });
          jobId = d.id;
          if (d.model) meta.model = d.model;
          if (cancelled) {
            KOS.api('DELETE', '/api/ai/jobs/' + jobId, null, null);
            return;
          }
          schedule();
        }, { timeout: 60000 });
      }

      // the persona, and how to draw a graph when the message is about one
      function system(asked) {
        var t = persona().text || '';
        if (!/\b(graph|plot|curve|function|equation|parabola|derivative|integral)s?\b/i.test(asked)) return t;
        return (t ? t + '\n\n' : '') + 'To show a graph, write a fenced code block marked graph with one function of x on each line (four at most), such as sin(x)/x, and optionally a last line like "x: -5 to 5". The screen draws it.';
      }

      function schedule() {
        clearTimeout(timer);
        timer = setTimeout(poll, 1200);
      }

      function poll() {
        if (!running || !jobId) return;
        KOS.get('/api/ai/jobs/' + jobId + '?from=' + offset, function (err, d) {
          if (!running || closed) return;
          if (err || !d) {
            failures++;
            if (failures > 6) return finish({ error: err ? err.message : 'Lost the reply' });
            return schedule();
          }
          failures = 0;
          if (typeof d.length === 'number') offset = d.length;
          if (d.text) {
            buffer += d.text;
            // one partial refresh: only the last bubble changes
            aiBody.innerHTML = ui.markdown(buffer);
            if (cp.scroller.scrollHeight > lastH + cp.scroller.clientHeight / 2) {
              lastH = cp.scroller.scrollHeight;
              cp.refreshPager();
            }
          }
          if (d.done) finish(d);
          else schedule();
        });
      }

      function stop() {
        if (!running) return;
        cancelled = true;
        if (jobId) KOS.api('DELETE', '/api/ai/jobs/' + jobId, null, null);
        finish({ stopped: true });
      }

      function finish(d) {
        clearTimeout(timer);
        if (!aiMsg) return;
        var m = aiMsg, el = aiEl;
        aiMsg = null; aiEl = null;
        setRunning(false);
        m.text = buffer;
        if (d.stopped) m.stopped = true;
        else if (d.error) m.error = d.error;
        if (d.inputTokens || d.outputTokens || d.model) {
          m.usage = { model: d.model || meta.model, inputTokens: d.inputTokens || 0, outputTokens: d.outputTokens || 0 };
          if (d.model) meta.model = d.model;
        }
        save();
        if (closed) return;
        if (el && el.bodyEl) {
          el.bodyEl.innerHTML = bodyHtml(m);
          showUsage(el, m);
        }
        cp.setTitle(meta.title, modelLabel(meta.model));
        scrollToEnd();
      }

      function copyToNotes(m) {
        var notesDb = KOS.kv('notes');
        notesDb.get('items', function (err, arr) {
          if (!(arr instanceof Array)) arr = [];
          var first = trim(m.text.split('\n')[0].replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, ''));
          var now = Date.now();
          arr.push({
            id: U.uid(), title: (first || cfg.appName + ' reply').slice(0, 60), body: m.text,
            pinned: false, tags: ['ai'], created: now, updated: now
          });
          notesDb.put('items', arr, function (e) { ui.toast(e ? 'Couldn’t save to Notes' : 'Copied to Notes'); });
        }, []);
      }

      function retry(m) {
        if (running) return;
        var i = indexOf(msgs, m);
        if (i < 0) return;
        msgs = msgs.slice(0, i);
        while (msgs.length && msgs[msgs.length - 1].role !== 'user') msgs.pop();
        if (!msgs.length) return ui.toast('Nothing to retry');
        renderMessages();
        start();
      }

      function messageMenu(m) {
        if (running && m === aiMsg) return ui.toast('Wait for the reply, or tap Stop');
        ui.menu('Message', [
          m.text && { icon: 'notes', label: 'Copy to Notes', onclick: function () { copyToNotes(m); } },
          { icon: 'refresh', label: 'Try again', onclick: function () { retry(m); } },
          { icon: 'trash', label: 'Delete', onclick: function () {
            if (running) return ui.toast('Wait for the reply first');
            var i = indexOf(msgs, m);
            if (i < 0) return;
            msgs.splice(i, 1);
            save();
            renderMessages();
            cp.refreshPager();
          } }
        ]);
      }

      function chatMenu() {
        ui.menu(meta.title, [
          { icon: 'edit', label: 'Rename chat', onclick: function () {
            ui.prompt('Rename chat', { value: meta.title }, function (v) {
              v = trim(v);
              if (!v) return;
              meta.title = v.slice(0, 80);
              cp.setTitle(meta.title, modelLabel(meta.model || currentModel()));
              if (msgs.length) upsertConvo(meta);
            });
          } },
          { icon: 'plus', label: 'New chat', onclick: function () { if (running) stop(); ctx.back(); openChat(null); } },
          { icon: 'settings', label: 'Settings', onclick: function () { openSettings(); } },
          msgs.length && { icon: 'trash', label: 'Delete chat', onclick: function () {
            ui.confirm('Delete chat?', '\u201C' + meta.title + '\u201D will be removed from this Kindle.', 'Delete', function () {
              if (running) stop();
              deleteConvo(meta);
              ctx.back();
            }, true);
          } }
        ]);
      }

      renderMessages();
      ctx.show(cp);
      scrollToEnd();
      if (!isNew) {
        db.get('c-' + meta.id, function (err, v) {
          if (running || closed || !v || !(v.messages instanceof Array)) return;
          if (JSON.stringify(v.messages) === JSON.stringify(msgs)) return;
          msgs = v.messages;
          renderMessages();
          scrollToEnd();
        }, null);
      }
    }

    // ------------------------------------------------------------ settings

    function openSettings() {
      var sp = ui.page({ title: cfg.appName + ' settings' });
      sp.onShow = function () { render(); };

      function section(t) { return h('div', { cls: 'caps section-title', text: t }); }

      function render() {
        var b = ui.clear(sp.body);

        b.appendChild(section('API key'));
        var keyList = h('div', { cls: 'list boxed' });
        var set = keyState && keyState.set;
        keyList.appendChild(ui.row({
          icon: 'lock', title: set ? 'Key saved' : (keyState ? 'No key yet' : 'Checking…'),
          sub: set ? (keyState.hint ? 'Ends like ' + keyState.hint : 'Stored on this Kindle') : 'Needed to chat',
          end: set ? 'Change' : 'Add', chevron: true,
          onclick: function () { pasteKey(render); }
        }));
        if (set) {
          keyList.appendChild(ui.row({
            icon: 'trash', title: 'Remove key', sub: 'Chats stay on this Kindle',
            onclick: function () {
              ui.confirm('Remove API key?', cfg.appName + ' will stop working until you add a key again.', 'Remove', function () {
                KOS.api('DELETE', '/api/secrets/' + cfg.secretName, null, function (err) {
                  if (err) return ui.toast('Couldn’t remove the key');
                  keyState = { set: false, hint: '' };
                  ui.toast('Key removed');
                  render();
                });
              }, true);
            }
          }));
        }
        b.appendChild(keyList);
        b.appendChild(h('div', { cls: 'aic-help', text: cfg.keyHelp }));

        b.appendChild(section('Model'));
        var ml = h('div', { cls: 'list boxed' });
        ml.appendChild(ui.row({
          icon: 'cpu', title: modelLabel(currentModel()) || 'Default', sub: modelLabel(currentModel()) !== currentModel() ? currentModel() : 'Tap to choose another',
          chevron: true, onclick: openModels
        }));
        b.appendChild(ml);

        b.appendChild(section('Replies'));
        var rl = h('div', { cls: 'list boxed' });
        rl.appendChild(ui.row({
          icon: 'globe', title: 'Web search',
          sub: 'Ground answers with Google Search',
          end: ui.switchEl(!!prefs.webSearch, function (on) { prefs.webSearch = on; savePrefs(); })
        }));
        var pers = persona();
        rl.appendChild(ui.row({
          icon: 'user', title: 'Persona', sub: pers.name, chevron: true, onclick: choosePersona
        }));
        b.appendChild(rl);
        if (pers.id === 'custom' && pers.text) b.appendChild(h('div', { cls: 'aic-prev', text: pers.text.slice(0, 400) }));

        b.appendChild(section('Chats'));
        b.appendChild(h('button', { cls: 'btn danger block', html: KOS.icon('trash') + 'Delete all chats', onclick: function () {
          if (!convos.length) return ui.toast('No chats to delete');
          ui.confirm('Delete all chats?', convos.length + ' chat' + (convos.length === 1 ? '' : 's') + ' will be removed from this Kindle.', 'Delete all', function () {
            U.each(convos, function (c) { db.del('c-' + c.id); });
            convos = [];
            saveConvos();
            ui.toast('All chats deleted');
            render();
          }, true);
        } }));
        sp.refreshPager();
      }

      function choosePersona() {
        var items = [];
        U.each(PERSONAS, function (pr) {
          items.push({ icon: prefs.persona === pr.id ? 'check' : null, label: pr.name, onclick: function () {
            prefs.persona = pr.id; savePrefs(); render();
          } });
        });
        items.push({ icon: prefs.persona === 'custom' ? 'check' : 'edit', label: 'Custom…', onclick: function () {
          ui.prompt('Custom instructions', {
            multiline: true, value: prefs.customSystem || '', ok: 'Use',
            placeholder: 'e.g. Answer in French. Keep replies under 100 words.'
          }, function (v) {
            v = trim(v);
            if (!v) return ui.toast('Instructions are empty');
            prefs.customSystem = v.slice(0, 4000);
            prefs.persona = 'custom';
            savePrefs();
            render();
          });
        } });
        ui.menu('Persona', items);
      }

      function openModels() {
        var mp = ui.page({ title: 'Model' });
        function load() {
          var b = ui.clear(mp.body);
          b.appendChild(ui.empty(cfg.icon, 'Loading models…', ''));
          mp.refreshPager();
          KOS.get('/api/ai/models?provider=' + cfg.provider, function (err, list) {
            var b2 = ui.clear(mp.body);
            var cur = currentModel();
            if (err || !(list instanceof Array)) {
              if (/^no .*API key/i.test(err ? err.message : '')) b2.appendChild(ui.empty('lock', 'No API key yet', cfg.appName + ' shows its models once it has one.', { icon: 'keyboard', label: 'Paste API key', onclick: function () { pasteKey(load); } }));
              else b2.appendChild(ui.empty('wifiOff', 'Couldn’t load models', err ? ui.whole(err.message) : 'The answer wasn’t a list of models.',
                { icon: 'refresh', label: 'Try again', onclick: load }));
            } else {
              var names = {}, lst = null, of = null;
              U.each(list, function (m) {
                if (!m || typeof m.id !== 'string') return;
                names[m.id] = String(m.name || m.id);
                if (!lst || of !== m.free) { // the kernel sends them in this order
                  of = m.free;
                  b2.appendChild(section(of === 'yes' ? 'Free of charge' : of === 'no' ? 'Need billing' : 'Not on Google’s price page'));
                  b2.appendChild(lst = h('div', { cls: 'list' }));
                }
                lst.appendChild(ui.row({
                  icon: m.id === cur ? 'check' : 'cpu', title: names[m.id],
                  sub: (limitLine(m.limits) ? limitLine(m.limits) + '  ·  ' : '') + m.id,
                  end: h('button', { cls: 'btn-ic', html: KOS.icon('info'), 'aria-label': 'About ' + names[m.id], onclick: function (ev) {
                    ev.stopPropagation();
                    modelPage(m);
                  } }), endCls: 'narrow',
                  onclick: function () { pick(m.id); }
                }));
              });
              modelNames = U.extend(modelNames, names);
              db.put('modelNames', modelNames);
            }
            b2.appendChild(h('button', { cls: 'btn block', html: KOS.icon('keyboard') + 'Type a model id', onclick: function () {
              ui.prompt('Model id', { value: cur, placeholder: cfg.defaultModel, ok: 'Use', check: function (v) { return /^[A-Za-z0-9._:\/-]{2,100}$/.test(trim(v)) ? '' : 'That doesn’t look like a model id'; } }, function (v) {
                pick(trim(v));
              });
            } }));
            if (!err && list && list.length && cfg.modelsNote) b2.appendChild(h('p', { cls: 'small muted', style: 'margin-top:1rem', text: cfg.modelsNote }));
            mp.refreshPager();
          });
        }
        function pick(id) {
          KOS.settings.set(cfg.settingModelPath, id);
          ui.toast('Model: ' + modelLabel(id));
          ctx.back();
        }
        // "10 a minute, 20 a day": what is known of the key's limits
        function limitLine(l) {
          var o = [], none = false;
          U.each(l || [], function (x) {
            if (!x.n) none = true;
            else if (x.what === 'questions') o.push(num(x.n) + ' a ' + x.per);
          });
          return none ? 'Not in your key’s plan' : o.join(', ');
        }
        // The page behind the "i": what the model costs, what the key may ask
        // of it and what this Kindle has asked. Google tells a key's limits
        // only in AI Studio and in the answer that refuses a question; what
        // isn't known is said to be so.
        function modelPage(m) {
          var ip = ui.page({ title: String(m.name || m.id), subtitle: cfg.appName });
          function words(n) { // a token is about 0.7 of a word (Google: 100 tokens, 60 to 80 words)
            var w = n * 0.7, p10 = Math.pow(10, Math.max(0, Math.floor(Math.log(w) / Math.LN10) - 1));
            return num(Math.round(w / p10) * p10) + ' words';
          }
          function paint(use) {
            var b = ui.clear(ip.body), known = {}, l;
            if (m.about) b.appendChild(h('p', { style: 'margin:0', text: m.about }));

            b.appendChild(section('Price'));
            l = h('div', { cls: 'list boxed' });
            var none = false;
            U.each(use ? use.limits : m.limits || [], function (x) { known[x.what + ' ' + x.per] = x; if (!x.n) none = true; });
            var read = use && U.parseYmd(use.prices);
            l.appendChild(ui.row({
              icon: m.free === 'yes' && !none ? 'check' : m.free === 'no' || none ? 'lock' : 'info',
              title: none ? 'Not in your key’s plan' : m.free === 'yes' ? 'Free of charge' : m.free === 'no' ? 'Needs a key with billing' : 'Not known',
              sub: none ? 'Google’s answer to this key: its limit is 0' : m.free ? 'Google’s price page' + (read ? ', ' + KOS.time.dateShort(read) + ' ' + read.getFullYear() : '') : 'Google’s price page doesn’t have it yet', wrap: true
            }));
            b.appendChild(l);

            b.appendChild(section('Limits'));
            l = h('div', { cls: 'list boxed' });
            U.each([['questions minute', 'Questions a minute'], ['questions hour', 'Questions an hour'], ['questions day', 'Questions a day'],
              ['tokens minute', 'Tokens a minute'], ['tokens hour', 'Tokens an hour'], ['tokens day', 'Tokens a day']], function (k) {
              var x = known[k[0]], asked = !use ? '' : k[0] === 'questions minute' ? use.minute + ' asked in the last minute' :
                k[0] === 'questions day' ? use.day + ' asked today; the day begins again at ' + KOS.time.clock(new Date(use.resets + KOS.time.offsetMs)) :
                  k[0] === 'tokens minute' ? 'A token is about ¾ of a word' : k[0] === 'tokens day' ? num(use.dayTokens) + ' used today' : '';
              if (!x && !/^questions (minute|day)$|^tokens minute$/.test(k[0])) return;
              l.appendChild(ui.row({ title: k[1], sub: asked, wrap: true, end: x ? num(x.n) : 'Not told yet' }));
            });
            l.appendChild(ui.row({ icon: 'qr', title: 'See them on your phone', sub: 'Google shows a key’s limits in AI Studio', chevron: true, onclick: function () {
              KOS.qrView(ctx, { title: 'Your limits', sub: cfg.appName, text: 'https://aistudio.google.com/rate-limit', caption: 'Google AI Studio, with the account your key is from' });
            } }));
            b.appendChild(l);
            b.appendChild(h('div', { cls: 'aic-help', text: 'Google counts by the minute and by the day, for your whole project; it has no limit by the hour. When you reach one, its answer names it, and it is kept here. The questions counted here are this Kindle’s.' }));

            if (m['in'] || m.out) {
              b.appendChild(section('Length'));
              l = h('div', { cls: 'list boxed' });
              if (m['in']) l.appendChild(ui.row({ title: 'Longest question', sub: 'About ' + words(m['in']) + ', the chat so far included', wrap: true, end: num(m['in']) + ' tokens' }));
              if (m.out) l.appendChild(ui.row({ title: 'Longest answer', sub: 'About ' + words(m.out), end: num(m.out) + ' tokens' }));
              b.appendChild(l);
            }
            var inUse = currentModel() === m.id;
            var useBtn = h('button', { cls: 'btn block' + (inUse ? '' : ' primary'), style: 'margin-top:1.1rem', text: inUse ? 'In use' : 'Use this model', onclick: function () { ctx.back(); pick(m.id); } });
            useBtn.disabled = inUse;
            b.appendChild(useBtn);
            ip.refreshPager();
          }
          paint(null);
          ctx.show(ip);
          ip.onShow = function () { KOS.get('/api/ai/model?id=' + encodeURIComponent(m.id), function (err, d) { if (!err && d && d.limits) paint(d); }); };
          ip.onShow();
        }
        ctx.show(mp);
        load();
      }

      render();
      ctx.show(sp);
      checkKey(function () { render(); });
    }

    // ------------------------------------------------------------ start

    renderList();
    ctx.show(p);
    checkKey(renderList);
    db.get('convos', function (err, v) {
      if (v instanceof Array && JSON.stringify(v) !== JSON.stringify(convos)) { convos = v; renderList(); }
    }, []);
  };
})(window.KOS);

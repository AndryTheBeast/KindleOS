/*
 * AI chat component — aichat.js
 *
 * The Gemini app's chat: KOS.aiChat(ctx, cfg) (Claude has its own: claude.js)
 *   cfg = { provider: 'gemini', appName, icon, secretName,
 *           keyHelp, settingModelPath, defaultModel }
 * and the chat with the computer's own AI (computer.js): provider 'computer',
 * who ("your computer", inside a sentence). That one needs no key and has no
 * models to choose from here: it asks through the one door (kernel/aidoor.go),
 * says what happens while it waits (its turn, the model starting), and may use
 * the Kindle's own tools (claudetools.js): a read at once, a change after the
 * same dialog that Claude's changes get.
 *
 * Storage (ctx.kv):
 *   convos   [{id, title, updated, model}]
 *   c-<id>   {messages: [{role: 'user'|'assistant', text, at, error?, usage?}]}
 *            of the computer's (js/ailocal.js draws them): web (the pages an answer is from),
 *            offer ("Shall I look on the web?"), keep ("Shall I remember that?"), and at a
 *            message of yours how ("shorter"): the answer before it once more, that way
 *   prefs    {webSearch, persona, customSystem}
 *
 * Replies stream into a kernel job that we poll every 1.2 s. Each poll
 * rewrites only the last assistant bubble: one partial E-Ink refresh.
 *
 * An answer goes on when its chat is left (AWAY): it is followed without
 * drawing, kept in its chat, and the top bar says "Writing", then "Answered"
 * (KOS.live.ai). Opening the chat takes it over where it is. A change it asks
 * for waits until then: no dialog comes over another page.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  var CSS = [
    // (its picture is placed as .btn-ic places one, by the button's box: on a line of text it goes by
    // the letters' height, and stood 3 px low on the Kindle's own page, 28 Dec 2026)
    '.aic-more { float: right; position: relative; width: 2.4rem; height: 1.9rem; border-radius: 0.4rem; margin-top: -0.45rem; }',
    '.aic-more .ic { position: absolute; left: 0; right: 0; top: 0; bottom: 0; margin: auto; width: 1.2rem; height: 1.2rem; }',
    '.aic-more:active { background: #000; color: #fff; }',
    '.aic-think, .aic-still { color: #444; font-style: italic; }',
    '.aic-still { margin-top: 0.3rem; }',
    '.aic-err { font-weight: bold; margin-top: 0.4rem; }',
    '.aic-usage { font-size: 0.8rem; color: #767676; margin-top: 0.3rem; }',
    '.aic-onb h3 { margin: 0.3rem 0 0.4rem; }',
    '.aic-onb p { margin-bottom: 0.8rem; }',
    '.aic-onb > div > .ic { width: 2rem; height: 2rem; }', // the card's own mark, not its button's icon
    '.aic-help { font-size: 0.8rem; color: #444; margin: 0.4rem 0 0.2rem; }',
    '.aic-prev { font-size: 0.8rem; color: #444; white-space: pre-wrap; word-wrap: break-word; margin-top: 0.4rem; }',
    '.aic-onb .btn + .btn { margin-left: 0.6rem; }',
    // what stands beside an answer of the computer's (js/ailocal.js)
    '.aic-n { font-size: 0.68em; font-weight: bold; line-height: 0; vertical-align: 0.42em; margin-left: 0.12em; }',
    '.aic-web { margin-top: 0.7rem; border-top: 1px dotted #777; padding-top: 0.5rem; }',
    '.aic-web .aic-usage, .aic-offer .aic-usage, .aic-keep .aic-usage { margin: 0; }',
    '.aic-pic { display: block; width: 46%; margin: 0.6rem 0 0.3rem; border: 2px solid #000; border-radius: 0.55rem; -webkit-box-sizing: border-box; box-sizing: border-box; }',
    'body.t-ink .aic-pic { border-color: #fff; }',
    '.aic-src { margin: 0.35rem 0 0.1rem; }',
    '.aic-p { display: block; position: relative; width: 100%; padding: 0.4rem 0 0.4rem 1.4rem; text-align: left; font-size: 0.85rem; line-height: 1.3; -webkit-box-sizing: border-box; box-sizing: border-box; }',
    '.aic-p > span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }',
    '.aic-p > .aic-pn { position: absolute; left: 0; top: 0.4rem; width: 1.2rem; font-weight: bold; }',
    '.aic-pt { font-weight: bold; }',
    '.aic-ps { font-size: 0.8rem; color: #444; }',
    '.aic-p:active { background: #000; color: #fff; } .aic-p:active .aic-ps { color: #fff; }',
    '.aic-q { font-weight: bold; margin: 0.35rem 0; word-wrap: break-word; }',
    '.m-body.md .aic-offer > p:first-child { margin-top: 0; }',
    '.aic-text + .aic-offer { margin-top: 0.7rem; border-top: 1px dotted #777; padding-top: 0.6rem; }',
    '.aic-do { margin-top: 0.7rem; font-size: 0; }',
    '.aic-do .btn { margin: 0 0.5rem 0.5rem 0; }',
    '.aic-do .btn:last-child { margin-right: 0; }',
    '.aic-offer .aic-do, .aic-keep .aic-do { margin-bottom: -0.5rem; }',
    '.aic-keep { border: 2px solid #000; border-radius: 0.55rem; padding: 0.7rem 0.9rem; margin: 0.7rem 4% 0 0; }',
    '.aic-keep p { margin: 0; }',
    'body.t-ink .aic-keep { border-color: #fff; } body.t-ink .aic-ps { color: #bbb; } body.t-ink .aic-web, body.t-ink .aic-offer { border-color: #999; }',
    'body.t-ink .aic-p:active { background: #fff; color: #000; } body.t-ink .aic-p:active .aic-ps { color: #000; }',
    'body.t-ink .aic-think, body.t-ink .aic-still, body.t-ink .aic-help, body.t-ink .aic-prev { color: #bbb; }',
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

  // The answers whose chat isn't open: provider/chat → {take(), drop()}.
  var AWAY = {}, listOpen = null;

  KOS.aiChat = function (ctx, cfg) {
    injectStyle();
    var db = ctx.kv;
    var convos = db.peek('convos', []);
    if (!(convos instanceof Array)) convos = [];
    var prefs = U.extend({ webSearch: false, persona: 'default', customSystem: '' }, db.peek('prefs', {}));
    var modelNames = db.peek('modelNames', {}) || {};
    var keyState = null; // {set, hint} once known
    // the computer's own AI: no key; "set" is that its model is ready there
    var local = cfg.provider === 'computer', pc = local && KOS.localAI.pc || null, who = cfg.who || cfg.appName;
    var told = !local || !!pc; // who answers is known: until then the list says nothing of it
    var onPc = null; // (the chat that is open hears of the computer's state when it comes: it may come after "New chat")

    function savePrefs() { db.put('prefs', prefs); }
    function currentModel() {
      if (local) return KOS.localAI.here(pc) ? KOS.localAI.talker : (pc && pc.model) || '';
      return KOS.settings.get(cfg.settingModelPath, cfg.defaultModel || '') || cfg.defaultModel || '';
    }
    // a live model of Gemini's (kernel/geminilive.go): it speaks, and its words are shown
    function speaks(id) { return cfg.provider === 'gemini' && /live/.test(id) && !/translate|transcribe|duplex|tts|audio/.test(id); }
    function modelLabel(id) { return local && id && id === KOS.localAI.talker ? 'This Kindle' : (id && modelNames[id]) || id || ''; }
    // the word beside a chat's title. Local AI's is who will answer the next question: an old chat with the
    // computer said its model's name while this Kindle answered (30 Dec 2026)
    function chatLabel(meta) { return modelLabel(local ? currentModel() || meta.model : meta.model || currentModel()); }
    // whom a question goes to, as a sentence names them ("Ask your computer anything")
    function whom() { return local && KOS.localAI.here(pc) ? 'this Kindle' : who; }
    function persona() {
      if (prefs.persona === 'custom') return { id: 'custom', name: 'Custom', text: prefs.customSystem || '' };
      for (var i = 0; i < PERSONAS.length; i++) if (PERSONAS[i].id === prefs.persona) return PERSONAS[i];
      return PERSONAS[0];
    }

    function checkKey(cb, fresh) {
      if (local) {
        return KOS.get('/api/ai' + (fresh ? '?fresh=1' : ''), function (err, d) {
          if (!err && d && d.computer) {
            pc = KOS.localAI.pc = d.computer;
            KOS.localAI.talker = d.kindle || '';
            keyState = { set: !!pc.ready || KOS.localAI.here(pc), hint: '' };
          }
          if (cb) cb();
        });
      }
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
    p.onShow = function () {
      renderList();
      // (it may have got a model, or a computer, on the page that lay over this one)
      if (local && keyState && !keyState.set) checkKey(function () { if (keyState.set && ctx.front(p)) renderList(); });
    };
    // (an answer that came while the list is looked at: its line says so)
    function came() { if (ctx.front(p)) { convos = db.peek('convos', convos) || convos; renderList(); } }
    listOpen = came;
    p.onClose = function () { if (listOpen === came) listOpen = null; if (joining) joining(); joining = null; };
    // {chat: id}: that chat at once (Ask's "Go on in Gemini"); Back is the list
    if (ctx.params && ctx.params.chat) setTimeout(function () {
      convos = db.peek('convos', []) || [];
      U.each(convos, function (c) { if (c.id === ctx.params.chat) openChat(c); });
      ctx.params.chat = null;
    }, 0);
    // {draft: words}: a new chat with them written in its field (the Companion's
    // "Shall I ask …?"): sent when you say so, and not before
    else if (ctx.params && ctx.params.draft) setTimeout(function () {
      var words = String(ctx.params.draft);
      ctx.params.draft = null;
      openChat(null, words);
    }, 0);

    function saveConvos() { db.put('convos', convos); }

    function upsertConvo(meta) {
      for (var i = convos.length - 1; i >= 0; i--) if (convos[i].id === meta.id) convos.splice(i, 1);
      convos.unshift(meta);
      saveConvos();
    }

    function key(meta) { return cfg.provider + '/' + meta.id; }
    function deleteConvo(meta) {
      if (AWAY[key(meta)]) AWAY[key(meta)].drop();
      KOS.live.ai.clear(key(meta));
      for (var i = convos.length - 1; i >= 0; i--) if (convos[i].id === meta.id) convos.splice(i, 1);
      saveConvos();
      db.del('c-' + meta.id);
    }

    // No computer yet (js/pc.js has the page that connects one): these are this app's words on it.
    var PC = { what: 'Local AI', head: 'The AI runs on your computer', icon: cfg.icon,
      line: 'kosbridge, a small program there, runs a small AI on the computer’s own processor: no account, no key.' + (local ? ' ' + KOS.localAI.says('far') : '') };
    var joining = null; // (the lines that connect it stand in the list itself while there are no chats: ends them)
    function S_who(v, cb) { KOS.settings.set('ai.chat', v, cb); }
    function needPc(then) { KOS.computer.need(PC, function () { checkKey(function () { if (!keyState || !keyState.set) renderList(); then(); }, true); }); }

    // The computer's AI isn't there yet: what is missing, and the way to it.
    function setupCard() {
      var paired = pc && pc.paired, again = h('button', { cls: 'btn', html: KOS.icon('refresh') + 'Look again', onclick: function () {
        checkKey(function () { renderList(); if (keyState && keyState.set) ui.toast('Local AI is ready'); else ui.toast('Not yet'); }, true);
      } });
      return h('div', { cls: 'card aic-onb' }, [
        h('div', { html: KOS.icon(cfg.icon) }),
        h('h3', { text: paired ? 'Set up the local AI' : 'Connect your computer' }),
        h('p', { text: paired ? ((pc.why ? pc.why + ' ' : 'Open kosbridge on your computer. ') + 'There, “Local AI” fetches a model once, and from then on it answers here.')
          : 'A small AI on your own computer answers here: no account, no key. ' + KOS.localAI.says('far') }),
        paired ? again : h('button', { cls: 'btn primary', html: KOS.icon(cfg.icon) + 'Connect', onclick: function () { needPc(function () { if (onPc) onPc(true); else renderList(); }); } })
      ]);
    }

    function onboardingCard() {
      if (local) return setupCard();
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
      // (no computer and no chats: this page is the one that connects it, as in Claude. While it
      // stands there nothing draws it anew: a code may be half typed)
      // (the first time since KindleOS began it isn't known yet who answers: \u201cAsk your computer
      // anything\u201d stood there for a moment on a Kindle that answers by itself)
      if (!told) return;
      var here = local && KOS.localAI.here(pc), join = local && pc && !pc.paired && !here && !convos.length && !KOS.kids.on();
      if (join && joining) return;
      if (joining) joining();
      joining = null;
      var b = ui.clear(p.body);
      p.setTitle(cfg.appName, modelLabel(currentModel()));
      if (join) {
        b.appendChild(h('h2', { text: ui.lastTwo(PC.head) }));
        b.appendChild(h('p', { cls: 'muted pc-line', text: ui.said(PC.line) }));
        joining = KOS.computer.form(p, b, PC, function () { checkKey(function () { if (joining) joining(); joining = null; if (ctx.front(p)) renderList(); }, true); });
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Without a computer' }));
        b.appendChild(h('div', { cls: 'list boxed' }, [ui.row({ icon: 'kindleai', title: 'This Kindle, by itself', sub: 'Short answers, and the web when you say yes. It needs a small model first', wrap: true, chevron: true, onclick: toModel })]));
        return p.refreshPager();
      }
      if (keyState && !keyState.set) b.appendChild(onboardingCard());
      if (!convos.length) {
        b.appendChild(ui.empty(here ? 'kindleai' : cfg.icon, 'No chats yet', local ? KOS.localAI.says('none', here) : 'Ask ' + cfg.appName + ' anything. Replies are formatted for this screen.',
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
          sub: AWAY[key(meta)] ? 'Still writing…' : when(meta.updated) + (meta.model ? '  ·  ' + modelLabel(meta.model) : ''),
          end: more, endCls: 'narrow',
          onclick: function () { openChat(meta); }
        }));
      });
      b.appendChild(list);
      extras(b);
      p.refreshPager();
    }
    // the page where this Kindle gets a model of its own
    function toModel() { KOS.shell.launch('settings', { section: 'aikindle', only: true }, { stack: true }); }
    // what else the app does, under the chats (cfg.extras: rows for ui.row,
    // onclick(ctx)): Gemini's "Make a background"
    function extras(b) {
      if (local && KOS.localAI.here(pc) && pc && !pc.paired) {
        b.appendChild(h('div', { cls: 'list boxed aic-extras', style: 'margin-top:1rem' }, [ui.row({ icon: 'laptop', title: 'Connect your computer', sub: 'A far larger AI answers from there', wrap: true, chevron: true, onclick: function () { needPc(function () { S_who('computer'); renderList(); }); } })]));
      }
      if (!cfg.extras || !cfg.extras.length) return;
      var l = h('div', { cls: 'list boxed aic-extras', style: 'margin-top:1rem' });
      U.each(cfg.extras, function (x) {
        l.appendChild(ui.row({ icon: x.icon, title: x.title, sub: x.sub, chevron: true, onclick: function () { x.onclick(ctx); } }));
      });
      b.appendChild(l);
    }

    // ------------------------------------------------------------ chat page

    function openChat(existing, draft) {
      var isNew = !existing;
      var meta = existing || { id: U.uid(), title: 'New chat', updated: Date.now(), model: currentModel() };
      var stored = isNew ? null : db.peek('c-' + meta.id, null);
      var msgs = (stored && stored.messages instanceof Array) ? stored.messages : [];

      var running = false, jobId = null, cancelled = false, timer = null, closed = false;

      var turn = 0; // (start() counts the turns: an answer says which one it belongs to)
      var buffer = '', offset = 0, failures = 0, aiMsg = null, aiEl = null, aiBody = null, lastH = 0;
      var small = false; // this Kindle answers the question that is running, not the computer
      var usageEl = null, hintEl = null, stillEl = null, moreEl = null, hintModel = '';
      var began = 0, stage = '', seen = '/0', looked = '', askBox = null; // the computer's AI: since when, what it does, where it looked, a dialog of its

      // its answer is still being written, or has just come: that is this page's now
      var away = false, held = null, was = isNew ? null : AWAY[key(meta)] && AWAY[key(meta)].take();
      if (was) { meta = was.meta; msgs = was.msgs; }
      if (!isNew) KOS.live.ai.clear(key(meta));

      var cp = ui.page({
        title: meta.title, subtitle: chatLabel(meta), padded: false,
        actions: [{ icon: 'more', label: 'Chat options', onclick: chatMenu }]
      });
      var chatEl = ui.words(h('div', { cls: 'chat' }), { from: cfg.appName, when: function () { return msgs.length > 0; } });
      cp.body.appendChild(chatEl);

      // ("Message your computer…" lost its end at the largest Mono: the hint is short enough for every look)
      var ta = h('textarea', { cls: 'input', placeholder: local ? 'Ask ' + whom() + '…' : 'Message ' + who + '…' });
      if (draft) ta.value = draft;
      var sendBtn = h('button', { cls: 'btn-ic', html: KOS.icon('send'), 'aria-label': 'Send' });
      ui.tap(sendBtn, function () { if (running) stop(); else send(); });
      var composer = ui.composer(cp, ta, sendBtn); // keeps the messages clear of it

      cp.onShow = function () { cp.setTitle(meta.title, chatLabel(meta)); };
      // "New chat" tapped before the computer had said who it is: the title and the empty chat
      // name its model when the answer comes (only then, and only if it is another: no needless redraw)
      function heard(all) {
        if (closed) return;
        if (all === true && !running) return renderMessages(); // (just connected: the card goes)
        cp.setTitle(meta.title, chatLabel(meta));
        if (local) composer.words('Ask ' + whom() + '…');
        if (!msgs.length && !running && hintModel !== modelLabel(currentModel())) renderMessages();
      }
      onPc = heard;
      cp.onClose = function () {
        closed = true;
        if (onPc === heard) onPc = null;
        // (left with its question on the screen, "Add this event?": that was a no, and its end)
        if (running && !askBox) return leave();
        clearTimeout(timer);
        if (running) {
          if (jobId) KOS.api('DELETE', '/api/ai/jobs/' + jobId, null, null);
          cancelled = true;
          finish({ stopped: true });
        }
        if (askBox) askBox();
        askBox = null;
      };

      // The page goes, the answer goes on: nothing is drawn any more, and whoever opens the chat takes it over.
      function leave() {
        var k = key(meta);
        away = true;
        AWAY[k] = {
          take: function () {
            var s = { meta: meta, msgs: msgs, aiMsg: aiMsg, buffer: buffer, jobId: jobId, offset: offset, began: began, looked: looked, seen: seen, held: held };
            delete AWAY[k];
            clearTimeout(timer);
            away = running = false; // (what is still on its way to this page is nobody's: the next one asks from the same place)
            if (!jobId) turn++;
            return s;
          },
          drop: function () {
            var id = jobId;
            this.take();
            aiMsg = null;
            if (id) KOS.api('DELETE', '/api/ai/jobs/' + id, null, null);
          }
        };
        tell('writing');
      }
      function tell(state) {
        KOS.live.ai.set(key(meta), { app: cfg.provider, title: meta.title, state: state, open: function () { KOS.shell.launch(cfg.provider, { chat: meta.id }); } });
      }
      // What the page that was left had: its last bubble, and the answer from where it is.
      function goOn(s) {
        var els = chatEl.querySelectorAll('.msg.ai');
        aiMsg = s.aiMsg; buffer = s.buffer; jobId = s.jobId; offset = s.offset; began = s.began; looked = s.looked; seen = s.seen;
        aiEl = els[els.length - 1];
        aiBody = aiEl.bodyEl;
        turn = 1;
        setRunning(true);
        if (!jobId && !s.held) { // (left before its question had been taken: asked once more)
          msgs.pop();
          aiMsg = null;
          setRunning(false);
          renderMessages();
          return start();
        }
        aiBody.innerHTML = buffer ? ui.markdown(buffer) : '<p class="aic-think">Thinking…</p>';
        still(!!buffer);
        if (s.held) runTool(s.held, apiMessages()); else poll();
      }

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
        if (u.wrote) parts.push('This Kindle’s small model, often wrong about facts');
        else if (u.quotes) parts.push('This Kindle  ·  the pages’ own words');
        else if (u.kindle) parts.push('This Kindle'); // (a sentence of the Kindle's own: no model wrote it)
        else if (u.model) parts.push(modelLabel(u.model));
        if (u.here && !u.kindle) parts.push('on your computer');
        if (u.from) parts.push('from your ' + u.from);
        if (u.kept) parts.push('from ' + (u.kept === 'Weather' ? 'this Kindle’s forecast' : u.kept === 'Dictionary' ? 'its dictionary here' : 'the Wikipedia pack here'));
        if (u.secs) parts.push(u.secs < 90 ? u.secs + ' s' : Math.round(u.secs / 60) + ' min');
        if (u.inputTokens || u.outputTokens) parts.push(num(u.inputTokens) + ' in · ' + num(u.outputTokens) + ' out tokens');
        if (u.came > 50000) parts.push((u.came / 1048576).toFixed(1) + ' MB with its sound');
        return parts.join('  ·  ');
      }

      function bodyHtml(m) {
        // (what the Kindle says itself is plain text: a task called "2*3*4" is no Markdown)
        var html = !m.text ? '' : m.usage && m.usage.kindle && !m.web ? '<p>' + U.esc(m.text).replace(/\n/g, '<br>') + '</p>' : ui.markdown(m.text);
        if (m.web && m.web.pages) html = KOS.localAI.marked(html, m.web.pages.length);
        if (m.local) html += '<p class="aic-usage">Worked out on this Kindle. To ask ' + U.esc(who) + ' instead: ⋯, then Retry.</p>';
        if (m.stopped) html += '<p class="aic-usage">Stopped</p>';
        // (ui.dots: "Wi-Fi" is one word; "on this Wi-" ended a line of the error at the largest text)
        if (m.error) html += '<p class="aic-err">' + U.esc(ui.dots(m.error)) + '</p>';
        return html || (m.offer ? '' : '<p class="aic-think">(empty reply)</p>');
      }
      // The bubble's text, and what belongs to it: the pages it is from, the offer to look on the web.
      function fill(body, m, last) {
        body.innerHTML = '<div class="aic-text">' + bodyHtml(m) + '</div>';
        if (!local) return;
        var LA = KOS.localAI, pages = LA.pages(ctx, m), offer = m.offer && LA.offer(m, last ? { here: LA.here(pc), look: function (q) { again(m, { web: 'yes', query: q }); }, without: function () { again(m, { web: 'no' }); } } : null);
        if (!body.firstChild.innerHTML) body.removeChild(body.firstChild);
        if (/^[a-z0-9]+$/i.test(m.pic || '')) {
          var pic = h('img', { cls: 'aic-pic', alt: 'The drawing', src: KOS.url('/api/backgrounds/' + m.pic + '.png?w=400') });
          pic.onerror = function () { if (pic.parentNode) pic.parentNode.removeChild(pic); }; // deleted since
          body.appendChild(pic);
        }
        if (pages) body.appendChild(pages);
        if (offer) body.appendChild(offer);
      }
      // Under the last answer: "Shall I remember that?", and the keys that ask for it another way.
      function more(el, m) {
        if (moreEl && moreEl.parentNode) moreEl.parentNode.removeChild(moreEl);
        moreEl = null;
        if (!local || !el || running) return;
        var LA = KOS.localAI, i = indexOf(msgs, m), said = msgs[i - 1] || {}, box = h('div');
        // (the computer didn't answer: this Kindle may)
        if (m.error && !small && LA.talker && !KOS.kids.on()) {
          el.appendChild(moreEl = h('div', { cls: 'aic-do' }, [h('button', { cls: 'btn small', html: KOS.icon('kindleai') + 'Ask this Kindle', onclick: function () { again(m, { here: true }); } })]));
          return;
        }
        var keep = m.keep && LA.keep(m, { save: function () { save(); more(el, m); cp.refreshPager(); } });
        var keys = LA.keys(m, said.how, {
          up: function () {
            KOS.post('/api/ai/web', { messages: apiMessages() }, function (err, d) {
              if (closed || running || indexOf(msgs, m) !== msgs.length - 1) return;
              if (err) return ui.toast(err.message);
              if (!d.ask) return again(m, { web: 'yes', query: d.q });
              m.offer = { q: d.q, why: 'asked', by: d.by };
              save();
              renderMessages();
              scrollToEnd();
            });
          },
          how: function (way) {
            var u = { role: 'user', text: way === 'shorter' ? 'Shorter, please.' : 'Simpler, please.', how: way, at: Date.now() };
            msgs.push(u);
            chatEl.appendChild(msgEl(u));
            save();
            start();
          },
          always: function (words) {
            KOS.post('/api/ai/knows', { tell: words, from: 'A tap in a chat' }, function (err) {
              if (err && !/already/.test(err.message)) return ui.toast(err.message);
              m.always = true;
              save();
              if (closed) return;
              more(el, m);
              cp.refreshPager();
              ui.toast('From now on. It is in Local AI’s settings, under “What it knows”');
            });
          }
        });
        if (keep) box.appendChild(keep);
        if (keys) box.appendChild(keys);
        if (keep || keys) el.appendChild(moreEl = box);
      }
      // the last answer once more: from the web with these words, or without the web
      function again(m, how) {
        if (running || indexOf(msgs, m) !== msgs.length - 1) return;
        msgs.pop();
        renderMessages();
        start(how);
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
        var body = h('div', { cls: 'm-body md' });
        fill(body, m, m !== aiMsg && msgs[msgs.length - 1] === m);
        el = h('div', { cls: 'msg ai' }, [h('div', { cls: 'm-who' }, [more, cfg.appName]), body]);
        ui.tap(more, function (e) { e.stopPropagation(); messageMenu(m); });
        el.bodyEl = body;
        return el;
      }

      // Under an answer that has begun and is not at its end: that more is coming.
      // Before its first sentence the bubble says “Thinking…”; after it one had to
      // guess whether the answer was whole (the user, 28 Dec 2026). The line stands
      // where the answer's own line (the model, how long it took) comes at the end.
      function still(on) {
        if (closed) return;
        if (stillEl && (!on || stillEl.parentNode !== aiEl)) { if (stillEl.parentNode) stillEl.parentNode.removeChild(stillEl); stillEl = null; }
        if (on && aiEl && !stillEl) {
          stillEl = h('div', { cls: 'aic-still', text: 'Still writing…' });
          aiEl.appendChild(stillEl);
        }
        // An answer longer than the screen has that line below its edge (the page stays where one
        // reads): then the empty writing box says it, which is always in view (28 Dec 2026).
        composer.hint(stillEl && stillEl.getBoundingClientRect().bottom > cp.scroller.getBoundingClientRect().bottom + 1 ? 'Still writing…' : '');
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
        usageEl = null; hintEl = null; stillEl = null; moreEl = null;
        if (!msgs.length) {
          var pers = persona();
          hintModel = modelLabel(currentModel());
          var here = local && KOS.localAI.here(pc);
          hintEl = ui.empty(here ? 'kindleai' : cfg.icon, 'Ask ' + whom() + ' anything',
            (pers.id !== 'default' && !here ? 'Persona: ' + pers.name + '  ·  ' : '') + (local ? (modelLabel(currentModel()) ? modelLabel(currentModel()) + '  ·  ' : '') + KOS.localAI.says('chat', here) : modelLabel(currentModel()) + (speaks(currentModel()) ? '  ·  It speaks its answer; you see it written' : '') + (prefs.webSearch ? '  ·  Web search on' : '')));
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
        if (lastAi && lastAiMsg === msgs[msgs.length - 1]) { showUsage(lastAi, lastAiMsg); more(lastAi, lastAiMsg); }
      }

      function save() {
        if (closed) convos = db.peek('convos', convos) || convos; // (the list may have changed since this page was left)
        meta.updated = Date.now();
        if (meta.title === 'New chat') {
          for (var i = 0; i < msgs.length; i++) {
            if (msgs[i].role === 'user' && msgs[i].text) {
              var t = trim(msgs[i].text.replace(/\s+/g, ' '));
              meta.title = t.length > 40 ? t.slice(0, 40) + '…' : t;
              break;
            }
          }
          cp.setTitle(meta.title, chatLabel(meta));
        }
        upsertConvo(meta);
        db.put('c-' + meta.id, { messages: msgs });
      }

      // Messages for the API: skip empty/failed turns, merge same-role runs,
      // and start with a user turn.
      function apiMessages() {
        var out = [];
        U.each(msgs, function (m) {
          // (an offer that nobody took up: the question before it has had no answer, and is not asked again with the next)
          var text = m.text || (m.offer && m !== aiMsg ? 'I would have to look that up on the web.' : '');
          if (m === aiMsg || !text) return;
          if (m.web) text = KOS.localAI.plain(text); // (the numbers of its pages mean nothing in another answer)
          var role = m.role === 'assistant' ? 'assistant' : 'user';
          if (out.length && out[out.length - 1].role === role) out[out.length - 1].text += '\n\n' + text;
          else out.push({ role: role, text: text });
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
        if (!here && !local && keyState && !keyState.set) {
          return pasteKey(function () { if (keyState && keyState.set) send(); });
        }
        // (no computer yet: it is connected first, with the question kept in its field, and then sent)
        if (!here && local && pc && !pc.paired && !KOS.localAI.here(pc)) return needPc(function () { if (pc && pc.paired) send(); });
        ta.value = '';
        composer.grow();
        try { ta.blur(); } catch (e) {}
        if (hintEl && hintEl.parentNode) { ui.clear(chatEl); hintEl = null; }
        else quiet();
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

      // A new message comes under the last answer: what could be tapped there goes, also the offer in its bubble.
      function quiet() {
        var m = msgs[msgs.length - 1], els = chatEl.querySelectorAll('.msg.ai');
        more(null);
        if (m && m.offer && els.length) fill(els[els.length - 1].bodyEl, m, false);
      }
      // how: {web: 'yes', query} or {web: 'no'} (the person has decided about the web), {how: 'shorter'}
      function start(how) {
        var last = msgs[msgs.length - 1] || {}, req;
        if (last.how) how = { how: last.how };
        req = apiMessages();
        if (how && how.how) req.pop(); // (the kernel says it in its own words, of the answer before)
        if (!req.length || !(how && how.how) && req[req.length - 1].role !== 'user') return ui.toast('Nothing to send');
        if (usageEl && usageEl.parentNode) usageEl.parentNode.removeChild(usageEl);
        usageEl = null;
        more(null);
        aiMsg = { role: 'assistant', text: '', at: Date.now() };
        msgs.push(aiMsg);
        aiEl = msgEl(aiMsg);
        aiBody = aiEl.bodyEl;
        aiBody.innerHTML = '<p class="aic-think">Thinking…</p>';
        chatEl.appendChild(aiEl);
        buffer = ''; offset = 0; failures = 0; jobId = null; cancelled = false;
        // Which turn an answer belongs to. A question stopped before its job
        // was known ("Thinking…", Stop) and asked again at once: the first
        // question's answer arrived during the second and was taken for it,
        // then the second's came, and the reply was read from two jobs at once
        // (the class of the Companion's late look, 27 Dec 2026). An answer of
        // an earlier turn is not this one's: its job is taken away.
        var mine = ++turn;
        setRunning(true);
        scrollToEnd();

        var model = currentModel();
        meta.model = model;
        if (local) { began = Date.now(); looked = ''; small = !!(how && how.here) || KOS.localAI.here(pc); return ask(req, null, how); }
        KOS.post('/api/ai/chat', {
          provider: cfg.provider, model: model, system: system(req[req.length - 1].text),
          messages: req, webSearch: !!prefs.webSearch
        }, function (err, d) {
          if (mine !== turn) { if (d && d.id) KOS.api('DELETE', '/api/ai/jobs/' + d.id, null, null); return; }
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

      // The computer's AI, through the one door. tool: what a tool of the
      // Kindle's just gave, for the answer (then it isn't offered the tools again).
      function ask(req, tool, how) {
        var mine = turn, ev = tool || prefs.tools === false || KOS.kids.on() ? null : lastAdded(); // (the turn it is asked in: start() counts them)
        stage = '';
        seen = '/0';
        jobId = null;
        offset = 0;
        if (!ev) return post(null);
        // the event this chat added last goes along as it stands now: "it's from 9 to 17" is said of it
        KOS.claudeTools.event(ev.id, function (e) {
          if (mine !== turn || !running || closed && !away) return;
          post(e && { title: e.title, date: e.date, time: e.allDay ? '' : e.time || '', end: e.allDay ? '' : e.end || '', location: e.location || '', turns: ev.turns });
        });
        function post(last) {
          KOS.post('/api/ai/ask', {
            kind: 'chat', 'for': 'chat', brain: small ? 'kindle' : 'computer', system: system(req[req.length - 1].text), messages: req,
            // (in the Kids profile the owner's To-Do, Calendar and Notes are not looked at: the kernel refuses it too)
            tools: prefs.tools !== false && !tool && !KOS.kids.on(), tool: tool || undefined, last: last || undefined,
            web: how && how.web || undefined, query: how && how.query || undefined, how: how && how.how || undefined
          }, function (err, d) {
            if (mine !== turn) { if (d && d.id) KOS.api('DELETE', '/api/ai/jobs/' + d.id, null, null); return; }
            if (closed && !running) return;
            if (err || !d || !d.id) return finish({ error: err ? err.message : 'No reply from the KindleOS service' });
            if (!running) { KOS.api('DELETE', '/api/ai/jobs/' + d.id, null, null); return; }
            jobId = d.id;
            if (d.model) meta.model = d.model;
            poll();
          }, { timeout: 30000 });
        }
      }
      // the event that this chat added or changed last, and how many messages ago (1: this one is
      // the first since); null where there is none, or it is long past
      function lastAdded() {
        var n = 0, i, m;
        for (i = msgs.length - 1; i >= 0; i--) {
          m = msgs[i];
          if (m.role === 'user') { if (++n > 6) return null; } else if (m.added) return { id: m.added, turns: Math.max(1, n) };
        }
        return null;
      }
      // what it does before its first sentence, in the bubble
      function waiting(d) {
        var s = d.stage === 'waiting' ? (d.ahead > 1 ? d.ahead + ' questions are before this one…' : 'One question is before this one…') :
          d.stage === 'loading' ? 'The model is starting on your computer…' : /^part \d/.test(d.stage || '') ? 'Reading ' + d.stage + '…' :
          d.stage === 'searching' ? 'Looking on the web…' : d.stage === 'reading' ? 'Reading the pages…' : 'Thinking…';
        if (s === stage || buffer) return;
        stage = s;
        aiBody.innerHTML = '<p class="aic-think">' + U.esc(ui.dots(s)) + '</p>';
      }
      // It asked for one of the Kindle's tools: a read is answered at once, a
      // change is shown first. Then it is asked again, with what the tool gave.
      function runTool(t, req) {
        var T = KOS.claudeTools, mine = began;
        if (away && T.isChange(t.name)) { held = t; return tell('asks'); }
        held = null;
        still(false);
        aiBody.innerHTML = '<p class="aic-think">' + U.esc(ui.dots(t.doing || 'Looking')) + '…</p>';
        function gave(r) {
          if (mine !== began) return; // (stopped, and another question is on its way)
          askBox = null;
          if (!running || closed && !away) return;
          // what became of a change the Kindle says itself: it knows, and the model does not
          if (T.isChange(t.name)) {
            buffer = r.said;
            if (r.ok && r.id) aiMsg.added = r.id;
            if (r.pic) aiMsg.pic = r.pic; // (a drawing that was kept stands in the answer)
            return finish({ brain: 'kindle' });
          }
          looked = t.from || '';
          if (small) { // (it says what stands there; its model isn't asked)
            buffer = T.told(r && r.text);
            return finish(r && r.ok ? { brain: 'kindle' } : { brain: 'kindle', error: buffer });
          }
          aiBody.innerHTML = '<p class="aic-think">Thinking…</p>';
          ask(req, { name: t.name, ok: !!(r && r.ok), text: T.plain(r && r.text) });
        }
        if (t.name === 'change_event') t.args = U.extend({ id: (lastAdded() || {}).id }, t.args);
        if (T.isChange(t.name)) T.change(t.name, t.args || {}, gave, function (close) { askBox = close; }, cfg.appName);
        else T.read(t.name, t.args || {}, gave);
      }

      // the persona, and how to draw a graph when the message is about one
      function system(asked) {
        var t = persona().text || '';
        if (speaks(currentModel()) || !/\b(graph|plot|curve|function|equation|parabola|derivative|integral)s?\b/i.test(asked)) return t;
        return (t ? t + '\n\n' : '') + 'To show a graph, write a fenced code block marked graph with one function of x on each line (four at most), such as sin(x)/x, and optionally a last line like "x: -5 to 5". The screen draws it.';
      }

      function schedule() {
        clearTimeout(timer);
        timer = setTimeout(poll, away ? 4000 : 1200); // (nobody looks: asked more rarely)
      }

      function poll() {
        if (!running || !jobId) return;
        // (the computer's: the kernel answers when there is a sentence more, or something else happens)
        var id = jobId, url = '/api/ai/jobs/' + jobId + '?from=' + offset + (local ? '&wait=part&stage=' + encodeURIComponent(seen) : '');
        KOS.get(url, function (err, d) {
          if (!running || closed && !away || id !== jobId) return;
          if (err || !d) {
            failures++;
            if (failures > 6) return finish({ error: err ? err.message : 'Lost the reply' });
            return schedule();
          }
          failures = 0;
          if (typeof d.length === 'number') offset = d.length;
          seen = (d.stage || '') + '/' + (d.ahead || 0);
          // (the rest of the answer is asked for before this part is drawn: a drawing that throws,
          // or that the Kindle's browser ends after ten seconds, doesn't stop the answer; kos.js, KOS.events)
          if (!d.done) { if (local) poll(); else schedule(); }
          if (d.text) {
            buffer += d.text;
            // one partial refresh: only the last bubble changes
            if (!closed) aiBody.innerHTML = ui.markdown(buffer);
            if (!closed && cp.scroller.scrollHeight > lastH + cp.scroller.clientHeight / 2) {
              lastH = cp.scroller.scrollHeight;
              cp.refreshPager();
            }
          }
          if (local && !d.done) waiting(d);
          still(!d.done && !!buffer);
          if (local && d.done && d.tool && !d.error) return runTool(d.tool, apiMessages());
          if (d.done) finish(d);
        }, local ? { timeout: 40000 } : undefined);
      }

      function stop() {
        if (!running) return;
        cancelled = true;
        if (jobId) KOS.api('DELETE', '/api/ai/jobs/' + jobId, null, null);
        if (askBox) askBox();
        askBox = null;
        finish({ stopped: true });
      }

      function finish(d) {
        clearTimeout(timer);
        still(false);
        if (!aiMsg) return;
        var m = aiMsg, el = aiEl;
        aiMsg = null; aiEl = null;
        setRunning(false);
        m.text = buffer;
        if (d.stopped) m.stopped = true;
        else if (d.error) m.error = d.error;
        if (d.inputTokens || d.outputTokens || d.model) {
          m.usage = { model: d.model || meta.model, inputTokens: d.inputTokens || 0, outputTokens: d.outputTokens || 0 };
          if (d.came) m.usage.came = d.came;
          if (d.model) meta.model = d.model;
        }
        // the computer's: that it stayed there, where it looked, how long it took
        if (local && !d.stopped && !d.error) m.usage = { model: d.model || meta.model, here: true, from: looked, secs: Math.max(1, Math.round((Date.now() - began) / 1000)) };
        // (what the Kindle answered itself, without the computer: "Which day is it?")
        if (local && d.brain === 'kindle' && !d.stopped && !d.error) {
          m.usage = { kindle: true };
          if (small && looked) m.usage.from = looked;
          if (d.web && d.web.pages && d.web.pages.length) m.usage.quotes = true;
          else if (d.model) { m.usage.wrote = d.model; m.usage.secs = Math.max(1, Math.round((Date.now() - began) / 1000)); }
        }
        if (local && !d.stopped) {
          if (d.web) m.web = d.web;
          if (d.offer) m.offer = d.offer;
          if (d.keep) m.keep = d.keep;
          if (d.from && m.usage) m.usage.kept = d.from;
          if (m.offer && !m.text) delete m.usage;
        }
        save();
        if (away) {
          away = false;
          delete AWAY[key(meta)];
          tell(m.error ? 'failed' : m.offer && !m.text ? 'asks' : 'done');
          if (listOpen) listOpen();
        }
        if (closed) return;
        if (el && el.bodyEl) {
          fill(el.bodyEl, m, true);
          showUsage(el, m);
          more(el, m);
        }
        cp.setTitle(meta.title, chatLabel(meta));
        scrollToEnd();
      }

      function copyToNotes(m) {
        var notesDb = KOS.kv('notes');
        notesDb.get('items', function (err, arr) {
          if (!(arr instanceof Array)) arr = [];
          var first = trim(KOS.localAI.plain(m.text.split('\n')[0]).replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, ''));
          var now = Date.now(), body = m.text;
          // (with the pages it is from: their numbers stand in the text)
          if (m.web && m.web.pages) U.each(m.web.pages, function (p, i) { body += (i ? '\n' : '\n\n') + '[' + p.n + '] ' + (p.title ? p.title + ', ' : '') + p.url; });
          arr.push({
            id: U.uid(), title: (first || (local ? 'An answer from ' + whom() : cfg.appName + ' reply')).slice(0, 60), body: body,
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
        start(m.web && m.web.q && local ? { web: 'yes', query: m.web.q } : null); // (the words were seen, or sent, already)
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
              cp.setTitle(meta.title, chatLabel(meta));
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
      if (was) goOn(was);
      scrollToEnd();
      if (!isNew && !was) {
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

      // The computer's AI: what it is and whether it is there, what it may
      // look at on this Kindle, how it should answer.
      function renderLocal() {
        var b = ui.clear(sp.body), l = h('div', { cls: 'list boxed' });
        KOS.localAI.who(ctx, b, pc, { model: toModel, pick: function (v) {
          if (v === 'computer' && pc && !pc.paired) return needPc(function () { S_who(v, render); });
          S_who(v, function () { keyState = { set: !!(pc && pc.ready) || KOS.localAI.here(pc), hint: '' }; render(); });
        } });
        b.appendChild(section('Your computer'));
        l.appendChild(ui.row({
          icon: cfg.icon, title: !pc ? 'Checking…' : !pc.paired ? 'Not connected' : pc.ready ? (pc.model || 'Ready') : 'Not set up yet', wrap: true,
          sub: !pc ? '' : !pc.paired ? (KOS.localAI.here(pc) ? 'A far larger AI answers from there' : 'What you ask here needs it') : pc.ready ? (pc.away ? 'It doesn’t answer just now: is it awake?' : pc.state === 'ready' ? 'Its model is awake' : pc.state === 'starting' ? 'Its model is starting' : 'Its model sleeps until you ask') : (pc.why || 'Open kosbridge on the computer')
        }));
        if (pc && !pc.paired) l.appendChild(ui.row({ icon: 'link', title: 'Connect it', chevron: true, onclick: function () { needPc(render); } }));
        else {
          l.appendChild(ui.row({ icon: 'refresh', title: 'Look again', onclick: function () { checkKey(function () { render(); ui.toast(pc && pc.ready && !pc.away ? 'Local AI is ready' : 'Not yet'); }, true); } }));
          l.appendChild(ui.row({ icon: 'laptop', title: 'All about your computer', chevron: true, onclick: KOS.computer.open }));
        }
        b.appendChild(l);
        b.appendChild(h('div', { cls: 'aic-help', text: ui.said('It runs on your computer’s own processor, through kosbridge: no account, no key. ' + KOS.localAI.says('far')) }));

        b.appendChild(section('Replies'));
        var rl = h('div', { cls: 'list boxed' }), pers = persona();
        // (not in the Kids profile: there it never looks, whatever this switch says)
        if (!KOS.kids.on()) rl.appendChild(ui.row({
          icon: 'todo', title: 'Your To-Do, Calendar and Notes', sub: 'It may look there, and asks before it changes anything', wrap: true,
          end: ui.switchEl(prefs.tools !== false, function (on) { prefs.tools = on; savePrefs(); })
        }));
        rl.appendChild(ui.row({ icon: 'user', title: 'Persona', sub: pers.name, chevron: true, onclick: choosePersona }));
        b.appendChild(rl);
        if (pers.id === 'custom' && pers.text) b.appendChild(h('div', { cls: 'aic-prev', text: pers.text.slice(0, 400) }));
        KOS.localAI.settings(ctx, b, render);
        chats(b);
        sp.refreshPager();
      }
      function chats(b) {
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
      }

      function render() {
        if (local) return renderLocal();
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
        chats(b);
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
                var kind = m.live ? 'live' : m.free;
                if (!lst || of !== kind) { // the kernel sends them in this order
                  of = kind;
                  b2.appendChild(section(of === 'live' ? 'Live' : of === 'yes' ? 'Free of charge' : of === 'no' ? 'Need billing' : 'Not on Google’s price page'));
                  if (of === 'live') b2.appendChild(h('p', { cls: 'small muted', style: 'margin:0 0 0.4rem', text: 'Made for talking: it speaks its answer, and you see it written.' }));
                  b2.appendChild(lst = h('div', { cls: 'list' }));
                }
                lst.appendChild(ui.row({
                  icon: m.id === cur ? 'check' : 'cpu', title: names[m.id],
                  sub: (m.live && m.free ? (m.free === 'yes' ? 'Free' : 'Needs billing') + '  ·  ' : '') + (limitLine(m.limits) ? limitLine(m.limits) + '  ·  ' : '') + m.id,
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
            if (m.live) {
              b.appendChild(section('How it answers'));
              b.appendChild(h('div', { cls: 'aic-help', style: 'margin-top:0', text: 'It speaks its answer, and you see it written, in plain sentences: no tables, no formulas in signs. Google sends the sound too, about 4 MB for each minute of it. KindleOS throws that away as it comes; how much it was stands under each answer.' }));
              b.appendChild(h('div', { cls: 'aic-help', text: 'It is for this chat. Ask, Translate, summaries and drawings go to ' + modelLabel(cfg.defaultModel) + ' while it is chosen.' }));
            }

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
    var late = setTimeout(function () { told = true; if (ctx.front(p)) renderList(); }, 2500);
    checkKey(function () { clearTimeout(late); told = true; renderList(); if (onPc) onPc(); });
    db.get('convos', function (err, v) {
      if (v instanceof Array && JSON.stringify(v) !== JSON.stringify(convos)) { convos = v; renderList(); }
    }, []);
  };
})(window.KOS);

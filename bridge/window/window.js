'use strict';
// The page of kosbridge's window. It draws what /api/state says, and asks for
// the next state as soon as it has one (the answer comes when something changes).
(function () {
  const key = new URLSearchParams(location.search).get('k') || '';
  const page = document.getElementById('page'), over = document.getElementById('over');
  const I = { // from ui/js/icons.js
    book: '<path d="M4 4.5h6a2 2 0 012 2v13a1.5 1.5 0 00-1.5-1.5H4z"/><path d="M20 4.5h-6a2 2 0 00-2 2v13a1.5 1.5 0 011.5-1.5H20z"/>',
    sparkle: '<path d="M12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M5.6 18.4l3.2-3.2M15.2 8.8l3.2-3.2"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3"/>',
    power: '<path d="M12 3v8.5"/><path d="M7 6.2a7.5 7.5 0 1010 0"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 01-13.3 4.8M4.5 12a7.5 7.5 0 0113.3-4.8"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" class="f"/>',
    trash: '<path d="M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14"/><path d="M10 10.5v6M14 10.5v6"/>',
    download: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 19.5h15"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chat: '<path d="M4 5.5h16v11H9.5L5 20v-3.5H4z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>'
  };
  const CLAUDE_CODE = 'https://code.claude.com/docs/en/setup';
  let st = null, lost = false, tries = 0, skew = 0, waiting = 0, view = '';
  const want = { autostart: true, claude: true }; // the switches before the set-up

  // As on the Kindle (ui.dots): a number stays with its unit ("sleeps after 5" ended a line, "min" began
  // the next), a dot with what is before it, and "Wi-Fi" is one word.
  const tidy = (t) => typeof t !== 'string' ? t : t.replace(/ +(?=\u00B7(\s|$))/g, '\u00A0').replace(/\bWi-(?=Fi\b)/g, 'Wi\u2011').replace(/(\d) (?=(min|s|h|[KMG]B)\b)/g, '$1\u00A0');

  function h(tag, o, kids) {
    const e = document.createElement(tag);
    for (const k in o || {}) {
      if (k === 'text') e.textContent = tidy(o[k]);
      else if (k === 'on') e.addEventListener('click', o[k]);
      else if (o[k] !== false && o[k] != null) e.setAttribute(k, o[k] === true ? '' : o[k]);
    }
    (kids || []).forEach((c) => c && e.appendChild(typeof c === 'string' ? document.createTextNode(tidy(c)) : c));
    return e;
  }
  function icon(n) {
    const t = document.createElement('template');
    t.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[n] + '</svg>';
    return t.content.firstChild;
  }
  const btn = (cls, ic, label, on, off) => h('button', { class: 'btn ' + cls, on: on, disabled: off || !!(st && st.busy) }, [ic && icon(ic), h('span', { text: label })]);
  function row(ic, title, sub, end, cls) {
    return h('div', { class: 'row' + (cls ? ' ' + cls : '') }, [icon(ic), h('div', { class: 'words' }, [h('b', { text: title }), sub && h('span', { text: sub })]), end && h('div', { class: 'end' }, [end])]);
  }
  const sw = (label, on, f, off) => h('button', { class: 'switch', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, disabled: off || !!st.busy, on: () => f(!on) }, [h('i')]);
  const box = (kids) => h('div', { class: 'box' }, kids);
  const caps = (t) => h('div', { class: 'caps', text: t });

  // ---------------------------------------------------------- questions

  function dialog(title, text, buttons) {
    const was = document.activeElement;
    const shut = () => { over.hidden = true; over.textContent = ''; if (was && was.focus) was.focus(); };
    over.textContent = '';
    const bs = buttons.map((b) => h('button', { class: 'btn' + (b.primary ? ' primary' : ''), text: b.label, on: () => { shut(); if (b.on) b.on(); } }));
    over.appendChild(h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, [h('h2', { text: title }),
      h('div', {}, [].concat(text).map((t) => h('p', { text: t })).concat([bs.length > 1 ? h('div', { class: 'two' }, bs) : h('div', { class: 'lone' }, bs)]))]));
    over.onkeydown = (e) => { if (e.key === 'Escape') shut(); };
    over.hidden = false;
    bs[0].focus();
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?…]$/.test(s) ? '' : '.');
  function act(what, body) {
    return fetch('/api/' + what, { method: 'POST', headers: { 'X-Window-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then((r) => r.json().then((d) => { if (!r.ok) throw new Error(d.error || 'it said ' + r.status); }))
      .catch((e) => dialog('That didn’t work', cap(e.message), [{ label: 'OK', primary: true }]));
  }

  // ---------------------------------------------------------- the page

  function claudeRow() {
    if (!st.claude.there) {
      return row('sparkle', 'Connect Claude', 'Claude Code isn’t on this computer yet. Install it and sign in, then come back.',
        h('a', { class: 'btn slim', href: CLAUDE_CODE, target: '_blank', rel: 'noopener', text: 'Get it' }));
    }
    const on = st.ready ? st.claude.on : want.claude;
    return row('sparkle', 'Connect Claude', 'Chat, sessions and approvals on the Kindle, with your own Claude Code', sw('Connect Claude', on, (v) => {
      if (st.ready) return act('claude', { on: v });
      want.claude = v; draw();
    }));
  }
  // ---------------------------------------------------------- the local AI

  const GB = 1e9, MB = 1e6; // files, as where they come from counts them
  const size = (n) => n >= GB ? (n / GB).toFixed(1) + ' GB' : n >= MB ? Math.round(n / MB) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const memory = (n) => Math.round(n / 1073741824) + ' GB';
  const sofar = (have, all) => (all >= GB ? (have / GB).toFixed(1) : all >= MB ? Math.round(have / MB) : Math.round(have / 1e3)) + ' of ' + size(all);
  function left(m) { // how long a fetch still takes
    const s = (m.file.size - m.have) / m.rate;
    return s < 50 ? 'under a minute' : s < 3000 ? 'about ' + Math.max(1, Math.round(s / 60)) + ' min' : 'about ' + (s / 3600).toFixed(1) + ' h';
  }
  const secs = (s) => (s < 9.95 ? s.toFixed(1) : Math.round(s)) + ' s';
  const ai = (what, id) => act('ai', { do: what, id: id || '' });
  const go = (v) => { view = v; draw(); window.scrollTo(0, 0); };
  const tag = (t) => h('span', { class: 'tag', text: t });
  const small = (label, name, f) => h('button', { class: 'btn slim', text: label, 'aria-label': name, disabled: !!st.busy, on: f });
  const INTRO = 'A private AI that runs on this computer alone: no account, and nothing leaves it.';

  function aiRow() {
    const a = st.ai;
    if (!st.ready) return row('cpu', 'Set up the local AI', INTRO + ' You choose its model after the set-up.');
    if (!a) return row('cpu', 'Set up the local AI', st.running ? 'The kosbridge that runs is an older one: use this version first.' : 'Start kosbridge to set it up.', null, 'later');
    const g = a.models.find((m) => m.state === 'fetching' || m.state === 'checking'), some = a.use || g;
    const sub = g ? (g.state === 'checking' ? 'Checking ' + g.name + '…' : 'Fetching ' + g.name + ': ' + sofar(g.have, g.file.size))
      : !a.use ? INTRO : a.off ? a.useName + ' · switched off' : a.ready ? a.useName + ' · ready for the Kindle' : cap(a.why);
    return row('cpu', some ? 'The local AI' : 'Set up the local AI', sub, small(some ? 'Open' : 'Set up', some ? 'Open the local AI' : 'Set up the local AI', () => go('ai')));
  }

  function getModel(m, a) {
    const p = a.program, prog = p && p.state !== 'have';
    dialog('Get ' + m.name + '?', [size(m.file.size) + ' from ' + m.source + ' (' + m.by + ', ' + m.licence + ').',
      prog && 'With it comes the program that runs it: ' + p.name + ' ' + p.build + ', ' + size(p.file.size) + ' from ' + p.source + ' (' + p.licence + ').',
      size(a.free) + ' are free on the disk. You can pause, and go on later.'].filter(Boolean),
    [{ label: 'Cancel' }, { label: 'Get it', primary: true, on: () => ai('fetch', m.id) }]);
  }
  function modelRow(m, a) {
    const all = m.file.size, ends = [];
    const bin = () => h('button', { class: 'btn slim icon', 'aria-label': 'Remove ' + m.name, disabled: !!st.busy, on: () => dialog('Remove ' + m.name + '?',
      (m.have < all ? 'What was fetched of it goes' : 'Its file goes') + ' from this computer: ' + size(m.have) + '. You can get it again.',
      [{ label: 'Cancel' }, { label: 'Remove', primary: true, on: () => ai('remove', m.id) }]) }, [icon('trash')]);
    let ic = 'cpu', bar = false, lines = [(m.suggested ? 'Best for this computer. ' : '') + m.for, size(all) + ' · ' + m.licence + ' · ' + m.source];
    if (!m.fits) lines.push('It needs ' + memory(m.needs) + ' of memory. This computer has ' + memory(a.memory) + '.');
    if (m.state === 'fetching') {
      ic = 'download'; bar = true;
      lines = [sofar(m.have, all) + (m.rate > 0 ? ' · ' + size(m.rate) + ' a second · ' + left(m) : '')];
      ends.push(small('Pause', 'Pause ' + m.name, () => ai('pause', m.id)));
    } else if (m.state === 'paused') {
      bar = true; lines = ['Paused at ' + sofar(m.have, all) + '. It goes on from there.'];
      ends.push(small('Go on', 'Go on with ' + m.name, () => ai('fetch', m.id)), bin());
    } else if (m.state === 'checking') {
      lines = ['Checking that it is the file we know…'];
    } else if (m.state === 'failed') {
      ic = 'info'; lines = [cap(m.error)];
      ends.push(small('Try again', 'Try ' + m.name + ' again', () => ai('fetch', m.id)));
      if (m.have) ends.push(bin());
    } else if (m.state === 'damaged') {
      ic = 'info'; lines = ['This file is not the one we know. Remove it, then get it again.'];
      ends.push(bin());
    } else if (m.state === 'have') {
      if (m.inUse) { ic = 'check'; ends.push(tag('In use')); } else ends.push(small('Use', 'Use ' + m.name, () => ai('use', 'own:' + m.id)));
      ends.push(bin());
    } else ends.push(small('Get', 'Get ' + m.name, () => getModel(m, a)));
    const words = [h('b', { text: m.name })].concat(lines.slice(0, 1).map((l) => h('span', { text: l })));
    if (bar) words.splice(1, 0, h('progress', { max: all, value: m.have, 'aria-label': 'How much of ' + m.name + ' is here' }));
    lines.slice(1).forEach((l) => words.push(h('span', { text: l })));
    return h('div', { class: 'row' }, [icon(ic), h('div', { class: 'words' }, words), ends.length && h('div', { class: 'end ends' }, ends)]);
  }
  function aiPage() {
    const a = st.ai, p = a.program, here = a.models.filter((m) => m.state === 'have'), any = a.models.some((m) => m.have > 0) || p && p.state === 'have';
    page.append(h('button', { class: 'btn slim back', 'aria-label': 'Back', on: () => go('') }, [icon('back'), h('span', { text: 'Back' })]),
      h('div', { class: 'head' }, [icon('cpu'), h('h2', { text: 'The local AI' }),
        h('p', { class: 'soft', text: 'It runs on this computer’s own processor. No account, no subscription, and what you ask never leaves this computer.' })]));
    page.append(caps('This computer'), box([row('cpu', memory(a.memory) + ' of memory, ' + a.cores + ' processor threads', size(a.free) + ' free on the disk')]));
    page.append(caps('Its model'), box(a.models.map((m) => modelRow(m, a))));
    if (!p) page.append(h('p', { class: 'small', text: 'There is no program that runs these models for this kind of computer yet.' }));
    else if (p.state === 'fetching' || p.state === 'checking') page.append(h('p', { class: 'small', text: 'Fetching ' + p.name + ', the program that runs the model: ' + sofar(p.have, p.file.size) + '.' }));
    else if (p.state === 'failed') page.append(h('p', { class: 'small', text: p.name + ', the program that runs the model: ' + cap(p.error) }));
    else page.append(h('p', { class: 'small', text: p.state === 'have' ? 'Run by ' + p.name + ' ' + p.build + ' (' + p.licence + ', ' + p.source + ').'
      : p.name + ' ' + p.build + ' runs the model (' + size(p.file.size) + ', ' + p.licence + ', ' + p.source + '). It is fetched with the first one.' }));
    if (p && here.length && p.state !== 'have' && p.state !== 'fetching' && p.state !== 'checking') page.append(btn('', 'download', 'Get ' + p.name, () => ai('fetch', here[0].id)));
    if (a.found.length) {
      page.append(caps('Already on this computer'), box(a.found.map((f) => { const id = f.kind + ':' + f.model;
        return row('cpu', f.model, 'Served by ' + f.name + ', on this computer', a.use === id ? tag('In use') : small('Use', 'Use ' + f.model, () => ai('use', id))); })));
    }
    page.append(caps('For the Kindle'));
    if (!a.use) page.append(box([row('info', 'No model yet', 'Get one above. The first one is used at once.')]));
    else {
      const now = a.off ? 'Switched off. A Kindle that asks is told so.' : !a.ready ? cap(a.why)
        : a.engine === 'ready' ? (a.busy ? 'Answering' : 'Awake') + (a.mem ? ' · holds ' + size(a.mem) + ' of memory' : '') + ' · sleeps after ' + a.idle + ' min without a question'
          : a.engine === 'starting' ? 'Loading the model…' : 'Asleep. It wakes when the Kindle asks, and holds no memory until then.';
      const rows = [row(a.ready ? 'check' : 'info', a.useName, now, sw('The local AI, for the Kindle', !a.off, (v) => ai(v ? 'on' : 'off')))];
      if (a.last) rows.push(row('info', 'Its last answer', 'First word after ' + secs(a.last.first) + (a.last.words ? ' · ' + (a.last.words < 9.95 ? a.last.words.toFixed(1) : Math.round(a.last.words)) + ' words a second' : '') +
        (a.last.load ? ' · the model took ' + secs(a.last.load) + ' to load' : '')));
      page.append(box(rows));
      const t = a.try, trying = t && !t.done;
      if (t) page.append(box([h('div', { class: 'say' }, [h('p', { class: 'small', text: 'Asked to say hello, and what it can do for you' }),
        h('p', { class: 'said', text: t.error && t.error !== 'stopped' ? cap(t.error) : t.text || (t.done ? 'Stopped.' : t.state === 'loading' ? 'Loading the model…' : t.state === 'waiting' ? 'Waiting for its turn…' : 'Thinking…') })])]));
      page.append(btn('', 'chat', trying ? 'Answering…' : t ? 'Try it again' : 'Try it', () => ai('try'), !a.ready || trying));
      if (a.engine) page.append(btn('', 'stop', 'Stop it now', () => ai('stop')));
    }
    if (any) page.append(btn('danger', 'trash', 'Remove the local AI', () => dialog('Remove the local AI?', 'Its models and its program go from this computer. kosbridge itself stays, and so does Claude.',
      [{ label: 'Cancel' }, { label: 'Remove', primary: true, on: () => ai('remove', 'all') }])));
    page.append(h('p', { class: 'small' }, ['Its files are in ', h('span', { class: 'addr wrap', text: a.dir }), '.']));
  }

  function startRow() {
    const on = st.ready ? st.autostart : want.autostart;
    return row('power', 'Start with the computer', 'In the background, without a window', sw('Start with the computer', on, (v) => {
      if (st.ready) return act('autostart', { on: v });
      want.autostart = v; draw();
    }));
  }

  function first() {
    page.append(
      h('div', { class: 'head' }, [icon('book'), h('h2', { text: 'Connect your Kindle' }),
        h('p', { class: 'soft', text: 'KindleOS can use what this computer has. It all stays on your own Wi‑Fi.' })]),
      box([claudeRow(), aiRow(), startRow()]),
      btn('primary', '', st.busy ? st.busy + '…' : 'Set up', () => act('setup', { claude: want.claude && st.claude.there, autostart: want.autostart })),
      h('p', { class: 'small', text: 'kosbridge copies itself to ' + st.program + '.' + (want.claude && st.claude.there ? ' Claude Code’s settings get a few lines, and a backup is kept beside them.' : '') +
        (st.os === 'windows' ? ' If Windows asks about the firewall, allow private networks.' : st.os === 'darwin' ? ' If macOS asks about the local network, allow it.' : '') }));
  }

  const mins = () => Math.max(1, Math.ceil((st.expires - Date.now() - skew) / 60000));
  function codePart() {
    const addr = st.addresses[0];
    const kids = [h('p', { class: 'small', text: 'On the Kindle, open Settings › Your computer and type' }),
      h('p', { class: 'code', 'aria-label': st.code.split('').join(' ') }, [st.code.slice(0, 3), h('i'), st.code.slice(3)]),
      h('p', { class: 'small', id: 'left', text: 'Works once, for ' + mins() + ' min' })];
    page.append(box([h('div', { class: 'codebox' }, kids)]));
    page.append(h('p', { class: 'small' }, addr ? ['The Kindle finds this computer, ', h('b', { text: st.host }), ', by itself. If it doesn’t, type its address there: ', h('span', { class: 'addr', text: addr })]
      : ['This computer isn’t on a network: connect it to the Kindle’s Wi‑Fi.']));
    // nobody came by for a while: what it usually is
    if (addr && st.asked < st.since && Date.now() + skew - st.since > 45000) {
      page.append(box([row('info', 'No Kindle has asked yet', 'Is it on the same Wi‑Fi?' +
        (st.os === 'windows' ? ' Windows may be keeping it out: Settings › Privacy & security › Windows Security › Firewall › Allow an app, kosbridge, Private.' : ' A firewall may be keeping it out: allow port ' + addr.split(':').pop() + '.'))]));
    }
  }
  const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  function second() {
    if (st.old) {
      page.append(box([row('download', 'Version ' + st.old + ' is running', 'This is version ' + st.version)]),
        btn('primary', '', st.busy ? st.busy + '…' : 'Use version ' + st.version, () => act('setup', { claude: st.claude.on, autostart: st.autostart })));
    }
    page.append(caps(st.devices.length > 1 ? 'Your Kindles' : 'Your Kindle'));
    if (!st.running) {
      page.append(box([row('info', 'kosbridge isn’t running', 'The Kindle can’t reach this computer')]), btn('primary', '', st.busy ? st.busy + '…' : 'Start it', () => act('run', { on: true })));
    } else {
      if (st.devices.length) page.append(box(st.devices.map((d) => row('check', d.name, 'Connected since ' + day(d.paired)))));
      if (st.code) codePart();
      else if (st.shut && !st.devices.length) page.append(box([row('info', 'That code can’t be used any more', 'Too many wrong tries')]));
      if (!st.code || st.devices.length) page.append(btn(st.devices.length || st.code ? '' : 'primary', st.code ? 'refresh' : 'plus', st.code || !st.devices.length ? 'New code' : 'Connect another Kindle', () => act('code')));
      else page.append(btn('', 'refresh', 'New code', () => act('code')));
    }
    page.append(caps('For the Kindle'), box([claudeRow(), aiRow()]));
    page.append(caps('This computer'), box([startRow(),
      row('refresh', st.running ? 'Running' : 'Not running', 'Version ' + (st.old || st.version) + (st.addresses[0] ? ' · ' + st.addresses[0] : ''), sw('Running', st.running, (v) => act('run', { on: v })))]));
    if (st.devices.length) {
      page.append(btn('', '', 'Disconnect ' + (st.devices.length > 1 ? 'all Kindles' : 'this Kindle'), () => dialog('Disconnect?', 'You’ll need a new code to connect again.', [{ label: 'Cancel' }, { label: 'Disconnect', primary: true, on: () => act('forget') }])));
    }
    page.append(btn('danger', 'trash', 'Remove kosbridge', () => dialog('Remove kosbridge?', 'The program, its start with the computer, its lines in Claude Code’s settings, the Kindle’s chats on this computer' +
      (st.ai && (st.ai.models.some((m) => m.have > 0) || st.ai.program && st.ai.program.state === 'have') ? ' and the local AI with its models' : '') + ' go. Your notes on the Kindle stay.', [{ label: 'Cancel' }, { label: 'Remove', primary: true, on: () => act('remove') }])),
      h('p', { class: 'small', text: 'You can close this window: kosbridge goes on in the background.' }));
  }
  function draw() {
    const y = window.scrollY, f = document.activeElement && document.activeElement.getAttribute('aria-label');
    page.textContent = '';
    if (lost) page.append(h('div', { class: 'head' }, [icon('info'), h('h2', { text: 'This window has lost its program' }), h('p', { class: 'soft', text: 'Close it and open kosbridge again. What was set up goes on working.' })]));
    else if (st && st.ready && view === 'ai' && st.ai) aiPage();
    else if (st && st.ready) { view = ''; second(); }
    else if (st) first();
    window.scrollTo(0, y);
    if (f && over.hidden) { const e = page.querySelector('[aria-label="' + CSS.escape(f) + '"]'); if (e) e.focus({ preventScroll: true }); }
  }

  function next() {
    fetch('/api/state?v=' + (st ? st.v : 0) + '&wait=20', { headers: { 'X-Window-Key': key } })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((s) => {
        tries = 0;
        if (lost || !s.same) {
          lost = false;
          if (!s.same) { st = s; skew = s.now - Date.now(); }
          draw();
          clearTimeout(waiting); // the word about a Kindle that doesn't come
          if (st && st.code) waiting = setTimeout(draw, Math.max(1000, 46000 - (Date.now() + skew - st.since)));
        }
        next();
      })
      .catch(() => { if (++tries > 3 && !lost) { lost = true; draw(); } setTimeout(next, 1500); });
  }
  setInterval(() => { const l = document.getElementById('left'); if (l && st && st.code) l.textContent = tidy('Works once, for ' + mins() + ' min'); }, 5000);
  next();
})();

'use strict';
// The page of kosbridge's window. It draws what /api/state says, and asks for
// the next state as soon as it has one (the answer comes when something changes).
(function () {
  const key = new URLSearchParams(location.search).get('k') || '';
  const page = document.getElementById('page'), over = document.getElementById('over');
  const I = { // from ui/js/icons.js
    kindleos: '<g stroke-width="2"><rect x="4.5" y="2" width="15" height="20" rx="2.5"/><path d="M9.5 6v8.5M14.5 6l-4.25 4.25 4.25 4.25"/></g><path d="M10.75 18.25h2.5" stroke-width="1.5"/>', // (KindleOS's own mark: ui/js/icons.js)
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
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    folder: '<path d="M3.5 6.5a2 2 0 012-2h4l2 2.5h7a2 2 0 012 2v8.5a2 2 0 01-2 2h-13a2 2 0 01-2-2z"/>',
    file: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="9.5" r="1.7"/><path d="M20.5 15.5l-5-5-10 9"/>',
    calendar: '<rect x="3.5" y="5.25" width="17" height="15.5" rx="2.5"/><path d="M3.5 10.25h17M8 3.25v4M16 3.25v4"/>',
    music: '<path d="M9.5 18V5.5l10-2v12"/><circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="15.5" r="2.5"/>',
    upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'
  };
  const CLAUDE_CODE = 'https://code.claude.com/docs/en/setup';
  let st = null, lost = false, tries = 0, skew = 0, waiting = 0, view = '', later = false;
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
  const cap = (s) => (/^kosbridge/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1)) + (/[.!?…]$/.test(s) ? '' : '.');
  function act(what, body) {
    return fetch('/api/' + what, { method: 'POST', headers: { 'X-Window-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then((r) => r.json().then((d) => { if (!r.ok) throw new Error(d.error || 'it said ' + r.status); return true; }))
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
  const go = (v) => { const e = document.activeElement; if (e && e.blur) e.blur(); view = v; draw(); window.scrollTo(0, 0); };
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

  // ---------------------------------------------------------- the folder for the Kindle

  // What one looks at there: a file (with what the bridge says of it), a folder to choose, and how
  // much of each list is open.
  let one = null, dirs = null, whole = {}, drops = null;
  const folder = (what, o) => act('folder', Object.assign({ do: what }, o || {}));
  const get = (what, q) => fetch('/api/folder/' + what + (q ? '?' + new URLSearchParams(q) : ''), { headers: { 'X-Window-Key': key } });
  const said = (r) => r.json().then((d) => { if (!r.ok) throw new Error(d.error || 'it said ' + r.status); return d; });
  const failed = (e) => dialog('That didn’t work', cap(e.message), [{ label: 'OK', primary: true }]);
  const KIND = { books: 'book', documents: 'file', pictures: 'image', calendars: 'calendar', music: 'music', other: 'info' };
  const files = (n, w) => n + ' ' + (w || 'file') + (n === 1 ? '' : 's');
  const place = (p) => p === '-' ? 'Not to the Kindle' : p.indexOf('kindleos/user/') === 0 ? 'KindleOS › ' + p.slice(14) : p.split('/').join(' › ');
  const WHAT = 'Books, pictures, documents and calendars you put into it go to the Kindle, made ready for E-Ink. What you make on the Kindle comes back into it.';
  const seen = (ms) => { const m = Math.round((Date.now() + skew - ms) / 60000); return m < 2 ? 'a moment ago' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : 'on ' + day(ms); };

  function folderRow() {
    const f = st.folder;
    if (!st.ready) return row('folder', 'A folder for the Kindle', WHAT + ' You choose it after the set-up.');
    if (!f) return row('folder', 'A folder for the Kindle', st.running ? 'The kosbridge that runs is an older one: use this version first.' : 'Start kosbridge to set it up.', null, 'later');
    const c = f.counts, bits = [];
    if (f.dir && f.on && !f.missing) {
      if (f.nAsks) bits.push('a question for you');
      if (c.you) bits.push(files(c.you) + ' need' + (c.you === 1 ? 's' : '') + ' you');
      if (c.work) bits.push(c.work + ' being made ready');
      if (c.way) bits.push(c.way + ' on the way');
      if (c.there) bits.push(c.there + ' on the Kindle');
    }
    const sub = !f.dir ? WHAT : !f.on ? 'Switched off' : f.missing ? 'The folder isn’t there just now' : bits.length ? cap(bits.join(', ')) : 'Empty: put something into it';
    return row('folder', f.dir ? 'Your folder for the Kindle' : 'A folder for the Kindle', sub, small(f.dir ? 'Open' : 'Set up', f.dir ? 'Open the folder’s page' : 'Set up the folder', () => go('folder')));
  }

  function select(label, value, choices, f) {
    const e = h('select', { 'aria-label': label, disabled: !!st.busy }, choices.map((c) => h('option', { value: c[0], text: c[1] })));
    e.value = value;
    e.addEventListener('change', () => { const v = e.value; e.blur(); f(v); });
    e.addEventListener('blur', () => { if (later) setTimeout(draw, 0); });
    return e;
  }
  const chooser = (ic, title, sub, sel) => h('div', { class: 'row stack' }, [icon(ic), h('div', { class: 'words' }, [h('b', { text: title }), sub && h('span', { text: sub }), sel])]);
  const back = (label, to) => h('button', { class: 'btn slim back', 'aria-label': 'Back', on: () => go(to) }, [icon('back'), h('span', { text: label })]);

  function openDirs(at) {
    return get('dirs', at ? { at: at } : {}).then(said).then((d) => { dirs = d; go('dirs'); }).catch(failed);
  }
  function takeDir(at) {
    get('count', { at: at }).then(said).then((d) => {
      const n = d.n, some = ['books', 'documents', 'pictures', 'calendars'].filter((k) => n[k]).map((k) => files(n[k], k.slice(0, -1))), lines = [];
      const yes = () => folder('choose', { value: at }).then((ok) => { if (ok) { whole = {}; go('folder'); } });
      if (!some.length && !d.cloud) return yes();
      if (some.length) lines.push('There ' + (some.length === 1 && n[Object.keys(n)[0]] === 1 ? 'is ' : 'are ') + some.join(', ') + (d.many ? ' and more' : '') + ' in it already. ' + (d.all === 1 ? 'It is' : 'They are') + ' made ready and ' + (d.all === 1 ? 'goes' : 'go') + ' to the Kindle. The files themselves aren’t changed.');
      if (d.cloud) lines.push(d.cloud + ' keeps this folder in its cloud. What comes from your Kindle would be there too.');
      dialog('Use this folder?', lines, [{ label: 'Cancel' }, { label: 'Use it', primary: true, on: yes }]);
    }).catch(failed);
  }
  function dirsPage() {
    const d = dirs, join = (n) => d.at + (d.at.slice(-1) === d.sep ? '' : d.sep) + n;
    page.append(back('Back', 'folder'), h('div', { class: 'head' }, [icon('folder'), h('h2', { text: 'Choose a folder' }), h('p', { class: 'addr wrap', text: d.at })]));
    page.append(btn('primary', 'check', 'Use this folder', () => takeDir(d.at), !!d.why));
    if (d.why) page.append(h('p', { class: 'small', text: cap(d.why) }));
    const goes = (label, at, ic) => h('button', { class: 'row', on: () => openDirs(at) }, [icon(ic || 'folder'), h('div', { class: 'words' }, [h('b', { text: label })]), icon('chevron')]);
    const top = [d.up && goes('One folder up', d.up, 'back')].concat(d.at !== d.home ? [goes('Your own files', d.home)] : [], d.disks.filter((x) => x !== d.at).map((x) => goes('Disk ' + x, x))).filter(Boolean);
    if (top.length) page.append(caps('Elsewhere'), box(top));
    page.append(caps('In it'), box(d.dirs.length ? d.dirs.map((n) => goes(n, join(n))) : [row('info', 'No folders in it')]));
    const name = h('input', { type: 'text', 'aria-label': 'Name of a new folder', placeholder: 'A new folder', maxlength: 80 });
    const make = () => { const n = name.value.trim(); if (n) folder('make', { value: d.at, id: n }).then((ok) => { if (ok) openDirs(join(n)); }); };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') make(); });
    page.append(h('div', { class: 'line' }, [name, h('button', { class: 'btn slim', text: 'Make', 'aria-label': 'Make the folder', on: make })]));
  }

  function fileRow(r) {
    return h('button', { class: 'row', 'aria-label': 'About ' + r.name, on: () => openFile(r.id) }, [icon(KIND[r.kind] || 'file'), h('div', { class: 'words' }, [h('b', { text: r.name }), h('span', { text: r.text })].concat(
      r.done ? [h('progress', { max: r.size, value: Math.min(r.size, r.done), 'aria-label': 'How much of it is there' })] : [])), icon('chevron')]);
  }
  function group(id, title, most) {
    const f = st.folder, n = f.counts[id] || 0;
    if (!n) return;
    const l = f.list.filter((r) => r.group === id), show = whole[id] ? l : l.slice(0, most);
    page.append(caps(title + ' (' + n + ')'), box(show.map(fileRow)));
    if (l.length > most) page.append(btn('', '', whole[id] ? 'Show fewer' : 'Show ' + (l.length < n ? 'the last ' + l.length : 'all ' + n), () => { whole[id] = !whole[id]; draw(); }));
  }

  const CAN = { again: ['Try again', 'refresh'], send: ['Send it again', 'upload'], anyway: ['Send it as it is', 'upload'], on: ['Send it to the Kindle', 'upload'], trash: ['Delete it here too', 'trash'] };
  function openFile(id) {
    return get('item', { id: id }).then(said).then((d) => { one = d; one.id = id; go('file'); }).catch(failed);
  }
  function picture(id, after) { // (drawn, as a picture's address can't carry the window's key)
    const c = h('canvas', { role: 'img', 'aria-label': after ? 'As it goes to the Kindle' : 'As it is' });
    get('pic', after ? { id: id, after: 1 } : { id: id }).then((r) => r.ok ? r.blob() : null).then((b) => b && createImageBitmap(b)).then((m) => { if (m) { c.width = m.width; c.height = m.height; c.getContext('2d').drawImage(m, 0, 0); } }).catch(() => {});
    return h('figure', {}, [c, h('figcaption', { class: 'small', text: after ? 'On the Kindle' : 'As it is' })]);
  }
  function filePage() {
    const d = one, r = d.row, does = (what, o) => folder(what, Object.assign({ id: d.id }, o || {})).then((ok) => { if (ok) { if (what === 'trash') go('folder'); else openFile(d.id); } });
    page.append(back('Your folder', 'folder'), h('div', { class: 'head' }, [icon(KIND[r.kind] || 'file'), h('h2', { class: 'name', text: d.title || r.name }), h('p', { class: 'soft', text: r.text })]));
    if (d.pic) page.append(h('div', { class: 'pics' }, [picture(d.id, false), picture(d.id, true)]));
    const facts = [];
    if (d.title) facts.push(row('book', d.title, d.author || 'No author is named'));
    facts.push(row('file', r.name, (r.dir ? 'In ' + r.dir + ' · ' : '') + size(d.size)));
    if (d.to) facts.push(row('upload', 'On the Kindle', d.to + (d.made ? ' · ' + size(d.osize) : '')));
    page.append(caps('The file'), box(facts));
    if (d.changes.length) {
      page.append(caps('What was put right'), box(d.changes.map((c) => h('div', { class: 'row top' }, [icon('check'), h('div', { class: 'words' }, [h('b', { text: c.what })].concat((c.some && c.some.every((s) => s.length < 9) ? [c.some.join(', ') + (c.some.length > 5 ? '…' : '')] : c.some || []).map((s) => h('span', { text: s }))))]))));
      page.append(h('p', { class: 'small', text: (d.asked ? 'The local AI was asked ' + (d.asked === 1 ? 'once' : d.asked + ' times') + ', about lines the rules weren’t sure of. ' : '') + 'Your file is as it was: this was done in a copy.' }));
    } else if (d.made) page.append(h('p', { class: 'small', text: d.pic ? 'Turned upright, made the screen’s size, and drawn in E-Ink’s 16 grays. Your file is as it was.' : 'Made into a book for the Kindle. Your file is as it was.' }));
    if (d.noai) page.append(h('p', { class: 'small', text: 'Some lines weren’t clear, and the local AI wasn’t there to ask: they stayed as they were. Once it is set up, try again.' }));
    if (d.noai && r.can.indexOf('again') < 0) page.append(btn('', 'refresh', 'Try again', () => does('again')));
    r.can.forEach((c) => {
      if (c === 'raw') return page.append(btn('', d.raw ? 'check' : 'file', d.raw ? 'Make it ready again' : 'Send the original instead', () => does('raw', { on: !d.raw })));
      if (c === 'off') return page.append(btn('danger', 'stop', r.group === 'there' ? 'Take it off the Kindle' : 'Don’t send it', () => does('item', { on: false })));
      if (c === 'on') return page.append(btn('primary', 'upload', CAN.on[0], () => does('item', { on: true })));
      if (c === 'trash') return page.append(btn('danger', 'trash', CAN.trash[0], () => dialog('Delete it here too?', r.name + ' goes into .kindleos-trash in your folder. You can take it out of there again.', [{ label: 'Cancel' }, { label: 'Delete', primary: true, on: () => does('trash') }])));
      page.append(btn('', CAN[c][1], CAN[c][0], () => does(c)));
    });
  }

  function folderPage() {
    const f = st.folder;
    page.append(back('Back', ''));
    if (!f.dir) {
      page.append(h('div', { class: 'head' }, [icon('folder'), h('h2', { text: 'A folder for the Kindle' }), h('p', { class: 'soft', text: WHAT })]));
      page.append(box([row('book', 'Books are put right', 'Page numbers in the middle of the text, broken lines, missing chapters. A text or a Word file becomes a book'),
        row('image', 'Pictures are made for E-Ink', 'Upright, the screen’s size, in its 16 grays'), row('calendar', 'Calendars show in the Calendar', 'Files that end in .ics'), row('upload', 'Yours come here', 'Notes, sketches, screenshots and backups from the Kindle')]));
      page.append(btn('primary', '', 'Make “My Kindle”', () => takeDir(f.suggested)), btn('', 'folder', 'Choose another folder', () => openDirs('')));
      page.append(h('p', { class: 'small' }, ['It is made as ', h('span', { class: 'addr wrap', text: f.suggested }), '. Your files in it are never changed: what goes to the Kindle is a copy.']));
      return;
    }
    page.append(h('div', { class: 'head' }, [icon('folder'), h('h2', { text: 'Your folder for the Kindle' }), h('p', { class: 'addr wrap', text: f.dir })]));
    if (f.missing) {
      page.append(box([row('info', f.missing === 'gone' ? 'The folder isn’t there' : 'This is another folder', f.missing === 'gone' ? 'Is it on a stick or a disk that isn’t plugged in? Nothing is changed on the Kindle until it is back.'
        : 'It has the same name, but not the files we know. Nothing is changed on the Kindle.')]));
      if (f.missing === 'other') page.append(btn('primary', 'check', 'Use this one from now on', () => takeDir(f.dir)));
      page.append(btn('', 'folder', 'Choose another folder', () => openDirs('')));
    }
    if (f.nAsks) {
      page.append(caps('A question'), box([h('div', { class: 'say' }, [h('b', { text: files(f.nAsks) + (f.nAsks === 1 ? ' was' : ' were') + ' deleted here. Delete ' + (f.nAsks === 1 ? 'it' : 'them') + ' on the Kindle too?' })].concat(f.asks.slice(0, 5).map((a) => h('p', { class: 'small', text: a })),
        [f.nAsks > 5 && h('p', { class: 'small', text: 'and ' + (f.nAsks - 5) + ' more' }), h('div', { class: 'two' }, [h('button', { class: 'btn', text: 'Keep', 'aria-label': 'Keep them on the Kindle', on: () => folder('gone', { value: 'keep' }) }), h('button', { class: 'btn primary', text: 'Delete', 'aria-label': 'Delete them on the Kindle', on: () => folder('gone', { value: 'remove' }) })])]))]));
    }
    page.append(caps(f.kindles.length > 1 ? 'Your Kindles' : 'Your Kindle'));
    if (!f.kindles.length) page.append(box([row('info', 'No Kindle has asked yet', st.devices.length ? 'It asks by itself while KindleOS is open. On the Kindle: Settings › Your computer › Your folder › Sync now' : 'Connect one first: go back, and type the code there')]));
    else page.append(box(f.kindles.map((k) => row(k.here ? 'check' : 'info', k.name, [k.battery ? k.battery + ' %' + (k.charging ? ', charging' : '') : '', k.totalMB ? (k.freeMB < 1024 ? k.freeMB + ' MB' : (k.freeMB / 1024).toFixed(1)) + ' of ' + (k.totalMB / 1024).toFixed(1) + ' GB free' : '', 'KindleOS ' + k.version, k.here ? 'here now' : 'last here ' + seen(k.seen)].filter(Boolean).join(' · ')))));
    if (f.now && f.now.up) page.append(box([row('download', f.now.name, 'Is coming from the Kindle: ' + sofar(f.now.done, f.now.size))]));
    if (!f.missing) page.append(caps('The folder'), box([row(f.on ? 'check' : 'info', f.on ? 'In step with the Kindle' : 'Switched off', f.on ? 'Put files into it, or drop them on this window' : 'Nothing goes or comes', sw('The folder', f.on, (v) => folder(v ? 'on' : 'off'))),
      h('button', { class: 'row', 'aria-label': 'How it works', on: () => go('rules') }, [icon('sliders'), h('div', { class: 'words' }, [h('b', { text: 'Where things go, and how' }), h('span', { text: 'Places on the Kindle, books, pictures, deleted files' })]), icon('chevron')])]));
    if (f.cloud) page.append(h('p', { class: 'small', text: f.cloud + ' keeps this folder in its cloud, and with it what comes from the Kindle.' }));
    if (f.many) page.append(h('p', { class: 'small', text: 'There are more than 5000 files in it: the rest is left out.' }));
    if (drops) page.append(box([row('download', 'Putting ' + files(drops.all) + ' into the folder', drops.n + ' of ' + drops.all)]));
    group('you', 'Need you', 5); group('work', 'Being made ready', 4); group('way', 'On the way', 5); group('there', 'On the Kindle', 5); group('not', 'Stay here', 3);

    page.append(caps('From the Kindle'));
    if (f.last.length) page.append(box(f.last.map((r) => row('check', r.name, (r.dir ? r.dir + ' · ' : '') + size(r.size)))));
    else page.append(box([row('info', 'Nothing yet', f.up || f.backups ? 'What you make there comes into “From the Kindle” in the folder' : 'Switched off')]));
    if (f.came > f.last.length) page.append(h('p', { class: 'small', text: files(f.came) + ' came in all.' }));

    if (f.log.length) {
      const l = whole.log ? f.log : f.log.slice(0, 5);
      page.append(caps('What happened'), box(l.map((x) => h('div', { class: 'row top' }, [h('div', { class: 'words' }, [h('b', { class: 'plain', text: x.text }), h('span', { text: seen(x.at) })])]))));
      if (f.log.length > 5) page.append(btn('', '', whole.log ? 'Show less' : 'Show more', () => { whole.log = !whole.log; draw(); }));
    }
    page.append(btn('', 'folder', 'Use another folder', () => openDirs('')), btn('danger', 'stop', 'Stop using a folder', () => dialog('Stop using this folder?', 'All files stay where they are, here and on the Kindle. They are only no longer kept in step.', [{ label: 'Cancel' }, { label: 'Stop', primary: true, on: () => folder('leave').then(() => go('')) }])));
  }

  function rulesPage() {
    const f = st.folder;
    page.append(back('Your folder', 'folder'), h('div', { class: 'head' }, [icon('sliders'), h('h2', { text: 'Where things go, and how' })]));
    const mine = f.choice.filter((p) => p.indexOf('kindleos/user/') === 0), other = f.choice.filter((p) => p.indexOf('kindleos/user/') !== 0);
    page.append(caps('Where they go on the Kindle'), box(f.places.map((p) => {
      const l = [[p.usual, place(p.usual) + ' (usual)']], add = (x) => { if (!l.some((c) => c[0] === x)) l.push([x, place(x)]); };
      if (p.id === 'other' || p.id === 'music') mine.forEach(add);
      other.forEach(add); add(p.to); add('-');
      return chooser(KIND[p.id], p.name + (p.n ? ' (' + p.n + ')' : ''), '', select('Where ' + p.name.toLowerCase() + ' go', p.to, l, (v) => folder('to', { id: p.id, value: v === p.usual ? '' : v })));
    })));
    page.append(h('p', { class: 'small', text: 'KindleOS keeps its own folder for you, where its Library, Files and Calendar look first. Folders inside a kind’s folder are kept.' }));

    const rule = (id, v) => folder('rule', { id: id, on: v });
    page.append(caps('How they are made ready'), box([
      row('book', 'Put books right', 'Page numbers, broken lines, chapters. A well-made book goes as it is', sw('Put books right', f.clean, (v) => rule('clean', v))),
      row('cpu', 'Ask the local AI', !f.clean ? 'Only when books are put right' : f.aiWhy ? cap(f.aiWhy.replace(/: open kosbridge.*| in kosbridge on the computer/, '')) + ' Without it, unclear lines stay as they are' : 'Only about lines the rules aren’t sure of. It never writes a word of the book', sw('Ask the local AI', f.ai && f.clean, (v) => rule('ai', v), !f.clean)),
      row('image', 'Pictures for E-Ink', 'Upright, the screen’s size, in its 16 grays', sw('Pictures for E-Ink', !f.picsRaw, (v) => rule('picsRaw', !v)))
    ].concat(f.picsRaw ? [] : [
      row('image', 'Fill the screen', 'What is too much is cut off at the edges', sw('Fill the screen', f.pics.fill, (v) => rule('fill', v))),
      row('refresh', 'Turn wide pictures', 'So that they are larger on the Kindle', sw('Turn wide pictures', f.pics.turn, (v) => rule('turn', v))),
      chooser('sparkle', 'Pictures lighter or darker', '', select('Pictures lighter or darker', String(f.pics.tone), [['-2', 'Much darker'], ['-1', 'Darker'], ['0', 'As they are'], ['1', 'Lighter'], ['2', 'Much lighter']], (v) => folder('rule', { id: 'tone', n: +v })))
    ], [chooser('trash', 'A file you delete here', '', select('A file you delete here', f.gone, [['ask', 'Ask me about the Kindle'], ['remove', 'Delete it on the Kindle too'], ['keep', 'It stays on the Kindle']], (v) => folder('rule', { id: 'gone', value: v })))])));

    page.append(caps('From the Kindle'), box([row('download', 'What you make there', 'Notes, sketches, screenshots, articles: a copy comes into “From the Kindle”', sw('What you make there', f.up, (v) => rule('up', v))),
      row('file', 'Its backups', 'The last ten, with your notes, tasks and settings', sw('Its backups', f.backups, (v) => rule('backups', v)))]));
  }

  // Files that are dropped on the window go into the folder, each to its kind.
  const takes = () => st && st.ready && st.folder && st.folder.dir && st.folder.on && !st.folder.missing;
  document.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = takes() ? 'copy' : 'none'; document.body.classList.toggle('drop', !!takes()); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault(); document.body.classList.remove('drop');
    if (drops) return;
    if (!takes()) {
      if (st && st.ready) dialog('There is no folder to put it in', !st.folder || !st.folder.dir ? 'Set up a folder for the Kindle first.' : st.folder.missing ? 'The folder isn’t there just now.' : 'The folder is switched off.', [{ label: 'OK', primary: true }]);
      return;
    }
    const all = [], dirsIn = [...e.dataTransfer.items || []].filter((i) => { const x = i.webkitGetAsEntry && i.webkitGetAsEntry(); return x && x.isDirectory; }).length;
    [...e.dataTransfer.files].forEach((x) => all.push(x));
    put(all, dirsIn);
  });
  async function put(all, dirsIn) {
    const bad = []; let same = 0;
    drops = { n: 0, all: all.length }; go('folder');
    for (const x of all) {
      drops.n++; draw();
      try {
        const d = await fetch('/api/folder/drop?' + new URLSearchParams({ name: x.name }), { method: 'POST', headers: { 'X-Window-Key': key, 'Content-Type': 'application/octet-stream' }, body: x }).then(said);
        if (d.there) same++;
      } catch (err) { bad.push(x.name + ': ' + (err.name === 'TypeError' ? 'it can’t be read' : err.message)); }
    }
    drops = null; draw();
    if (dirsIn) dialog('Folders can’t be dropped here', 'Copy them into ' + st.folder.dir + ' instead: they keep their order there.', [{ label: 'OK', primary: true }]);
    else if (bad.length) dialog(files(bad.length) + ' couldn’t be taken', bad.slice(0, 6).map(cap), [{ label: 'OK', primary: true }]);
    else if (same) dialog('Already there', same === all.length ? 'The folder has ' + (same === 1 ? 'this file' : 'these files') + ' already.' : files(same) + ' of them ' + (same === 1 ? 'was' : 'were') + ' there already.', [{ label: 'OK', primary: true }]);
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
      h('div', { class: 'head' }, [icon('kindleos'), h('h2', { text: 'Connect your Kindle' }),
        h('p', { class: 'soft', text: 'KindleOS can use what this computer has. It all stays on your own Wi‑Fi.' })]),
      box([folderRow(), claudeRow(), aiRow(), startRow()]),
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
    page.append(caps('For the Kindle'), box([folderRow(), claudeRow(), aiRow()]));
    page.append(caps('This computer'), box([startRow(),
      row('refresh', st.running ? 'Running' : 'Not running', 'Version ' + (st.old || st.version) + (st.addresses[0] ? ' · ' + st.addresses[0] : ''), sw('Running', st.running, (v) => act('run', { on: v })))]));
    if (st.devices.length) {
      page.append(btn('', '', 'Disconnect ' + (st.devices.length > 1 ? 'all Kindles' : 'this Kindle'), () => dialog('Disconnect?', 'You’ll need a new code to connect again.', [{ label: 'Cancel' }, { label: 'Disconnect', primary: true, on: () => act('forget') }])));
    }
    page.append(btn('danger', 'trash', 'Remove kosbridge', () => dialog('Remove kosbridge?', 'The program, its start with the computer, its lines in Claude Code’s settings, the Kindle’s chats on this computer' +
      (st.ai && (st.ai.models.some((m) => m.have > 0) || st.ai.program && st.ai.program.state === 'have') ? ' and the local AI with its models' : '') + ' go. Your notes on the Kindle stay' + (st.folder && st.folder.dir ? ', and so does your folder with all that is in it' : '') + '.', [{ label: 'Cancel' }, { label: 'Remove', primary: true, on: () => act('remove') }])),
      h('p', { class: 'small', text: 'You can close this window: kosbridge goes on in the background.' }));
  }
  function draw() {
    const at = document.activeElement;
    if (at && page.contains(at) && (at.tagName === 'SELECT' || at.tagName === 'INPUT') && !lost) { later = true; return; } // (a list that is open stays open; a name being typed stays)
    later = false;
    const y = window.scrollY, f = document.activeElement && document.activeElement.getAttribute('aria-label');
    page.textContent = '';
    if (lost) page.append(h('div', { class: 'head' }, [icon('info'), h('h2', { text: 'This window has lost its program' }), h('p', { class: 'soft', text: 'Close it and open kosbridge again. What was set up goes on working.' })]));
    else if (st && st.ready && view === 'ai' && st.ai) aiPage();
    else if (st && st.ready && view === 'folder' && st.folder) folderPage();
    else if (st && st.ready && view === 'rules' && st.folder && st.folder.dir) rulesPage();
    else if (st && st.ready && view === 'dirs' && st.folder && dirs) dirsPage();
    else if (st && st.ready && view === 'file' && st.folder && st.folder.dir && one) filePage();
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
          if (view === 'file' && one) { const id = one.id; get('item', { id: id }).then(said).then((d) => { if (view === 'file' && one.id === id) { d.id = id; if (JSON.stringify(d) !== JSON.stringify(one)) { one = d; draw(); } } }).catch(() => { if (view === 'file') go('folder'); }); }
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

// What the page sweep (page-sweep.js --data=some|none|long|lots) finds on the
// Kindle: every app with a little of everything, with nothing, with names far
// too long for their line, and with a great many things.
//   require('./sweep-data.js').write(DIR, 'long')
// writes data/ and devroot/ into DIR, a throwaway copy, never the project's.
'use strict';
const fs = require('fs'), path = require('path');
const DAY = 86400000;
const LONG = ' that goes on for much longer than anybody would ever write, so that it can’t possibly fit on one line of the page';
// The alarm of the sample is at 07:00 with a sunrise: from 06:40 "Stop the sunrise" lay over every page, a sweep
// that ran then saw two screens of an app and said "0 faults" (29 Dec 2026). In those hours it is at noon.
const ALARM = () => { const d = new Date(), h = d.getHours() + d.getMinutes() / 60; return h > 3.5 && h < 7.5 ? '12:00' : '07:00'; };
const ymd = (n) => { const d = new Date(Date.now() + n * DAY); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

function some() {
  const now = Date.now(), log = (s) => { const o = {}; for (let i = 0; i < s.length; i++) if (s[i] === '1') o[ymd(-i)] = true; return o; };
  const journal = {}; journal[ymd(0)] = { text: 'Up early. Wrote for an hour before the others woke.', mood: 4 }; journal[ymd(-1)] = { text: 'A slow, good day. Finished the first part of the book.', mood: 4 }; journal[ymd(-2)] = { text: 'Rain all day; tea and the garden plans.', mood: 3 }; journal[ymd(-365)] = { text: 'The first snow of the winter.', mood: 5 };
  const thumb = (ys) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200" viewBox="0 0 480 600"><rect width="480" height="600" fill="#fff"/><g fill="none" stroke="#000" stroke-width="8">' + ys.map((y) => '<path d="M60 ' + y + 'q90 -70 180 0t180 0"/>').join('') + '</g></svg>');
  const stroke = (y) => ({ t: 'p', c: 0, s: 1, p: Array.from({ length: 40 }, (_, i) => (i % 2 ? y + Math.round(60 * Math.sin(i / 4)) : 60 + i * 9)) });
  return {
    'notes/items': [
      { id: 'n1', title: 'Trip to Lisbon', body: 'Flights on the 12th, back on the 18th.\n\n- [x] Book the hotel in Alfama\n- [ ] Tram 28 early in the morning\n- [ ] Pastéis de Belém\n\nSee [[Packing list]].\n\n## Where\n\n1. Alfama\n2. Belém\n\n> Bring **good** shoes, and *no* umbrella.\n\n[The tram](https://example.org/tram)', pinned: true, tags: ['travel'], created: now - 9 * DAY, updated: now - 3600000 },
      { id: 'n2', title: 'Packing list', body: 'Passport, charger, the Kindle, a light jacket.', pinned: false, tags: ['travel'], created: now - 8 * DAY, updated: now - DAY },
      { id: 'n3', title: 'Ideas for the garden', body: 'Tomatoes along the south wall; basil in pots; a bench under the fig tree.', pinned: false, tags: ['home', 'ideas'], created: now - 20 * DAY, updated: now - 3 * DAY },
      { id: 'n4', title: '', body: 'A note without a title, about the Left Hand of Darkness.', pinned: false, tags: [], created: now - 30 * DAY, updated: now - 5 * DAY }],
    'notes/hist-n1': [{ at: now - 2 * DAY, title: 'Trip to Lisbon', body: 'Flights on the 12th.' }, { at: now - 7200000, title: 'Trip to Lisbon', body: 'Flights on the 12th, back on the 18th.' }],
    'todo/lists': ['Personal', 'Work', 'Errands'],
    'todo/items': [
      { id: 't1', text: 'Finish the lock screen', done: false, due: ymd(-3), priority: 2, list: 'Work', created: now - 9 * DAY },
      { id: 't2', text: 'Read 30 pages', done: false, due: ymd(0), priority: 0, list: 'Personal', repeat: 'daily', created: now - 9 * DAY },
      { id: 't3', text: 'Renew passport', done: false, due: ymd(1), priority: 1, list: 'Errands', note: 'Two photos, the old one, and the form.', created: now - 9 * DAY },
      { id: 't5', text: 'Call the plumber', done: false, due: ymd(6), priority: 0, list: 'Personal', created: now - DAY },
      { id: 't6', text: 'Clean the bicycle', done: false, due: '', priority: 0, list: 'Personal', created: now - DAY },
      { id: 't4', text: 'Buy coffee beans', done: true, doneAt: ymd(0), due: '', priority: 0, list: 'Errands', created: now - 9 * DAY }],
    'calendar/events': [
      { id: 'e1', title: 'Team standup', date: ymd(0), time: '09:30', end: '10:00', repeat: 'weekly' },
      { id: 'e2', title: 'Dinner with Maria', date: ymd(0), time: '20:00', end: '22:00', location: 'The old harbour', notes: 'She brings the photographs of the summer.', repeat: 'none' },
      { id: 'e3', title: 'Dentist', date: ymd(2), time: '10:00', end: '10:45', repeat: 'none' },
      { id: 'e4', title: 'Maria’s birthday', date: ymd(4), time: '', allDay: true, repeat: 'yearly' }],
    'cards/decks': [
      { id: 'd1', name: 'Capitals of Europe', cards: [['France', 'Paris'], ['Portugal', 'Lisbon'], ['Greece', 'Athens'], ['Norway', 'Oslo'], ['Austria', 'Vienna'], ['Poland', 'Warsaw']].map((c, i) => ({ id: 'c' + i, front: c[0], back: c[1] })), created: now - 6 * DAY, updated: now - DAY },
      { id: 'd2', name: 'Italian verbs', cards: [['to eat', 'mangiare'], ['to read', 'leggere'], ['to sleep', 'dormire']].map((c, i) => ({ id: 'v' + i, front: c[0], back: c[1] })), created: now - 3 * DAY, updated: now - 3 * DAY },
      { id: 'd3', name: 'An empty deck', cards: [], created: now, updated: now }],
    'cook/recipes': [
      { id: 'r1', title: 'Tomato & Basil Soup', serves: 4, minutes: 35, ingredients: ['800 g tomatoes', '1 onion', '2 tbsp olive oil', '½ tsp salt', '1 bunch basil'], steps: ['Chop the onion and soften it in the oil for 5 minutes.', 'Add the tomatoes and cook for 20 minutes.', 'Blend, stir in the basil and serve.'], source: 'https://example.org/soup', site: 'example.org', added: now - 4 * DAY },
      { id: 'r2', title: 'Lemon Pancakes', serves: 2, minutes: 20, ingredients: ['100 g flour', '1 egg', '150 ml milk', '1 lemon'], steps: ['Whisk the flour, egg and milk.', 'Fry for 2 minutes a side.', 'Squeeze the lemon over.'], source: '', site: '', added: now - 2 * DAY }],
    'wallet/items': [
      { id: 'p1', name: 'Library card', kind: 'code128', code: 'LIB-2048-7731', note: 'City library', until: '', created: now - 40 * DAY },
      { id: 'p2', name: 'Train to Porto', kind: 'qr', code: 'TRAIN-PORTO-COACH4-SEAT21', note: 'Coach 4, seat 21', until: ymd(5), created: now - DAY },
      { id: 'p3', name: 'Concert', kind: 'qr', code: 'C-1', note: '', until: ymd(-5), created: now - 60 * DAY }],
    'habits/items': [
      { id: 'h1', name: 'Read 20 minutes', icon: 'book', target: 7, log: log('0111111011111110111'), created: now - 30 * DAY },
      { id: 'h2', name: 'Walk', icon: 'sun', target: 5, log: log('1101101110110111011'), created: now - 30 * DAY },
      { id: 'h3', name: 'Water', icon: 'drop', target: 7, log: log('1111011111111011111'), created: now - 30 * DAY }],
    'journal/entries': journal,
    'pet/state': pet(noon(), 12, 2),
    ...petLife(noon(), (n) => dayKey(noon() + n * DAY), 0),
    'focus/log': [0, 0, 1, 2, 2, 4, 5].map((n) => ({ date: ymd(-n), minutes: 25 })),
    'bluetooth/things': [{ addr: '02:00:5E:10:00:01', name: 'Ada’s headphones', kind: 'sound', last: Date.now() - 2 * 86400000 }],
    'clock/cities': [{ id: 'tk', name: 'Tokyo', tz: 'Asia/Tokyo', off: 540, dst: '' }, { id: 'ny', name: 'New York', tz: 'America/New_York', off: -300, dst: 'us' }],
    'clock/alarms': [{ id: 'a1', time: ALARM(), days: [1, 2, 3, 4, 5], on: true, sunrise: 20, level: 12, label: 'Work' }, { id: 'a2', time: '09:30', days: [], on: false, sunrise: 0, level: 24, label: '' }],
    'weather/places': [{ id: 'w1', name: 'Lisbon', label: 'Lisbon, Portugal', lat: 38.72, lon: -9.14 }, { id: 'w2', name: 'Oslo', label: 'Oslo, Norway', lat: 59.91, lon: 10.75 }],
    'calculator/history': [{ expr: '12×7', result: '84' }, { expr: '√(2)', result: '1.4142135624' }, { expr: 'x^2 = 9', result: 'x = −3, x = 3', kind: 'solve', title: 'x² = 9' }, { expr: 'sin(x)', result: 'y = sin(x)', kind: 'graph', fns: ['sin(x)'] }],
    'sketch/items': [{ id: 's1', title: 'The harbour', created: now - DAY, updated: now - DAY, paper: 'blank', w: 480, h: 600, strokes: [stroke(150), stroke(260), stroke(380)] }, { id: 's2', title: 'Plan of the garden', created: now - 3 * DAY, updated: now - 3 * DAY, paper: 'grid', w: 480, h: 600, strokes: [stroke(200)] }],
    'sketch/thumb-s1': thumb([150, 260, 380]), 'sketch/thumb-s2': thumb([200]),
    'wiki/saved': [{ title: 'Lisbon', lang: 'en', desc: 'Capital city of Portugal', words: 9000, at: now - DAY }],
    'wiki/recent': [{ title: 'Tram', lang: 'en', desc: 'Vehicle running on rails along streets', at: now - 3600000 }, { title: 'Lisbon', lang: 'en', desc: 'Capital city of Portugal', at: now - DAY }],
    'dict/saved': [{ w: 'lantern', lang: 'en', m: 'light in a transparent protective case', at: now - DAY }],
    'dict/recent': [{ w: 'light', lang: 'en', m: 'electromagnetic radiation that can produce a visual sensation', at: now }, { w: 'lantern', lang: 'en', m: 'light in a transparent protective case', at: now - DAY }],
    'gemini/convos': [{ id: 'g1', title: 'A name for the boat', preview: 'What about Aurora?', updated: now - 7200000, at: now - 7200000, count: 2 }],
    'gemini/c-g1': { messages: [{ role: 'user', text: 'A name for the boat?', at: now - 7200000 }, { role: 'assistant', text: 'What about **Aurora**? It is:\n\n- short\n- easy to call over the wind\n\nOr *Bright Star*.', at: now - 7190000 }] },
    'bin/items': [{ id: 'b1', app: 'notes', item: { id: 'nx', title: 'Old shopping list', body: 'Milk', tags: [], created: 1, updated: 2 }, title: 'Old shopping list', at: now - 2 * DAY, extra: null }, { id: 'b2', app: 'todo', item: { id: 'tx', text: 'Water the plants', done: false, due: '', priority: 0, list: 'Personal', created: 1 }, title: 'Water the plants', at: now - 29 * DAY, extra: null }],
    'wall/config': { tiles: ['light.kitchen', 'sensor.living_room_temperature', 'lock.front_door', 'scene.movie_night', 'climate.living_room'] }
  };
}
// The Companion's pet as the kernel keeps it (kernel/pet.go): a fox of so many
// days, up and looked after a moment ago (so it is awake at whatever hour the
// sweep runs), with what it has grown through in its album, `own` pictures of
// its owner's, and a mark on its chart for every day.
// The sample pet is stamped at the next noon: page-sweep.js sets the pet's own
// clock to 12:00, so a sweep in the middle of the night sees it awake, as fed
// and as dusty as written here, and not a sleeper that takes no food (which
// kept the larder and the games out of every sweep run after 21:00).
function noon() { const d = new Date(); d.setHours(12, 0, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); }
const EGG = Date.UTC(2025, 0, 1, 9, 30);
// Its things (kernel/petthings.go): what it has got, what of that it wears and
// what stands in its room, its leaves, and where they came from. Every way of
// the last days is written as paid in full, so a sweep's first look finds no
// new leaves whatever the sample data of the other apps says of those days
// (the line of a find is a scene of its own, tools/scenes/pet.js).
const GOODS = ['cap', 'party', 'nightcap', 'flower', 'straw', 'beanie', 'tophat', 'wizard', 'crown', 'square', 'winged', 'halfmoon', 'monocle', 'bell', 'kerchief', 'key', 'scarf', 'garland',
  'stripes', 'dots', 'checks', 'stars', 'waves', 'rugstripes', 'rugdots', 'rugstar', 'cactus', 'globe', 'clock', 'cup', 'curtains', 'box', 'lights', 'blocks', 'kite', 'teddy'];
function dayKey(ms) { const d = new Date(ms), two = (n) => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
function things(now, days, all) {
  const paid = {};
  for (let i = 0; i <= Math.min(days, all ? 58 : 14); i++) paid[dayKey(now - i * DAY)] = { visit: 2, care: 6, reading: 6, habits: 8, focus: 4, journal: 3, cards: 3 };
  // (its collection, kernel/petcollect.go: where it has been, the skies and seasons it has seen, the feast days kept; and its owner's birthday)
  return all
    ? { leaves: 99999, earned: 99999, own: GOODS.slice(), on: { hat: 'wizard', glasses: 'halfmoon', neck: 'scarf', wall: 'stars', rug: 'rugstar', shelf: 'cup', window: 'lights' }, toys: { ball: 40, peekaboo: 31, blocks: 9, kite: 30, teddy: 12 }, paid,
      been: ['room', 'kitchen', 'bath', 'garden', 'library'], skies: ['clear', 'cloud', 'fog', 'rain', 'snow', 'storm'], seasons: ['spring', 'summer', 'autumn', 'winter'], feasts: ['yours', 'its', 'days', 'newyear'], yours: '02-29' }
    : { leaves: 74, earned: 329, own: ['cap', 'square', 'bell', 'rugdots', 'cactus', 'curtains', 'kite'], on: { hat: 'cap', neck: 'bell', rug: 'rugdots', shelf: 'cactus', window: 'curtains' }, toys: { ball: 6, kite: 2 }, paid,
      been: ['room', 'kitchen', 'garden'], skies: ['clear', 'rain'], seasons: ['autumn', 'winter'], feasts: [], yours: '03-14' };
}
function reading(now, days, all) {
  const mins = {};
  for (let k = 0; k < Math.min(days, all ? 100 : 9); k++) if (k !== 3) mins[dayKey(now - k * DAY)] = 18 + (k * 7) % 40;
  const from = 'The Keeper of the Light';
  const words = [['quay', 'a wall by the water where boats are tied up', 3, 3], ['lantern', 'a lamp with a case that keeps the wind from its flame', 2, 1],
    ['shutter', 'a cover of wood for a window, which swings on hinges and is closed against wind and weather', 0, 0]]
    .concat(all ? Array.from({ length: 41 }, (_, i) => ['word' + (i + 1), i % 5 ? 'what the ' + (i + 1) + 'th word means, in a few words' : 'a meaning that goes on for much longer than a line has room for, as some entries of a dictionary do when they say everything at once', i % 4, i % 3]) : []);
  const books = [{ path: 'documents/Walden.epub', title: 'Walden', author: 'Henry David Thoreau', at: now - 9 * DAY, days: 21, note: 'Ada and I finished \u201cWalden\u201d by Henry David Thoreau. 21 days from the first page to the last. I kept the best sentence for myself.' }]
    .concat(all ? Array.from({ length: 14 }, (_, i) => ({ path: 'documents/Book ' + (i + 1) + '.epub', title: i % 4 ? 'Book number ' + (i + 1) : 'A book whose title goes on for much longer than one line of a list has room for, number ' + (i + 1), author: i % 3 ? 'An Author' : '', at: now - (20 + i * 9) * DAY, days: 3 + i, note: 'Ada and I finished it in ' + (3 + i) + ' days.' })) : []);
  return { pages: all ? 3460 : 214, minutes: all ? 9120 : 508, days: mins, level: all ? 5 : 2, quizzes: all ? 40 : 3, right: all ? 151 : 9, asked: all ? 190 : 13, books,
    words: words.map((w, i) => ({ w: w[0], g: w[1], from, at: now - (i + 1) * 3600000, asked: w[2], right: Math.min(w[2], w[3]) })) };
}
function pet(now, days, own, all) {
  const hatched = now - days * DAY - 3600000, f = (d) => 0.3 + 0.7 * (1 - Math.exp(-d / 12));
  const size = (d) => ({ g: Math.round(5000 * Math.pow(f(d), 2.2)), mm: Math.round(400 * f(d)) });
  const ages = [['baby', 0], ['child', 3], ['young', 10], ['grown', 30], ['wise', 120]].filter((a) => a[1] <= days);
  const shape = (d) => (d >= 10 ? 'sporty' : undefined);
  const album = ages.map((a, i) => Object.assign({ id: i + 1, at: hatched + a[1] * DAY, age: a[0], mood: 'glad', shape: shape(a[1]), days: a[1] }, size(a[1])));
  for (let i = 0; i < own; i++) { const d = Math.round((i + 1) * days / (own + 1)); album.push(Object.assign({ id: album.length + 1, at: hatched + d * DAY + 3600000, age: ages.filter((a) => a[1] <= d).pop()[0], mood: i % 3 ? 'calm' : 'glad', shape: shape(d), days: d, own: true }, size(d))); }
  return Object.assign(things(now, days, all), {
    // (the egg's moment is what its tastes come from: a fixed one, so the larder reads the same on every day's sweep)
    kind: 'fox', name: 'Pip', egg: EGG, warm: 6, hatched, strokes: 3, said: 3, at: now, touched: now, seen: now,
    food: 62, rest: 71, clean: 38, fun: 55, close: 80, mess: ['crumbs'], meals: 20, trained: 2,
    tastes: { berries: 2, porridge: 1, apple: 1, cheese: -1 }, care: { fed: 20, washed: 2, played: 22, cuddled: 30 },
    shape: shape(days), aged: ages[ages.length - 1][0], album, photos: album.length,
    // (what it read with its owner, kernel/petread.go: a streak with a rest day in it, a finished book and its note, words looked up; an old one has many)
    read: reading(now, days, all),
    marks: Array.from({ length: Math.min(days + 1, 400) }, (_, i) => { const d = days + 1 > 400 ? Math.round(i * days / 399) : i; return Object.assign({ d }, size(d)); })
  });
}

// What it was told, the talks it has had, its question of the day, its notes in
// the Journal and what it makes of the names in a book (kernel/pettalk.go,
// petcurious.go, petlife.go). `many`: as full as it gets.
function petLife(now, ymd, many) {
  const told = [['My name is Ada.', 9], ['My sister is called Ana.', 8], ['I live in Porto.', 7], ['I\u2019m a teacher.', 6], ['I love old maps.', 5], ['I don\u2019t like horror.', 5], ['My best friend is Tiago.', 3], ['I could eat soup every day.', 1],
    ['My grandmother lives in a small house by the sea and bakes an apple cake with cinnamon every single Sunday afternoon in winter.', 1]]
    .concat(Array.from({ length: many ? 190 : 0 }, (_, i) => ['I like ' + ['the colour', 'the smell', 'the sound'][i % 3] + ' of thing number ' + (i + 1) + '.', 1])).slice(0, 200)
    .map((x, i) => ({ id: i + 1, text: x[0], at: now - x[1] * DAY }));
  const line = (id, who, text, more) => Object.assign({ id, who, text, at: now - 7200000 + id * 60000 }, more || {});
  const talk = [line(1, 'pet', 'Hello, Ada. How is your day going?', { mood: 'glad' }), line(2, 'you', 'I am tired'),
    line(3, 'pet', 'Then sit down with me. What took the most out of you?', { mood: 'calm' }), line(4, 'you', 'what do you think about hedgehogs?'),
    line(5, 'pet', 'I think hedgehogs are very shy and very clever. Do you like them?', { by: 'kindle' }), line(6, 'you', 'write me a poem'),
    line(7, 'pet', 'The rain came by, and stayed for tea.\nIt tapped the glass, and talked to me.\nI told it all I know of you.\nIt said: \u201cHow nice. I like them too.\u201d', { mood: 'glad' }), line(8, 'you', 'I have a new job'),
    line(9, 'pet', 'A new job! Are you more glad, or more nervous?', { quick: ['Glad', 'Nervous', 'Both'], keep: { text: 'I have a new job.' } })];
  const out = { 'pet/knows': { told, next: told.length },
    'pet/asks': { day: ymd(0), id: 'travel', text: 'Where would you like to travel, if you could leave tomorrow?', next: 3, days: [{ id: 1, text: 'I have an exam.', what: 'exam', day: ymd(3) }, { id: 2, text: 'I have a dentist appointment at 10.', what: 'the dentist', day: ymd(5), time: '10:00' }], was: { travel: { day: ymd(0), n: 1 } } },
    'pet/life': { begun: true, day: ymd(0), notes: [{ day: ymd(0), kind: 'mark', text: 'You marked this today: \u201cIt is good to have an end to journey toward; but it is the journey that matters, in the end\u201d. I went back to it, too.' }, { day: ymd(-1), kind: 'hard', text: 'Ada had a hard day. I moved up on the rug.' }] },
    ['pet/talk-' + ymd(0)]: { lines: talk, next: talk.length } };
  for (let i = 1; i <= (many ? 60 : 3); i++) out['pet/talk-' + ymd(-i)] = { lines: talk.slice(0, 2 + (i * 2) % 7).map((l) => Object.assign({}, l, { at: l.at - i * DAY })), next: 9 };
  return out;
}

// names and texts a person writes: these get long, or many
const NAMES = /^(title|text|name|note|location|front|back|label|desc|m|w|preview)$/;
function lengthen(v, k, app) {
  if (typeof v === 'string') return NAMES.test(k) && v && !/^(wall|bin)$/.test(app) ? v + LONG : v;
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' && /^(tags|ingredients|steps)$/.test(k) ? x + (k === 'tags' ? '-with-a-very-long-name-of-its-own' : LONG) : lengthen(x, k, app)));
  if (v && typeof v === 'object') { const o = {}; for (const i of Object.keys(v)) o[i] = lengthen(v[i], i, app); return o; }
  return v;
}
function multiply(v) {
  if (!Array.isArray(v) || !v.length || typeof v[0] !== 'object') return v;
  const out = [];
  for (let n = 0; n < 60; n++) { const x = JSON.parse(JSON.stringify(v[n % v.length])); if (x.id) x.id += '-' + n; for (const k of ['title', 'name', 'text', 'w']) if (typeof x[k] === 'string' && x[k]) { x[k] += ' ' + (n + 1); break; } out.push(x); }
  return out;
}
const BOOKS = ['The Left Hand of Darkness - Ursula K. Le Guin.epub', 'Walden - Henry David Thoreau.mobi', 'Tides of the harbour.pdf', 'A Winter Story - Ada Finch.txt'];

// a small EPUB: three chapters, a list of contents, a note, a table
function zip(files) {
  const { crc32 } = require('zlib'), parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const b = Buffer.from(text), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(b);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); h.copy(c, 16, 14, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, b); dir.push(c, n); at += 30 + n.length + b.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat(parts.concat(d, e));
}
function book() {
  const page = (t, body) => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${t}</title></head><body>${body}</body></html>`;
  // What happens at a lighthouse, each line said once in a chapter. (One line
  // over and over, "The keeper counted the steps, 4 and one more…", left the
  // Companion nothing to ask about: a refrain is no question, kernel/bookquiz.go.)
  const LINES = ['The keeper counted the steps to the gallery and looked over the water where the boats went by.',
    'A grey cat slept on the coil of rope beside the stove and would not be moved.',
    'Rain ran down the long windows, and the brass of the lamp shone like a small sun.',
    'Far out, a bell buoy rang whenever the swell lifted it from its sleep.',
    'The logbook lay open at the day\u2019s page, with the hour of each passing ship set down in ink.',
    'Bread was baking below, and its smell climbed the tower faster than anyone could.',
    'Somebody had left a pair of wet boots on the third landing to dry.',
    'The tide turned at four, and the fishing fleet came home in a ragged line behind the gulls.',
    'Every hour the great lens was wound again, a hundred turns of the iron handle.',
    'Salt had eaten the green paint from the door, so it stood half open in any weather.',
    'A letter from the mainland waited on the shelf, unopened since the supply boat called.',
    'The kettle sang on the stove while fog came creeping across the harbour mouth.',
    'Children from the village brought mussels in a bucket and asked to climb the stairs.',
    'Old charts were pinned to the wall, their corners curled by forty damp winters.',
    'When the fog thickened, the horn spoke twice a minute, and the windows hummed with it.',
    'A lost gull walked the gallery rail as if it owned the whole grey sea.',
    'The telescope stood on its tripod, pointed at the reef where the wreck showed at low water.',
    'Supper was fish soup and yesterday\u2019s loaf, eaten by the light of a single candle.',
    'Before dawn the wind dropped, and the sea lay as flat as a slate roof.',
    'The barometer on the stair had fallen since noon, and nobody liked the look of it.',
    'Two candles and a box of matches were kept in the drawer under the chart table.',
    'A fisherman\u2019s wife waved a white cloth from the pier, as she did every evening.',
    'The clock in the watch room lost three minutes a week and was forgiven for it.',
    'Seaweed lay in black heaps along the shingle after the high water of the night.',
    'From the gallery the whole coast could be seen, as far as the chalk headland.',
    'The spare wicks were trimmed every seventh day and laid in a row on a clean towel.',
    'A drift net hung drying between two posts, mended in a dozen places with red twine.',
    'At midnight the beam swept over the roofs, and the dogs of the village barked at it.'];
  // n paragraphs from the from-th on, of one line and of two by turns; each chapter (k) begins elsewhere in the list
  const para = (from, n, k) => Array.from({ length: n }, (_, i) => { const j = from + i, a = j + (j >> 1) + k * 9; return `<p>${LINES[a % LINES.length]}${j % 2 ? ' ' + LINES[(a + 1) % LINES.length] : ''}</p>`; }).join('');
  const ch = ['The Harbour', 'The Storm', 'The Morning After', 'Afterword'];
  // (the last one is two sentences long: too little for the Companion to ask about)
  const SHORT = '<p>The lamp was lit again that evening, and it has been lit every evening since.</p><p>Nobody in Port Erin spoke of the storm for long.</p>';
  // people, for the Companion's "Who is who" and its questions (kernel/bookwho.go): each chapter brings somebody
  const who = ['<p>Marta Hale kept the lamp that winter. \u201CThe oil is low,\u201D said Marta, and Mr Tolland nodded.</p><p>Nobody asked Mr Tolland why he had come to Port Erin, and Marta did not ask either.</p><p>In the evening Marta walked down to the quay, and Marta counted the boats twice.</p>',
    '<p>The storm came from the north. \u201CClose the shutters,\u201D said Marta, and Jonas ran to the stair.</p><p>When the glass broke, Jonas held the frame until Mr Tolland came with the boards.</p><p>All night Jonas watched the lamp, and Marta watched Jonas.</p>',
    '<p>In the morning Port Erin lay white with salt, and Jonas made the tea.</p><p>\u201CWe lost two panes,\u201D said Mr Tolland. Marta laughed, and Jonas laughed with her.</p>'];
  return zip([['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['c.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="i"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="i">sweep</dc:identifier><dc:title>The Keeper of the Light</dc:title><dc:creator>Ada Finch</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="n" href="n.xhtml" media-type="application/xhtml+xml" properties="nav"/>' + ch.map((_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('') + '</manifest><spine>' + ch.map((_, i) => `<itemref idref="c${i}"/>`).join('') + '</spine></package>'],
    ['n.xhtml', page('Contents', '<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol>' + ch.map((c, i) => `<li><a href="c${i}.xhtml">${c}</a></li>`).join('') + '</ol></nav>')]
  ].concat(ch.map((c, i) => [`c${i}.xhtml`, i === 3 ? page(c, `<h1>${c}</h1>${SHORT}`) : page(c, `<h1>${c}</h1>${who[i]}${para(0, 9, i)}<h2>A part of it</h2>${para(9, 4, i)}<blockquote><p>The sea gives back what it is given.</p></blockquote>` + (i ? '' : '<p>He had a rule<a href="#f1">1</a> for such nights.</p><ul><li>Bread</li><li>Rope</li></ul>') + para(13, 6, i) + (i ? '' : '<p id="f1">1. Never leave the lamp.</p>'))])));
}

// News: two sites and their articles, as the kernel keeps them (kernel/news.go).
// The articles are in the feed, so nothing is asked of the web.
exports.news = function (dir, kind, at) {
  const now = Date.now(), hour = 3600000, para = '<p>The harbour was quiet, and the old captain counted the steps to the bridge and back again, as every evening since the lamp was changed.</p>';
  const titles = ['The storm passes the harbour and every boat is safe', 'A year at the lighthouse', 'The bridge is closed on Friday', 'What the new ferry timetable means for the islands', 'Bread, salt and a good oven', 'The oldest map of the coast is on show again',
    'Fewer gulls, more terns: the winter count', 'How a clockmaker reads the tide'];
  const feeds = [{ id: 'aa11', name: 'Harbour Gazette', site: 'gazette.example' }, { id: 'bb22', name: kind === 'long' ? 'The Quarterly Review of Lighthouses, Harbours and Small Islands' : 'Lamp & Sea', site: 'lampandsea.example' }];
  const n = kind === 'lots' ? 40 : 4;
  fs.mkdirSync(path.join(dir, 'data/news'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'cache/news'), { recursive: true });
  const all = feeds.map((f, k) => Array.from({ length: n }, (_, i) => {
    let t = titles[(k * 4 + i) % titles.length]; if (kind === 'long') t += ', and everything else that was said about it at the meeting of the harbour council last Thursday evening';
    return { id: (k ? 'b' : 'a') + String(i).padStart(15, '0'), feed: f.id, title: t, link: at + '/story', by: i % 2 ? 'Ada Finch' : '', at: now - (i * 5 + k * 2 + 1) * hour, sum: 'The harbour was quiet.',
      body: i === 2 ? '<p>From eight to noon.</p>' : '<h2>Before the storm</h2>' + para.repeat(6) + '<ul><li>The bridge</li><li>The lamp</li></ul><p>See <a href="' + at + '/story">the first report</a>.</p>' + para.repeat(8) };
  }));
  all.forEach((l, k) => fs.writeFileSync(path.join(dir, 'cache/news', feeds[k].id + '.json'), JSON.stringify(l)));
  fs.writeFileSync(path.join(dir, 'data/news/feeds.json'), JSON.stringify(feeds.map((f, k) => Object.assign(f, { url: at + '/feed' + k, whole: false, count: n, updated: now, added: now, error: k && kind === 'long' ? 'lampandsea.example answered Service Unavailable.' : '' }))));
  fs.writeFileSync(path.join(dir, 'data/news/read.json'), JSON.stringify({ [all[0][1].id]: now }));
  fs.writeFileSync(path.join(dir, 'data/news/kept.json'), JSON.stringify([{ id: all[1][1].id, title: all[1][1].title, feed: 'bb22', name: feeds[1].name, at: all[1][1].at }]));
};

exports.KINDS = ['some', 'none', 'long', 'lots'];
exports.write = (dir, kind, epub) => {
  const ours = book();
  if (path.resolve(dir) === path.resolve(__dirname, '..')) throw new Error('sweep-data: only for a throwaway copy');
  const data = path.join(dir, 'data'), docs = path.join(dir, 'devroot/us/documents');
  fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true }); fs.mkdirSync(docs, { recursive: true });
  // (the simulator shows sample highlights when there is no file of them)
  if (kind === 'none') { fs.writeFileSync(path.join(docs, 'My Clippings.txt'), ''); return; }
  const all = some();
  if (kind === 'lots') Object.assign(all, petLife(noon(), (n) => dayKey(noon() + n * DAY), true)); // (its own many: 200 sentences, 61 talks)
  for (const key of Object.keys(all)) {
    let v = all[key]; const app = key.split('/')[0];
    if (kind === 'long' && !/^pet\/(told|asks|life|talk)/.test(key)) v = lengthen(v, '', app);
    if (kind === 'lots' && !/^(bin|wall|focus|pet)\//.test(key)) v = multiply(v);
    if (kind === 'lots' && key === 'pet/state') v = pet(noon(), 500, 24, true); // an old one: a full album, a chart of more days than it has bars, every thing the shop has
    const f = path.join(data, key + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v));
  }
  const body = 'A Winter Story\n\n' + Array.from({ length: 80 }, (_, i) => 'Paragraph ' + (i + 1) + '. The snow came early that year, and the lamps along the harbour burned through the afternoon.').join('\n\n');
  const put = (name) => { const f = path.join(docs, name); if (/\.epub$/.test(name)) fs.writeFileSync(f, epub ? fs.readFileSync(epub) : ours); else fs.writeFileSync(f, /\.txt$/.test(name) ? body : 'stand-in'); };
  BOOKS.forEach((b) => put(kind === 'long' ? b.replace(/( - |\.)/, ' and Other Stories of the Sea, the Harbour and the Long Northern Winter$1') : b));
  if (kind === 'lots') for (let i = 1; i <= 80; i++) put('Book number ' + i + ' - Some Author.' + ['epub', 'mobi', 'pdf', 'txt'][i % 4]);
  for (const f of ['Notes/plan.md', 'Notes/numbers.csv', 'photo.png', 'readme.log']) { const at = path.join(docs, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, f.endsWith('.png') ? Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') : '# A plan\n\nOne, two, three.\n'); }
};

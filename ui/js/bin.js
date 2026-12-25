/*
 * Recently deleted — bin.js
 *
 * Deleted notes, tasks, events, journal entries, sketches, habits, passes, recipes
 * and decks go here first and stay for 30 days (kv bin/items, newest first). Settings › Recently deleted lists them,
 * puts one back, deletes one for good, or empties the bin; each app's own menu
 * opens the same page for that app only.
 *
 * KOS.bin: put(app, item, title, extra, cb), putAll(app, items, titleOf,
 * extraOf, cb), list(app), restore(entry, cb),
 * forget(id, cb), empty(app, cb), APPS, DAYS, left(entry), app(id).
 *
 * An entry: { id, app, item, title, at, extra }. `extra` holds what lives
 * beside the item (a sketch's thumbnail), put back with it. The journal keeps
 * its entries by day, not in a list (map): its item is { id: the day, e: entry }.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util;
  var DAY = 86400000, DAYS = 30, MAX = 500;

  // what can be deleted, by app: where its list lives, and in words
  var APPS = {
    notes: { key: 'items', name: 'Notes', one: 'note', icon: 'notes' },
    todo: { key: 'items', name: 'Tasks', one: 'task', icon: 'todo' },
    calendar: { key: 'events', name: 'Events', one: 'event', icon: 'calendar' },
    journal: { key: 'entries', name: 'Journal entries', one: 'entry', icon: 'journal', map: true },
    sketch: { key: 'items', name: 'Sketches', one: 'sketch', icon: 'sketch' },
    habits: { key: 'items', name: 'Habits', one: 'habit', icon: 'habit' },
    wallet: { key: 'items', name: 'Passes', one: 'pass', icon: 'ticket' },
    cards: { key: 'decks', name: 'Decks', one: 'deck', icon: 'cards' },
    cook: { key: 'recipes', name: 'Recipes', one: 'recipe', icon: 'cook' }
  };
  var ORDER = ['notes', 'todo', 'calendar', 'journal', 'sketch', 'habits', 'wallet', 'cook', 'cards'];

  function db() { return KOS.kv('bin'); }
  // the bin without what has been there 30 days
  function live() {
    var cut = Date.now() - DAYS * DAY;
    return (db().peek('items', []) || []).filter(function (e) { return e && e.at > cut && APPS[e.app]; });
  }
  // Saves the bin. What leaves it for good (deleted now, emptied, past 30
  // days or past the 500) takes what it kept beside it: a note's History.
  // `kept` is an entry that left because it was put back: nothing goes then.
  function save(list, cb, kept) {
    list = list.slice(0, MAX);
    var stay = {};
    U.each(list, function (e) { stay[e.id] = true; });
    U.each(db().peek('items', []) || [], function (e) {
      if (!e || stay[e.id] || (kept && e.id === kept) || e.app !== 'notes' || !e.item) return;
      KOS.kv('notes').del('hist-' + e.item.id);
    });
    db().put('items', list, function (err) { if (cb) cb(err); });
  }

  var B = KOS.bin = {
    APPS: APPS, ORDER: ORDER, DAYS: DAYS,
    app: function (id) { return APPS[id]; },
    // days left before it goes for good (1 on its last day)
    left: function (e) { return Math.max(1, Math.ceil((e.at + DAYS * DAY - Date.now()) / DAY)); },
    list: function (app) { return live().filter(function (e) { return !app || e.app === app; }); },
    put: function (app, item, title, extra, cb) {
      B.putAll(app, [item], function () { return title; }, extra ? function () { return extra; } : null, cb);
    },
    // several at once (To-Do's Clear completed): one save
    putAll: function (app, items, titleOf, extraOf, cb) {
      if (!APPS[app]) return cb && cb();
      var l = live(), now = Date.now();
      U.each(items || [], function (item) {
        if (!item) return;
        l.unshift({ id: U.uid(), app: app, item: U.clone(item), title: String(titleOf(item) || '').slice(0, 200), at: now, extra: (extraOf && extraOf(item)) || null });
      });
      save(l, cb);
    },
    // Puts it back in its app's list (read fresh from the kernel, so nothing
    // changed meanwhile is lost). Something with the same id already there
    // (restored before, or never really gone) is left as it is.
    restore: function (e, cb) {
      var a = APPS[e.app];
      KOS.kv(e.app).get(a.key, function (err, list) {
        if (err) return cb && cb(err);
        var there;
        if (a.map) {
          list = U.clone(list && !(list instanceof Array) ? list : {});
          there = !!list[e.item.id];
          // the day was written on again meanwhile: both stay, one after the other
          if (there && e.item.e.text && list[e.item.id].text !== e.item.e.text) {
            list[e.item.id].text = (list[e.item.id].text ? list[e.item.id].text + '\n\n' : '') + e.item.e.text;
            there = false;
          } else if (!there) list[e.item.id] = U.clone(e.item.e);
        } else {
          list = (list || []).slice();
          there = list.some(function (x) { return x && x.id === e.item.id; });
          if (!there) list.push(U.clone(e.item));
        }
        KOS.kv(e.app).put(a.key, list, function (err2) {
          if (err2) return cb && cb(err2);
          if (e.extra) U.each(Object.keys(e.extra), function (k) { KOS.kv(e.app).put(k, e.extra[k]); });
          save(live().filter(function (x) { return x.id !== e.id; }), function () { if (cb) cb(null, !there); }, e.id);
        });
      }, a.map ? {} : []);
    },
    // The quiet button at the end of an app's list while that app has
    // something here ("Recently deleted · 3"): it opens the page for that app
    // alone, stacked, so Back returns to the app. foot() wraps it for the end
    // of a list; `also` are buttons that share the row (To-Do's Clear completed).
    button: function (app) {
      var n = B.list(app).length;
      if (!n) return null;
      return KOS.ui.h('button', { cls: 'btn small', text: 'Recently deleted · ' + n, 'aria-label': 'Recently deleted', onclick: function () {
        KOS.shell.launch('settings', { section: 'bin', app: app, only: true }, { stack: true });
      } });
    },
    foot: function (app, into, also) {
      var kids = (also || []).filter(function (x) { return !!x; }), bt = B.button(app);
      into.setAttribute('data-bin', String(B.list(app).length));
      if (bt) kids.push(bt);
      if (kids.length) into.appendChild(KOS.ui.h('div', { cls: 'list-foot' }, kids));
    },
    // Back in an app after Recently deleted: what was put back meanwhile,
    // added to the app's own list (never replacing it, so nothing the app
    // still holds is lost). True when something came back.
    merge: function (local, stored) {
      var have = {}, added = false;
      U.each(local, function (x) { if (x) have[x.id] = true; });
      U.each(stored || [], function (x) { if (x && !have[x.id]) { local.push(x); added = true; } });
      return added;
    },
    // the count foot() last showed in `into` is out of date (something was
    // put back, deleted for good or emptied meanwhile)
    stale: function (app, into) { return into.getAttribute('data-bin') !== String(B.list(app).length); },
    forget: function (id, cb) { save(live().filter(function (e) { return e.id !== id; }), cb); },
    empty: function (app, cb) { save(app ? live().filter(function (e) { return e.app !== app; }) : [], cb); }
  };
})(window.KOS);

/*
 * KindleOS core — kos.js
 *
 * Runs inside the Kindle's mesquite web engine (WebKit ~533, ES5 only):
 * no promises, no fetch API, no arrow functions, no let/const, no classList,
 * no flexbox. Everything here sticks to that.
 *
 * KOS.api        → talks to the kosd kernel daemon over XHR
 * KOS.settings   → cached user settings
 * KOS.kv(app)    → per-app persistent storage
 * KOS.events     → kernel events (battery, power, apps installed…)
 * KOS.screen     → E-Ink refresh manager
 */
(function (window) {
  'use strict';

  var KOS = window.KOS = window.KOS || {};
  KOS.version = '0.3.0-dev';

  // A stretch of text that has no box (a space where a line ends, a text
  // between two paragraphs, a range of nothing) measures as null in the
  // Kindle's browser; every other one answers a box of nothing. Whoever asks
  // for its width then threw "'null' is not an object": the self-test's own
  // look at a screen did, at every "a · b" that broke at its dot, and any page
  // that measures words can (asked of the Kindle itself, 27 Dec 2026). Mended
  // here once, for every page; the SDK does the same for a Store app.
  KOS.noBox = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  KOS.boxed = function (real) { return function () { return real.call(this) || KOS.noBox; }; };
  if (window.Range && Range.prototype && Range.prototype.getBoundingClientRect && !Range.prototype.kosBoxed) {
    Range.prototype.getBoundingClientRect = KOS.boxed(Range.prototype.getBoundingClientRect);
    Range.prototype.kosBoxed = true;
  }

  // ------------------------------------------------------------ utils

  KOS.util = {
    each: function (arr, fn) { for (var i = 0; i < arr.length; i++) { if (fn(arr[i], i) === false) break; } },
    extend: function (dst) {
      for (var i = 1; i < arguments.length; i++) {
        var src = arguments[i];
        if (src) for (var k in src) if (src.hasOwnProperty(k)) dst[k] = src[k];
      }
      return dst;
    },
    clone: function (o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); },
    uid: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
    pad: function (n) { return n < 10 ? '0' + n : '' + n; },
    // A text between quotation marks. What it quotes itself gets the single
    // ones: a highlight that begins with somebody speaking stood as
    // ““Close the shutters,” said Marta.” (27 Dec 2026)
    quote: function (s) {
      return '\u201C' + String(s === undefined || s === null ? '' : s)
        .replace(/[\u201C\u00AB]\s?/g, '\u2018').replace(/\s?[\u201D\u00BB]/g, '\u2019')
        .replace(/(^|[\s(\[\u2014])"/g, '$1\u2018').replace(/"/g, '\u2019') + '\u201D';
    },
    esc: function (s) {
      return String(s === undefined || s === null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },
    debounce: function (fn, ms) {
      var t;
      return function () {
        var args = arguments, self = this;
        clearTimeout(t);
        t = setTimeout(function () { fn.apply(self, args); }, ms);
      };
    },
    // Dates as local "YYYY-MM-DD" strings (what the kernel and lockscreen use).
    ymd: function (d) {
      d = d || new Date();
      return d.getFullYear() + '-' + KOS.util.pad(d.getMonth() + 1) + '-' + KOS.util.pad(d.getDate());
    },
    parseYmd: function (s) {
      var p = (s || '').split('-');
      return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1);
    },
    hasClass: function (el, c) { return (' ' + el.className + ' ').indexOf(' ' + c + ' ') > -1; },
    addClass: function (el, c) { if (!KOS.util.hasClass(el, c)) el.className = (el.className + ' ' + c).replace(/^\s+/, ''); },
    removeClass: function (el, c) {
      el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
    },
    toggleClass: function (el, c, on) {
      if (on === undefined) on = !KOS.util.hasClass(el, c);
      if (on) KOS.util.addClass(el, c); else KOS.util.removeClass(el, c);
    },
    // a temperature: '14°', '−1°' (a minus sign, not a hyphen)
    deg: function (v) { return String(Math.round(v)).replace(/^-/, '\u2212') + '\u00b0'; },
    // Undo for one change to a list of {id} items (a tick): undoList(before,
    // after) gives fn(current) → the current list with just that change taken
    // back. Items the change added go, items it removed come back where they
    // were, and in items it changed only the fields it changed are put back
    // (inside objects too: a habit's day, not its whole log), so anything else
    // changed meanwhile stays.
    undoList: function (before, after) {
      var C = KOS.util.clone;
      function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
      function isObj(o) { return !!o && typeof o === 'object' && !(o instanceof Array); }
      function put(cur, b, a) {
        var k, keys = {};
        for (k in b) if (b.hasOwnProperty(k)) keys[k] = 1;
        for (k in a) if (a.hasOwnProperty(k)) keys[k] = 1;
        for (k in keys) {
          if (same(b[k], a[k])) continue;
          if (isObj(b[k]) && isObj(a[k]) && isObj(cur[k])) put(cur[k], b[k], a[k]);
          else if (b[k] === undefined) delete cur[k];
          else cur[k] = C(b[k]);
        }
      }
      function byId(list) { var m = {}; for (var i = 0; i < list.length; i++) m[list[i].id] = list[i]; return m; }
      before = C(before || []); after = C(after || []);
      return function (current) {
        var out = C(current || []), b = byId(before), a = byId(after), i;
        for (i = out.length - 1; i >= 0; i--) {
          var id = out[i].id;
          if (a[id] && !b[id]) out.splice(i, 1);
          else if (a[id] && b[id] && !same(a[id], b[id])) put(out[i], b[id], a[id]);
        }
        var now = byId(out);
        for (i = 0; i < before.length; i++) {
          if (!a[before[i].id] && !now[before[i].id]) out.splice(Math.min(i, out.length), 0, C(before[i]));
        }
        return out;
      };
    }
  };
  var U = KOS.util;

  // While another program has the screen (KOReader: readers.js) nothing here may
  // draw. X would put it on the page of the book: a battery that went from 82
  // to 83% left a white patch on it (the Kindle, 2026-12-23). What draws by
  // itself goes through KOS.drawn(fn): fn runs now, or once when KindleOS is back.
  var held = null;
  var ticks = []; // what runs every minute (KOS.time.everyMinute)
  KOS.drawn = function (fn) {
    if (!held) return fn();
    for (var i = 0; i < held.length; i++) if (held[i] === fn) return;
    held.push(fn);
  };
  KOS.holdDrawing = function (on) {
    if (on) { held = held || []; return; }
    var l = held || [];
    held = null;
    U.each(l, function (fn) { try { fn(); } catch (e) { if (window.console) console.log(e); } });
  };

  // ------------------------------------------------------------ time

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];

  KOS.time = {
    DAYS: DAYS,
    MONTHS: MONTHS,
    offsetMs: 0, // kernel time zone override minus browser offset
    now: function () { return new Date(Date.now() + KOS.time.offsetMs); },
    // a moment that was kept (ms), as the clock on the screen tells it
    of: function (ms) { return new Date(+ms + KOS.time.offsetMs); },
    clock: function (d, withSeconds) {
      d = d || KOS.time.now();
      var h = d.getHours(), m = U.pad(d.getMinutes());
      var s = withSeconds ? ':' + U.pad(d.getSeconds()) : '';
      if (KOS.settings.get('clock24h') !== false) return U.pad(h) + ':' + m + s;
      var ap = h < 12 ? ' AM' : ' PM';
      h = h % 12 || 12;
      return h + ':' + m + s + ap;
    },
    /** "Thursday, 24 December"; year: with its year too (true, or 'other': only one that isn't this year). */
    dateLong: function (d, year) {
      d = d || KOS.time.now();
      return DAYS[d.getDay()] + ', ' + d.getDate() + '\u00A0' + MONTHS[d.getMonth()] + // (“24 December 2025” stays together)
        (year === true || year && d.getFullYear() !== KOS.time.now().getFullYear() ? '\u00A0' + d.getFullYear() : '');
    },
    dateShort: function (d) {
      d = d || KOS.time.now();
      return DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
    },
    greeting: function () {
      var h = KOS.time.now().getHours();
      if (h < 5) return 'Good night';
      if (h < 12) return 'Good morning';
      if (h < 18) return 'Good afternoon';
      return 'Good evening';
    },
    // Calls fn at the start of every minute (one DOM update per minute).
    // always: also while KOReader has the screen (an alarm's own clock)
    everyMinute: function (fn, always) {
      var timer = null, stopped = false;
      function run() { if (!stopped) fn(); }
      // The next minute is set before the listener is told, as the page's line to the kernel is
      // (KOS.events): a listener that threw, or that the Kindle's browser ended after ten
      // seconds, left this clock standing for good (28 Dec 2026).
      function tick() {
        clearTimeout(timer);
        var n = KOS.time.now();
        if (!stopped) timer = setTimeout(tick, (60 - n.getSeconds()) * 1000 - n.getMilliseconds() + 50);
        if (always) run(); else KOS.drawn(run);
      }
      // (one that throws the first time it is told is its caller's to hear, and no clock is left running)
      try { tick(); } catch (e) { stopped = true; clearTimeout(timer); throw e; }
      ticks.push(tick);
      return function stop() {
        stopped = true;
        clearTimeout(timer);
        for (var i = ticks.length - 1; i >= 0; i--) if (ticks[i] === tick) ticks.splice(i, 1);
      };
    },
    // Another time zone, or the clock put right: all that shows a time does so
    // now, not at the end of a minute counted by the old one.
    set: function (offsetMs) {
      if (offsetMs === KOS.time.offsetMs) return;
      KOS.time.offsetMs = offsetMs;
      // (each for itself: one that throws doesn't keep the others from the new time)
      U.each(ticks.slice(0), function (t) { try { t(); } catch (e) { if (window.console) console.log(e); } });
    }
  };

  // ------------------------------------------------------------ API

  // On the Kindle the shell is a file:// page and the kernel is on localhost.
  // In the simulator the kernel serves the shell itself (same origin).
  KOS.apiBase = location.protocol === 'file:' ? 'http://127.0.0.1:8017' : '';
  KOS.token = window.KOS_TOKEN || '';
  // which copy of the shell this is: index.html?b=… after an update (kernel/reload.go)
  KOS.stamp = (/[?&]b=([\w.\-]+)/.exec(location.search) || ['', ''])[1];

  /**
   * KOS.api('GET', '/api/system', null, function (err, data) {...})
   * Body objects are sent as JSON. cb(err, data, status).
   */
  // What a page sends arrives letter for letter. The Kindle's browser rewrites a request's
  // body: an accent written as a sign of its own ("o" and U+0301) leaves as one letter
  // (U+00F3), so a file named that way was "not there" when its path came in a body: it
  // couldn't be deleted, renamed or beamed, and what was kept under its path was kept under
  // another (asked of the Kindle itself, 28 Dec 2026; no other browser does it). Such signs,
  // the letters of scripts that join, and the few it swaps for others go as JSON's own
  // \uXXXX: plain ASCII, which nothing rewrites, and the kernel reads the very same text.
  // (Which ones: the Kindle was sent 18,000 characters one by one, and changed 565, each
  // into what Unicode's NFC makes of it; none of the others. `_lab/helpers/probe-rewrite.js`.)
  // (A body of plain text, a file's content, is sent as it is.)
  var REWRITTEN = /[\u0300-\u036f\u0374\u037e\u0387\u0483-\u0489\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0700-\u1dff\u1f00-\u1fff\u2000\u2001\u20d0-\u20ff\u2126\u212a\u212b\u2329\u232a\u2adc\u2cef-\u2cf1\u2d7f\u2de0-\u2dff\u302a-\u302f\u3099\u309a\ua66f-\ua67d\ua69e-\ua6f1\ua800-\uabff\ud800-\udfff\uf900-\ufaff\ufb1d-\ufb4e\ufe20-\ufe2f]/g;
  KOS.exact = function (json) {
    return json.replace(REWRITTEN, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); });
  };
  KOS.api = function (method, path, body, cb, opts) {
    opts = opts || {};
    var xhr = new XMLHttpRequest();
    xhr.open(method, KOS.apiBase + path, true);
    if (KOS.token) xhr.setRequestHeader('X-KOS-Token', KOS.token);
    var payload = null;
    if (body !== null && body !== undefined) {
      if (typeof body === 'string' && opts.raw) {
        payload = body;
        xhr.setRequestHeader('Content-Type', 'text/plain');
      } else {
        payload = KOS.exact(JSON.stringify(body));
        xhr.setRequestHeader('Content-Type', 'application/json');
      }
    }
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { xhr.abort(); } catch (e) {}
      if (cb) cb(new Error('The KindleOS service did not answer'), null, 0);
    }, opts.timeout || 30000);
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      var data = null, err = null;
      var text = xhr.responseText;
      // (a file's text; an error is the service's own words all the same)
      if (opts.text && xhr.status < 400) data = text;
      else if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
      if (xhr.status === 0) err = new Error('The KindleOS service is not running');
      else if (xhr.status >= 400) {
        err = new Error((data && data.error) || ('HTTP ' + xhr.status));
        if (data && data.refused) err.refused = data.refused; // the site answered, and said no: the Wi-Fi is fine
      }
      if (cb) cb(err, data, xhr.status);
    };
    xhr.send(payload);
    return xhr;
  };
  KOS.get = function (path, cb, opts) { return KOS.api('GET', path, null, cb, opts); };
  KOS.post = function (path, body, cb, opts) { return KOS.api('POST', path, body || {}, cb, opts); };

  // URL for <img> tags that need the token.
  KOS.url = function (path) {
    return KOS.apiBase + path + (KOS.token ? (path.indexOf('?') > -1 ? '&' : '?') + 'token=' + KOS.token : '');
  };

  // ------------------------------------------------------------ settings

  // A value of the kind its default is, or the default: a word where a list
  // belongs (a file changed by hand, another version's, one cut short) stopped
  // the page that read it. In a list the empty entries go, and beside things
  // ({…}) whatever isn't one.
  KOS.like = function (v, def) {
    if (def === undefined || def === null) return v;
    if (v === null || v === undefined || typeof v !== typeof def) return def;
    if (def instanceof Array) {
      if (!(v instanceof Array)) return def;
      var things = false, odd = false;
      for (var i = 0; i < v.length; i++) {
        if (v[i] === null || v[i] === undefined || typeof v[i] !== 'object' || v[i] instanceof Array) odd = true;
        else things = true;
      }
      if (odd) return v.filter(function (x) { return x !== null && x !== undefined && (!things || typeof x === 'object' && !(x instanceof Array)); });
    } else if (typeof def === 'object' && v instanceof Array) return def;
    else if (typeof def === 'number' && !isFinite(v)) return def;
    return v;
  };

  // the smallest and largest a setting may be (as Settings offers it)
  var LIMITS = { textScale: [0.8, 1.4], homeColumns: [3, 6] };
  var settingsData = {};
  var settingsListeners = [];
  KOS.settings = {
    load: function (cb) {
      KOS.get('/api/settings', function (err, data) {
        if (!err && data) {
          settingsData = data;
          var l = setLeft();
          if (l) { mergeInto(settingsData, l); KOS.settings.sendLeft(); }
        } else {
          try { settingsData = JSON.parse(localStorage.getItem('kos.settings') || '{}'); } catch (e) {}
        }
        if (cb) cb(err);
      });
    },
    get: function (path, def) {
      var cur = settingsData, parts = path.split('.');
      for (var i = 0; i < parts.length; i++) {
        if (cur === null || typeof cur !== 'object' || !(parts[i] in cur)) return def;
        cur = cur[parts[i]];
      }
      // a null kept by mistake (an import, an old version) reads as unset
      if (cur === null && def !== undefined) return def;
      cur = KOS.like(cur, def);
      return LIMITS.hasOwnProperty(path) && typeof cur === 'number' ? Math.min(LIMITS[path][1], Math.max(LIMITS[path][0], cur)) : cur;
    },
    all: function () { return settingsData; },
    /** Takes in a change the kernel already made (the Kids profile), without
     *  posting it back: updates the local copy and tells the listeners. */
    apply: function (patch) {
      oldLook(patch);
      mergeInto(settingsData, patch);
      try { localStorage.setItem('kos.settings', JSON.stringify(settingsData)); } catch (e) {}
      U.each(settingsListeners.slice(0), function (fn) { fn(patch); });
    },
    // A change the kernel announces (pairing, the Kids profile, a restore,
    // another screen): takes in only what differs from what we hold, so our
    // own saves coming back cause no second redraw. Our own saves are left
    // out altogether: the kernel marks each one with the id we sent it with
    // (_from), and with saves queued, the echo of an older one put the old
    // value back until the last came round (the Kindle's Settings checks:
    // the widgets taken off, then back, 2026-12-21). What anyone else
    // changes (night light, the lab, a restore) is always taken in.
    sync: function (patch) {
      var diff = {}, any = false;
      if (patch && patch._from === KOS.clientId) return false;
      for (var k in patch) {
        if (!patch.hasOwnProperty(k) || k === '_from') continue;
        var cur = settingsData[k], next = cur && typeof cur === 'object' ? JSON.parse(JSON.stringify(cur)) : cur;
        if (patch[k] && typeof patch[k] === 'object' && !(patch[k] instanceof Array) && next && typeof next === 'object') {
          var tmp = { v: next };
          mergeInto(tmp, { v: patch[k] });
          next = tmp.v;
        } else next = patch[k];
        if (JSON.stringify(next) !== JSON.stringify(cur)) { diff[k] = patch[k]; any = true; }
      }
      if (any) KOS.settings.apply(diff);
      return any;
    },
    /** set('lockscreen.style', 'big') or set({theme: 'ink'}) */
    set: function (path, value, cb) {
      var patch = {};
      if (typeof path === 'object') { patch = path; cb = value; }
      else {
        var parts = path.split('.'), cur = patch;
        for (var i = 0; i < parts.length - 1; i++) { cur[parts[i]] = {}; cur = cur[parts[i]]; }
        cur[parts[parts.length - 1]] = value;
      }
      oldLook(patch);
      mergeInto(settingsData, patch);
      try { localStorage.setItem('kos.settings', JSON.stringify(settingsData)); } catch (e) {}
      U.each(settingsListeners.slice(0), function (fn) { fn(patch); });
      sendSettings(patch, cb);
    },
    // returns a function that removes the listener again
    onChange: function (fn) {
      settingsListeners.push(fn);
      return function () {
        for (var i = 0; i < settingsListeners.length; i++) if (settingsListeners[i] === fn) { settingsListeners.splice(i, 1); return; }
      };
    }
  };
  // Until 29 Dec 2026 High contrast was a third theme beside Paper and Ink; it is the fifth step
  // of the contrast now (tone.js). A Store app, an old backup or a word in Find may still say so.
  function oldLook(patch) {
    if (patch && patch.theme === 'contrast') { patch.theme = 'paper'; patch.contrast = 5; }
  }
  // One settings POST at a time: on the Kindle quick changes (Serif, Mono,
  // Sans) reached the kernel out of order and an older value won (the
  // Settings checks, 2026-12-21; KOS.kv had the same, 2026-12-18). A change
  // made while one is on its way waits, and later ones merge into it.
  var setSending = false, setNext = null;
  // this page's id: the kernel puts it on the announcement of each of its saves
  KOS.clientId = KOS.clientId || ('s' + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36));
  // This browser's name for the Self-test, kept across reloads and crashes in
  // its own storage ('' where there is none): a run that was cut short is
  // taken up again only by the browser that began it (shell.js, selftest.js).
  KOS.selftestOwner = function () {
    try {
      var id = localStorage.getItem('kos.selftest.owner');
      if (!id) {
        id = 'o' + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36);
        localStorage.setItem('kos.selftest.owner', id);
        if (localStorage.getItem('kos.selftest.owner') !== id) return '';
      }
      return id;
    } catch (e) { return ''; }
  };
  function sendSettings(patch, cb) {
    if (!setNext) setNext = { patch: {}, cbs: [] };
    mergeInto(setNext.patch, JSON.parse(JSON.stringify(patch)));
    if (cb) setNext.cbs.push(cb);
    if (!setSending) sendNextSettings();
  }
  function sendNextSettings() {
    var job = setNext;
    setNext = null;
    if (!job) return;
    setSending = true;
    KOS.post('/api/settings?from=' + encodeURIComponent(KOS.clientId), job.patch, function (err, d, status) {
      setSending = false;
      keepSet(err && (!status || status >= 500) ? job.patch : null);
      for (var i = 0; i < job.cbs.length; i++) job.cbs[i](err);
      if (err && status >= 500 && !job.cbs.length) notSaved(err, true);
      sendNextSettings();
    });
  }
  // The settings the kernel couldn't take, as with an app's data below: kept,
  // and sent again when it is back.
  var SET_LEFT = 'kos.settings.left';
  function setLeft() {
    try {
      var l = JSON.parse(localStorage.getItem(SET_LEFT));
      return l && typeof l === 'object' && !(l instanceof Array) ? l : null;
    } catch (e) { return null; }
  }
  function keepSet(patch) {
    var l = setLeft();
    if (!patch && !l) return;
    try {
      if (!patch) return localStorage.removeItem(SET_LEFT);
      l = l || {};
      mergeInto(l, patch);
      localStorage.setItem(SET_LEFT, JSON.stringify(l));
    } catch (e) {}
  }
  KOS.settings.sendLeft = function () { var l = setLeft(); if (l) sendSettings(l); };
  KOS.settings.pending = function () { return setSending || !!setNext; };
  // is anything still on its way to the kernel (an app's data, a setting)?
  var unsent = 0;
  KOS.saving = function () { return unsent > 0 || KOS.settings.pending(); };

  function mergeInto(dst, src) {
    for (var k in src) {
      if (!src.hasOwnProperty(k)) continue;
      var v = src[k];
      if (v && typeof v === 'object' && !(v instanceof Array) && dst[k] && typeof dst[k] === 'object') mergeInto(dst[k], v);
      else dst[k] = v;
    }
  }

  // ------------------------------------------------------------ storage

  /**
   * var db = KOS.kv('notes');
   * db.get('items', function (err, value) {...});
   * db.put('items', value, cb);
   * Values are mirrored to localStorage so apps open instantly and work if
   * the kernel restarts.
   */
  // Forgets every cached kv value (after a restore the kernel's data is newer
  // than the cache, and a write from a stale peek would undo the restore).
  KOS.kvForget = function () {
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf('kos.kv.') === 0) localStorage.removeItem(k);
      }
    } catch (e) {}
    untaken = {};
  };

  // Writes per key: how many were made (seq) and how many are still on their
  // way to the kernel (busy). A read whose answer may predate a local write
  // (one made after the read went out, or one not yet stored) must not put
  // that older value back in the cache: it answers with the cache instead.
  var writes = {};
  function wr(k) { return writes[k] || (writes[k] = { seq: 0, busy: 0 }); }

  // What the kernel couldn't take: the service away for a moment (a restart,
  // the Kindle on USB), a full disk. The value stays here (the cache holds it,
  // `untaken` when the browser's store is full), its name is noted in the store,
  // and it is sent again before that key is next read, and when the service is
  // back. Without this, opening the app again read the kernel's older value
  // over it (docs/BREAK-IT.md, 60). A restore forgets it all (kvForget).
  var LEFT = 'kos.kv.~left', untaken = {};
  function leftNow() {
    var l = null;
    try { l = JSON.parse(localStorage.getItem(LEFT)); } catch (e) {}
    l = l && typeof l === 'object' && !(l instanceof Array) ? l : {};
    for (var k in untaken) if (untaken.hasOwnProperty(k)) l[k] = untaken[k].del ? 2 : 1;
    return l;
  }
  function leave(id, job) { // job: what wasn't taken; null: it was
    var l = leftNow();
    if (!job && !l[id]) return;
    if (job) untaken[id] = { del: job.del, value: job.value };
    else delete untaken[id];
    if (job) l[id] = job.del ? 2 : 1; else delete l[id];
    try { localStorage.setItem(LEFT, JSON.stringify(l)); } catch (e) {}
  }
  KOS.sendLeft = function () {
    var l = leftNow();
    for (var id in l) if (l.hasOwnProperty(id)) KOS.kv(id.slice(0, id.indexOf('/'))).again(id.slice(id.indexOf('/') + 1));
  };
  // Something couldn't be saved and the app that saved it doesn't look: said
  // here, once for all that comes at the same moment.
  var saidAt = 0;
  function notSaved(err, kept) {
    if (Date.now() - saidAt < 1000 || !KOS.ui || !KOS.ui.toast) return;
    saidAt = Date.now();
    KOS.ui.toast((kept ? 'Not saved yet: ' : 'Not saved: ') + String(err.message).replace(/^[A-Z](?=[a-z ])/, function (c) { return c.toLowerCase(); }), 6000);
  }

  KOS.kv = function (app) {
    function lsKey(key) { return 'kos.kv.' + app + '.' + key; }
    function cachedOr(key, def) {
      var v;
      try { v = JSON.parse(localStorage.getItem(lsKey(key))); } catch (e) {}
      return v !== null && v !== undefined ? KOS.like(v, def) : def;
    }
    // One write per key at a time: on the Kindle three quick changes sent
    // three PUTs that arrived out of order, and an older value won (Focus's
    // steppers, 2026-12-18). A write made while one is on its way waits, and
    // later ones fold into it: the kernel always ends with the newest value.
    function write(key, del, value, cb) {
      var w = wr(lsKey(key));
      w.seq++;
      w.busy++;
      unsent++;
      if (w.next) { w.next.del = del; w.next.value = value; w.next.n++; }
      else w.next = { del: del, value: value, n: 1, cbs: [] };
      if (cb) w.next.cbs.push(cb);
      if (!w.sending) send(key, w);
    }
    function send(key, w) {
      var job = w.next;
      w.next = null;
      w.sending = true;
      function fin(err, status) {
        var again = err && (!status || status >= 500), heard = false;
        if (!w.next) leave(app + '/' + key, again ? job : null); // (a newer one is on its way: that one counts)
        w.sending = false;
        w.busy -= job.n;
        unsent -= job.n;
        for (var i = 0; i < job.cbs.length; i++) { heard = heard || job.cbs[i].length > 0; job.cbs[i](err); }
        if (err && status && !heard) notSaved(err, again);
        if (w.next) send(key, w);
      }
      if (job.del) return KOS.api('DELETE', '/api/kv/' + app + '/' + key, null, function (err, d, status) { fin(err, status); });
      // null is a value too: send it as JSON text (an empty body is refused)
      var none = job.value === undefined || job.value === null;
      KOS.api('PUT', '/api/kv/' + app + '/' + key, none ? 'null' : job.value, function (err, d, status) { fin(err, status); }, none ? { raw: true } : null);
    }
    // sends what the kernel didn't take; false when there is nothing to send
    function again(key, cb) {
      var id = app + '/' + key, how = leftNow()[id], v = untaken[id], w = wr(lsKey(key));
      if (!how || w.sending) return false;
      if (!v) {
        v = { del: how === 2, value: null };
        if (!v.del) {
          try { v.value = JSON.parse(localStorage.getItem(lsKey(key))); } catch (e) {}
          if (v.value === null) { leave(id, null); return false; } // it isn't here any more either
        }
      }
      write(key, v.del, v.value, function (err) { if (cb) cb(err); }); // (not said a second time)
      return true;
    }
    return {
      again: again,
      get: function (key, cb, def) {
        var cached, w = wr(lsKey(key)), seq = w.seq, id = app + '/' + key, writing = w.busy > 0;
        if (again(key, function () {
          var v = untaken[id];
          cb(null, v && !v.del ? KOS.like(JSON.parse(JSON.stringify(v.value)), def) : cachedOr(key, def));
        })) return;
        try { cached = JSON.parse(localStorage.getItem(lsKey(key))); } catch (e) {}
        KOS.get('/api/kv/' + app + '/' + key, function (err, data) {
          if (err) return cb(null, KOS.like(cached === null ? undefined : cached, def));
          // a newer local write wins; also one that was on its way when this was
          // asked: the kernel may have answered from before it (To-Do left and
          // opened again right after a tick: the tick was gone, 2026-12-24)
          if (w.seq !== seq || w.busy || writing) return cb(null, cachedOr(key, def));
          data = data === null || data === undefined ? def : KOS.like(data, def);
          try { localStorage.setItem(lsKey(key), JSON.stringify(data)); } catch (e) {}
          cb(null, data);
        });
      },
      // Synchronous read of the last known value (for instant first paint).
      peek: function (key, def) {
        try {
          var v = JSON.parse(localStorage.getItem(lsKey(key)));
          return v === null || v === undefined ? def : KOS.like(v, def);
        } catch (e) { return def; }
      },
      put: function (key, value, cb) {
        try { localStorage.setItem(lsKey(key), JSON.stringify(value)); } catch (e) {}
        if (KOS.live) KOS.live.soon(); // (a timer begun, a round of Focus paused)
        // sent as it is now: a later change to the same object is a new put
        write(key, false, value === undefined || value === null ? null : JSON.parse(JSON.stringify(value)), cb);
      },
      del: function (key, cb) {
        try { localStorage.removeItem(lsKey(key)); } catch (e) {}
        write(key, true, null, cb);
        if (KOS.live) KOS.live.soon();
      }
    };
  };

  // ------------------------------------------------------------ events

  var handlers = {};
  KOS.events = {
    on: function (type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    off: function (type, fn) {
      var l = handlers[type] || [];
      for (var i = l.length - 1; i >= 0; i--) if (l[i] === fn) l.splice(i, 1);
    },
    emit: function (type, data) {
      U.each((handlers[type] || []).slice(), function (fn) {
        try { fn(data); } catch (e) { if (window.console) console.log(e); }
      });
    },
    // Long-poll the kernel for events. Data the kernel writes itself
    // (calendar subscriptions, notes from Receive) is fetched into the local
    // cache first, then announced as 'kvChanged' {app, key}.
    start: function () {
      KOS.events.on('kv', function (d) {
        if (!d || d.by !== 'kernel' || !d.app || !d.key) return;
        KOS.kv(d.app).get(d.key, function () { KOS.events.emit('kvChanged', d); });
      });
      // The Kindle's browser ends a script that runs for about ten seconds, without a word:
      // nothing after that point runs, no catch and no finally. The next question to the
      // kernel was asked after the events had been handled, so one handler ended that way
      // and the page never heard the kernel again: no lock, no news, and kosd took KindleOS
      // for gone and started Amazon's programs (asked of the Kindle, 28 Dec 2026: a loop of
      // 8 s came back, one of 12 s did not, and the page was deaf from then on). So the next
      // question is on its way before anything is done with an answer, and should the line
      // go quiet all the same, it is taken up again (KOS.events.watch).
      var last = 0, failures = 0, line = 0, asked = 0, next = false;
      function poll(mine) {
        if (mine !== line) return; // (an older line: another has taken over)
        asked = Date.now();
        next = true;
        KOS.get('/api/events?since=' + last, function (err, data) {
          if (mine !== line) return;
          asked = Date.now();
          next = false;
          if (err || !data) {
            failures++;
            setTimeout(function () { poll(mine); }, Math.min(30000, 2000 * failures));
            next = true;
            KOS.events.emit('kernel', { online: false });
            return;
          }
          var back = failures > 0, events = last === 0 ? [] : data.events || [];
          failures = 0;
          last = last === 0 ? data.last || 0 : data.last || last;
          setTimeout(function () { poll(mine); }, last === 0 ? 1000 : 50);
          next = true;
          if (back) KOS.events.emit('kernel', { online: true });
          U.each(events, function (e) { KOS.events.emit(e.type, e.data); });
        }, { timeout: 40000 });
      }
      // An answer comes within 40 s (the kernel's long wait is 25); a line quiet for a
      // minute and a half is dead. (A Kindle that slept has an old "asked" too: the new
      // line asks from where the old one was, and the old one's answer, should it still
      // come, is passed over.)
      KOS.events.watch = function (now) {
        if ((now || Date.now()) - asked < 90000) return false;
        line++;
        poll(line);
        return true;
      };
      // (for the self-test: is the next question on its way; and the line as the browser's
      // ending of a handler left it)
      KOS.events.asking = function () { return next; };
      KOS.events.lose = function () { line++; next = false; };
      setInterval(function () { KOS.events.watch(); }, 20000);
      poll(line);
      KOS.events.on('kernel', function (st) { if (st.online) { KOS.settings.sendLeft(); KOS.sendLeft(); } });
      KOS.sendLeft(); // from before this page was loaded
    }
  };

  // ------------------------------------------------------------ E-Ink screen

  /**
   * E-Ink rules of thumb that the whole UI follows:
   *  - change as few pixels as possible; never animate
   *  - update text in place instead of rebuilding whole views
   *  - let the panel do fast partial refreshes, and clean the whole screen
   *    only when ghosting builds up: every N screen changes
   *  - never flash black by itself: a black flash is seen, and makes the OS
   *    feel cheap (the owner, 2026-12-21). KOS.screen.clean() redraws the
   *    whole screen with the panel's no-flash waveform (REAGL, kosd's
   *    "clean"); KOS.screen.flash() is only for a refresh the person asks for
   *    ("Refresh the screen"), or with Settings › Display › Cleaning: Flash.
   */
  var changes = 0;
  KOS.screen = {
    onKindle: location.protocol === 'file:',
    // Call after a big change (new app, new page). Cleans every N changes.
    changed: function (weight) {
      changes += weight || 1;
      var every = KOS.settings.get('fullRefreshEvery', 12);
      if (every > 0 && changes >= every) KOS.screen.clean();
    },
    // The whole screen redrawn without the black flash (ghosting cleaned,
    // not seen as a flash), or a flash if the owner chose that.
    clean: function () {
      if (KOS.settings.get('cleanMode', 'quiet') === 'flash') return KOS.screen.flash();
      changes = 0;
      KOS.screen.cleans = (KOS.screen.cleans || 0) + 1; // for the self-test
      if (KOS.screen.onKindle) setTimeout(function () { KOS.post('/api/system/refresh', { mode: 'clean' }); }, 120);
    },
    // Full GC16 refresh with the black flash: when the person asks for it.
    flash: function () {
      changes = 0;
      if (KOS.screen.onKindle) {
        // Give the page a moment to paint before flashing.
        setTimeout(function () { KOS.post('/api/system/refresh', { mode: 'full' }); }, 120);
      } else {
        // Simulator: show a quick black frame so you can see where flashes happen.
        var f = document.getElementById('sim-flash');
        if (f) { f.style.display = 'block'; setTimeout(function () { f.style.display = 'none'; }, 90); }
      }
    },
    // After something drew over the page behind WebKit's back (FBInk's test
    // card in the device checks): a flash alone only shows the framebuffer
    // again, so the card's black stayed where WebKit didn't repaint (seen on
    // the Kindle, 2026-12-17). Cover the page with white, uncover it (WebKit
    // repaints everything under the cover), then flash.
    repaint: function () {
      var c = document.createElement('div');
      c.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#fff;z-index:99999';
      document.body.appendChild(c);
      var force = c.offsetHeight; // laid out now
      // the Kindle's WebKit paints slowly: a cover gone within 80 ms was
      // never painted, so nothing redrew; 0.7 s works there (measured)
      setTimeout(function () {
        if (c.parentNode) c.parentNode.removeChild(c);
        force = document.body.offsetHeight;
        setTimeout(function () { KOS.screen.clean(); }, 600);
      }, KOS.screen.onKindle ? 700 : 80);
      return force;
    }
  };

  // ------------------------------------------------------------ Kindle WAF glue

  KOS.kindle = {
    available: !!(window.kindle && window.kindle.messaging),
    // Turn the stock title bar into a minimal one (it can't be fully hidden
    // on current firmware) and route its menu to KindleOS.
    setupChrome: function () {
      var k = window.kindle;
      if (!k || !k.messaging) return;
      try {
        var opts = {
          appId: 'com.andrythebeast.kindleos',
          topNavBar: { template: 'title', title: 'KindleOS', buttons: [{ id: 'KPP_CLOSE', state: 'enabled', handling: 'system' }] },
          systemMenu: { clientParams: { profile: { name: 'default', items: [
            { id: 'kos_refresh', state: 'enabled', handling: 'notifyApp', label: 'Refresh the screen', position: 0 },
            { id: 'kos_home', state: 'enabled', handling: 'notifyApp', label: 'KindleOS Home', position: 1 }
          ] } } }
        };
        if (k.chrome && k.chrome.isDecanterChromeEnabled) k.messaging.sendMessage('com.lab126.chromebar', 'configureChrome', opts);
        else k.messaging.sendMessage('com.lab126.pillow', 'configureChrome', { searchBar: { profile: 'none' } });
        k.messaging.receiveMessage('systemMenuItemSelected', function (type, id) {
          if (id === 'kos_refresh') KOS.screen.flash();
          if (id === 'kos_home') KOS.shell && KOS.shell.home();
        });
      } catch (e) {}
    }
  };
})(window);

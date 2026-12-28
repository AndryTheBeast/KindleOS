/**
 * A date and a time are tapped, never typed: ten keys on E-Ink are ten
 * redraws, a day in a month is one.
 *   ui.pickDate(title, {value: 'YYYY-MM-DD'|'', none: 'No date'}, cb(ymd))
 *   ui.pickTime(title, {value: 'HH:MM'|'', none: 'No end'}, cb(hm))
 *   ui.pickDay(title, {value: 'MM-DD'|'', none: 'Forget it'}, cb(md))
 *     a day of the year and no year (a birthday): a month and its days
 *   ui.pickField({kind: 'date'|'time', label, value, none, title}, onchange)
 *     → a field that opens one of them; el.get() and el.set(v)
 * none: a button that takes the date or the time away again (cb('')).
 * KOS.time.day('YYYY-MM-DD') → "Wed 23 Dec", KOS.time.hm('HH:MM') → the clock's
 * own way of writing it.
 */
(function (KOS) {
  'use strict';
  var ui = KOS.ui, U = KOS.util, h = ui.h, T = KOS.time;

  function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && U.ymd(U.parseYmd(s)) === s; }
  function isHm(s) { var m = /^(\d{2}):(\d{2})$/.exec(s || ''); return !!m && +m[1] < 24 && +m[2] < 60; }
  // the days of each month, February with its 29th
  var LAST = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function isMd(s) { var m = /^(\d{2})-(\d{2})$/.exec(s || ''); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= LAST[+m[1] - 1]; }

  // with the year when it isn't this one
  T.day = function (ymd) {
    if (!isYmd(ymd)) return String(ymd || '');
    var d = U.parseYmd(ymd);
    return T.dateShort(d) + (d.getFullYear() === T.now().getFullYear() ? '' : ' ' + d.getFullYear());
  };
  T.hm = function (hm) {
    if (!isHm(hm)) return String(hm || '');
    return T.clock(new Date(2000, 0, 1, +hm.slice(0, 2), +hm.slice(3)));
  };

  // ‹ what is shown ›, as a stepper
  function head(prev, next, said, onsaid) {
    var val = h('span', { cls: 'st-val' });
    var word = h(onsaid ? 'button' : 'span', { cls: 'pk-said', onclick: onsaid || null });
    val.appendChild(word);
    ui.midCell(word, val);
    function end(icon, label, fn) { return h('span', { cls: 'st-b' }, [h('button', { cls: 'btn-ic', 'aria-label': label, html: KOS.icon(icon), onclick: fn })]); }
    var el = h('div', { cls: 'stepper' }, [end(prev[0], prev[1], prev[2]), val, end(next[0], next[1], next[2])]);
    el.say = function (text) { ui.put(word, text); };
    if (said) el.say(said);
    return el;
  }
  // cells: [{text, value, cls, label}], n to a row
  function table(cells, n, onpick, top) {
    var t = h('table', { cls: 'pk' }), tb = h('tbody'), tr;
    if (top) t.appendChild(h('thead', null, h('tr', null, top.map(function (d) { return h('th', null, ui.mid(d, true)); }))));
    U.each(cells, function (c, i) {
      if (i % n === 0) { tr = h('tr'); tb.appendChild(tr); }
      var td = h('td', { cls: c.cls || '', 'aria-label': c.label || null }, h('span', { text: c.text }));
      ui.tap(td, function () { onpick(c.value, td); });
      tr.appendChild(td);
    });
    t.appendChild(tb);
    return t;
  }
  // big text and large targets: the cells give up height until all of it is
  // on the screen (a sheet doesn't scroll). fixed: what is in the sheet
  // besides its rows of cells
  function cellHeight(el, rows) {
    var sheet = el.parentNode, td = el.querySelector('.pk td'), have = sheet.parentNode.clientHeight * 0.97;
    U.toggleClass(sheet, 'pk-tight', sheet.scrollHeight > have * 1.25);
    var h0 = td.offsetHeight, over = sheet.scrollHeight - have;
    return over > 0 ? Math.max(24, Math.floor(h0 - over / rows)) : 0;
  }
  function squeeze(el, px) {
    if (px) U.each(el.querySelectorAll('.pk td'), function (td) { td.style.height = px + 'px'; });
  }
  // After the cells gave up height the Kindle's rows stand a little taller than they were told (six rows
  // of 69 px were 3 px more than six times 69, and the sheet's buttons stood 3 px under the screen's edge
  // at the largest text: its whole run of 28 Dec 2026). So the fit is looked at once more, twice at most:
  // tighter(el, cell, rows) is the cell's height that takes the rest off too, or cell itself when all fits.
  function tighter(el, cell, rows) {
    var sheet = el.parentNode, over = sheet.scrollHeight - sheet.parentNode.clientHeight * 0.97;
    return cell > 24 && over > 0 ? Math.max(24, cell - Math.ceil(over / rows)) : cell;
  }
  function centre(el) { ui.inkCentreKeys(el.querySelectorAll('.pk td > span')); }
  function foot(el, buttons) {
    el.appendChild(h('div', { cls: 'btn-row pk-foot' }, buttons.filter(function (b) { return !!b; })));
  }

  ui.pickDate = function (title, o, cb) {
    var today = U.ymd(T.now()), val = isYmd(o.value) ? o.value : '', at = U.parseYmd(val || today);
    var y = at.getFullYear(), m = at.getMonth(), months = false, cell = 0;
    return ui.sheet(title, function (el, close) {
      U.addClass(el.parentNode, 'pk-sheet');
      function done(v) { close(); cb(v); }
      function step(n) {
        if (months) y += n;
        else { var d = new Date(y, m + n, 1); y = d.getFullYear(); m = d.getMonth(); }
        paint();
      }
      // a tap on the month's name shows the year's twelve: a date years away
      var top = head(['back', 'Earlier', function () { step(-1); }], ['forward', 'Later', function () { step(1); }], '', function () { months = !months; paint(); });
      var grid = h('div', { cls: 'pk-grid' });
      function paint() {
        ui.clear(grid);
        top.say(months ? String(y) : T.MONTHS[m] + ' ' + y);
        var cells = [], i;
        if (months) {
          for (i = 0; i < 12; i++) cells.push({ text: T.MONTHS[i].slice(0, 3), value: i, label: T.MONTHS[i] + ' ' + y, cls: 'mo' + (i === m ? ' on' : '') });
          grid.appendChild(table(cells, 3, function (v) { m = v; months = false; paint(); }));
        } else {
          // always six weeks: the sheet keeps its height from month to month
          var ws = (+KOS.settings.get('weekStart', 1) || 0) % 7, lead = (new Date(y, m, 1).getDay() - ws + 7) % 7, days = [];
          for (i = 0; i < 7; i++) days.push(T.DAYS[(ws + i) % 7].slice(0, 3));
          for (i = 0; i < 42; i++) {
            var d = new Date(y, m, 1 - lead + i), k = U.ymd(d);
            cells.push({ text: String(d.getDate()), value: k, label: T.dateLong(d), cls: (k === val ? 'on' : '') + (k === today ? ' now' : '') + (d.getMonth() !== m ? ' other' : '') });
          }
          grid.appendChild(table(cells, 7, done, days));
        }
        if (cell) squeeze(grid, months ? Math.floor(cell * 6 / 4) : cell);
        centre(grid);
      }
      el.appendChild(top);
      el.appendChild(grid);
      foot(el, [
        o.none && h('button', { cls: 'btn', text: o.none, onclick: function () { done(''); } }),
        h('button', { cls: 'btn', text: 'Today', onclick: function () { done(today); } })
      ]);
      paint();
      cell = cellHeight(el, 6);
      if (cell) paint();
      for (var again = 0, less; cell && again < 2 && (less = tighter(el, cell, 6)) < cell; again++) { cell = less; paint(); }
      // the twelve months take the days' room: the sheet never changes its height
      grid.style.height = grid.firstChild.offsetHeight + 'px';
    });
  };

  // A day of the year, and no year: a birthday. The month's days stand in
  // rows of seven with no weekdays over them (a day of the year has none) and
  // no year in the head: what is not kept is not shown. February has its 29th.
  ui.pickDay = function (title, o, cb) {
    var now = T.now(), today = U.pad(now.getMonth() + 1) + '-' + U.pad(now.getDate()), val = isMd(o.value) ? o.value : '';
    var m = +(val || today).slice(0, 2) - 1, months = false, cell = 0;
    return ui.sheet(title, function (el, close) {
      U.addClass(el.parentNode, 'pk-sheet');
      function done(v) { close(); cb(v); }
      function step(n) { m = (m + n + 12) % 12; paint(); }
      // a tap on the month's name shows the year's twelve
      var top = head(['back', 'Earlier', function () { step(-1); }], ['forward', 'Later', function () { step(1); }], '', function () { months = !months; paint(); });
      var grid = h('div', { cls: 'pk-grid' });
      function paint() {
        ui.clear(grid);
        top.say(T.MONTHS[m]);
        var cells = [], i, k;
        if (months) {
          for (i = 0; i < 12; i++) cells.push({ text: T.MONTHS[i].slice(0, 3), value: i, label: T.MONTHS[i], cls: 'mo mo5' + (i === m ? ' on' : '') });
          grid.appendChild(table(cells, 3, function (v) { m = v; months = false; paint(); }));
        } else {
          // always five rows: the sheet keeps its height from month to month (what a month has not is a gap, and no key)
          for (i = 1; i <= 35; i++) {
            k = U.pad(m + 1) + '-' + U.pad(i);
            cells.push(i > LAST[m] ? { text: '', value: '', cls: 'gap' } : { text: String(i), value: k, label: i + ' ' + T.MONTHS[m], cls: (k === val ? 'on' : '') + (k === today ? ' now' : '') });
          }
          grid.appendChild(table(cells, 7, function (v) { if (v) done(v); }));
        }
        if (cell) squeeze(grid, months ? Math.floor(cell * 5 / 4) : cell);
        centre(grid);
      }
      el.appendChild(top);
      el.appendChild(grid);
      foot(el, [
        o.none && h('button', { cls: 'btn', text: o.none, onclick: function () { done(''); } }),
        h('button', { cls: 'btn', text: 'Today', onclick: function () { done(today); } })
      ]);
      paint();
      cell = cellHeight(el, 5);
      if (cell) paint();
      for (var again = 0, less; cell && again < 2 && (less = tighter(el, cell, 5)) < cell; again++) { cell = less; paint(); }
      // the twelve months take the days' room: the sheet never changes its height
      grid.style.height = grid.firstChild.offsetHeight + 'px';
    });
  };

  ui.pickTime = function (title, o, cb) {
    var now = T.now(), start = isHm(o.value) ? o.value : isHm(o.from) ? o.from : U.pad(now.getHours()) + ':00';
    var hh = +start.slice(0, 2), mm = +start.slice(3), gotH = false, gotM = false;
    return ui.sheet(title, function (el, close) {
      U.addClass(el.parentNode, 'pk-sheet');
      var h24 = KOS.settings.get('clock24h') !== false, parts = [];
      function hm() { return U.pad(hh) + ':' + U.pad(mm); }
      function done(v) { close(); cb(v); }
      // the hour and the minutes both tapped: that's the time
      function both() { if (gotH && gotM) done(hm()); else paint(); }
      function minute(n) { var t = (hh * 60 + mm + n + 1440) % 1440; hh = Math.floor(t / 60); mm = t % 60; gotH = gotM = false; paint(); }
      var top = head(['minus', 'A minute earlier', function () { minute(-1); }], ['plus', 'A minute later', function () { minute(1); }], T.hm(hm()));
      function paint() {
        top.say(T.hm(hm()));
        U.each(parts, function (p) {
          U.each(p.el.querySelectorAll('td'), function (td, i) { U.toggleClass(td, 'on', p.from + i * p.by === (p.min ? mm : hh)); });
        });
      }
      function block(name, from, n, min) {
        var cells = [], by = min ? 5 : 1;
        for (var i = 0; i < n; i++) {
          var v = from + i * by;
          cells.push({ text: min ? U.pad(v) : h24 ? U.pad(v) : String(v % 12 || 12), value: v, label: min ? v + ' minutes' : T.hm(U.pad(v) + ':00') });
        }
        var t = table(cells, 6, function (v) { if (min) { mm = v; gotM = true; } else { hh = v; gotH = true; } both(); });
        parts.push({ el: t, from: from, by: by, min: min });
        el.appendChild(h('div', { cls: 'caps section-title', text: name }));
        el.appendChild(t);
      }
      el.appendChild(top);
      if (h24) block('Hour', 0, 24); else { block('Hour, before noon', 0, 12); block('Hour, after noon', 12, 12); }
      block('Minutes', 0, 12, true);
      foot(el, [
        o.none && h('button', { cls: 'btn', text: o.none, onclick: function () { done(''); } }),
        h('button', { cls: 'btn primary', text: 'Set', onclick: function () { done(hm()); } })
      ]);
      paint();
      var cell = cellHeight(el, 6);
      squeeze(el, cell);
      for (var again = 0, less; cell && again < 2 && (less = tighter(el, cell, 6)) < cell; again++) { cell = less; squeeze(el, cell); }
      centre(el);
    });
  };

  ui.pickField = function (o, onchange) {
    var v = o.value || '', date = o.kind !== 'time', said = h('span', { cls: 'pk-v' });
    var el = h('button', { cls: 'input pick' }, [said, ui.icon(date ? 'calendar' : 'clock', 'pk-ic')]);
    function show() {
      var t = v ? (date ? T.day(v) : T.hm(v)) : o.none || (date ? 'Pick a date' : 'Pick a time');
      ui.put(said, t);
      U.toggleClass(el, 'none', !v);
      el.setAttribute('aria-label', o.label + ': ' + t);
    }
    el.get = function () { return v; };
    el.set = function (x) { v = x || ''; show(); };
    ui.tap(el, function () {
      (date ? ui.pickDate : ui.pickTime)(o.title || o.label, { value: v, none: o.none, from: o.from && o.from() }, function (x) {
        if (x === v) return;
        el.set(x);
        if (onchange) onchange(x);
      });
    });
    show();
    return el;
  };
  ui.pickDate.valid = isYmd;
  ui.pickTime.valid = isHm;
})(window.KOS);

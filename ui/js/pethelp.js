/* KindleOS: the Companion as a helper (item 75, part 6).
 *
 * "good night" (commands.js) opens a sheet that shows what would be done, each
 * thing with a switch of its own, and what stands as it is for the morning.
 * Nothing is changed before the yes, and only what is still ticked then:
 *
 *   an alarm on      only one that exists and is off; never ticked by itself
 *   quiet hours on   a lasting setting: never ticked by itself
 *   <name> to bed    with a hatched pet that is around (Settings › Companion)
 *   front light off  where there is a light, and it is on
 *   lock the Kindle  last of all
 *
 * What was unticked stays unticked the next evening (kv pet/night), so the
 * sheet becomes the owner's own routine. Without a pet it is the same sheet
 * without the bed.
 *
 *   KOS.pethelp.goodNight()             the sheet
 *   KOS.pethelp.night(cb)               cb({ changes, facts }): what it would show (the self-test reads it);
 *                                       facts are sentences: what stands as it is ("Your alarm rings tomorrow at 07:00.")
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h, S = KOS.settings;

  function clock(ms) { return KOS.time.clock(new Date(ms + KOS.time.offsetMs)); }
  // "07:00" as the clock on the screen tells it (24 hours, or 7:00 AM)
  function hm(t) { var p = String(t || '0:00').split(':'), d = KOS.time.now(); return KOS.time.clock(new Date(d.getFullYear(), d.getMonth(), d.getDate(), +p[0] || 0, +p[1] || 0)); }
  // "tomorrow at 07:00", "today at 06:30", "on Monday at 07:00"
  function dayAt(ms) {
    var at = new Date(ms + KOS.time.offsetMs), now = KOS.time.now();
    var tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var day = U.ymd(at) === U.ymd(now) ? 'today' : U.ymd(at) === U.ymd(tom) ? 'tomorrow' : 'on ' + KOS.time.DAYS[at.getDay()];
    return day + ' at ' + clock(ms);
  }
  function days(d) {
    if (!d || !d.length) return 'Once';
    var s = d.slice().sort().join(',');
    if (s === '0,1,2,3,4,5,6') return 'Every day';
    if (s === '1,2,3,4,5') return 'Weekdays';
    if (s === '0,6') return 'Weekends';
    return d.slice().sort().map(function (i) { return KOS.time.DAYS[i].slice(0, 3); }).join(', ');
  }
  function open(app) { return !!KOS.apps.get(app) && KOS.kids.allows(app) && !KOS.appLock.locked(app); }

  // Tomorrow's first event and what is due then, from what the Kindle holds
  // (nothing of an app that is locked, or not a child's)
  function tomorrow() {
    var now = KOS.time.now(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), key = U.ymd(day), out = [];
    if (open('calendar') && KOS.calendarUtil) {
      var ev = KOS.calendarUtil.eventsOn(KOS.calendarUtil.all(), day).slice();
      ev.sort(function (a, b) { var x = a.allDay ? '' : a.time || '', y = b.allDay ? '' : b.time || ''; return x < y ? -1 : x > y ? 1 : 0; });
      var timed = ev.filter(function (e) { return !e.allDay && e.time; })[0], first = timed || ev[0];
      if (first) out.push((first.title || 'An event') + (timed ? ' at ' + hm(timed.time) : '') + (ev.length > 1 ? ' (' + (ev.length - 1) + ' more that day)' : ''));
    }
    if (open('todo')) {
      var due = (KOS.kv('todo').peek('items', []) || []).filter(function (t) { return !t.done && t.due && t.due <= key; }).length;
      if (due) out.push(due + (due === 1 ? ' task due' : ' tasks due'));
    }
    return out;
  }

  // What a good night would change, and what stands as it is.
  function night(cb) {
    var left = 3, alarm = null, alarms = [], pet = null, kept = null;
    function one() { if (!--left) cb(make()); }
    KOS.get('/api/alarm', function (err, st) { alarm = !err && st && st.next || null; one(); });
    KOS.kv('clock').get('alarms', function (err, v) { alarms = v instanceof Array ? v : []; one(); }, []);
    KOS.kv('pet').get('night', function (err, v) {
      kept = v && typeof v === 'object' ? v : {};
      if (!KOS.pet || !KOS.pet.around('find')) return one();
      KOS.get('/api/pet/glance', function (e2, g) { pet = !e2 && g && g.pet && !g.pet.egg ? g.pet : null; one(); });
    }, null);

    function make() {
      var changes = [], facts = [], st = KOS.shell.status || {}, max = KOS.can('light');
      function ticked(id, def) { return kept.hasOwnProperty(id) ? !!kept[id] : def; }

      // the alarm: said when one will ring; offered when one waits switched off
      if (open('clock')) {
        if (alarm) facts.push('Your alarm rings ' + dayAt(alarm.at) + (alarm.start < alarm.at ? '; its light starts at ' + clock(alarm.start) : '') + '.');
        else {
          var off = alarms.filter(function (a) { return a && !a.on && /^\d{1,2}:\d{2}$/.test(a.time || ''); });
          off.sort(function (a, b) {
            // the morning's first, then the earliest
            var x = +a.time.split(':')[0] * 60 + +a.time.split(':')[1], y = +b.time.split(':')[0] * 60 + +b.time.split(':')[1];
            return (x >= 720) - (y >= 720) || x - y;
          });
          if (off.length) {
            var a = off[0];
            changes.push({ id: 'alarm', icon: 'alarm', title: 'Alarm at ' + hm(a.time) + ' on', sub: 'Clock  \u00B7  ' + (a.label ? a.label + '  \u00B7  ' : '') + days(a.days), on: ticked('alarm', false),
              run: function (done) {
                KOS.kv('clock').get('alarms', function (err, l) {
                  l = (l instanceof Array ? l : []).map(function (x) { return x && x.id === a.id ? U.extend({}, x, { on: true }) : x; });
                  KOS.kv('clock').put('alarms', l, function (e2) { done(e2 ? 'the alarm' : ''); });
                }, []);
              } });
          } else facts.push('No alarm is set.');
        }
      }

      // quiet hours: a setting that stays, so it is offered and never ticked by itself
      var from = S.get('notify.quietFrom', '22:00'), to = S.get('notify.quietTo', '07:00'), span = hm(from) + ' to ' + hm(to);
      if (S.get('notify.quiet', false)) facts.push('Quiet hours are on, ' + span + '.');
      else {
        changes.push({ id: 'quiet', icon: 'bell', title: 'Quiet hours on', sub: span + ', every night from now on', on: ticked('quiet', false),
          run: function (done) { S.set('notify.quiet', true); done(''); } });
      }

      // its own bed
      if (pet && pet.asleep) facts.push(pet.name + ' is asleep already.');
      else if (pet) {
        changes.push({ id: 'bed', icon: 'pet', title: pet.name + ' to bed', sub: 'Tucked in, its lamp off', on: ticked('bed', true),
          // (what it says to it is told: by day, well rested, it "isn't tired", and nobody is told it sleeps)
          run: function (done) {
            KOS.post('/api/pet/do', { what: 'sleep' }, function (err, v) {
              if (KOS.pet.changed) KOS.pet.changed();
              var p = !err && v && v.pet || null;
              done(p ? '' : pet.name + '\u2019s bed', !p ? '' : p.asleep || p.mood === 'asleep' ? pet.name + ' is in bed.' : p.line || '');
            });
          } });
      }

      // the light
      if (max && (st.frontlight || 0) > 0) {
        changes.push({ id: 'light', icon: 'light', title: 'Front light off', sub: 'Now ' + st.frontlight + ' of ' + max + '  \u00B7  off until you turn it up', on: ticked('light', true),
          run: function (done) { KOS.post('/api/system/frontlight', { level: 0 }, function (err) { if (!err) KOS.shell.refreshStatus(); done(err ? 'the light' : ''); }); } });
      }

      // and the lock, last
      changes.push({ id: 'lock', icon: 'lock', title: 'Lock the Kindle', sub: 'The lock screen, as with the power button', on: ticked('lock', true), last: true,
        run: function (done) { done(''); KOS.shell.lock(); } });

      var t = tomorrow();
      if (t.length) facts.push('Tomorrow: ' + t.join(', and ') + '.');
      return { changes: changes, facts: facts, pet: pet };
    }
  }

  function goodNight() {
    night(function (n) {
      ui.sheet('Good night', function (el, close) {
        // (its buttons stay in sight with five things to change: the sheet may be as tall as a picker's)
        U.addClass(el.parentNode, 'tall');
        el.appendChild(h('p', { cls: 'muted', style: 'margin-bottom:0.8rem', text: 'Nothing is changed before your yes.' }));
        var list = h('div', { cls: 'list boxed' });
        U.each(n.changes, function (c) {
          list.appendChild(ui.row({ icon: c.icon, title: c.title, sub: c.sub, wrap: true, end: ui.switchEl(c.on, function (on) { c.on = on; }), endCls: 'narrow' }));
        });
        el.appendChild(list);
        // what stands as it is, in sentences: rows of it pushed the buttons under the edge of the screen
        if (n.facts.length) el.appendChild(h('p', { cls: 'small muted night-facts', style: 'margin-top:0.8rem', text: n.facts.join(' ') }));
        el.appendChild(h('div', { cls: 'btn-row', style: 'margin-top:1rem' }, [
          h('button', { cls: 'btn', text: 'Not now', onclick: function () { close(); } }),
          h('button', { cls: 'btn primary', text: 'Good night', onclick: function () {
            close();
            var kept = {}, todo = [], failed = [], lock = null, told = [];
            U.each(n.changes, function (c) { kept[c.id] = !!c.on; if (c.on) { if (c.last) lock = c; else todo.push(c); } });
            KOS.kv('pet').put('night', kept);
            (function next() {
              var c = todo.shift();
              if (c) return c.run(function (bad, note) { if (bad) failed.push(bad); if (note) told.push(note); next(); });
              if (failed.length) return ui.alert('Not all of it was done', 'Couldn\u2019t change ' + failed.join(' and ') + '. The rest is done' + (lock ? ', and the Kindle is not locked' : '') + '.');
              if (lock) return lock.run(function () {});
              ui.toast(['Good night.'].concat(told).join(' '));
            })();
          } })
        ]));
      });
    });
  }

  KOS.pethelp = { goodNight: goodNight, night: night };
})(window.KOS);

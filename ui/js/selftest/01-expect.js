/* What the self-test must reach, besides every control: every app, every
 * widget, every Find source, every Claude tool and every Store app. Each is
 * recorded when it really runs (not when a test says so), and anything never
 * reached fails the Coverage suite.
 */
(function () {
  'use strict';
  if (!window.KOS_SELFTEST || !window.ST) return;
  var U = KOS.util;
  function mark(what) { ST.state.marks[what] = true; }

  // apps: opened (built-in and Store apps alike)
  var launch = KOS.shell.launch;
  KOS.shell.launch = function (id) {
    var r = launch.apply(this, arguments);
    if (KOS.shell.current === id) mark('app:' + id);
    return r;
  };

  // widgets: drawn on Home
  U.each(KOS.widgets.all(), function (w) {
    var render = w.render;
    w.render = function () { mark('widget:' + w.id); return render.apply(this, arguments); };
  });

  // Find: every source gave at least one result, and every kind of result
  var finders = KOS.find.list;
  U.each(finders.slice(), function (fn, i) {
    finders[i] = function (term, add) {
      return fn(term, function (r) {
        mark('find:' + i);
        if (r && r.group) mark('findgroup:' + r.group);
        return add(r);
      });
    };
  });

  // Claude's KindleOS tools: each one ran
  if (KOS.claudeTools) {
    U.each(['read', 'change'], function (m) {
      var orig = KOS.claudeTools[m];
      KOS.claudeTools[m] = function (tool) { mark('tool:' + tool); return orig.apply(this, arguments); };
    });
  }

  ST.expect = function () {
    var m = ST.state.marks, out = [];
    function need(name, what, list, key) {
      var miss = [];
      U.each(list, function (x) { if (!m[key(x)]) miss.push(x); });
      out.push({ name: name, what: what, missing: miss });
    }
    need('Every app was opened', 'app', KOS.apps.ids().concat(ST.state.storeApps || []).filter(function (id, i, all) { return all.indexOf(id) === i; }),
      function (id) { return 'app:' + id; });
    need('Every widget was shown', 'widget', KOS.widgets.all().map(function (w) { return w.id; }), function (id) { return 'widget:' + id; });
    var idx = [];
    for (var i = 0; i < finders.length; i++) idx.push(i);
    need('Every Find source gave a result', 'Find source', idx, function (i) { return 'find:' + i; });
    need('Every Claude tool ran', 'tool', KOS.claudeTools ? KOS.claudeTools.names() : ['(the Claude tools didn’t load)'], function (t) { return 'tool:' + t; });
    if (!ST.state.storeApps) out.push({ name: 'Every Store app was installed and opened', what: 'step', missing: ['the Store suite never read the catalog'] });
    return out;
  };
})();

// Paste into the simulator's console (or run via a browser tool): opens each app and lists
// text whose contrast against its effective background is under 3:1, in the current theme.
(function () {
  function rgb(s) { var m = s.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; }
  function lum(c) {
    var a = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function bgOf(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) {
      var c = rgb(getComputedStyle(el).backgroundColor);
      if (c.length < 4 || c[3] > 0.5) return c;
    }
    return document.body.className.indexOf('t-ink') >= 0 ? [0, 0, 0] : [255, 255, 255];
  }
  window.kosContrast = function () {
    var bad = [];
    [].forEach.call(document.querySelectorAll('body *'), function (el) {
      var own = '';
      for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType === 3) own += el.childNodes[i].nodeValue;
      own = own.trim();
      var r = el.getBoundingClientRect();
      if (!own || r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) return;
      var cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) return;
      var a = lum(rgb(cs.color)), b = lum(bgOf(el));
      var ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 3) bad.push(ratio.toFixed(2) + '  ' + (el.className || el.tagName) + '  "' + own.slice(0, 40) + '"');
    });
    return bad;
  };
})();

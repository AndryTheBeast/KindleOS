/*
 * KindleOS UI kit — ui.js
 *
 * Small, dependency-free components that every app uses, so the whole OS
 * looks and behaves the same:
 *
 *   KOS.ui.h(tag, attrs, children)    element builder
 *   KOS.ui.page({title, back, actions, footer})  standard app page
 *   KOS.ui.pager(scrollEl)            page-by-page scrolling (no smooth scroll on E-Ink)
 *   KOS.ui.toast / alert / confirm / prompt / sheet / menu
 *   KOS.ui.switch / seg / stepper / row / empty
 *   KOS.ui.markdown(text)             tiny safe Markdown → HTML
 *   KOS.ui.words(el, opts)            hold a word of a text: look it up, copy it, …
 */
(function (KOS) {
  'use strict';
  var U = KOS.util;
  var ui = KOS.ui = {};

  // An accent written as a sign of its own (files copied from a Mac are named
  // that way) as one letter with the one before it: in Mono the Kindle drew it
  // beside the letter, "Robo\u00B4tica" (25 Dec 2026), and a search typed with
  // the letter didn't find it.
  var ACCENTS = ['\u0300AEIOUaeiou\u00C0\u00C8\u00CC\u00D2\u00D9\u00E0\u00E8\u00EC\u00F2\u00F9',
    '\u0301AEIOUYaeiouyCcLlNnRrSsZz\u0391\u0395\u0397\u0399\u039F\u03A5\u03A9\u03B1\u03B5\u03B7\u03B9\u03BF\u03C5\u03C9\u00C1\u00C9\u00CD\u00D3\u00DA\u00DD\u00E1\u00E9\u00ED\u00F3\u00FA\u00FD\u0106\u0107\u0139\u013A\u0143\u0144\u0154\u0155\u015A\u015B\u0179\u017A\u0386\u0388\u0389\u038A\u038C\u038E\u038F\u03AC\u03AD\u03AE\u03AF\u03CC\u03CD\u03CE',
    '\u0302AEIOUaeiouCcGgHhJjSsWwYy\u00C2\u00CA\u00CE\u00D4\u00DB\u00E2\u00EA\u00EE\u00F4\u00FB\u0108\u0109\u011C\u011D\u0124\u0125\u0134\u0135\u015C\u015D\u0174\u0175\u0176\u0177',
    '\u0303ANOanoIiUu\u00C3\u00D1\u00D5\u00E3\u00F1\u00F5\u0128\u0129\u0168\u0169', '\u0304AEIOUaeiou\u0100\u0112\u012A\u014C\u016A\u0101\u0113\u012B\u014D\u016B',
    '\u0306AaGgUu\u0418\u0438\u0102\u0103\u011E\u011F\u016C\u016D\u0419\u0439', '\u0307CcEeGgIZz\u010A\u010B\u0116\u0117\u0120\u0121\u0130\u017B\u017C',
    '\u0308AEIOUaeiouyY\u0415\u0435\u00C4\u00CB\u00CF\u00D6\u00DC\u00E4\u00EB\u00EF\u00F6\u00FC\u00FF\u0178\u0401\u0451', '\u030AAaUu\u00C5\u00E5\u016E\u016F', '\u030BOoUu\u0150\u0151\u0170\u0171',
    '\u030CCcDdEeNnRrSsTtZz\u010C\u010D\u010E\u010F\u011A\u011B\u0147\u0148\u0158\u0159\u0160\u0161\u0164\u0165\u017D\u017E', '\u0327CcSsTtGKkLlNnRr\u00C7\u00E7\u015E\u015F\u0162\u0163\u0122\u0136\u0137\u013B\u013C\u0145\u0146\u0156\u0157',
    '\u0328AaEeIiUu\u0104\u0105\u0118\u0119\u012E\u012F\u0172\u0173'], oneLetter = null;
  ui.composed = function (t) {
    if (!/[\u0300-\u036F]/.test(t)) return t;
    if (!oneLetter) {
      oneLetter = {};
      U.each(ACCENTS, function (a) { for (var i = 1, n = (a.length - 1) / 2; i <= n; i++) oneLetter[a.charAt(i) + a.charAt(0)] = a.charAt(i + n); });
    }
    return t.replace(/[^\u0300-\u036F][\u0300-\u036F]/g, function (two) { return oneLetter.hasOwnProperty(two) ? oneLetter[two] : two; });
  };

  // "12 words  \u00B7  Today": the dot stays with what is before it, so that no
  // line begins with one. One space that doesn't break, however many were
  // written: the page shows those after the dot as one, and the gaps are even.
  // And "Wi-Fi" and "E-Ink" are one word: a hyphen that doesn't break ("on the
  // same Wi-" stood at the end of a line, "Fi." on the next).
  ui.dots = function (t) {
    if (typeof t !== 'string') return t;
    t = ui.composed(t);
    if (t.indexOf(' \u00B7') > 0) t = t.replace(/ +(?=\u00B7(\s|$))/g, '\u00A0');
    if (t.indexOf('-') > 0) t = t.replace(/\b(Wi|E|Open|sign|BY)-(?=(Fi|Ink|Meteo|in|SA)\b)/g, '$1\u2011').replace(/([^\n]) To-Do\b/g, '$1 To\u2011Do'); // (the app's name by itself is never broken)
    // and a number stays with its unit ("Every minute when charging, 15 / min")
    return t.replace(/(\d) (?=(min|h|[KMG]B|km|kg|cm|mm)\b)/g, '$1\u00A0');
  };

  // A pill in the bar gets as much of itself as there is room for: whole, then a step less each
  // time (el.kosLess, live.js), and false when even its least doesn't fit.
  ui.fitPill = function (el, fits) {
    if (el.kosFull) el.kosFull();
    while (!fits()) if (!el.kosLess || !el.kosLess()) return false;
    return true;
  };

  // A time as it is drawn: a font's colon stands on the line, as in a
  // sentence, with its dots at the height of small letters. Between figures it
  // looked dropped (18:38: 5.5 px too low at the largest text, seen by the
  // user on 24 Dec 2026; on the lock screens on the 21st). `.tc` lifts it to
  // the figures' middle, by as much as the font asks for (liftColons).
  // ui.put(el, text) writes any text so, ui.times(text) gives it as HTML.
  var TIME = /(\d):(?=\d\d(?!\d))/g, MAC = /[0-9a-f]{2}(:[0-9a-f]{2}){3}/i;
  ui.times = function (t) {
    t = String(t === undefined || t === null ? '' : t);
    var s = U.esc(t);
    return t.indexOf(':') > 0 && !MAC.test(t) ? s.replace(TIME, '$1<span class="tc">:</span>') : s;
  };
  ui.put = function (el, t) {
    // as HTML only with a time in it, and never into a style sheet or a field:
    // there "&gt;" is no ">" (the converter lost its rules that way for an hour)
    var s = typeof t === 'string' && t.indexOf(':') > 0 && !/^(style|script|textarea|option|title)$/i.test(el.tagName) ? ui.times(t) : '';
    if (s.indexOf('<span class="tc">') > -1) el.innerHTML = s;
    else el.textContent = t;
    return el;
  };
  ui.colonLift = 0.09;
  ui.liftColons = function () {
    var st = document.getElementById('tc-lift');
    if (!st) { st = document.createElement('style'); st.id = 'tc-lift'; document.getElementsByTagName('head')[0].appendChild(st); }
    var font = window.getComputedStyle(document.body).fontFamily;
    if (st.kosFont === font) return;
    var d = inkOf('normal bold 40px ' + font, '0'), c = inkOf('normal bold 40px ' + font, ':');
    st.kosFont = font;
    if (d && c) ui.colonLift = Math.round(((d.above - d.below) - (c.above - c.below)) / 2 / 40 * 1000) / 1000; // (in em; Store apps are told it)
    st.textContent = '.tc { top: ' + -ui.colonLift + 'em; }';
  };

  // Small shapes in whole pixels. 1rem is 38.1 px here and 53.4 there, and a
  // knob of 45.7 px with 5.7 px of white round it is painted with 5 above and
  // 6 below, or the other way round, as its place on the page falls (the
  // switches at 100%, found on 24 Dec 2026 after the bar's battery); a circle
  // comes out 57 px wide and 56 high. What stands inside another is an even
  // number of pixels smaller. shell.js calls it whenever the size changes.
  ui.wholeShapes = function (rem) {
    function px(v, like) { var n = Math.round(v * rem); return like !== undefined && (like - n) % 2 ? n + 1 : n; }
    function box(sel, w, hg, more) { return 'body' + sel + ' { width: ' + w + 'px; height: ' + (hg || w) + 'px;' + (more || '') + ' }\n'; }
    var pad = px(0.15), css = '';
    U.each([[' ', 2.6, 1.2, 1.6, 1.2], ['.a-big ', 3.2, 1.5, 2, 1.45]], function (s) {
      var knob = px(s[2]), tick = px(s[3]), web = px(s[3] + 0.1);
      css += 'body' + s[0] + '.switch { padding: ' + pad + 'px; width: ' + px(s[1]) + 'px; }\n' + box(s[0] + '.switch:after', knob) +
        box(s[0] + '.check', tick) + box(s[0] + '.check .ic, body' + s[0] + '.row .r-ic .check .ic', px(s[4], tick)) +
        box(s[0] + '.wb-check', web) + box(s[0] + '.wb-check .ic', px(s[4], web)) + box(s[0] + '.hb-big', px(3.2)) + box(s[0] + '.hb-big .ic', px(1.9, px(3.2)));
    });
    css += box(' .pin-dots i', px(1.1)) + box(' .home-dots i', px(0.6)) + box(' .cal td .dots i', px(0.45)) + box(' .fo-dots i', px(0.9)) + box(' .lib-weeks i', px(2.2), 0, ' line-height: ' + px(2.2) + 'px;');
    css += midRules(rem);
    var st = document.getElementById('whole-px');
    if (!st) { st = document.createElement('style'); st.id = 'whole-px'; document.getElementsByTagName('head')[0].appendChild(st); }
    if (st.kosCss !== css) { st.kosCss = css; st.textContent = css; }
  };

  // How far (in em) a font's capitals stand below the middle of their line: a
  // book font's 3 px at 140%, which every framed or ruled box shows. Class mid
  // on words of their own in a cell puts them on it (mid-b: bold ones), and the
  // titles in their black tabs have the room above and below shared out by it:
  // one rule a font, nothing measured word by word.
  var lowAt = {}, lateFonts = false;
  // Another font is still on its way (a newer browser; the Kindle's has its fonts from the start): what is
  // measured now is the one that stands in for it, so nothing of it is kept. A 0 measured then stayed,
  // and the battery's number cards stood 4 px off their middle in one sweep of two (30 Dec 2026).
  function fontLate() { return !!document.fonts && document.fonts.status === 'loading'; }
  // (figures: of a book font's figures, which are taller than its capitals)
  function lowOf(weight, rem, family, figures) {
    var fam = family || window.getComputedStyle(document.body).fontFamily, font = 'normal ' + weight + ' 50px ' + fam, key = font + (figures ? '|8' : '|H');
    if (lowAt[key] !== undefined) return lowAt[key];
    var ink = inkOf(font, figures ? '8' : 'H'), l = document.createElement('div'), r, base;
    if (!ink) return 0;
    l.innerHTML = 'H<i style="display:inline-block;width:0;height:0;vertical-align:baseline"></i>';
    l.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;font:' + font.replace('50px', '200px') + ';line-height:400px'; // (large: the browser rounds a font's height to whole pixels)
    document.body.appendChild(l);
    r = l.getBoundingClientRect();
    base = l.lastChild.getBoundingClientRect().top - r.top;
    document.body.removeChild(l);
    // (a newer browser draws with another font until this one is there)
    if (fontLate()) {
      if (!lateFonts) { lateFonts = true; document.fonts.ready.then(function () { lateFonts = false; ui.wholeShapes(rem || parseFloat(window.getComputedStyle(document.documentElement).fontSize)); }); }
      return (base - 200) / 200 - ink.above / 100;
    }
    return lowAt[key] = (base - 200) / 200 - ink.above / 100;
  }
  /**
   * How far a font's capitals stand below the middle of their line at one size
   * (size rem of rem px, on a line of 1.35, or of so many px), in pixels: the
   * browser fits a font to whole ones, each size its own way.
   */
  ui.lowPx = function (rem, size, weight, line) {
    var px = Math.round(size * rem * 1000) / 1000, font = 'normal ' + weight + ' ' + px + 'px ' + window.getComputedStyle(document.body).fontFamily, key = font + '|px' + (line || '');
    if (lowAt[key] !== undefined) return lowAt[key];
    var ink = inkBox(font, 'H'), l = document.createElement('div'), r;
    if (!ink) return 0;
    l.innerHTML = 'H<i style="display:inline-block;width:0;height:0;vertical-align:baseline"></i>';
    l.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;font:' + font + ';line-height:' + (line ? line + 'px' : 1.35);
    document.body.appendChild(l);
    r = l.getBoundingClientRect();
    ink = l.lastChild.getBoundingClientRect().top - (r.top + r.bottom) / 2 - ink.above / 2;
    document.body.removeChild(l);
    if (!fontLate()) lowAt[key] = ink; // (lowOf asks again once it is there)
    return ink;
  };
  /**
   * ui.boxOf(el): where an element stands on the page, an icon too. The Kindle's
   * browser answers with an svg's drawing where it is asked for the svg's box, so
   * a picture put on a row's middle by that answer was put there by its ink: the
   * week's rain cloud and storm, whose drawing is not on the middle of its square,
   * stood 1 to 2 px off the others (found by the Kindle's whole run, 28 Dec 2026).
   * There a plain element of the same name and size takes the picture's place for
   * the moment of the measure: the page's rules for it hold for that one as well.
   */
  ui.boxOf = function (el) {
    if (!el || !/^svg$/i.test(el.nodeName) || !el.parentNode) return el.getBoundingClientRect();
    if (ui.boxOf.lies === null || ui.boxOf.lies === undefined) {
      var d = h('div', { style: 'position:absolute;left:0;top:0;visibility:hidden', html: '<svg width="24" height="24" viewBox="0 0 24 24" style="width:24px;height:24px"><path d="M6 6h4v4z"/></svg>' });
      document.body.appendChild(d);
      ui.boxOf.lies = Math.abs(d.firstChild.getBoundingClientRect().width - 24) > 1;
      document.body.removeChild(d);
    }
    if (!ui.boxOf.lies) return el.getBoundingClientRect();
    var cs = window.getComputedStyle(el), up = el.parentNode, e = document.createElement('svg'), r;
    e.setAttribute('class', el.getAttribute('class') || '');
    e.style.cssText = (el.getAttribute('style') || '') + ';width:' + cs.width + ';height:' + cs.height + ';display:' + (cs.display === 'inline' ? 'inline-block' : cs.display) + ';vertical-align:' + cs.verticalAlign;
    up.replaceChild(e, el);
    r = e.getBoundingClientRect();
    up.replaceChild(el, e);
    return r;
  };
  ui.boxOf.lies = null;
  /** Words of their own in a cell, on its middle by their ink (class mid). */
  ui.mid = function (text, bold) { return ui.h('span', { cls: 'mid' + (bold ? ' mid-b' : '') + figures(text), text: text }); };
  function figures(text) { return /^[\d\s.,:%\u00B0\u2212-]*\d[\d\s.,:%\u00B0\u2212-]*$/.test(text) ? ' mid-n' : ''; }
  /** The same from side to side, for words in a row of cells: by their first and last sign's ink (once they are on the page: only then has a cell a font). */
  ui.midAcross = function (list) {
    var cs = list.length ? window.getComputedStyle(list[0]) : null, font = cs && cs.fontSize ? cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily : '';
    if (font) U.each(list, function (m) { m.style.left = ui.inkShift(font, m.textContent) + 'px'; });
  };
  // a table's cells in a web page or a book: the room above and below shared out
  function tableRule(where, pad, low) {
    function em(v) { return Math.round(v * 1000) / 1000 + 'em'; }
    return where + ' td, ' + where + ' th { padding-top: ' + em(pad - low) + '; padding-bottom: ' + em(pad + low) + '; }\n';
  }
  /** The same for a page in a font of its own (a book): its rule, as text. */
  ui.tableRule = function (where, pad, family) { return tableRule(where, pad, lowOf(400, 0, family)); };
  /*
   * Mono: its capitals stand higher in their line than the system font's (2.5
   * px on a switch's choices at 140%, 25 Dec 2026), and which font it is on a
   * Kindle is the Kindle's to say: so what os.css writes down for the book
   * font (".f-serif .btn" and the rest) is worked out here from the font.
   */
  function monoRules(rem, low) {
    if (!U.hasClass(document.body, 'f-mono')) return '';
    var css = '';
    // the room above and below a control's words, in rem, for words of that size
    function room(sel, size, top, bottom, weight) {
      var all = Math.round((top + bottom) * rem), up = Math.round(top * rem - ui.lowPx(rem, size, weight || 700));
      css += sel + ' { padding-top: ' + up + 'px; padding-bottom: ' + (all - up) + 'px; }\n';
    }
    U.each([['.f-mono ', 0.55, 0.35, 0.55, 0.55, 0.85, 0.93, 0.15, 0.55], ['body.a-big.f-mono ', 0.85, 0.6, 0.85, 0.6, 1.1, 1.18, 0.45, 0.75]], function (s) {
      room(s[0] + '.btn', 1, s[1], s[1]);
      room(s[0] + '.btn.small', 0.85, s[2], s[2]);
      room(s[0] + '.seg > button', 0.85, s[3], s[3]);
      room(s[0] + '.seg.col > button', 0.85, s[4], s[4]);
      room(s[0] + '.menu-item', 1, s[5], s[5]);
      room(s[0] + '.menu-item.two', 1, s[5], s[6]);
      room(s[0] + '.chip', 0.8, s[7], s[7]);
      room(s[0] + '.input.pick', 1, s[8], s[8], 400);
    });
    room('.f-mono .qs-tile > div', 0.67, 0.99, 1.01);
    // (the apps' own sizes of them)
    room('body.a-big.f-mono .clc-faces .seg > button', 0.85, 0.55, 0.55);
    room('body.f-mono .fc-grades .btn, body.f-mono .hl-grades .btn', 0.85, 0.33, 0.37);
    room('body.a-big.f-mono .fc-grades .btn, body.a-big.f-mono .hl-grades .btn', 0.85, 0.63, 0.67);
    room('body.f-mono .lib-chips .chip', 0.8, 0.3, 0.3);
    room('.f-mono .gr-card .gr-open', 0.85, 0.6, 0.6);
    // (their icons stay where they are)
    var back = Math.round(ui.lowPx(rem, 1, 700));
    css += '.f-mono .btn .ic, .f-mono .btn .gr-key-line, .f-mono .gr-open .ic, .f-mono .menu-item .ic { position: relative; top: ' + back + 'px; }\n.f-mono .menu-item.two > .mi-ic .ic { top: ' + (Math.round(0.04 * rem) + back) + 'px; }\n';
    return css;
  }
  // Words and figures in a cell of their own, each by the letters of its size, in
  // every font: the Kindle's browser fits a font to whole pixels at each size, and
  // by one rule for all of them the words of Weather's week stood 2 px below
  // their icons in the book font at 140% (seen on the Kindle, 25 Dec 2026).
  function sizeRules(rem) {
    var css = '', fam = window.getComputedStyle(document.body).fontFamily, on = U.hasClass(document.body, 'f-mono') ? '.f-mono ' : 'body ';
    // (the Calendar's month, the converter's four sizes of figures)
    U.each([['.mid', 1, 400, 0], ['.mid-b', 1, 700, 0], ['.mid-n', 1, 400, 1], ['.mid-b.mid-n', 1, 700, 1], ['.cal-month.mid-b', 1.4, 700, 0], ['.row .r-title', 1, 700, 0], ['.row .r-sub', 0.8, 400, 0], ['.row .r-end .mid', 0.85, 400, 0], ['.cl-prev > div', 0.85, 400, 0], ['.wall-foot .mid', 0.85, 400, 0], ['.row .r-end .mid-n', 0.85, 400, 1],
      ['.hb-row .hb-name', 1.15, 700, 0], ['.hb-row .hb-sub', 0.8, 400, 0],
      ['.cvt-n', 2, 700, 1], ['.cvt-n.n2', 1.5, 700, 1], ['.cvt-n.n3', 1.15, 700, 1], ['.cvt-n.n4', 0.85, 700, 1]], function (m) {
      var font = 'normal ' + m[2] + ' ' + Math.round(m[1] * rem * 1000) / 1000 + 'px ' + fam;
      css += on + m[0] + ' { top: ' + Math.round(((m[3] ? ui.inkLift(font, 'H') : 0) - ui.lowPx(rem, m[1], m[2])) / m[1] / rem * 1000) / 1000 + 'em; }\n';
    });
    // a number card (.stat): as much white over the figures as under their label
    // (it was a guess for each font, 2 px out in the book font at 140%)
    U.each([['body .card.stat.stat', 2, 0.72], ['body.big-text .card.stat.stat', 1.6, 0.67], ['body.big-text.f-serif .card.stat.stat', 1.6, 0.63]], function (m) {
      function ink(size, sign) { return inkBox('normal 700 ' + Math.round(size * rem * 1000) / 1000 + 'px ' + fam, sign) || { above: 0 }; }
      var over = 1.1 * rem + ui.lowPx(rem, m[1], 700, 2.2 * rem) + ink(m[1], 'H').above / 2 - ink(m[1], '0').above, // from the top of the figures' line (2.2rem) to their ink
        under = 1.35 * m[2] * rem / 2 - ui.lowPx(rem, m[2], 700) - ink(m[2], 'H').above / 2, all = Math.round(1.8 * rem), up = Math.round((all + under - over) / 2);
      css += m[0] + ' { padding-top: ' + up + 'px; padding-bottom: ' + (all - up) + 'px; }\n';
    });
    return css;
  }
  function midRules(rem) {
    if (!document.body) return '';
    var low = lowOf(400, rem), bold = lowOf(700, rem);
    function em(v) { return Math.round(-v * 1000) / 1000 + 'em'; }
    // over: the black frame above the title is seen as part of its strip
    function tab(sel, size, pad, over) {
      var all = Math.round(2 * pad * rem), up = Math.round(all / 2 - bold * size * rem - over / 2);
      return 'body ' + sel + ' { padding-top: ' + up + 'px; padding-bottom: ' + (all - up) + 'px; }\n';
    }
    // a number in its black square: the line that much lower, the rest under it
    function badge() {
      var all = Math.round(1.3 * rem), under = Math.round(2 * lowOf(700, rem, '', true) * 0.72 * rem);
      return '.badge, .row .r-ic .badge { line-height: ' + (all - Math.abs(under)) + 'px; padding-' + (under < 0 ? 'top' : 'bottom') + ': ' + Math.abs(under) + 'px; }\n';
    }
    // (a row's title and gray line too: with the icon before them and the arrow after;
    // and the converter's two numbers beside their units)
    return '.mid, .row .r-sub, .hb-row .hb-sub, .cl-prev > div { position: relative; top: ' + em(low) + '; }\n.mid-b, .row .r-title, .hb-row .hb-name { position: relative; top: ' + em(bold) + '; }\n' +
      '.mid-n { top: ' + em(lowOf(400, rem, '', true)) + '; }\n.mid-b.mid-n, .cvt-n { position: relative; top: ' + em(lowOf(700, rem, '', true)) + '; }\n' + tab('.sheet h2', 1, 0.3, 0) + tab('.dialog h2', 1.15, 0.45, 3) +
      '.home-top.plain .home-head { position: relative; top: ' + Math.round(-bold * 1.15 * rem) + 'px; }\n' + // (Home without widgets: the date between the bar and the rule)
      tab('.wb-page .fold .ft', 1, 0.55, 0) + tab('.msg.user .m-body', 1, 0.7, 0) + tab('.msg.ai .m-body', 1, 0.7, 0) + badge() + tableRule('.wb-page', 0.35, low) + sizeRules(rem) + monoRules(rem, bold);
  }

  // ------------------------------------------------------------ element builder

  /**
   * h('div', {cls: 'card', onclick: fn, html: '...'}, [children])
   * Attributes: cls, html, text, style (string), on<event>, data-*, any DOM attribute.
   */
  ui.h = function (tag, attrs, children) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    for (var k in attrs) {
      if (!attrs.hasOwnProperty(k)) continue;
      var v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'cls') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') ui.put(el, /\b(muted|wrap)\b/.test(el.className) || /^(p|li)$/.test(tag) || tag === 'div' && /[.!?]\)?$/.test(v) ? ui.lastTwo(ui.dots(v)) : ui.dots(v));
      else if (k === 'style') el.style.cssText = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') ui.tap(el, v, k.slice(2));
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    if (children) {
      if (!(children instanceof Array)) children = [children];
      U.each(children, function (c) {
        if (c === null || c === undefined || c === false) return;
        el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return el;
  };
  var h = ui.h;

  // Tap handling: 'click' is reliable in mesquite; other events pass through.
  ui.tap = function (el, fn, type) {
    el.addEventListener(type || 'click', function (e) { fn.call(el, e); }, false);
    if (el.tagName === 'BUTTON' || /^chip( |$)/.test(el.className)) centreSoon(el);
  };

  // The second tap of a double one. When the first has just put something else
  // under the finger (a page, a dialog, the keyboard), the second was meant for
  // what was there before: “Add task” tapped twice opened the task below it,
  // + opened the menu in the same corner. On E-Ink nobody has even seen the new
  // page yet. (Clicks a program makes have no place on the screen: they count.)
  // The time counts while the page is at rest, not from when it began to move: the Kindle needs longer
  // than those 400 ms to draw a list of forty rows, and the second tap, kept waiting meanwhile, arrived
  // "late" and opened the row under the finger (its whole run of 28 Dec 2026: an app on Home, Add task,
  // +). And a page isn't done in the turn that moved it: its rows are drawn, its words measured and the
  // screen painted in the turns that follow, and a list that is asked of the kernel comes later still
  // (a guard that counted from the first turn after the move let Add task's second tap through there,
  // the same evening). So after a move a look is taken every 40 ms: one that comes when it was due
  // found the page at rest (the Kindle's come 0 to 1 ms late then), one that comes late found it at
  // work, and the rest begins anew. The guard ends when the page has been at rest for TWICE in one
  // piece, or after LONGEST whatever happens: a page that never rests must not swallow taps for ever.
  var lastTap = null, movedAt = 0, open = false, restSince = 0, beat = 0, seenTap = null, TWICE = 400, LATE = 60, LONGEST = 6000;
  function watch(due) {
    beat = setTimeout(function () {
      var now = Date.now();
      beat = 0;
      if (now - due >= LATE) restSince = 0;
      else if (!restSince) restSince = now;
      // (a clock that was put back, or forward: over)
      if ((restSince && now - restSince >= TWICE) || now - movedAt > LONGEST || now < movedAt) { open = false; return; }
      watch(restSince ? Math.min(now + 40, restSince + TWICE) : now + 40);
    }, Math.max(0, due - Date.now()));
  }
  ui.moved = function () {
    movedAt = Date.now();
    open = true;
    restSince = 0;
    if (!beat) watch(movedAt);
  };
  ui.secondTap = function (e) {
    return !!lastTap && !!(e.clientX || e.clientY) && open && movedAt >= lastTap.at &&
      Math.abs(e.clientX - lastTap.x) < 40 && Math.abs(e.clientY - lastTap.y) < 40;
  };
  /** What the guard knew when the last tap with a place came: for a test's words when one got through. */
  ui.tapSeen = function () { return seenTap; };
  document.addEventListener('click', function (e) {
    var second = ui.secondTap(e), now = Date.now();
    if (e.clientX || e.clientY) seenTap = { second: second, sinceTap: lastTap ? now - lastTap.at : -1, sinceMove: movedAt ? now - movedAt : -1, free: open && restSince ? now - restSince : open ? -1 : TWICE };
    if (second) { e.stopPropagation(); e.preventDefault(); return; }
    // (something else tapped in between, if only by a program: no longer a pair)
    lastTap = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY, at: now } : null;
  }, true);

  // A button's words in the middle by their ink: a "1" or an "F" has more room
  // on one side of it, so "1 min" stood 2 px to the right on the Kindle. Once
  // the page is laid out and before it is painted; a button with an icon is
  // left alone, and so is one where the word would no longer fit. Two lines,
  // each a block of its own (a grade and when it comes back): line by line.
  var toCentre = [];
  function centreSoon(el) {
    if (!toCentre.length) setTimeout(centreButtons, 0);
    toCentre.push(el);
  }
  /** The same for a button shown later, or whose words have changed. */
  ui.centreWords = function (b) {
    b.style.textIndent = '';
    U.each(b.children, function (l) { l.style.textIndent = ''; });
    centreSoon(b);
  };
  // Words alone in a cell (a stepper's value), up and down: on the middle of
  // the cell by the ink of the figures. Of words by their letters: a serif's
  // figures hang below the line, and “December 2026” stood 2.5 px low.
  ui.midCell = function (word, cell) {
    word.kosCentre = function () { ui.inkCentre(word, /[A-Za-z]/.test(word.textContent) ? 'H' : '', cell); };
    centreSoon(word);
  };
  /**
   * A field to search in, with its magnifier: on the middle of the letters.
   * The field's own middle isn't enough: a serif's capitals stand lower on
   * their line (3.5 px at 140%, 2026-12-24).
   */
  ui.searchField = function (input, cls) {
    var ic = ui.icon('search'), box = h('div', { cls: 'search' + (cls ? ' ' + cls : '') }, [ic, input]);
    box.kosCentre = function () {
      var cs = window.getComputedStyle(input), hh = inkOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, 'H');
      if (!hh) return;
      var line = h('div', { html: 'H<i style="display:inline-block;width:0;height:0;vertical-align:baseline"></i>' });
      line.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;font-family:' + cs.fontFamily + ';font-size:' + cs.fontSize + ';font-weight:' + cs.fontWeight + ';line-height:' + cs.lineHeight;
      box.appendChild(line);
      var r = line.getBoundingClientRect(), low = line.lastChild.getBoundingClientRect().top - r.top - hh.above / 2 - r.height / 2;
      box.removeChild(line);
      ic.style.marginTop = Math.round((low - 0.65 * parseFloat(window.getComputedStyle(document.documentElement).fontSize)) * 100) / 100 + 'px';
    };
    centreSoon(box);
    return box;
  };
  /**
   * A page's words on the middle of their controls again, if the font or the
   * size has changed since they were put there (“Serif” stood 3 px off right
   * after it was chosen, 2026-12-24).
   */
  ui.recentre = function (el) {
    var now = window.getComputedStyle(document.body).fontFamily + '|' + window.getComputedStyle(document.documentElement).fontSize + '|' + U.hasClass(document.body, 'a-big'), was = el.kosFont;
    el.kosFont = now;
    ui.fitBoxes(el);
    if (was === undefined || was === now) return;
    U.each(el.querySelectorAll('.btn, .chip'), ui.centreWords);
    U.each(el.querySelectorAll('.seg, .st-w, .pk-said, .search, .qs-tile'), function (x) { if (x.kosCentre) x.kosCentre(); });
  };
  function centreButtons() {
    var todo = [], list = toCentre;
    toCentre = [];
    U.each(list, function (b) {
      if (b.kosCentre) { if (b.offsetWidth) b.kosCentre(); return; }
      if (!/(^| )(btn|chip)( |$)/.test(b.className) || !b.offsetWidth) return;
      var lines = b.firstElementChild ? [].slice.call(b.children) : [b];
      if (lines[0] !== b && (b.firstChild !== lines[0] || lines.some(function (l) { return l.firstElementChild || window.getComputedStyle(l).display !== 'block'; }))) return;
      U.each(lines, function (l) {
        if (!l.textContent || l.style.textIndent) return;
        var cs = window.getComputedStyle(l);
        if (cs.textAlign !== 'center' && !/^chip( |$)/.test(b.className)) return; // (a chip is as wide as its words)
        var move = ui.inkShift(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, l.textContent);
        if (move) todo.push({ b: l, move: move, full: l.scrollWidth > l.clientWidth });
      });
    });
    U.each(todo, function (t) { t.b.style.textIndent = 2 * t.move + 'px'; });
    U.each(todo, function (t) { if (!t.full && t.b.scrollWidth > t.b.clientWidth) t.b.style.textIndent = ''; });
    ui.saveInk();
  }

  /**
   * Press and hold (550 ms) without moving. The tap that ends a hold is
   * swallowed so the element's normal tap action doesn't also run.
   * fn(x, y, target): where it was held, and what is there. when(target):
   * whether a press there counts (for a hold on the whole document).
   */
  ui.hold = function (el, fn, when) {
    if (!when) el.kosHold = true; // (tools/page-sweep.js holds what can be held)
    var timer = null, sx = 0, sy = 0;
    function start(x, y, t) {
      sx = x; sy = y;
      clearTimeout(timer);
      timer = null;
      if (when && !when(t)) return;
      timer = setTimeout(function () { stop(); swallowNextClick(when ? t : el); fn.call(el, x, y, t); }, 550);
    }
    // the mouse (all the Kindle sends) is followed off the element too: its web
    // engine has no mouseleave, and the hold ran after the finger had gone
    function hear(on) {
      document.removeEventListener('mousemove', moved, true);
      document.removeEventListener('mouseup', stop, true);
      if (on) { document.addEventListener('mousemove', moved, true); document.addEventListener('mouseup', stop, true); }
    }
    function moved(e) { move(e.clientX, e.clientY); }
    function move(x, y) { if (timer && (Math.abs(x - sx) > 10 || Math.abs(y - sy) > 10)) stop(); }
    function stop() { if (!timer) return; clearTimeout(timer); timer = null; hear(false); }
    el.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e.target); }, false);
    el.addEventListener('touchmove', function (e) { if (e.touches.length) move(e.touches[0].clientX, e.touches[0].clientY); }, false);
    el.addEventListener('touchend', stop, false);
    el.addEventListener('touchcancel', stop, false);
    el.addEventListener('mousedown', function (e) { if (e.button !== 0) return; start(e.clientX, e.clientY, e.target); hear(!!timer); }, false);
    el.addEventListener('contextmenu', function (e) { if (!when || when(e.target)) e.preventDefault(); }, false);
  };
  // The click that ends a hold, caught on the document before anything else
  // sees it. A capture listener on the element itself isn't enough: the Kindle's
  // WebKit runs an element's listeners in the order they were added, so its
  // tap action (added first) still ran and opened the app behind the hold
  // menu (seen on the Kindle, 2026-12-18). Only a click on the held element is
  // eaten; the next click anywhere, a new press, or 0.6 s after the finger
  // lifts ends it. Timed from the lift, not from the hold: a finger kept
  // down 2 s used to outlast a 1.5 s swallow, and its click ran the tap too
  // (the Kindle's Gestures check, 2026-12-21). 10 s if no lift ever comes.
  var swallowing = null;
  function swallowNextClick(el) {
    if (swallowing) swallowing();
    var t = null;
    function off() {
      document.removeEventListener('click', eat, true);
      document.removeEventListener('mousedown', off, true);
      document.removeEventListener('touchstart', off, true);
      document.removeEventListener('mouseup', lifted, true);
      document.removeEventListener('touchend', lifted, true);
      clearTimeout(t); swallowing = null;
    }
    function lifted() { clearTimeout(t); t = setTimeout(off, 600); }
    function eat(e) { off(); if (el === e.target || el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }
    document.addEventListener('click', eat, true);
    document.addEventListener('mousedown', off, true);
    document.addEventListener('touchstart', off, true);
    document.addEventListener('mouseup', lifted, true);
    document.addEventListener('touchend', lifted, true);
    t = setTimeout(off, 10000);
    swallowing = off;
  }
  ui.swallowingClick = function () { return !!swallowing; }; // for the self-test

  ui.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  ui.icon = function (name, cls) { return h('span', { html: KOS.icon(name, cls), style: 'display:inline-block;line-height:0' }); };

  // ------------------------------------------------------------ page

  /**
   * Standard page with a title bar and a paged body.
   * opts: { title, subtitle, back: fn|true, actions: [{icon, onclick, on, off, yields}], footer: el, noBar,
   *   short: a shorter title for when the title has no room; name: the subtitle is a
   *   name and may be cut (the system's own words are whole or not there);
   *   swap: a subtitle without room takes the title's place; whole: true|'sub' }
   * Returns { el, body, bar, setTitle(t), setActions(list), refreshPager() }
   */
  // A page action's name, for its button's aria-label and the ⋯ menu: its
  // label, or a plain word for its icon.
  var ACTION_WORDS = { plus: 'Add', more: 'More', trash: 'Delete', edit: 'Edit', search: 'Search', filter: 'Filter',
    share: 'Share', settings: 'Settings', refresh: 'Refresh', pin: 'Pin', back: 'Previous', forward: 'Next',
    up: 'Up', down: 'Down', rss: 'Subscriptions', store: 'Store', book: 'Read', undo: 'Undo', redo: 'Redo', check: 'Done' };
  function actionLabel(a) {
    return a.label || a.text || ACTION_WORDS[a.icon] || (a.icon ? a.icon.charAt(0).toUpperCase() + a.icon.slice(1) : 'Action');
  }

  // ------------------------------------------------------------ optical centring

  // Fonts draw digits where their metrics say, not on the middle of the line:
  // a box can be centred while its "02:27" sits a pixel high (it depends on the
  // font, so the Kindle's Amazon Ember and the simulator's differ). inkOf draws
  // a sample once on a canvas and finds its ink above and below the baseline.
  /**
   * ui.imageData(g, x, y, w, h): a canvas's pixels as {data, width, height},
   * w by h, as getImageData gives them in a browser. The Kindle's WebKit keeps
   * a canvas at the screen's pixel ratio (1.8) and its getImageData answers
   * with those: 100 by 100 came back as 180 by 180 (2026-12-18). Then each
   * pixel asked for is read from the middle of where it went.
   */
  // raw: the pixels as they came, with their own width, height and scale
  // (quicker when every pixel is looked at anyway)
  ui.imageData = function (g, x, y, w, h, raw) {
    var d = g.getImageData(x, y, w, h), n = w * h;
    if (!n || d.data.length === n * 4) return { data: d.data, width: w, height: h, scale: 1 };
    var s = Math.sqrt(d.data.length / 4 / n), dw = d.width || Math.round(w * s), dh = d.height || Math.round(h * s);
    if (raw) return { data: d.data, width: dw, height: dh, scale: dw / w };
    // bytes, not a plain array: a 1072×1448 picture as an array of numbers
    // took ~50 MB in the Kindle's WebKit, and with two kept the browser was
    // killed for memory in the Settings checks (2026-12-21)
    var out = typeof Uint8Array !== 'undefined' ? new Uint8Array(n * 4) : [], sx, sy, i, j, k, o = 0;
    for (j = 0; j < h; j++) {
      sy = Math.min(dh - 1, Math.floor((j + 0.5) * dh / h));
      for (i = 0; i < w; i++) {
        sx = Math.min(dw - 1, Math.floor((i + 0.5) * dw / w));
        k = (sy * dw + sx) * 4;
        out[o++] = d.data[k]; out[o++] = d.data[k + 1]; out[o++] = d.data[k + 2]; out[o++] = d.data[k + 3];
      }
    }
    return { data: out, width: w, height: h, scale: dw / w };
  };

  /**
   * ui.canvasRatio(): how much larger than its CSS size to make a canvas so
   * it is drawn on whole device pixels. In Chrome that is devicePixelRatio.
   * The Kindle's WebKit already keeps every canvas at the screen's ratio
   * (1.8) by itself, so doing it again drew codes twice scaled (blurred) and
   * took 3.2× the memory (Sketch's two screen-sized canvases): there it is 1.
   */
  var canvasRatioV = 0, canvasOwnV = 1;
  ui.canvasRatio = function () {
    if (canvasRatioV) return canvasRatioV;
    var dpr = window.devicePixelRatio || 1, own = 1;
    try {
      var c = document.createElement('canvas');
      c.width = c.height = 10;
      own = Math.sqrt(c.getContext('2d').getImageData(0, 0, 10, 10).data.length / 400) || 1;
    } catch (e) {}
    canvasOwnV = own;
    canvasRatioV = Math.max(1, dpr / own);
    if (Math.abs(canvasRatioV - 1) < 0.05) canvasRatioV = 1;
    return canvasRatioV;
  };
  /** How many pixels a canvas keeps for each of its own by itself: 1 in Chrome, 1.8 in the Kindle's browser. */
  ui.canvasOwn = function () { ui.canvasRatio(); return canvasOwnV; };
  /**
   * ui.wholeLayout(): whether this browser lays a page out in whole pixels. The Kindle's does: a
   * box of 10.5 px is 10 wide there. And so it says a word in the middle of a line begins at the
   * pixel under its true place (300 for 300.5) while it paints it at the next one (301): asked of
   * the Kindle and measured on its own pictures, 28 Dec 2026.
   */
  var wholeLayoutV = null;
  ui.wholeLayout = function () {
    if (wholeLayoutV !== null) return wholeLayoutV;
    if (!document.body) return false;
    var e = h('div', { style: 'position:absolute;left:0;top:0;width:10.5px;height:1px;visibility:hidden' });
    document.body.appendChild(e);
    wholeLayoutV = e.getBoundingClientRect().width !== 10.5;
    document.body.removeChild(e);
    return wholeLayoutV;
  };

  /**
   * ui.panelRatio(): how many of the panel's pixels one CSS pixel is. On the
   * Kindle that is 1 (its page is 1072 wide, as its panel, whatever its
   * devicePixelRatio of 1.8 says: measured on its own picture, 27 Dec 2026);
   * in Chrome it is devicePixelRatio. A picture whose numbers are the panel's
   * pixels (the pet's) is shown at its size divided by this.
   */
  ui.panelRatio = function () { return ui.canvasRatio(); };

  // A font's ink, measured once and kept (in memory and in localStorage:
  // measuring is the slow part on the Kindle). At 160% text the old
  // measurement read ~6 million pixels through the Kindle's slow pixel array
  // and copied each into a plain array, and the shell stopped for minutes
  // (2026-12-21). Now: still 4 canvas pixels per CSS pixel (fonts are hinted
  // per size, and the OS's ink centring was tuned at 4×: the same answers to
  // the quarter pixel, checked for 48 fonts), but counting the browser's own
  // 1.8× on the Kindle, a canvas no bigger than needed, the pixels read as
  // they come (no copy), every other column (a stroke is wider than that).
  var inkCache = {}, inkDirty = false, inkTimer = null;
  try { inkCache = JSON.parse(localStorage.getItem('kos.ink')) || {}; } catch (e) { inkCache = {}; }
  // an older way of measuring goes, and a store grown too big starts again
  // (206 KB on the Kindle, 2026-12-22, a fifth of it unused)
  (function () {
    var n = 0, k;
    for (k in inkCache) if (/^box2?\|/.test(k)) { delete inkCache[k]; inkDirty = true; } else n++;
    if (n > 2000) { inkCache = {}; inkDirty = true; }
  })();
  var inkOwn = 0;
  // The browser's own canvas scale (1.8 on the Kindle, 1 in Chrome). Always
  // asked for here: it was set only by a new measurement, and once everything
  // was remembered from the last start, ui.rowsOf took it for 1 and the bar's
  // Wi-Fi and battery sank to the screen's edge (on the Kindle, 25 Dec 2026).
  function ownScale() {
    if (!inkOwn) {
      try {
        var c0 = document.createElement('canvas');
        c0.width = c0.height = 10;
        inkOwn = Math.sqrt(c0.getContext('2d').getImageData(0, 0, 10, 10).data.length / 400) || 1;
      } catch (e) { inkOwn = 1; }
    }
    return inkOwn;
  }
  function inkOf(font, sample, again) { // again: measured anew and not kept (a check's)
    var key = font + '|' + sample;
    if (inkCache[key] && !again) return inkCache[key];
    var Z = 4 / ownScale(), m = /(\d+(\.\d+)?)px/.exec(font);
    var size = (m ? parseFloat(m[1]) : 20) * Z;
    var big = m ? font.replace(m[0], size + 'px') : font;
    var cv = document.createElement('canvas');
    var g = cv.getContext && cv.getContext('2d');
    if (!g) return null;
    // No wider than its words, with half a letter's size at each end: a whole
    // letter's size for every sign made ten of them at 100 px 17.5 MB of
    // pixels on the Kindle, most of them white (27 Dec 2026). Never wider
    // than it was, so every answer stays the one it was.
    g.font = big;
    var tw = g.measureText(sample).width;
    var W = Math.ceil(size * (sample.length + 1)), H = Math.ceil(size * 2.6), base = Math.round(size * 1.8);
    if (tw > 0 && tw + size < W) W = Math.ceil(tw + size);
    cv.width = W; cv.height = H;
    g = cv.getContext('2d');
    g.font = big;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#000';
    g.fillText(sample, size / 2, base);
    var id = ui.imageData(g, 0, 0, W, H, true), d = id.data, RW = id.width, RH = id.height, k = id.scale;
    cv.width = cv.height = 0;
    function inkRow(y) {
      for (var x = 0, o = y * RW * 4 + 3; x < RW; x += 2, o += 8) if (d[o] > 127) return true;
      return false;
    }
    var top = 0, bot = RH - 1;
    while (top < RH && !inkRow(top)) top++;
    if (top >= RH) return null;
    while (bot > top && !inkRow(bot)) bot--;
    var s = Z * k, out = { above: (base * k - top) / s, below: (bot + 1 - base * k) / s };
    if (again || fontLate()) return out;
    inkCache[key] = out;
    // (saved a little later: the whole store for every new word was slow)
    inkDirty = true;
    clearTimeout(inkTimer);
    inkTimer = setTimeout(saveInk, 800);
    return inkCache[key];
  }
  ui.inkOf = inkOf;
  // The rows of pixels a text really fills at its own size, above and below
  // its line: {up, down}. (inkOf measures a copy four times as large: right
  // to a fraction, but the screen has no fractions.) The canvas is made smaller
  // by its own scale, never the letters: the Kindle's browser draws none under
  // 20 px there, and said 25 rows for every size from 22 to 36; the bar's signs
  // stood 1.5 px high by it. And its sides are whole pixels of the screen (steps
  // of ten), or a row is off (measured on the Kindle, 25 Dec 2026).
  var rows = {};
  ui.rowsOf = function (font, sample) {
    var key = font + '|' + sample, m = /(\d+(\.\d+)?)px/.exec(font);
    if (rows[key] || !m || !inkOf(font, sample)) return rows[key] || null;
    var size = parseFloat(m[1]), cv = document.createElement('canvas'), o = ownScale();
    cv.width = Math.ceil(size * (sample.length + 1) / o / 10) * 10; cv.height = Math.ceil(size * 2.6 / o / 10) * 10;
    var g = cv.getContext('2d'), base = Math.round(size * 1.8);
    g.scale(1 / o, 1 / o);
    g.font = font;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#000';
    g.fillText(sample, size / 2, base);
    var id = ui.imageData(g, 0, 0, cv.width, cv.height, true), top = -1, bot = -1;
    for (var y = 0; y < id.height; y++) for (var x = 0, i = y * id.width * 4 + 3; x < id.width; x++, i += 4) if (id.data[i] > 127) { if (top < 0) top = y; bot = y; break; }
    cv.width = cv.height = 0;
    if (top < 0) return null;
    var got = { up: base - top, down: bot + 1 - base };
    if (!fontLate()) rows[key] = got;
    return got;
  };

  // The ink of a short text, from where it starts on its baseline: {left,
  // right, above, below} in CSS px, and wide: the room the line gives it. Measured once per font and size, as inkOf.
  function inkBox(font, text) {
    var key = 'box3|' + font + '|' + text;
    if (inkCache[key]) return inkCache[key];
    // at the screen's own size, since that is how its letters are fitted to
    // whole pixels (four times bigger they sat up to 1 px elsewhere)
    var Z = ui.canvasRatio(), m = /(\d+(\.\d+)?)px/.exec(font), size = (m ? parseFloat(m[1]) : 20) * Z;
    var cv = document.createElement('canvas'), W = Math.ceil(size * (text.length + 1.4)), H = Math.ceil(size * 2.6), x0 = Math.round(size * 0.5), base = Math.round(size * 1.8);
    cv.width = W; cv.height = H;
    var g = cv.getContext && cv.getContext('2d');
    if (!g) return null;
    g.font = m ? font.replace(m[0], size + 'px') : font;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#000';
    g.fillText(text, x0, base);
    var wide = g.measureText(text).width / Z;
    var id = ui.imageData(g, 0, 0, W, H, true), d = id.data, RW = id.width, RH = id.height, k = id.scale, l = RW, r = -1, t = RH, b = -1;
    cv.width = cv.height = 0;
    for (var y = 0; y < RH; y++) for (var x = 0, o = y * RW * 4 + 3; x < RW; x++, o += 4) if (d[o] > 110) {
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      b = y;
    }
    if (r < 0) return null;
    var s = Z * k;
    var at = { left: (l - x0 * k) / s, right: (r + 1 - x0 * k) / s, above: (base * k - t) / s, below: (b + 1 - base * k) / s, wide: wide };
    if (fontLate()) return at;
    inkCache[key] = at;
    inkDirty = true;
    return at;
  }

  // The white a big sign has on its left and after its ink, per px of its size:
  // measured at 100 px, a figure of 380 px was up to 2 px out (Focus's 25 stood
  // 1.5 px left of the middle on the Kindle, 25 Dec 2026). Its two edges again
  // at 400 px, each through a slit 24 px wide, and its width too: the Kindle
  // gives that in whole pixels, so at 100 px it was up to half a pixel out and
  // the desk clock's 00:11 at the largest text, 343 px of letter, had 137 px of
  // white on its left and 134 on its right (photographed, 29 Dec 2026).
  function rooms(font, sign) { // font: with 100px in it
    var key = 'rooms4|' + font + '|' + sign, b = inkBox(font, sign), at = [], wide, i;
    if (inkCache[key] || !b) return inkCache[key] || null;
    for (i = 0; i < 2; i++) {
      var cv = document.createElement('canvas'), g, id, d, x, y, hit = -1;
      cv.width = 24; cv.height = 1040;
      g = cv.getContext('2d');
      g.font = font.replace('100px', '400px'); g.textBaseline = 'alphabetic'; g.fillStyle = '#000';
      wide = g.measureText(sign).width / 4;
      g.fillText(sign, 12 - 4 * (i ? b.right : b.left), 720);
      id = ui.imageData(g, 0, 0, 24, 1040, true); d = id.data;
      cv.width = cv.height = 0;
      for (x = 0; x < id.width && hit < 0; x++) {
        var col = i ? id.width - 1 - x : x;
        for (y = 0; y < id.height; y++) if (d[(y * id.width + col) * 4 + 3] > 110) { hit = i ? col + 1 : col; break; }
      }
      at[i] = hit < 0 ? (i ? b.right : b.left) : (i ? b.right : b.left) + (hit / id.scale - 12) / 4;
    }
    inkDirty = true;
    return inkCache[key] = { before: at[0] / 100, after: (wide - at[1]) / 100 };
  }

  /**
   * How far a centred word or letter has to move across for its ink to stand
   * in the middle (its own side room isn't even), in whole pixels of the
   * screen. ui.saveInk() after a batch keeps what was measured.
   */
  ui.inkShift = function (font, text) {
    // only its two ends count: letters are measured, not words, so the store
    // of measured ones stays small
    text = text.replace(/^\s+|\s+$/g, '');
    if (!text) return 0;
    var a = inkBox(font, text.charAt(0)), z = text.length > 1 ? inkBox(font, text.charAt(text.length - 1)) : a, R = ui.canvasRatio();
    return a && z ? Math.round((z.wide - z.right - a.left) / 2 * R) / R : 0;
  };
  /**
   * Where the ink of an element's one line of words begins and ends on the page: the whole
   * word drawn as the screen draws it, and the place the page has given it. For what must
   * stand in a middle to the pixel: a letter's side room says how a word should lie, and was
   * a pixel out for one word in five on the Kindle, where every place is a whole pixel and the
   * page rounds on its own ("Wash" stood 54/52 in its tile with the move the letters asked
   * for, and 53/53 without: its picture of 28 Dec 2026).
   * Two things more are the Kindle's own, and both were a pixel in its pictures (28 Dec 2026, 04:30):
   * its canvas keeps 1.8 pixels for each of the screen's, so a word drawn on it plainly has the
   * letters of a size 1.8 times larger ("Wash" began 0.56 px in and was 62.2 wide there; on the
   * screen it begins at 0 and is 63 wide): one pixel of the canvas is made one of the screen's
   * first. And a word in the middle of its block with an odd number of pixels to spare is
   * painted one pixel to the right of where the page says it begins (ui.wholeLayout).
   */
  var wordInk = {};
  ui.inkSpan = function (el) {
    var cs = window.getComputedStyle(el), s = String(el.textContent || '').replace(/^\s+|\s+$/g, ''), Z = ui.canvasRatio(), own = ui.canvasOwn(), size = parseFloat(cs.fontSize) * Z;
    if (!s || !(size > 0)) return null;
    var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + size + 'px ' + cs.fontFamily, key = font + '|' + s, k = wordInk[key];
    if (k === undefined) {
      // (W, H, x0: in the screen's pixels; the canvas is as many of its own as hold them)
      var c = document.createElement('canvas'), W = Math.ceil(size * (s.length + 2)), H = Math.ceil(size * 2.4), x0 = Math.round(size), g = c.getContext && c.getContext('2d'), id, d, x, y, l = -1, r = -1;
      if (!g) return null;
      c.width = Math.ceil(W / own); c.height = Math.ceil(H / own);
      if (own !== 1) g.scale(1 / own, 1 / own);
      g.font = font; g.textBaseline = 'alphabetic'; g.fillStyle = '#000';
      g.fillText(s, x0, Math.round(size * 1.6));
      id = ui.imageData(g, 0, 0, c.width, c.height, true); d = id.data;
      // (more than half dark: what a picture of the screen counts as ink)
      for (x = 0; x < id.width; x++) for (y = 0; y < id.height; y++) if (d[(y * id.width + x) * 4 + 3] > 127) { if (l < 0) l = x; r = x; break; }
      c.width = c.height = 0;
      k = wordInk[key] = l < 0 ? null : { from: (l - x0) / Z, to: (r + 1 - x0) / Z };
    }
    if (!k) return null;
    var q = document.createRange(), at, left;
    q.selectNodeContents(el);
    at = q.getBoundingClientRect();
    if (!at || !at.width) return null;
    left = at.left;
    if (ui.wholeLayout() && cs.textAlign === 'center' && /^(block|inline-block|table-cell|list-item)$/.test(cs.display)) {
      var spare = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - at.width;
      if (spare > 0 && Math.round(spare) % 2) left += 1;
    }
    return { left: left + k.from, right: left + k.to };
  };
  /** How far a sign that hangs below the line — ( ) [ ] @ — has to move up to stand as high as the digits do, in pixels. */
  ui.inkLift = function (font, sign) {
    var own = inkBox(font, sign), digit = inkBox(font, '0');
    return own && digit ? ((digit.above - digit.below) - (own.above - own.below)) / 2 : 0;
  };
  ui.saveInk = saveInk;
  function saveInk() { if (inkDirty) { inkDirty = false; try { localStorage.setItem('kos.ink', JSON.stringify(inkCache)); } catch (e2) {} } }

  /**
   * "x²", "xʸ", "sin⁻¹", "∛" or "log₂" written into el with its raised or low sign
   * in the letters of the rest, only smaller. As characters of their own the
   * Kindle's font has some and not others: its xʸ had a thin serif y from
   * another font beside a bold x² (its own picture, 22 Dec 2026).
   */
  var POWERS = { '\u207B': '\u2212', '\u00B9': '1', '\u00B2': '2', '\u00B3': '3', '\u02E3': 'x', '\u02B8': 'y', '\u2082': '2' };
  ui.powers = function (el, text) {
    var m = /^(.+?)([\u207B\u00B9\u00B2\u00B3\u02E3\u02B8]+|\u2082)$/.exec(text), root = text === '\u221B'; // (a cube root: a small 3 before the root)
    el.setAttribute('data-t', text);
    el.innerHTML = '';
    if (root) el.appendChild(h('span', { cls: 'k-up k-3', text: '3' }));
    el.appendChild(document.createTextNode(root ? '\u221A' : m ? m[1] : text));
    if (m) el.appendChild(h('span', { cls: m[2] === '\u2082' ? 'k-low' : 'k-up', text: m[2].replace(/./g, function (c) { return POWERS[c]; }) }));
    return el;
  };

  /**
   * The labels of a keypad, each in the middle of its key by its ink: els are
   * the labels (a span alone in its key). A symbol or a digit is centred by
   * its own ink; the words of a row keep one baseline, so they are centred by
   * their capitals; a point stays on the line of the digits. All is read
   * first and written after: one layout for a whole keypad.
   */
  ui.inkCentreKeys = function (els) {
    var todo = [], i, e, cs;
    for (i = 0; i < els.length; i++) {
      e = els[i];
      if (!e.offsetWidth) continue;
      e.style.position = 'relative'; e.style.left = e.style.top = '0';
      var probe = document.createElement('i');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      e.insertBefore(probe, e.firstChild);
      todo.push({ el: e, probe: probe });
    }
    U.each(todo, function (k) {
      cs = window.getComputedStyle(k.el);
      var p = k.probe.getBoundingClientRect(), b = k.el.parentNode.getBoundingClientRect(), text = k.el.textContent;
      var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, own = inkBox(font, text);
      if (!own) return;
      // a raised or a low sign (ui.powers) is smaller, in an element of its own
      var small = k.el.querySelector('.k-up, .k-low');
      if (small) {
        var word = small.nextSibling || small.previousSibling, base = inkBox(font, word.nodeValue), up = inkBox(font.replace(cs.fontSize, window.getComputedStyle(small).fontSize), small.textContent);
        var from = document.createRange(), at = small.getBoundingClientRect().left - p.left;
        from.selectNodeContents(word);
        var stand = from.getBoundingClientRect().left - p.left;
        // its top stands where the capitals' do: a 2 above them had x² 3 px too high (the Kindle, 26 Dec 2026)
        var cap = small.className === 'k-up' && up && inkBox(font, 'H');
        if (cap) { k.sign = small; k.raise = cap.above - up.above; }
        if (base && up) own = { left: Math.min(stand + base.left, at + up.left), right: Math.max(stand + base.right, at + up.right), above: base.above, below: base.below };
      }
      var tall = text === '.' ? inkBox(font, '0') : text.length > 1 && /[A-Za-z]/.test(text) && text !== '|x|' ? inkBox(font, 'H') : own;
      k.x = (b.left + b.right) / 2 - (p.left + (own.left + own.right) / 2);
      k.y = (b.top + b.bottom) / 2 - (p.top - (tall.above - tall.below) / 2);
    });
    U.each(todo, function (k) {
      k.el.removeChild(k.probe);
      if (k.sign) k.sign.style.top = -Math.round(k.raise) + 'px';
      if (k.x === undefined) return;
      k.el.style.left = Math.round(k.x * 100) / 100 + 'px';
      k.el.style.top = Math.round(k.y * 100) / 100 + 'px';
    });
    saveInk();
  };

  /**
   * Big figures in the middle of the page, centred by their ink: a 1 has more
   * room on its left than on its right, so "16:22" stood 5 px to the right.
   * An indent moves the line by half of it.
   * And room under them for figures that hang below their line, as some serif
   * fonts have them: Focus's 5 ran into the word "minutes" (the user's
   * picture, 2026-12-23). Always for all ten, so nothing moves as they change.
   */
  ui.midInk = function (el, words) { // words: a line of them, which keeps no room for hanging figures
    var t = (el && el.textContent || '').replace(/^\s+|\s+$/g, '');
    if (!t) return;
    // written before its page is on the screen: measured once it is
    if (!el.offsetWidth) {
      if (el._midWait) return;
      el._midWait = 1;
      setTimeout(function () { if (el.offsetWidth) ui.midInk(el, words); el._midWait = 0; }, 0);
      return;
    }
    var cs = window.getComputedStyle(el), px = parseFloat(cs.fontSize) || 16, font = cs.fontStyle + ' ' + cs.fontWeight + ' 100px ' + cs.fontFamily;
    if (cs.textAlign !== 'center') { el.style.textIndent = ''; return; } // beside something, at another size
    // (small letters after the figures, as the desk clock's AM: the white after them in their own size)
    var end = el.lastChild && el.lastChild.nodeType === 1 && el.lastChild.textContent ? parseFloat(window.getComputedStyle(el.lastChild).fontSize) || px : px;
    var a = rooms(font, t.charAt(0)), b = rooms(font, t.charAt(t.length - 1));
    if (a && b) {
      var by = Math.round((parseFloat(cs.letterSpacing) || 0) + b.after * end - a.before * px), box = el.getBoundingClientRect(), r = document.createRange();
      el.style.textIndent = by + 'px';
      // what the browser made of it: the Kindle's puts every letter on a whole
      // pixel, and the desk clock's time stood 1.5 px to the right (photographed, 25 Dec 2026)
      r.selectNodeContents(el); r = r.getBoundingClientRect();
      var off = (r.left - box.left - (parseFloat(cs.paddingLeft) || 0) + a.before * px) - (box.right - (parseFloat(cs.paddingRight) || 0) - r.right + b.after * end + (parseFloat(cs.letterSpacing) || 0));
      if (r.width && r.height < px * 1.9 && Math.abs(off) >= 1 && Math.abs(off) < 8) el.style.textIndent = Math.round(by - off) + 'px';
    }
    saveInk();
    if (words) return;
    var all = inkOf(font, '0123456789'), hang = all ? all.below * px / 100 : 0;
    el.style.paddingBottom = hang > px * 0.05 ? Math.round(hang) + 'px' : '';
  };

  /**
   * A big number over smaller words at the same margin: its first sign's ink
   * begins where theirs does. A "1" of that size has 13 px of white before it,
   * so Weather's "10\u00B0" stood in from the "Clear" under it (seen on the
   * Kindle, 25 Dec 2026).
   */
  ui.leftInk = function (el, words) {
    var t = (el && el.textContent || '').replace(/^\s+/, ''), w = (words && words.textContent || '').replace(/^\s+/, '');
    if (!t || !w) return;
    if (!el.offsetWidth) { // as ui.midInk: once its page is on the screen
      if (el._leftWait) return;
      el._leftWait = 1;
      setTimeout(function () { if (el.offsetWidth) ui.leftInk(el, words); el._leftWait = 0; }, 0);
      return;
    }
    function white(e, sign) {
      var cs = window.getComputedStyle(e), b = rooms(cs.fontStyle + ' ' + cs.fontWeight + ' 100px ' + cs.fontFamily, sign);
      return b ? b.before * (parseFloat(cs.fontSize) || 16) : 0;
    }
    el.style.textIndent = Math.round(white(words, w.charAt(0)) - white(el, t.charAt(0))) + 'px';
    saveInk();
  };

  /**
   * Moves a one-line text element (position: relative) up or down so its
   * ink (the sample's glyphs, digits by default) is centred on its own box,
   * the way icons are. Safe to call again: it measures from zero each time.
   */
  // within: centre on that element's box instead of el's own (a title on its tab)
  // A text's letters without what hangs under them or stands over them: an
  // "ý" measures like a letter with a tail, an "É" like an E, and Greek and
  // Russian letters like the Latin ones of their height ("Radek Dlouhý" sat
  // 5 px high in its tab, 2026-12-24).
  ui.plainLetters = function (s) {
    return String(s).replace(/[\u00C0-\u024F\u0370-\u052F\u1E00-\u1FFF]/g, function (c) {
      if (c === '\u00D7' || c === '\u00F7') return c; // × and ÷
      return c !== c.toLowerCase() ? 'H' : /[\u03B2\u03B4\u03B6\u03B8\u03BB\u03BE\u0431\u00DF\u00F0\u00FE\u0111\u0127\u0142]/.test(c) ? 'd' : 'x';
    }).replace(/[gjpqyQJ,;|()\[\]{}@$\/\\_]/g, '');
  };
  ui.inkCentre = function (el, sample, within) {
    if (!el || !el.offsetHeight) return 0;
    el.style.top = '0px';
    var cs = window.getComputedStyle(el);
    // centred by the capitals and the x-height: descenders hang below, as in
    // print ("Settings" sat 4 px high in its tab because of its g, and
    // "Quebec" 4.5 px because of its Q's tail: the Kindle's pixel audit,
    // 2026-12-21)
    var s = sample || '0123456789';
    // (and marks that reach above and below: a web page's "News | CNN" sat
    // 4 px high, 2026-12-23)
    s = ui.plainLetters(s) || s;
    // (and figures beside letters: a book font's 3 and 4 hang below the line,
    // and "Step 1 of 4" sat higher than "Clock")
    if (/[A-Zbdfhklt]/.test(s)) s = s.replace(/[0-9]/g, '');
    var ink = inkOf(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, s);
    if (!ink) return 0;
    var probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    // (on the words' own line: "07" fills its cell, and the probe went under it)
    var ws = el.style.whiteSpace;
    el.style.whiteSpace = 'nowrap';
    el.appendChild(probe);
    var base = probe.getBoundingClientRect().top;
    // (its place measured while the words are one line too: a place that grows with
    // three lines of them has its middle half a line lower than the one the baseline
    // was taken in, and the pet's longest line in Mono at 140 % stood 38 px low, on
    // what is under it: 27 Dec 2026)
    var r = (within || el).getBoundingClientRect();
    el.removeChild(probe);
    el.style.whiteSpace = ws;
    var nudge = (r.top + r.bottom) / 2 - (base - (ink.above - ink.below) / 2);
    nudge = Math.round(nudge * 100) / 100; // the browser snaps the text to device pixels
    el.style.top = nudge + 'px';
    return nudge;
  };
  // The same from side to side: the ink of what the element says now, on the
  // middle of `within` (Home's clock on its tab: a 1 leaves room beside it).
  ui.inkAcross = function (el, within) {
    if (!el || !el.offsetWidth) return;
    var cs = window.getComputedStyle(el), own = inkBox(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, el.textContent);
    if (!own) return;
    el.style.left = '0px';
    var r = document.createRange();
    r.selectNodeContents(el);
    var t = r.getBoundingClientRect(), b = within.getBoundingClientRect();
    el.style.left = Math.round(((b.left + b.right) / 2 - (t.left + (own.left + own.right) / 2)) * 100) / 100 + 'px';
  };

  ui.page = function (opts) {
    awaited();
    opts = opts || {};
    var page = h('div', { cls: 'page' });
    var api = { el: page };
    // "Tab" title bar: a black tab on a full-width rule, actions on the right.
    // The tab carries the title (and subtitle); when the page can go back, the
    // tab shows a ‹ and tapping it goes back.
    var titleEl = h('span', { cls: 'bar-t' });
    var right = h('div', { cls: 'bar-r' });
    var tab = h('div', { cls: 'bar-tab' });
    var backFn = null;
    if (!opts.noBar) {
      backFn = opts.back === true || opts.back === undefined ? function () { KOS.shell.back(); } : opts.back;
      if (backFn) {
        tab.appendChild(h('span', { cls: 'bar-back', html: KOS.icon(opts.backIcon || 'back') }));
        tab.className += ' can-back';
        tab.setAttribute('aria-label', 'Back');
        ui.tap(tab, backFn);
      }
      tab.appendChild(titleEl);
      var bar = h('div', { cls: 'bar' }, [tab, right]);
      page.appendChild(bar);
      api.bar = bar;
    }
    var titleText = '', subText = '';
    api.setTitle = function (t, sub) {
      // the same words again (each move of a finger over a long text says how
      // much of it is read): nothing to draw, nothing to measure
      if (titleText === String(t || '') && subText === String(sub || '') && titleEl.firstChild) return;
      titleEl.innerHTML = ui.times(t) + (sub ? '<small>' + ui.times(sub) + '</small>' : '');
      titleText = String(t || '');
      subText = String(sub || '');
      fitWidth();
      api.centreTitle();
    };
    // The title's ink (not its line box) on the tab's middle; again whenever
    // the page is shown or the text size or font changes (shell calls it).
    api.centreTitle = function () {
      // (by what is seen of it: “NORAD Tr…” hung on the k and d of the rest)
      var node = titleEl.firstChild, words = (opts.short || opts.swap) && node && node.nodeType === 3 ? node.nodeValue : titleText, seen = words.length;
      if (tab.scrollWidth > tab.clientWidth + 1 && node && node.nodeType === 3 && document.createRange) {
        var rg = document.createRange(), side = tab.getBoundingClientRect().right - 2 * parseFloat(window.getComputedStyle(tab).paddingRight) - 4; // (the dots)
        for (seen = Math.min(seen, node.length); seen > 1; seen--) {
          rg.setStart(node, seen - 1);
          rg.setEnd(node, seen);
          if (rg.getBoundingClientRect().right <= side) break;
        }
      }
      if (titleText && tab.offsetHeight) ui.inkCentre(titleEl, words.slice(0, seen), tab);
    };
    var acts = [];
    // Is one of the page's own buttons this one? (live.js: two of the same face don't stand in one bar)
    api.shows = function (icon) { return acts.some(function (a) { return a.icon === icon; }); };
    api.setActions = function (list) {
      var pet = api.shows('pet');
      acts = [];
      // ⋯ is always the last one, in the corner, where the finger looks for it
      U.each(list || [], function (a) { if (a && a.icon !== 'more') acts.push(a); });
      U.each(list || [], function (a) { if (a && a.icon === 'more') acts.push(a); });
      if (pet !== api.shows('pet') && KOS.live) KOS.live.soon();
      showActions(acts.length);
      // on screen: fit now, in the same frame (no flash of buttons on E-Ink)
      if (api.bar && api.bar.clientWidth) fitTab(); else setTimeout(fitTab, 0);
    };
    // What is going on elsewhere (live.js): a button before the page's own, where the tab keeps
    // all its words and every button stays. told(): it may have gone, or come back, since.
    var live = null, liveTold = null;
    api.setLive = function (el, told) {
      if (live && live.parentNode) live.parentNode.removeChild(live);
      live = el;
      liveTold = told;
      if (api.bar && api.bar.clientWidth) fitTab();
    };
    // (0.6rem between the title's tab and it, as on Home: 0.35 of them are the bar's own margin)
    function fitLive() {
      if (!live) return;
      if (live.parentNode) live.parentNode.removeChild(live);
      var small = titleEl.lastChild; // (all of the line after the title, before a part of it was given up)
      if (small && small.nodeName === 'SMALL') { small.style.display = ''; ui.put(small, subText); }
      var want = Math.min(tab.offsetWidth, api.bar.clientWidth * 0.86);
      right.insertBefore(live, right.firstChild);
      liveIn = null;
      if (right.childNodes.length - 1 < acts.length || !ui.fitPill(live, function () { return room() >= want + 0.25 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16); })) right.removeChild(live);
      else liveIn = liveFor();
    }
    // what the button's place depends on: while this is the same it stays where it is, untouched
    // (taken out and put back it is drawn again, at every row a page adds)
    var liveIn = null;
    function liveFor() { return [api.bar.clientWidth, document.body.className, document.documentElement.style.fontSize, titleText, subText].join('|'); }
    function actionBtn(a, onclick) {
      var b = h('button', { cls: 'btn-ic' + (a.on ? ' on' : ''), html: KOS.icon(a.icon), onclick: onclick || a.onclick, 'aria-label': actionLabel(a) });
      if (a.text) { b.className = 'btn small'; b.innerHTML = ui.times(a.text); }
      if (a.off) { b.className += ' off'; b.disabled = true; } // nothing to do now (Undo on an empty page)
      return b;
    }
    // Shows the actions in k buttons. When they don't all fit, the rightmost
    // stay and the rest go in a menu behind a ⋯ button: the page's own ⋯ if it
    // has one (its menu is then the last entry, "More…"), or a new one. An
    // action with `yields` goes into the menu before the others.
    function showActions(k) {
      ui.clear(right);
      if (k >= acts.length) {
        U.each(acts, function (a) { right.appendChild(actionBtn(a)); });
        return;
      }
      var anchor = null, rest = [];
      U.each(acts, function (a) { if (a.icon === 'more' && !anchor) anchor = a; else rest.push(a); });
      var keep = [], spill = [], go = rest.length - (k - 1), gone = 0;
      U.each(rest, function (a) { if (a.yields && gone < go) { a.goes = true; gone++; } else a.goes = false; });
      U.each(rest, function (a) { if (!a.goes && gone < go) { a.goes = true; gone++; } (a.goes ? spill : keep).push(a); });
      var items = [];
      U.each(spill, function (a) { if (!a.off) items.push({ icon: a.icon, label: actionLabel(a), onclick: a.onclick }); });
      if (anchor) items.push({ icon: 'more', label: 'More\u2026', onclick: anchor.onclick });
      U.each(keep, function (a) { right.appendChild(actionBtn(a)); });
      right.appendChild(actionBtn(anchor || { icon: 'more', label: 'More' }, function () { ui.menu(titleText, items); }));
    }
    // the bar's width that the actions leave free
    function room() {
      var bw = api.bar.clientWidth, rw = right.offsetWidth, gap = rw ? Math.max(0, bw - right.offsetLeft - rw) : 0; // the actions' own margin
      return rw ? bw - rw - 2 * gap : bw;
    }
    // The tab is as wide as its words, and never runs into the actions (nor
    // over 86% of the bar, or 94% when it is alone there: it stays a tab). A subtitle that doesn't fit gives
    // up its last parts ("Wed 23 Dec · 2 of 4 done" becomes "Wed 23 Dec"), and
    // goes when even one part is cut: "Edited 1…" said something else, and
    // "Read …" nothing, nor "Choose y…" at 0.72 of its width. Only a name
    // (opts.name: the subtitle is one) may be cut ("Capitals of Eur…"), when
    // nearly all of it can be read. A title of the system's own that can get
    // too long has a shorter one (opts.short): "Recently delet…" beside its
    // button, in Mono at 140% (25 Dec 2026).
    var wasCut = false;
    function fitWidth() {
      if (!api.bar || !api.bar.clientWidth) return;
      var small = titleEl.lastChild, max = Math.round(Math.min(api.bar.clientWidth * (acts.length ? 0.86 : 0.94), room()));
      if (!small || small.nodeName !== 'SMALL') small = null;
      tab.style.maxWidth = 'none';
      var lost = false;
      if ((opts.short || opts.swap) && titleText) {
        if (small) small.style.display = 'none';
        titleEl.firstChild.nodeValue = titleText;
        if (opts.short && titleText === opts.title && tab.offsetWidth > max) titleEl.firstChild.nodeValue = opts.short;
        if (small) small.style.display = '';
      }
      if (small) {
        var parts = subText.split(/\s+·\s+/), full = 0;
        small.style.display = '';
        ui.put(small, subText);
        while (tab.offsetWidth > max && parts.length > 1) { parts.pop(); ui.put(small, parts.join('  ·  ')); }
        full = small.offsetWidth;
        if (tab.offsetWidth > max && (!opts.name || /\d/.test(small.textContent) || small.textContent.length < 13 || full - (tab.offsetWidth - max) < full * 0.85)) small.style.display = 'none';
        lost = small.style.display === 'none' || small.textContent !== subText;
        if (lost && opts.whole === 'sub') small.style.display = 'none'; // it is whole on the page: not half of it here as well
        // (opts.swap: no room beside "To-Do" for the list's name, and nothing said which list this was: its name is the title)
        if (opts.swap && small.style.display === 'none') titleEl.firstChild.nodeValue = subText.split(/\s*·\s*/)[0];
      }
      if (opts.whole) whole(tab.offsetWidth > max, lost && opts.whole === 'sub');
      tab.style.maxWidth = max + 'px';
      // cut, or no longer: other letters are seen, and stand in the middle
      if (wasCut !== (wasCut = tab.scrollWidth > tab.clientWidth + 1)) api.centreTitle();
    }
    // A page named by its owner (a recipe, a deck, a pass): a name too long
    // for the tab is whole on the page, above everything (or at the end of
    // api.wholeIn); with whole: 'sub' what stood after it on the tab too.
    var wholeEl = null;
    function whole(name, sub) {
      var into = api.wholeIn || api.body, was = wholeEl;
      if (wholeEl && wholeEl.parentNode) wholeEl.parentNode.removeChild(wholeEl);
      wholeEl = !into || !name && !sub ? null : h('div', { cls: 'whole-t' + (api.wholeIn ? ' end' : '') }, [
        name ? h('div', { cls: 'whole-n', text: titleText }) : null, sub ? h('div', { cls: 'small muted', text: subText }) : null]);
      if (wholeEl) into.insertBefore(wholeEl, api.wholeIn ? null : into.firstChild);
      if (!wholeEl !== !was && api.pager) api.pager.update();
    }
    // With big text or large tap targets the actions can need more than the
    // title leaves; then the ones that would squeeze the title below its own
    // width (or below 45% of the bar) move into the ⋯ menu. opts.wide: a title
    // that is always whole (“Notificati…” in Mono at 140%, 26 Dec 2026).
    function fitTab() {
      if (!api.bar || !api.bar.clientWidth) return;
      var bw = api.bar.clientWidth;
      if (live && live.parentNode && liveIn === liveFor()) return fitWidth();
      if (live && live.parentNode) live.parentNode.removeChild(live);
      if (right.childNodes.length < acts.length) showActions(acts.length);
      tab.style.maxWidth = 'none';
      var want = Math.min(tab.offsetWidth, bw * (opts.wide ? 0.8 : 0.45));
      for (var k = acts.length; k > 1 && room() < want; k--) showActions(k - 1);
      fitLive();
      fitWidth();
      if (liveTold) liveTold();
    }
    api.setTitle(opts.title || '', opts.subtitle);
    api.setActions(opts.actions);

    var body = h('div', { cls: 'body' + (opts.noBar ? ' no-bar' : '') + (opts.footer ? ' with-foot' : '') });
    var inner = h('div', { cls: opts.padded === false ? '' : 'pad' });
    body.appendChild(inner);
    page.appendChild(body);
    if (opts.footer) {
      var foot = h('div', { cls: 'foot' }, opts.footer);
      page.appendChild(foot);
      api.foot = foot;
    }
    api.body = inner;
    api.scroller = body;
    var pg = ui.pager(body, { paged: opts.paged, lines: opts.lines });
    // (api.firstSize: a long list drawn before its page was on the screen gets its height now)
    api.refreshPager = function () { fitTab(); ui.fitBoxes(page); if (api.firstSize) api.firstSize(); pg.update(); if (KOS.keyboard) KOS.keyboard.moved(); };
    api.pager = body.kosPager = pg;
    // A page to fill in (called once it is built): leaving it by hand with
    // something changed asks first (KOS.shell). What counts is what can be
    // seen: the fields, and what was chosen.
    api.form = function () {
      var first = null;
      function now() {
        var out = [];
        U.each(page.querySelectorAll('input, textarea, .pk-v, .stepper, .row .r-title, .on'), function (el) {
          if (/^(INPUT|TEXTAREA)$/.test(el.tagName)) return void out.push(el.value.replace(/^\s+|\s+$/g, '')); // (only spaces: nothing written)
          var at = 0;
          for (var s = el.previousSibling; s; s = s.previousSibling) at++;
          out.push(at + el.textContent);
        });
        return out.join('\n');
      }
      api.begin = function () { if (first === null) first = now(); };
      api.unsaved = function () { return first !== null && now() !== first; };
      return api;
    };
    return api;
  };

  // ------------------------------------------------------------ scrolling

  /**
   * ui.composer(page, input, sendBtn): a chat's writing box, pinned to the
   * foot of a ui.page (Claude, Gemini, AI chat): the field and Send, with the
   * same space above and below. Returns its element; show(on) shows or hides
   * it and keeps the page's text clear of it; hint(text) says something in the
   * empty field for a while; words(text, short) gives it other words of its
   * own (short: what stands there when the others don't fit, a long name).
   */
  ui.composer = function (page, input, sendBtn) {
    // The hint ("Message Claude…") is our own line over the empty field, not
    // the browser's placeholder: the Kindle draws that 2 px higher than the
    // writing itself (its capitals 39 px from the field's top edge and 44 px
    // from the bottom; typed text 41 and 42), and in a lighter gray than the
    // dimmed text everywhere else.
    var hintText = input.getAttribute('placeholder') || '';
    input.removeAttribute('placeholder');
    if (hintText && !input.getAttribute('aria-label')) input.setAttribute('aria-label', hintText);
    var hint = h('div', { cls: 'c-hint', text: hintText });
    var field = h('div', { cls: 'c-field' }, [input, hint]);
    var hintShort = '', saying = '';
    function hinted() {
      var want = input.value ? 'none' : '', t = saying || hintText;
      if (hint.style.display !== want) hint.style.display = want;
      if (hint.textContent !== t && hint.textContent !== hintShort) hint.textContent = t;
      if (!saying && hintShort && !want && hint.clientWidth && hint.scrollWidth > hint.clientWidth && hint.textContent !== hintShort) hint.textContent = hintShort;
    }
    var el = h('div', { cls: 'composer' }, [h('div', { cls: 'c-row' }, [h('div', { cls: 'c-main' }, [field]), h('div', { cls: 'c-send' }, [sendBtn])])]);
    page.el.appendChild(el);
    // the box is the field: a tap on its edge writes too
    field.addEventListener('click', function (e) { if (e.target === field || e.target === hint) input.focus(); }, false);
    var shown = false;
    el.show = function (on, again) {
      shown = !!on;
      KOS.util.toggleClass(el, 'hidden', !on);
      // not on screen yet (the page is still being put up): once it is
      if (on && !el.offsetHeight && !again) setTimeout(function () { if (shown && el.parentNode) el.show(true, true); }, 60);
      // The field sits midway between the box's rule and the bottom bar's:
      // the Kindle leaves 2 px between a page's foot and the bar (22 px
      // above the field, 24 below), so the bottom padding gives those up.
      el.style.paddingBottom = '';
      var silk = document.getElementById('silk');
      if (on && el.offsetHeight && silk && silk.offsetHeight) {
        var gap = Math.round(silk.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
        var pad = Math.round(parseFloat(window.getComputedStyle(el).paddingBottom) || 0);
        if (gap > 0 && gap <= 4 && pad > gap) el.style.paddingBottom = (pad - gap) + 'px';
      }
      page.scroller.style.bottom = on ? (el.offsetHeight ? el.offsetHeight + 'px' : '3.9rem') : '0';
      if (on) hinted();
    };
    // one line, growing to three as the message does (then it scrolls)
    var lines = 1;
    function grow() {
      hinted();
      input.style.height = '';
      var lh = input.offsetHeight;
      if (!lh) return;
      var n = Math.max(1, Math.min(3, Math.round(input.scrollHeight / lh)));
      if (n > 1) input.style.height = (n * lh) + 'px';
      if (n !== lines) { lines = n; if (shown) el.show(true, true); }
    }
    el.grow = grow;
    /** The line over the empty field: hint('Still writing…'), and hint('') for its own words again. */
    el.hint = function (text) { saying = text || ''; hint.textContent = saying || hintText; hinted(); };
    /** Its own words from now on (Local AI: the computer answers, or this Kindle). */
    el.words = function (text, short) {
      if (text === hintText && (short || '') === hintShort) return;
      if (input.getAttribute('aria-label') === hintText) input.setAttribute('aria-label', text);
      hintText = text;
      hintShort = short || '';
      if (!saying) hint.textContent = text;
      hinted();
    };
    U.each(['input', 'keyup', 'change', 'focus', 'blur'], function (ev) { input.addEventListener(ev, grow, false); });
    el.show(true);
    return el;
  };

  /**
   * Makes an overflow:hidden element scrollable. Two modes (setting
   * "scrollMode", or opts.paged for book-like pages):
   *  - finger (default): content follows the finger (or mouse drag / wheel in
   *    the simulator); a slim bar on the right shows the position. Taps that
   *    end a drag are swallowed so scrolling never opens anything.
   *  - pages: one screen per swipe, with ▲ n/N ▼ buttons. Fewest E-Ink redraws.
   *    With opts.lines (text readers) a page turns like a book's: the next
   *    page starts with the first line that couldn't be read whole (one cut by
   *    the bottom edge or under the ▲ n/N ▼ box), and no line is cut at the top.
   * Same API either way: update(), go(dir), top(), last().
   */
  ui.pager = function (scroller, opts) {
    opts = opts || {};
    var paged = !!opts.paged || KOS.settings.get('scrollMode', 'finger') === 'pages';
    return paged ? pagedScroller(scroller, !!opts.lines, opts.rows, opts.under) : fingerScroller(scroller, opts.rows);
  };

  // The distance from one line of el's text to the next, as drawn. Not just
  // its line-height: the Kindle's browser drops each line's fraction (1.55 ×
  // 36 px = 55.8, drawn 55 px apart), so lines counted at the computed height
  // drift a pixel a line: the pager cut a line by 17 px (2026-12-21). The
  // text's own boxes give the lines' tops; a small sup or a link can sit a
  // little higher or lower, so tops closer than half a line are one line.
  ui.linePitch = function (el) {
    var cs = window.getComputedStyle(el), lh = parseFloat(cs.lineHeight);
    if (!(lh > 0)) lh = parseFloat(cs.fontSize) * 1.2;
    if (!document.createRange) return lh;
    var rg = document.createRange();
    rg.selectNodeContents(el);
    var rs = rg.getClientRects && rg.getClientRects(), tops = [];
    if (!rs) return lh;
    for (var i = 0; i < rs.length; i++) if (rs[i].height > lh * 0.3) tops.push(rs[i].top);
    tops.sort(function (a, b) { return a - b; });
    var lines = [], last = null;
    for (var j = 0; j < tops.length; j++) {
      if (last === null || tops[j] - last > lh * 0.5) { lines.push(tops[j]); last = tops[j]; }
    }
    return lines.length > 1 ? (lines[lines.length - 1] - lines[0]) / (lines.length - 1) : lh;
  };

  // The line of text at screen height y in scroller: {top, bottom} in screen
  // pixels, or null where there's no text (a gap between paragraphs).
  function cellLine(tr, y) {
    var most = 0, found = null;
    U.each(tr.children, function (cell) {
      var rg = document.createRange(), up = Infinity, down = 0, at = null;
      rg.selectNodeContents(cell);
      U.each(rg.getClientRects(), function (q) {
        if (!q.height) return;
        up = Math.min(up, q.top); down = Math.max(down, q.bottom);
        if (y >= q.top && y < q.bottom) at = at ? { top: Math.min(at.top, q.top), bottom: Math.max(at.bottom, q.bottom) } : { top: q.top, bottom: q.bottom };
      });
      if (down - up > most) { most = down - up; found = at; }
    });
    return found;
  }
  // The same in a block with ticks, round buttons or small pictures among its
  // words: they make their line higher than the others, so it isn't cut into
  // even ones. (A form's last page began with the foot of a round button, and
  // "Next page" there went up again. 2026-12-24.) What stands beside each
  // other is one line; much: a picture higher than this is none.
  function mixedLine(el, y, much) {
    var all = [], rg = document.createRange(), air = 0.4 * parseFloat(window.getComputedStyle(document.documentElement).fontSize), cur = null, before = -Infinity, found = null;
    function add(q) { if (q.width > 1 && q.height > 1 && q.height <= much) all.push([q.top, q.bottom]); }
    (function walk(e) {
      for (var c = e.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (/\S/.test(c.nodeValue)) { rg.selectNodeContents(c); U.each(rg.getClientRects(), add); } }
        else if (c.nodeType === 1) { if (/(^| )wf( |$)/.test(c.className) || /^(img|canvas)$/i.test(c.tagName)) add(c.getBoundingClientRect()); else walk(c); }
      }
    })(el);
    all.sort(function (p, q) { return p[0] - q[0]; });
    function look() {
      var up = cur && Math.max(before, cur[0] - air);
      if (cur && !found && y >= up && y < cur[1]) found = { top: up, bottom: cur[1] };
      if (cur) before = cur[1];
    }
    U.each(all, function (q) {
      if (cur && q[0] < cur[1] - 2) cur[1] = Math.max(cur[1], q[1]);
      else { look(); cur = [q[0], q[1]]; }
    });
    look();
    return found;
  }
  function lineAt(scroller, y, flat) {
    var r = scroller.getBoundingClientRect();
    // a quarter of the way across: on the text, clear of the gutter and of the pager box
    var el = document.elementFromPoint(r.left + r.width / 4, y);
    // a picture, a button or a field is whole or not there: a page began in
    // the middle of a box to choose from (with a little air above it, unless
    // something is written there)
    for (var w = el; w && w !== scroller && scroller.contains(w); w = w.parentNode) {
      if (!/^(img|svg|canvas|button|input|select|textarea)$/i.test(w.tagName) && !/^(img|button)$/.test(w.getAttribute('role') || '')) continue;
      var q = w.getBoundingClientRect(), air = 0.4 * parseFloat(window.getComputedStyle(document.documentElement).fontSize);
      if ((/^button$/i.test(w.tagName + (w.getAttribute('role') || '')) && window.getComputedStyle(w).display === 'inline') || q.height > r.height * 0.6 || y < q.top || y >= q.bottom) break;
      var over = !flat && q.top - air > r.top && lineAt(scroller, q.top - air, true);
      return { top: over ? Math.min(q.top, Math.max(over.bottom, q.top - air)) : q.top - air, bottom: q.bottom };
    }
    // A row of a table is whole or not there: its cells' lines stand at heights
    // of their own, and a page of an article's facts began in the middle of
    // "Founded: 27 March 1945". One taller than most of a page goes line by
    // line, by the cell with the most in it.
    for (var tr = el; tr && tr !== scroller && scroller.contains(tr); tr = tr.parentNode) {
      if (window.getComputedStyle(tr).display !== 'table-row') continue;
      var t = tr.getBoundingClientRect();
      if (y < t.top || y >= t.bottom) break;
      // (without the line that parts it from the row above: it lay along the bar)
      if (t.height <= r.height * 0.45) return { top: t.top + 1, bottom: t.bottom };
      if (el === tr || el.parentNode === tr) return cellLine(tr, y);
      break;
    }
    // up to the block that holds the text (a paragraph, a heading, a cell)
    while (el && el !== scroller && scroller.contains(el)) {
      var d = window.getComputedStyle(el).display;
      if (d === 'block' || d === 'table-cell' || d === 'list-item') break;
      el = el.parentNode;
    }
    if (!el || el === scroller || !scroller.contains(el)) return null;
    // a block that holds other blocks isn't a line of text
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && /^(block|table|list-item)$/.test(window.getComputedStyle(c).display)) return null;
    }
    if (el.querySelector('.wf, img, canvas')) return mixedLine(el, y, r.height * 0.6);
    var cs = window.getComputedStyle(el), lh = ui.linePitch(el);
    var b = el.getBoundingClientRect(), top = b.top + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0);
    if (y < top || y >= b.bottom) return null;
    var n = Math.floor((y - top) / lh);
    return { top: top + n * lh, bottom: top + (n + 1) * lh };
  }

  // rows: a function giving the height of one row of the scroller's content
  // (Home's grid), or 0: then every step, and where a drag comes to rest, is
  // a whole number of rows, so no row is ever shown cut.
  /**
   * Where a long text is, and going back there, whichever way it scrolls:
   * read(sc).text() is "Page 2 of 9 · 22%" when pages turn, "22%" when the
   * finger scrolls (what has been read, down to the foot of the screen);
   * .fraction() is kept, .go(fraction) goes back to it.
   */
  ui.read = function (sc) {
    function paged() { return KOS.settings.get('scrollMode', 'finger') === 'pages'; }
    return {
      fraction: function () { return sc.scrollHeight > 0 ? sc.scrollTop / sc.scrollHeight : 0; },
      go: function (f) {
        var top = sc.getBoundingClientRect().top, l;
        sc.scrollTop = Math.max(0, Math.round(f * sc.scrollHeight));
        // (a page turned by its buttons begins with a whole line: the place is
        // kept as a share of the text's height, and came back 20 px into one)
        l = paged() && sc.scrollTop > 0 && lineAt(sc, top + 4);
        if (l) sc.scrollTop += Math.round(l.top - top);
      },
      text: function () {
        var extra = sc.scrollHeight - sc.clientHeight, s = step(sc);
        if (!paged()) return (extra <= 4 ? 100 : Math.min(100, Math.floor((sc.scrollTop + sc.clientHeight + 4) / sc.scrollHeight * 100))) + '%';
        var total = extra <= 4 ? 1 : 1 + Math.ceil(extra / s), cur = sc.scrollTop >= extra - 4 ? total : Math.min(total, Math.round(sc.scrollTop / s) + 1);
        return 'Page ' + cur + ' of ' + total + '  \u00B7  ' + Math.round(cur / total * 100) + '%';
      }
    };
  };

  function step(scroller, rows) {
    var p = rows ? rows() : 0;
    if (p > 0) return Math.max(1, Math.floor((scroller.clientHeight + 1) / p)) * p;
    return Math.max(100, scroller.clientHeight - 60);
  }

  // The Kindle's browser forgets how high a scroller is as soon as something
  // positioned in it moves (the scroll mark, the page buttons): the room at its
  // foot is gone, and the margin of the last thing in it. Every page ended 40 to
  // 200 px early, and an article's last line lay under the page buttons (seen
  // there by a test, 25 Dec 2026). A change of its own size, however small, has
  // it counted anew: 8 ms with 1000 paragraphs. Nothing is done anywhere else.
  var forgets = null;
  ui.forgetsFoot = function () {
    if (forgets === null && document.body) {
      var b = h('div', { style: 'position:absolute;left:0;top:0;width:50px;height:20px;padding-bottom:30px;overflow:hidden;visibility:hidden' }, [
        h('div', { style: 'height:100px' }), h('div', { style: 'position:absolute;left:0;top:0;width:1px;height:1px' })]);
      document.body.appendChild(b);
      var full = b.scrollHeight;
      b.lastChild.style.top = '2px';
      forgets = b.scrollHeight < full;
      document.body.removeChild(b);
    }
    return !!forgets;
  };
  ui.wholeFoot = function (scroller) {
    if (ui.forgetsFoot()) scroller.style.minHeight = scroller.style.minHeight === '1px' ? '0px' : '1px';
  };

  function fingerScroller(scroller, rows) {
    var ind = h('div', { cls: 'scroll-ind hidden' });
    scroller.appendChild(ind);
    function maxTop() { return Math.max(0, scroller.scrollHeight - scroller.clientHeight); }
    function update() {
      // Park the bar at the top while measuring so it never counts as overflow.
      ind.style.top = scroller.scrollTop + 'px';
      ind.style.height = '0px';
      ui.wholeFoot(scroller);
      var ch = scroller.clientHeight, sh = scroller.scrollHeight, max = sh - ch, at = scroller.scrollTop; // (read before the mark moves: see wholeFoot)
      if (max <= 4) { U.toggleClass(ind, 'hidden', true); return; }
      U.toggleClass(ind, 'hidden', false);
      var hgt = Math.max(28, Math.round(ch * ch / sh));
      ind.style.height = hgt + 'px';
      ind.style.top = (at + Math.round((ch - hgt - 8) * Math.min(1, at / max)) + 4) + 'px';
      ui.wholeFoot(scroller);
    }
    function scrollTo(y) {
      var before = scroller.scrollTop;
      scroller.scrollTop = Math.max(0, Math.min(maxTop(), y));
      if (scroller.scrollTop !== before) update();
    }
    function go(dir) {
      var before = scroller.scrollTop;
      scrollTo(before + dir * step(scroller, rows));
      if (scroller.scrollTop !== before) KOS.screen.changed(0.5);
    }
    // onto a whole row: the nearest, or the next one the way the finger went
    // once it has moved a fifth of a row
    function rest(from) {
      var p = rows ? rows() : 0, y = scroller.scrollTop;
      if (!(p > 0)) return;
      var d = y - from, k = Math.abs(d) > p / 5 ? (d > 0 ? Math.ceil(y / p - 0.02) : Math.floor(y / p + 0.02)) : Math.round(from / p);
      scrollTo(Math.min(k * p, Math.floor(maxTop() / p) * p));
    }

    // Drag to scroll (touch on the Kindle, mouse in the simulator).
    var sy = null, sx = 0, st0 = 0, dragging = false, swallow = false, moved = 0, lastDrag = 0, least = 10;
    // (on a field a little further: a tap there sets the cursor, and may slip)
    function begin(x, y, e) {
      sy = y; sx = x; st0 = scroller.scrollTop; dragging = false; moved = 0;
      least = isField(e.target) ? KOS.keyboard.SWIPE : 10;
    }
    function isField(el) { return !!(window.KOSField && window.KOSField.claimed(el)); }
    function move(x, y, e) {
      if (sy === null || scroller.getAttribute('data-noswipe')) return;
      var dy = y - sy, dx = x - sx;
      if (!dragging) {
        if (Math.abs(dy) < least || Math.abs(dy) < Math.abs(dx) || maxTop() <= 4) return;
        dragging = true; // from where the finger went down: the page moves as far as the finger
      }
      moved += 1;
      scrollTo(st0 - dy);
      if (e) { e.preventDefault(); e.stopPropagation(); }
    }
    function end() {
      if (sy !== null) lastDrag = Date.now();
      if (dragging) {
        rest(st0);
        swallow = true;
        setTimeout(function () { swallow = false; }, 350);
        // Drags leave ghosting: count them toward the periodic full refresh.
        KOS.screen.changed(0.3);
      }
      sy = null; dragging = false;
    }
    scroller.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { sy = null; return; }
      begin(e.touches[0].clientX, e.touches[0].clientY, e);
    }, false);
    scroller.addEventListener('touchmove', function (e) {
      if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY, e);
    }, false);
    scroller.addEventListener('touchend', end, false);
    scroller.addEventListener('touchcancel', end, false);
    // The mouse, which is what the Kindle's screen sends (a field without
    // KindleOS's keyboard keeps it, to mark its text).
    scroller.addEventListener('mousedown', function (e) {
      var t = e.target && e.target.tagName;
      if (e.button !== 0 || t === 'SELECT' || ((t === 'INPUT' || t === 'TEXTAREA') && !isField(e.target))) return;
      begin(e.clientX, e.clientY, e);
      function mm(ev) { move(ev.clientX, ev.clientY, ev); }
      function mu() { document.removeEventListener('mousemove', mm, false); document.removeEventListener('mouseup', mu, false); end(); }
      document.addEventListener('mousemove', mm, false);
      document.addEventListener('mouseup', mu, false);
    }, false);
    // A tap that ends a drag must not open whatever is under the finger.
    scroller.addEventListener('click', function (e) {
      if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); }
    }, true);
    // The Kindle's web engine adds a wheel step of 120 px in the middle of
    // every swipe, on top of the finger's own moves (measured on the
    // Kindle 11th gen, FW 5.17): while a finger is down, and just after, the
    // drag has already moved the page, so the wheel step is ignored.
    function wheeled(e, dy) {
      e.preventDefault();
      if (sy !== null || Date.now() - lastDrag < 600) return;
      var p = rows ? rows() : 0;
      if (p > 0) return dy ? go(dy > 0 ? 1 : -1) : null;
      scrollTo(scroller.scrollTop + dy);
    }
    scroller.addEventListener('mousewheel', function (e) { wheeled(e, -e.wheelDelta); }, false);
    scroller.addEventListener('wheel', function (e) { wheeled(e, e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY); }, false);
    scroller.addEventListener('scroll', function () { if (!dragging) update(); }, false);

    setTimeout(update, 0);
    return {
      update: function () { setTimeout(update, 0); },
      go: go,
      top: function () { scroller.scrollTop = 0; update(); },
      last: function () { setTimeout(function () { scrollTo(maxTop()); }, 0); }
    };
  }

  // Where each page of a list or a form begins, for turning page by page: a row,
  // a button or a line of text is never cut by the turn, and what the page
  // buttons lie over comes again on the next page, whole. (Every turn went on by
  // a screen less 60 px: under the buttons, 109 px high, a strip was readable on
  // neither page, and the last page's end lay under them. 2026-12-24.)
  // all: the content's height, room: the buttons', skip: what isn't content.
  function pageStarts(scroller, all, room, skip) {
    var high = scroller.clientHeight, edge = scroller.getBoundingClientRect().top - scroller.scrollTop, whole = high / 5, units = [], edges = [], seen = 0, low = 0;
    function lines(el, r) {
      var lh = ui.linePitch(el), n = Math.max(1, Math.round((r.bottom - r.top) / lh));
      for (var i = 0; i < n; i++) units.push([r.top - edge + i * lh, r.top - edge + (i + 1) * lh]);
    }
    function words(el) {
      for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return true;
      return false;
    }
    (function walk(el) {
      for (var c = el.firstElementChild; c && seen < 4000; c = c.nextElementSibling) {
        if (skip.indexOf(c) > -1) continue;
        var r = c.getBoundingClientRect(), tall = r.bottom - r.top;
        seen++;
        if (tall && !c.firstElementChild) low = Math.max(low, r.bottom - edge);
        if (!tall) { if (c.offsetParent && c.firstElementChild) walk(c); continue; } // (what it holds may stand by itself: a note's editor)
        if (tall <= whole || (tall <= high * 0.45 && /(^| )(row|card|btn|seg|field|wall-tile)( |$)/.test(c.className))) units.push([r.top - edge, r.bottom - edge]);
        else if (words(c)) lines(c, r);
        // (a picture is never cut where a page can begin or end beside it)
        else if (/^(svg|img|canvas)$/i.test(c.tagName) || c.getAttribute('role') === 'img') { if (tall <= high * 0.8) units.push([r.top - edge, r.bottom - edge]); }
        else if (c.kosRows) for (var q = 0, y0 = r.top - edge + c.kosRows.top, lp = c.kosRows.pitch; lp > 4 && y0 + q * lp < r.bottom - edge - lp / 2; q++) units.push([y0 + q * lp, y0 + (q + 1) * lp]);
        else if (!/^(textarea|iframe)$/i.test(c.tagName)) {
          if (parseFloat(window.getComputedStyle(c).borderBottomWidth) > 0) edges.push(r.bottom - edge);
          walk(c);
        }
      }
    })(scroller);
    units.sort(function (x, y) { return x[0] - y[0]; });
    U.each(units, function (u) { low = Math.max(low, u[1]); });
    U.each(edges, function (e) { low = Math.max(low, e); });
    // the first place at or above y (at or below it: down) that cuts nothing
    function clear(y, down, limit) {
      for (var turn = 0; turn < 12; turn++) {
        var to = y;
        for (var i = first; i < units.length && units[i][0] < y - 1; i++) {
          if (units[i][1] > y + 1) to = down ? Math.max(to, units[i][1]) : Math.min(to, units[i][0]);
        }
        if (to === y) return y;
        if (down ? to > limit : to < limit) return down ? limit : y;
        y = to;
      }
      return y;
    }
    function empty(y, to) {
      for (var i = 0; i < units.length && units[i][0] < to - 1; i++) if (units[i][1] > y + 1) return false;
      return true;
    }
    var starts = [0], at = 0, max = all + room - high, first = 0, air = 0.5 * parseFloat(window.getComputedStyle(document.documentElement).fontSize);
    while (at < max - 4 && starts.length < 999) {
      while (first < units.length && units[first][1] <= at) first++; // (behind us)
      var next = Math.floor(clear(at + high - room, false, at + high * 0.4)), end = next >= max;
      // the last page is full, and begins with a whole row too (the page's own
      // empty foot gives its first line the air: Week in review's last page
      // had "NEXT WEEK" right under the bar)
      next = end ? Math.min(next, Math.ceil(clear(max, true, next))) : next;
      // (a little of the air above its first line comes along: right under
      // the bar "PRIORITY" and "Next: Tomorrow at 07:00" looked cut)
      for (var u = first, over = at + 1; u < units.length && units[u][0] < next; u++) if (units[u][1] <= next + 1) over = Math.max(over, units[u][1]);
      // (the last thing of the page before it is wholly gone: the Library's
      // second page showed a card's bottom edge as a line under the bar)
      at = Math.max(Math.ceil(Math.min(over, next + 1)), Math.floor(next - air), end ? Math.min(next, Math.ceil(max - (seen < 4000 ? Math.max(0, Math.min(air, all - low)) : 0))) : 0);
      // (a card ends a little below its last row: its empty foot, with the
      // line under it, stood at the top of Receive's last page)
      for (u = 0; u < edges.length; u++) if (edges[u] > at && edges[u] < at + (empty(at, edges[u]) ? high / 5 : 6)) at = Math.ceil(edges[u]);
      starts.push(at);
      if (end) break;
    }
    return starts;
  }

  // under: the page buttons stand on the page itself, in a strip the caller
  // keeps free under the scroller (strip() says how high), not over its end
  function pagedScroller(scroller, lines, rows, under) {
    var bar = h('div', { cls: 'pager hidden' });
    var up = h('button', { cls: 'btn-ic', html: KOS.icon('up'), 'aria-label': 'Previous page' });
    var label = h('span', { cls: 'pg-n' });
    var down = h('button', { cls: 'btn-ic', html: KOS.icon('down'), 'aria-label': 'Next page' });
    bar.appendChild(up); bar.appendChild(label); bar.appendChild(down);
    (under ? scroller.parentNode : scroller).appendChild(bar);
    if (under) bar.style.bottom = '10px';
    // the room under the last line, so that the page buttons never lie over it:
    // a text has it from the start (its place is kept as a share of its height)
    var end = h('div', { cls: 'pg-end' }), starts = null, tail = 0, tailOf = 0;
    if (lines) U.addClass(scroller, 'pg-lines');
    if (!rows) scroller.appendChild(end);

    function total() {
      var extra = scroller.scrollHeight - scroller.clientHeight;
      return extra <= 4 ? 1 : 1 + Math.ceil(extra / step(scroller, rows));
    }
    // "6 / 6" stands in the middle of its box by the ink of its own figures (a
    // serif font's sat 2 px low). Where the line runs is measured once a font.
    var line = {};
    function centreLabel() {
      var cs = window.getComputedStyle(label), font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, up = 0, low = 0;
      if (line.font !== font) {
        var probe = h('i', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' }), b = bar.getBoundingClientRect();
        label.style.top = '0px';
        label.appendChild(probe);
        line = { font: font, y: probe.getBoundingClientRect().top - (b.top + b.bottom) / 2 };
        label.removeChild(probe);
      }
      U.each(label.textContent.replace(/\D/g, '').split(''), function (d) {
        var ink = inkBox(font, d);
        if (ink) { up = Math.max(up, ink.above); low = Math.max(low, ink.below); }
      });
      var R = ui.canvasRatio();
      if (up) label.style.top = Math.round(((up - low) / 2 - line.y) * R) / R + 'px';
      saveInk();
    }
    // the page (from 0) that holds the place y
    function pageOf(y) {
      for (var i = starts.length - 1; i > 0; i--) if (starts[i] <= y + 4) return i;
      return 0;
    }
    function update() {
      // Parked at the top while measuring, so that neither counts as overflow
      // (and the place put back: the browser moves it up while the end is away).
      var at = scroller.scrollTop, t, cur;
      if (!under) { bar.style.top = (rows ? at : 0) + 'px'; bar.style.bottom = 'auto'; }
      end.style.top = '0px';
      ui.wholeFoot(scroller);
      var all = scroller.scrollHeight, many = all - scroller.clientHeight > 4;
      U.toggleClass(bar, 'hidden', !many);
      starts = null;
      if (!many) t = cur = 1;
      else if (lines || rows) {
        if (!tail || tailOf !== all) tail = 0;
        if (!rows) end.style.top = all + tail - 1 + 'px'; // (it holds the page's height: see wholeFoot)
        ui.wholeFoot(scroller);
        if (!rows) scroller.scrollTop = at;
        t = total();
        // the end of the text is the last page, though its last turn was a short one
        cur = scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 4 ? t : Math.min(t, Math.round(scroller.scrollTop / step(scroller, rows)) + 1);
      } else {
        starts = pageStarts(scroller, all, bar.offsetHeight + 16, [bar, end]);
        t = starts.length;
        end.style.top = starts[t - 1] + scroller.clientHeight - 1 + 'px';
        ui.wholeFoot(scroller);
        scroller.scrollTop = at;
        cur = pageOf(scroller.scrollTop) + 1;
      }
      label.textContent = cur + ' / ' + t;
      if (many && bar.offsetWidth) centreLabel();
      // Pin it to the bottom of the visible area while content scrolls underneath.
      if (!under) bar.style.top = (scroller.scrollTop + scroller.clientHeight - bar.offsetHeight - 10) + 'px';
      ui.wholeFoot(scroller);
    }
    // a book's page turn (see ui.pager): where the next or previous page starts.
    // The pages turned forward are remembered, so Previous goes back to exactly
    // the page read before (a jump or a drag elsewhere starts afresh).
    var trail = [];
    function lineStep(dir) {
      var before = scroller.scrollTop, r = scroller.getBoundingClientRect(), s = step(scroller, rows);
      var last = trail.length ? trail[trail.length - 1] : null;
      if (last && Math.abs(last.to - before) > 1) { trail = []; last = null; }
      if (dir > 0) {
        // the first line not read whole: cut by the bottom, or under the pager box
        var y = r.top + scroller.clientHeight - (bar.offsetHeight ? bar.offsetHeight + 10 : 0) - 1;
        var l = lineAt(scroller, y), to = 0, k;
        // y in the gap between two paragraphs: there's no line there, and the
        // blind step that followed cut the next page's first line (the
        // Kindle, 2026-12-22: 17 px into a line). The next page starts with
        // the first line under the gap, or right after the last line above it.
        for (k = 1; !l && y + k * 6 < r.top + scroller.clientHeight; k++) l = lineAt(scroller, y + k * 6);
        if (l) to = before + (l.top - r.top);
        else {
          for (k = 1; !l && k <= 40 && y - k * 6 > r.top; k++) l = lineAt(scroller, y - k * 6);
          to = l ? before + (l.bottom - r.top) : before + s;
        }
        // (a picture may begin high up: the lines after it were on no page when
        // the turn was then a blind one)
        to = to > before + s / 5 ? to : before + s;
        // where the browser really puts it (the end of the text stops it short,
        // in the middle of a line: the last page begins with the next one)
        // (reckoned anew each time, without the room an earlier turn added: the
        // page may have grown since, and began in the middle of a field)
        end.style.top = '0px';
        ui.wholeFoot(scroller);
        tail = 0;
        tailOf = scroller.scrollHeight;
        scroller.scrollTop = to;
        var cut = scroller.scrollTop < to - 1 && lineAt(scroller, r.top + 1);
        if (cut && cut.top < r.top - 1 && cut.bottom - r.top < to - scroller.scrollTop + 1) {
          tail = Math.ceil(cut.bottom - r.top);
          end.style.top = tailOf + tail - 1 + 'px';
          ui.wholeFoot(scroller);
          scroller.scrollTop = tailOf + tail - scroller.clientHeight;
        }
        if (scroller.scrollTop !== before) trail.push({ from: before, to: scroller.scrollTop });
        return scroller.scrollTop;
      }
      if (last) { trail.pop(); return last.from; }
      scroller.scrollTop = Math.max(0, before - s);
      var t = lineAt(scroller, r.top + 1);
      return t && t.top < r.top ? scroller.scrollTop - (r.top - t.top) : scroller.scrollTop;
    }
    function go(dir) {
      var before = scroller.scrollTop;
      if (!lines && !rows) {
        update(); // (what is on the page may have grown since)
        // (between two pages, after a jump: Previous goes to the start of this one)
        if (starts) scroller.scrollTop = starts[Math.max(0, Math.min(starts.length - 1, dir < 0 && before > starts[pageOf(before)] + 4 ? pageOf(before) : pageOf(before) + dir))];
      } else if (lines) scroller.scrollTop = Math.max(0, lineStep(dir));
      else {
        // (the last page may start less than a page after the one before it:
        // Previous goes back to that one, not a page up from here)
        var high = step(scroller, rows), at = before >= scroller.scrollHeight - scroller.clientHeight - 4 ? total() - 1 : Math.round(before / high);
        scroller.scrollTop = Math.max(0, at + dir) * high;
      }
      if (scroller.scrollTop !== before) {
        update();
        KOS.screen.changed(0.5);
      }
    }
    ui.tap(up, function (e) { e.stopPropagation(); go(-1); });
    ui.tap(down, function (e) { e.stopPropagation(); go(1); });

    // Swipe = one page
    var sy = null, sx = null;
    scroller.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sy = e.touches[0].clientY; sx = e.touches[0].clientX;
    }, false);
    scroller.addEventListener('touchend', function (e) {
      if (sy === null || !e.changedTouches.length) return;
      var dy = e.changedTouches[0].clientY - sy, dx = e.changedTouches[0].clientX - sx;
      sy = null;
      if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.3 && !scroller.getAttribute('data-noswipe')) go(dy < 0 ? 1 : -1);
    }, false);
    scroller.addEventListener('mousewheel', function (e) { go(e.wheelDelta < 0 ? 1 : -1); e.preventDefault(); }, false);
    scroller.addEventListener('wheel', function (e) { go(e.deltaY > 0 ? 1 : -1); e.preventDefault(); }, false);

    setTimeout(update, 0);
    function last() {
      if (!under) bar.style.top = '0px';
      ui.wholeFoot(scroller);
      if (rows) scroller.scrollTop = (total() - 1) * step(scroller, rows);
      else { update(); scroller.scrollTop = scroller.scrollHeight; }
      update();
    }
    // the page with the place y on it, from its start
    function see(y) { update(); if (starts) scroller.scrollTop = starts[pageOf(y)]; update(); }
    // plain(): without the mark that holds the last page's end, for a page that
    // measures how high its own content is
    return { bar: bar, now: update, plain: function () { end.style.top = '0px'; tail = 0; ui.wholeFoot(scroller); }, strip: under && function () { U.removeClass(bar, 'hidden'); return bar.offsetHeight + 10; }, update: function () { setTimeout(update, 0); }, go: go, see: see, last: function () { setTimeout(last, 0); }, top: function () { scroller.scrollTop = 0; update(); } };
  }

  // ------------------------------------------------------------ overlays

  // A picture that can't be shown never wears the web engine's own broken mark:
  // an app's icon becomes the puzzle piece, any other keeps its room, empty and
  // with a thin frame. (What minds its own pictures has an onerror: the picture
  // viewer, the Store, web pages.)
  var NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  document.addEventListener('error', function (e) {
    var m = e.target, box = m && m.parentNode;
    if (!m || m.tagName !== 'IMG' || m.onerror || !m.src || m.src === NOTHING) return;
    if (box && /(^| )(a-ic|sk-btn|r-ic|m-ic|st-ic)( |$)/.test(box.className)) { box.innerHTML = KOS.icon('puzzle'); return; }
    U.addClass(m, 'nopic');
    m.src = NOTHING;
  }, true);

  var overlay, toastEl, toastTimer, toastPlace, overlayStack = [];
  function ensureOverlay() {
    if (!overlay) overlay = document.getElementById('overlay');
    if (!toastEl) toastEl = document.getElementById('toast');
  }

  /**
   * A short message over the bottom bar. ui.toast(msg[, ms]) or
   * ui.toast(msg, {ms, action, onaction}): with an action ("Undo") the toast
   * carries a button for it and stays 5 seconds; the button hides the toast
   * and runs onaction. A new toast replaces the old one and its action.
   */
  // what a toast stands on: the keyboard, a page's own buttons, a chat's
  // writing box, or the bottom bar. It lay over them, black on black buttons
  function toastFloor() {
    var H = document.documentElement.clientHeight, top = H;
    function on(sel, near) {
      var l = typeof sel === 'string' ? document.querySelectorAll(sel) : sel;
      for (var i = 0; i < l.length; i++) {
        var r = l[i].getBoundingClientRect();
        if (r.height && r.right > 0 && r.top < top && r.top > H * 0.25 && r.bottom > top - near && window.getComputedStyle(l[i]).visibility !== 'hidden') top = r.top;
      }
    }
    on('#silk, .kbd, #overlay .sheet', H * 0.2);
    // (a chat's writing box stands on the keyboard while one types; the page
    // buttons can go on being pressed, and none of them looks out behind it)
    // (and a book's line at its foot, with the chapter and the pet: its feet looked out under the message, 29 Dec 2026)
    on('#view .foot, #view .composer, .rd-foot, .rd-line', H * 0.05);
    var pg = KOS.shell && KOS.shell.pager && KOS.shell.pager();
    if (pg && pg.bar) on([pg.bar], H * 0.05);
    return H - top;
  }
  // (the only place that knows: the keyboard also lifted the toast by its own
  // height, and with large text the message left the screen at the top)
  // What it stands on can change while it's there: a page with buttons at its
  // foot comes, the panel of a marked word goes. It is looked at again.
  ui.placeToast = function () {
    if (!toastEl || toastEl.style.display === 'none') return;
    var m = Math.round(toastFloor()) + 'px';
    if (toastEl.style.marginBottom !== m) toastEl.style.marginBottom = m;
  };
  function keepToast() {
    clearInterval(toastPlace);
    toastPlace = setInterval(function () {
      if (toastEl.style.display !== 'block') return clearInterval(toastPlace);
      ui.placeToast();
    }, 250);
  }
  // What the kernel says ("the book isn't there any more") as a sentence of
  // the OS: a capital first, and the apostrophe the rest of the text has.
  // kosbridge and kosd keep their small letter: those are their names.
  ui.said = function (t) {
    t = String(t === undefined || t === null ? '' : t).replace(/([A-Za-z])'([a-z])/g, '$1\u2019$2');
    return ui.lastTwo(ui.counts(ui.dots(/^[a-z][a-z\u2019]* /.test(t) && !/^kos/.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : t)));
  };
  // A number stays with the word it counts: "Pip isn\u2019t here. 4 / looks left."
  // and "Well played, says Pip. 6 / misses to spare." left it at the end of the line
  // before (Mono at 140 %, 27 Dec 2026). Sentences only: a line of facts has ui.facts.
  ui.counts = function (t) { return String(t).replace(/(\d) (?=[A-Za-z\u00C0-\u024F])/g, '$1\u00A0'); };
  /** An address or a path as HTML that goes over to the next line after a "/",
   *  not in the middle of a word ("AndryTheBeast/Kin / dleOS", 24 Dec 2026).
   *  Short ones ("km/h", "24/12/2026") stay in one piece. */
  ui.breaks = function (t) {
    return U.esc(String(t === undefined || t === null ? '' : t)).replace(/\S{14,}/g, function (w) { return w.replace(/([^\/])\/(?=[^\/])/g, '$1/<wbr>'); });
  };
  /** The same as a whole sentence: with its full stop, whoever wrote it. */
  ui.whole = function (t) {
    t = ui.said(t);
    return / .*[a-z0-9\u2019)]$/i.test(t) ? t + '.' : t;
  };
  // No last word alone on a line of its own ("... and on your lock / screen."):
  // the last two go over together. Short ones only: "without guessing." went
  // over whole and left "reach" alone on the line before, which is worse. And
  // only where there may be a second line. The
  // gray lines under a title or a field, a p, a li and every sentence in a
  // div of its own get it from ui.h; a text written into an element later
  // asks for it here.
  ui.lastTwo = function (t) {
    t = ui.dots(String(t)).replace(/(\d) × (?=\d)/g, '$1\u00A0×\u00A0') // ("15 × 15" stays whole)
      .replace(/(\d) (?=(January|February|March|April|May|June|July|August|September|October|November|December)\b)/g, '$1\u00A0'); // ("Week of 21 / December")
    return t.length < 20 ? t : t.replace(/(^|\s)([^\s\u00A0]{1,12}) ([^\s\u00A0]{1,8})$/, function (a, s, x, y) {
      return x.length + y.length > 15 ? a : s + ui.glue(x + ' ' + y);
    });
  };
  // A few words that stay on one line. The space after a dash stays a plain one:
  // a line may end at the dash all the same, and one that doesn't break then
  // stood at the beginning of the next (" 24.36" in a runner's best times).
  ui.glue = function (t) { return String(t).replace(/([^\s\-\u2010-\u2015]) (?=\S)/g, '$1\u00A0'); };
  // How long a fact may be and still stay on one line: longer than the line, it
  // was broken inside a word ("in the Kindle\u2019s reade / r", Mono at 140% on
  // the Kindle, 25 Dec 2026)
  function factMost() {
    var big = Math.max(1, KOS.settings && KOS.settings.get('textScale') || 1);
    return U.hasClass(document.body, 'f-mono') ? Math.min(24, Math.floor(26 / big)) : Math.min(24, Math.floor(34 / big));
  }
  /** Facts for one line, each whole on it: “150 ml milk” and “Thu 24 Dec, 10:05” were broken in two (25 Dec 2026). A long one only keeps its numbers with what they count. */
  ui.facts = function (list) {
    var most = factMost();
    return list.filter(function (x) { return x; }).map(function (x) { x = String(x); return x.length > most ? x.replace(/(\d) (?=[^\s\d])/g, '$1\u00A0') : ui.glue(x); }).join('  \u00B7  ');
  };
  /** A search field's gray hint, or its shorter one where the whole one has no room (Mono at a large size; "…tasks, even" in the serif font, 25 Dec 2026). */
  // (measured at every size: at the usual text nothing was, and a companion's long name made
  // "Ask …, or search everything" wider than its field; Mono needs less than that. 27 Dec 2026)
  // `least`: what stands there when neither fits. `field`: the field itself, where it is on the
  // page already: its own room and letters, not a guess at a field across the page.
  var hintPen = null; // one canvas for them all
  ui.hint = function (long, short, least, field) {
    var all = least ? [long, short, least] : [long, short], cs = field && field.clientWidth ? window.getComputedStyle(field) : null;
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 38, room, i;
    hintPen = hintPen || document.createElement('canvas').getContext('2d');
    if (!hintPen) return all[all.length - 1];
    hintPen.font = cs ? cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily : rem + 'px ' + window.getComputedStyle(document.body).fontFamily;
    room = cs ? field.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) : document.documentElement.clientWidth - 6 * rem;
    for (i = 0; i < all.length - 1; i++) if (hintPen.measureText(all[i]).width <= room) return all[i];
    return all[all.length - 1];
  };
  /** The toast on the screen goes: something else has come up that says more. */
  ui.untoast = function () {
    if (toastEl) { clearTimeout(toastTimer); toastEl.style.display = 'none'; }
  };
  // "Searching…" goes when what it waited for is there: a sheet, a question or
  // a page that opens (it lay over the first of the cities found)
  // A sheet or a question also ends any plain message that has stood long
  // enough to be seen ("84 books" lay over the first way to sort them); one
  // with a button stays, and so does "Saved" over a page drawn anew.
  function awaited(over) {
    if (!toastEl || toastEl.style.display !== 'block') return;
    if (/\u2026$/.test(toastEl.textContent) || (over && toastRead && new Date().getTime() > toastRead - 500)) ui.untoast();
  }
  ui.toast = function (msg, o) {
    msg = ui.said(msg);
    // one sentence stands without its full stop, two have both
    if (/^[^.!?\u2026]+\.$/.test(msg)) msg = msg.slice(0, -1);
    else if (/[a-z0-9\u2019)][.!?] [A-Z].*[a-z0-9\u2019)]$/.test(msg)) msg += '.';
    if (msg.length > 220) msg = msg.slice(0, 218).replace(/\s+\S*$/, '') + '\u2026'; // gone again in seconds: nobody reads a page of it
    ensureOverlay();
    o = typeof o === 'object' && o ? o : { ms: o };
    toastEl.innerHTML = '';
    toastEl.className = o.action ? 'act' : '';
    if (o.action) {
      var btn = h('button', { cls: 'toast-act', text: o.action });
      toastEl.appendChild(h('div', { cls: 'toast-row' }, [
        h('span', { cls: 'toast-msg', text: msg }), h('span', { cls: 'toast-end' }, btn)
      ]));
      ui.tap(btn, function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        clearTimeout(toastTimer);
        toastEl.style.display = 'none';
        ui.moved(); // (a second tap in the same place met what lay under the button)
        if (o.onaction) o.onaction();
      });
    } else ui.put(toastEl, msg);
    // shown first, for placeToast leaves a hidden one alone: it came up where
    // the last one had been and moved a moment later, over the bar until then
    toastEl.style.display = 'block';
    ui.placeToast();
    keepToast();
    if (btn) ui.centreWords(btn);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, o.ms || (o.action ? 5000 : 2600));
    toastRead = !o.action && !(o.ms > 8000) ? new Date().getTime() + 900 : 0;
    // "Asking Wiktionary…" goes when the answer comes: it used to lie over it
    var mine = toastSeq = (toastSeq || 0) + 1;
    return function () {
      if (mine !== toastSeq) return; // another message has taken its place
      clearTimeout(toastTimer);
      toastEl.style.display = 'none';
    };
  };
  var toastSeq = 0, toastRead = 0;
  // Read, and the reader goes on: a plain message leaves with the next tap (it
  // lay over the menu opened meanwhile). One with a button stays its time, and
  // so does one that waits for an answer.
  document.addEventListener('mouseup', function () {
    if (!toastRead || new Date().getTime() < toastRead) return;
    var mine = toastSeq;
    toastRead = 0;
    setTimeout(function () { if (mine === toastSeq) { clearTimeout(toastTimer); toastEl.style.display = 'none'; } }, 0);
  }, true);

  // "Opening…" on a page whose text is on its way, but only when it takes
  // longer than a moment: what comes at once needs no extra drawing on E-Ink.
  ui.soon = function (box, icon, title) {
    setTimeout(function () {
      if (box.firstChild || !box.offsetParent) return;
      box.appendChild(ui.empty(icon, title || 'Opening\u2026', ''));
      KOS.screen.changed();
    }, 500);
  };

  /** Shows content in the overlay. Returns close(). */
  ui.overlay = function (content, opts) {
    ensureOverlay();
    awaited(true);
    opts = opts || {};
    var layer = h('div', { style: 'position:absolute;left:0;top:0;right:0;bottom:0;z-index:0' }); // (z-index: what is in it stays under the next one)
    var scrim = h('div', { cls: 'scrim' + (opts.clear ? ' clear' : '') }); // clear: the page stays as it is
    layer.appendChild(scrim);
    layer.appendChild(content);
    overlay.appendChild(layer);
    ui.moved();
    U.addClass(overlay, 'on');
    if (U.hasClass(content, 'dialog')) {
      // One-handed it hangs from its foot, and a height of so many pixels and a
      // half put its title 2 px off its strip's middle: it stands on a whole pixel.
      var off = content.getBoundingClientRect().top % 1;
      if (off) content.style.marginBottom = (off < 0.5 ? off : off - 1) + 'px';
      midTitle(content.querySelector('h2'));
    }
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      ui.moved();
      overlay.removeChild(layer);
      // its own place, not the last: with another dialog opened over this one,
      // the one on top was forgotten here and Back could no longer close it
      for (var i = overlayStack.length - 1; i >= 0; i--) if (overlayStack[i] === close) overlayStack.splice(i, 1);
      if (!overlay.firstChild) U.removeClass(overlay, 'on');
      if (opts.onclose) opts.onclose();
      if (KOS.shell && KOS.shell.updateNav) KOS.shell.updateNav();
      if (KOS.keyboard) KOS.keyboard.check();
    }
    // opts.after: a tap beside it puts it away too, but not in the first
    // moment (the second tap of a double one would close it unread)
    var since = new Date().getTime();
    if (opts.dismissable !== false) ui.tap(scrim, function () { if (!opts.after || new Date().getTime() - since > opts.after) close(); });
    close.soft = opts.dismissable !== false && !opts.after; // goes by itself when something else opens
    overlayStack.push(close);
    if (KOS.shell && KOS.shell.updateNav) KOS.shell.updateNav();
    // a field on the page behind loses the keyboard, unless this dialog's
    // own field takes it (ui.prompt focuses its field after 50 ms)
    if (KOS.keyboard) setTimeout(function () { KOS.keyboard.check(); }, 120);
    return close;
  };
  // A dialog's title on one line stands on its strip's middle by its letters'
  // ink: a "?" fills less of its room than an A ("Add a task?" in Mono, 3 px).
  function midTitle(t) {
    if (!t || !t.offsetWidth) return;
    var cs = window.getComputedStyle(t), tall = t.offsetHeight, one = tall - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) < 2 * parseFloat(cs.fontSize);
    if (!one) return;
    // and up and down on the middle of the black that is seen: it begins at the frame's own line,
    // which is as black (on the Kindle 2 px high in one size and 2 low in the next, 30 Dec 2026)
    var fs = window.getComputedStyle(t.parentNode), edge = fs.borderTopColor === cs.backgroundColor ? parseFloat(fs.borderTopWidth) || 0 : 0;
    // (counted from all the room there is: a font's own share in os.css is not added a second time)
    var room = Math.floor(parseFloat(cs.paddingTop)) + Math.floor(parseFloat(cs.paddingBottom)), px = parseFloat(cs.fontSize);
    var up = Math.max(0, Math.round((room - edge) / 2 - ui.lowPx(px, 1, cs.fontWeight === 'normal' ? 400 : cs.fontWeight === 'bold' ? 700 : cs.fontWeight, tall - room)));
    t.style.paddingTop = up + 'px';
    t.style.paddingBottom = room - up + 'px';
    t.style.textIndent = 2 * ui.inkShift(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, t.textContent) + 'px';
    if (t.offsetHeight > tall) t.style.textIndent = ''; // it filled its line
  }
  ui.hasOverlay = function () { return overlayStack.length > 0; };
  ui.closeTopOverlay = function () {
    if (!overlayStack.length) return false;
    overlayStack[overlayStack.length - 1]();
    return true;
  };

  // Puts away the sheets and dialogs that a tap beside them would, from the
  // top; also those under one that stays (an alarm rang over a menu: with the
  // alarm stopped, the menu of a page long gone was there).
  ui.closeSheets = function () {
    U.each(overlayStack.slice().reverse(), function (close) { if (close.soft) close(); });
  };

  /**
   * A long text without the wait: the first screens of it at once, the rest
   * behind them, piece by piece, so the page can be read and moved meanwhile.
   * parts: its blocks as HTML; done runs when all of them are in box. Returns
   * {all() puts in what is left now (before a jump), stop() when the page closes}.
   */
  ui.pour = function (box, parts, done) {
    var at = 0, timer = null, size = 7000;
    function some(all) {
      timer = null;
      for (var n = 0, out = []; at < parts.length && (all || n < size); at++) { n += parts[at].length; out.push(parts[at]); }
      size = 24000;
      if (out.length) box.insertAdjacentHTML('beforeend', out.join(''));
      if (at < parts.length) timer = setTimeout(function () { some(); }, 50);
      else if (done) { var d = done; done = null; d(); }
    }
    some();
    return {
      all: function () { if (at < parts.length) { clearTimeout(timer); some(true); } },
      stop: function () { clearTimeout(timer); done = null; }
    };
  };

  /** Bottom sheet. build(el, close) fills it. opts.see: what must be in sight when it is long. */
  ui.sheet = function (title, build, opts) {
    var el = h('div', { cls: 'sheet' }, [h('div', { cls: 'grab' })]);
    if (title) el.appendChild(h('h2', { text: titled(title) }));
    var content = h('div');
    el.appendChild(content);
    var close = ui.overlay(el, opts);
    // the keyboard goes before the sheet is measured: over New event the
    // calendar's rows were squeezed into the room above it. (opts.field: this
    // one brings a field of its own, so the keyboard stays for it: closed and
    // opened again it would redraw the screen twice.)
    if (KOS.keyboard && !(opts && opts.field)) KOS.keyboard.check();
    build(content, close);
    // Taller than the screen: what is under the title scrolls, as pages do
    // (by finger or page by page, as Settings say). It was cut, and the last
    // half of Home's widget list, or of a long article's contents, was out of
    // reach. Looked at again after a tap in it: a sheet can grow.
    var pager = null;
    function fit() {
      if (pager || !el.offsetHeight || el.scrollHeight <= el.clientHeight + 6) return pager && pager.update(); // (ui.hidesLine)
      var room = el.clientHeight - (content.getBoundingClientRect().top - el.getBoundingClientRect().top);
      content.className = 'sheet-body';
      content.style.height = Math.floor(room) + 'px';
      pager = ui.pager(content);
      // opts.see: the row to have in sight from the start
      var e = opts && opts.see && content.querySelector(opts.see);
      if (!e) return;
      var y = e.getBoundingClientRect().top - content.getBoundingClientRect().top;
      if (pager.see) return pager.see(y);
      content.scrollTop = Math.max(0, y - room / 3);
      pager.update();
    }
    fit();
    if (opts && opts.shown) opts.shown(); // (it has its last width now: what has to be measured is, before it is drawn for the first time)
    content.addEventListener('click', function () { setTimeout(fit, 0); setTimeout(fit, 600); }, false);
    return close;
  };

  /** Action menu: items = [{icon, label, sub (a smaller line under it), kind (its data-kind: for one whose words change), onclick}] */
  // Items without an icon in a menu where others have one (a check on the
  // current choice) get an empty icon-sized gap, so every label lines up.
  ui.menu = function (title, items, opts) {
    var anyIcon = false;
    U.each(items, function (it) { if (it && it.icon) anyIcon = true; });
    return ui.sheet(title, function (el, close) {
      U.each(items, function (it) {
        if (!it) return;
        el.appendChild(it.sub ? h('div', {
          cls: 'menu-item two', 'data-kind': it.kind, html: (anyIcon ? '<span class="mi-ic">' + (it.icon ? KOS.icon(it.icon) : '') + '</span>' : '') + '<span><b>' + ui.times(it.label) + '</b><small>' + ui.times(ui.lastTwo(it.sub)) + '</small></span>',
          onclick: function () { close(); if (it.onclick) it.onclick(); }
        }) : h('button', {
          cls: 'menu-item' + (anyIcon ? ' hang' : ''), 'data-kind': it.kind, html: (it.icon ? KOS.icon(it.icon) : anyIcon ? '<span class="ic"></span>' : '') + ui.times(it.label),
          onclick: function () { close(); if (it.onclick) it.onclick(); }
        }));
      });
    }, opts);
  };

  // A title is one or two lines: a long name in it (“…”) is shortened, not the
  // question around it.
  function titled(t) {
    t = String(t === undefined || t === null ? '' : t);
    var most = 80, m = /^([^\u201c]*\u201c)([\s\S]*)(\u201d[^\u201d]*)$/.exec(t), room = m ? most - m[1].length - m[3].length : 0;
    function cut(x, n) { x = x.slice(0, n); var y = x.replace(/\s+\S*$/, ''); return (y.length > n - 16 ? y : x) + '\u2026'; } // between two words, if there is a place
    // (the last two words together: "Leave the Kids / profile", 25 Dec 2026)
    if (t.length > most) t = room > 12 ? m[1] + cut(m[2], room) + m[3] : cut(t, most);
    return ui.lastTwo(t);
  }

  // A dialog never grows out of the screen. One that doesn't fit from its usual
  // place goes to the middle; one taller than the screen keeps its title and
  // its buttons where they are, and what is between them scrolls, as pages do.
  // (Gemini's answer to a key without pictures is twenty lines: OK was below
  // the edge of the screen, and the message couldn't be put away. 2026-12-23.)
  // How much of el its first `room` pixels show without cutting a line of
  // words in half (a picture taller than that is cut all the same).
  function wholeTo(el, room) {
    var top = el.getBoundingClientRect().top, at = room, rg = document.createRange(), rs, i, again = true;
    rg.selectNodeContents(el);
    rs = rg.getClientRects();
    while (again) {
      again = false;
      for (i = 0; i < rs.length; i++) {
        var t = rs[i].top - top, b = rs[i].bottom - top;
        if (rs[i].width && t < at - 1 && b > at + 1 && t > room * 0.6 && b - t < room * 0.4) { at = t; again = true; }
      }
    }
    return at;
  }
  ui.fitDialog = function (box) {
    var H = box.parentNode ? box.parentNode.clientHeight : 0, last = box.lastChild, title = box.querySelector('h2');
    var edge = Math.round(0.9 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16));
    if (!H || box.offsetTop >= edge && box.offsetTop + box.offsetHeight <= H - edge) return;
    var under = H - box.offsetTop - box.offsetHeight, over = box.offsetHeight - (H - 2 * edge);
    if (over > 0 && title && title.parentNode === box && title.nextSibling !== last) {
      var mid = h('div', { cls: 'dialog-body' });
      while (title.nextSibling !== last) mid.appendChild(title.nextSibling);
      box.insertBefore(mid, last);
      var room = Math.max(80, mid.offsetHeight - (box.offsetHeight - (H - 2 * edge)));
      mid.style.height = Math.floor(wholeTo(mid, room)) + 'px';
      ui.pager(mid, { lines: true });
    }
    box.style.bottom = 'auto';
    // (one-handed it stays as low as it was)
    box.style.top = Math.max(edge, U.hasClass(document.body, 'one-hand') ? H - box.offsetHeight - Math.max(edge, under) : Math.floor((H - box.offsetHeight) / 2)) + 'px';
  };

  ui.alert = function (title, msg, cb) {
    msg = ui.whole(msg);
    ui.untoast(); // ("Opening Meditations…" stood under "This book didn’t open")
    var box = h('div', { cls: 'dialog' }, [h('h2', { text: titled(title) }), h('p', { text: msg })]);
    var close = ui.overlay(box, { after: 700, onclose: cb });
    box.appendChild(h('button', { cls: 'btn primary block', text: 'OK', onclick: function () { close(); } }));
    ui.fitDialog(box);
  };

  ui.confirm = function (title, msg, okLabel, cb, danger, no) {
    var box = h('div', { cls: 'dialog' }, [h('h2', { text: titled(title) }), h('p', { text: ui.said(msg) })]);
    var close = ui.overlay(box);
    box.appendChild(h('div', { cls: 'btn-row' }, [
      h('button', { cls: 'btn', text: no || 'Cancel', onclick: function () { close(); } }),
      h('button', { cls: 'btn primary' + (danger ? ' danger' : ''), text: okLabel || 'OK', onclick: function () { close(); cb(); } })
    ]));
    ui.fitButtons(box.lastChild);
    ui.fitDialog(box);
  };
  // Two buttons side by side, one with more words than fit in its half (“Move to
  // trash” at the largest text): it gets the room the other one has to spare.
  ui.fitButtons = function (row) {
    var b = row.lastChild, r = document.createRange(), edge = 0.45 * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16);
    r.selectNodeContents(b);
    // (words that just fit stood 7 px from the frame: "Add to note" in Mono)
    if (row.childNodes.length !== 2 || !(b.scrollWidth > b.clientWidth || r.getBoundingClientRect().width > b.clientWidth - 2 * edge)) return;
    U.addClass(row, 'uneven');
    // Wider still than the larger share ("Stop following" at the largest text was 478 px in a place
    // of 476 on the Kindle, whose letters are not the simulator's: 27 Dec 2026): it gets what its
    // words need, as long as the other button keeps what its own word needs. Where both can't be
    // had side by side, they stand one under the other, each as wide as the dialog.
    if (b.scrollWidth <= b.clientWidth) return;
    // (what a button needs: its words, the room beside them, its frame. By the words themselves:
    // on the Kindle the two stood one under the other at the biggest Mono although both had room,
    // 28 Dec 2026)
    function need(el) {
      var q = document.createRange(), cs = window.getComputedStyle(el);
      q.selectNodeContents(el);
      return Math.ceil(q.getBoundingClientRect().width + Math.max(2 * edge, (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0))) + (el.offsetWidth - el.clientWidth) + 1;
    }
    var a = row.firstChild, W = row.clientWidth, gap = Math.ceil(0.04 * W), want = need(b);
    if (need(a) + gap + want <= W) {
      b.style.width = want + 'px';
      a.style.width = (W - gap - want) + 'px';
      a.style.marginRight = gap + 'px';
      if (a.scrollWidth <= a.clientWidth && b.scrollWidth <= b.clientWidth) return;
      b.style.width = a.style.width = a.style.marginRight = '';
    }
    U.removeClass(row, 'uneven');
    U.addClass(row, 'stacked');
  };

  /** Text input dialog. opts: {value, placeholder, multiline, ok, max (letters)} */
  // Something on the page is still missing: the message, and its field, ready to
  // type in (it may be far up the page, or under the finger's own button).
  ui.need = function (field, msg) {
    try { field.focus(); } catch (e) {}
    ui.toast(msg);
  };

  // opts: {value, placeholder, message, ok, max, type, multiline, check}.
  // check(v) says what is wrong with an answer, or nothing: the dialog then
  // stays, what was typed with it, and says it in bold where its message was.
  ui.prompt = function (title, opts, cb) {
    opts = opts || {};
    var input = opts.multiline
      ? h('textarea', { cls: 'input', rows: 5, placeholder: opts.placeholder || '' })
      : h('input', { cls: 'input', type: opts.type || 'text', placeholder: opts.placeholder || '' });
    if (opts.max) input.setAttribute('maxlength', opts.max);
    input.value = opts.value || '';
    var box = h('div', { cls: 'dialog prompt' }, [h('h2', { text: titled(title) })]);
    var msg = h('p', { text: opts.message || '' });
    if (opts.message) box.appendChild(msg);
    // (several lines: the frame is the box's, so no line shows cut in its margin)
    var frame = opts.multiline ? h('div', { cls: 'p-box' }, input) : input;
    box.appendChild(frame);
    box.appendChild(h('div', { cls: 'sp' }));
    var close = ui.overlay(box);
    function ok() {
      var v = input.value, bad = opts.check && opts.check(v);
      if (!bad) { close(); cb(v); return; }
      ui.put(msg, ui.said(bad));
      msg.className = 'wrong';
      if (!msg.parentNode) box.insertBefore(msg, frame);
      try { input.focus(); } catch (e) {}
      if (KOS.keyboard && KOS.keyboard.shown()) KOS.keyboard.fit(); else ui.fitDialog(box);
    }
    box.appendChild(h('div', { cls: 'btn-row' }, [
      h('button', { cls: 'btn', text: 'Cancel', onclick: function () { close(); } }),
      h('button', { cls: 'btn primary', text: opts.ok || 'Save', onclick: ok })
    ]));
    if (!opts.multiline) input.addEventListener('keydown', function (e) { if (e.keyCode === 13) ok(); }, false);
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
  };

  /** PIN entry (4 to 8 digits) on its own keypad, never the on-screen keyboard.
   *  opts: {title, message, ok}. onEnter(pin, res): call res.done() to close,
   *  res.fail(message, waitSeconds) to clear the dots and show why (with a
   *  wait, the keys rest until it's over). */
  ui.pinPad = function (opts, onEnter) {
    var pin = '', busy = false, closed = false, restTimer = null;
    var dots = h('div', { cls: 'pin-dots' });
    // the hint line also carries what went wrong, in bold, so nothing moves
    // and the gaps stay even
    var hint = opts.message || '';
    var msg = h('p', { cls: 'pin-msg', text: hint });
    var okBtn = h('button', { cls: 'btn primary', text: opts.ok || 'OK' });
    var keys = h('table', { cls: 'keys pin-keys' });
    var tb = h('tbody');
    keys.appendChild(tb);
    var box = h('div', { cls: 'dialog pin-pad' }, [h('h2', { text: titled(opts.title || 'Enter the PIN') })]);
    box.appendChild(msg);
    box.appendChild(dots);
    box.appendChild(h('div', { cls: 'pin-wrap' }, [keys]));
    var cancel = h('button', { cls: 'btn', text: 'Cancel' });
    box.appendChild(h('div', { cls: 'btn-row' }, [cancel, okBtn]));
    U.each([['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['clear', '0', 'back']], function (row) {
      var tr = h('tr');
      U.each(row, function (k) {
        var td = h('td', { cls: k === 'clear' ? 'fn word' : k === 'back' ? 'fn' : '' });
        td.appendChild(h('span', { text: k === 'clear' ? 'Clear' : k === 'back' ? '\u232b' : k })); // ⌫ as on the Calculator
        if (k === 'back') td.setAttribute('aria-label', 'Delete');
        ui.tap(td, function () { press(k); });
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    function paint() {
      var n = Math.max(4, pin.length), html = '';
      for (var i = 0; i < n; i++) html += '<i class="' + (i < pin.length ? 'on' : '') + '"></i>';
      dots.innerHTML = html;
      okBtn.disabled = busy || pin.length < 4;
      U.toggleClass(keys, 'resting', busy);
    }
    function press(k) {
      if (busy) return;
      if (k === 'back') pin = pin.slice(0, -1);
      else if (k === 'clear') pin = '';
      else if (pin.length < 8) pin += k;
      if (pin.length) say(hint, false);
      paint();
    }
    function say(text, strong) {
      // a shorter line keeps the room the longer one had ("Wrong PIN" after
      // a two-line hint): the dots and the keys never move up
      var was = msg.offsetHeight;
      ui.put(msg, ui.lastTwo(text)); // (as at first: "open / it." came after the first digit)
      U.toggleClass(msg, 'strong', !!strong);
      if (was && msg.offsetHeight < was) msg.style.minHeight = was + 'px';
    }
    function submit() {
      if (busy || pin.length < 4) return;
      busy = true;
      paint();
      onEnter(pin, {
        done: function () { close(); },
        fail: function (why, wait) {
          if (closed) return;
          pin = '';
          say(why || hint, true);
          busy = wait > 0;
          paint();
          if (wait > 0) {
            restTimer = setTimeout(function () {
              busy = false;
              say('You can try again.', true);
              paint();
            }, wait * 1000);
          }
        }
      });
    }
    function onKey(e) {
      var c = e.keyCode;
      if (c >= 48 && c <= 57) press(String(c - 48));
      else if (c >= 96 && c <= 105) press(String(c - 96));
      else if (c === 8) { press('back'); e.preventDefault(); }
      else if (c === 13) submit();
    }
    ui.tap(okBtn, submit);
    var close = ui.overlay(box, { onclose: function () {
      closed = true;
      if (restTimer) clearTimeout(restTimer);
      document.removeEventListener('keydown', onKey, false);
    } });
    ui.tap(cancel, function () { close(); });
    document.addEventListener('keydown', onKey, false);
    paint();
    // The keypad fits above the bottom bar at any text size. When the usual
    // spot (8% from the top, or low in one-hand mode) leaves too little room,
    // the keys move closer together and get shorter (never below the 100%-text
    // key height), and the dialog sits centred between the top and the bar.
    (function fitPad() {
      var silk = document.getElementById('silk');
      var H = box.parentNode.clientHeight;
      var floorY = H - (silk && silk.offsetHeight ? silk.offsetHeight : 0);
      var margin = Math.round(H * 0.08);
      var low = U.hasClass(document.body, 'one-hand');
      var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      var edge = Math.round(0.6 * rem); // the least room kept above and below
      function bottom() { return box.offsetTop + box.offsetHeight; }
      // the usual spot works: one-hand mode only needs to clear the bar
      if (box.offsetTop >= margin && bottom() <= floorY - (low ? 0 : margin)) return;
      if (box.offsetHeight > floorY - 2 * edge) {
        U.addClass(box, 'tight');
        var keyMin = Math.round(2.6 * rem / (KOS.settings.get('textScale', 1) || 1));
        var tds = keys.getElementsByTagName('td'), over = box.offsetHeight - (floorY - 2 * edge);
        if (over > 0) {
          var cut = Math.ceil(over / 4);
          for (var i = 0; i < tds.length; i++) tds[i].style.height = Math.max(keyMin, tds[i].offsetHeight - cut) + 'px';
        }
      }
      // centred between the top and the bar; one-hand mode keeps it as low as
      // its usual gap above the bar allows
      var free = Math.max(0, floorY - box.offsetHeight);
      box.style.bottom = 'auto';
      box.style.top = (low ? Math.max(Math.round(free / 2), free - Math.round(2 * rem)) : Math.round(free / 2)) + 'px';
    })();
    ui.inkCentreKeys(keys.getElementsByTagName('span'));
    return close;
  };

  // ------------------------------------------------------------ controls

  ui.switchEl = function (on, onchange) {
    var s = h('span', { cls: 'switch' + (on ? ' on' : ''), role: 'switch' });
    s.setOn = function (v) { on = v; U.toggleClass(s, 'on', v); };
    ui.tap(s, function (e) { e.stopPropagation(); s.setOn(!on); onchange(on); });
    return s;
  };

  /** Segmented control. options: [{value, label}] */
  // column: the choices stand under one another (beside a preview)
  // most: no more than so many side by side; the rest on further lines, all as wide
  ui.seg = function (options, value, onchange, column, most) {
    var el = h('div', { cls: column ? 'seg col' : 'seg' });
    var buttons = [];
    var w = column ? '100%' : (100 / Math.max(1, options.length)).toFixed(3) + '%';
    U.each(options, function (o) {
      var b = h('button', { cls: o.value === value ? 'on' : '', html: o.icon ? KOS.icon(o.icon) : U.esc(o.label), 'aria-label': o.icon ? o.label : null });
      b.style.width = w;
      ui.tap(b, function () {
        U.each(buttons, function (x) { x.className = ''; });
        b.className = 'on';
        onchange(o.value);
      });
      buttons.push(b);
      el.appendChild(b);
    });
    // Equal widths look calm, but a long label ("Countdown") would be cut.
    // Once laid out, if any label overflows, size buttons by their labels.
    function fit() {
      var cut = false, total = 0, need = [], set = [];
      U.each(buttons, function (b) { set.push(b.style.width); b.style.width = 'auto'; });
      U.each(buttons, function (b, i) {
        // label + padding, unclipped (a PC's half pixel was enough for "Habi…" in Mono)
        var natural = Math.ceil(b.getBoundingClientRect().width - 0.01);
        b.style.width = set[i];
        if (natural > b.getBoundingClientRect().width + 0.01) cut = true;
        need.push(natural); total += natural;
      });
      // most: no more than so many to a line, whatever would fit (eight
      // choices side by side are a crowd: the lock screen's cards)
      var lines = most > 0 && buttons.length > most;
      if ((!cut && !lines) || !total) return;
      var avail = el.clientWidth;
      // Too much for one line (the lock screen's styles at 140% ran off the
      // side): as few lines as hold every label whole, shared out evenly.
      var per = lines ? most : buttons.length;
      function line(from) { var sum = 0; for (var i = from; i < Math.min(from + per, need.length); i++) sum += need[i]; return sum; }
      function fits() { for (var i = 0; i < need.length; i += per) if (line(i) > avail) return false; return true; }
      while (per > 1 && !fits()) per = Math.ceil(buttons.length / (Math.ceil(buttons.length / per) + 1));
      // on several lines the buttons stand under one another when they can;
      // else every button gets its natural width and what is left is shared
      var even = per < buttons.length && !need.filter(function (n) { return n > avail / per; }).length;
      U.each(buttons, function (b, i) {
        var from = i - i % per, n = Math.min(per, need.length - from), spare = Math.max(0, avail - line(from)) / n;
        b.style.width = (even ? 100 / n : 100 * (need[i] + spare) / avail).toFixed(3) + '%';
        if (i && i === from) el.insertBefore(h('br'), b);
        if (i === from) b.style.borderLeftWidth = '0';
        if (from) b.style.borderTop = '2px solid';
      });
      if (per < buttons.length) U.addClass(el, 'lines');
    }
    // Each word by its ink: a letter's own side room isn't even ("Number" and
    // "Clock" sat 2 px off at 140%). The room moves from one side to the other,
    // so a label that just fits still does.
    function centre() {
      var todo = [];
      U.each(buttons, function (b, i) {
        if (options[i].icon || !b.offsetWidth) return;
        b.style.paddingLeft = b.style.paddingRight = '';
        var cs = window.getComputedStyle(b);
        todo.push({ b: b, pad: parseFloat(cs.paddingLeft) || 0, move: ui.inkShift(cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily, options[i].label) });
      });
      U.each(todo, function (t) {
        if (!t.move || Math.abs(t.move) > t.pad) return;
        t.b.style.paddingLeft = t.pad + t.move + 'px';
        t.b.style.paddingRight = t.pad - t.move + 'px';
      });
      saveInk();
    }
    setTimeout(function () { if (!column) fit(); centre(); }, 0);
    el.kosCentre = function () { if (!column && !U.hasClass(el, 'lines')) fit(); centre(); };
    return el;
  };

  /** A line to add something with, and its + (Enter does the same). add(text)
   *  gets what was typed; a blank line adds nothing. */
  ui.adder = function (placeholder, add) {
    var input = ui.input('', placeholder);
    function go() {
      var v = input.value.replace(/^\s+|\s+$/g, '');
      if (!v) return;
      input.value = '';
      add(v);
    }
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13) go(); }, false);
    return h('div', { cls: 'adder' }, [h('div', null, input), h('div', { cls: 'a-plus' }, h('button', { cls: 'btn-ic on', html: KOS.icon('plus'), 'aria-label': 'Add', onclick: function () {
      if (/\S/.test(input.value)) go();
      else input.focus(); // nothing written yet: the keyboard, not a tap that does nothing
    } }))]);
  };

  /** An empty field's hint that doesn't fit its field (a long name in it) gives way to a shorter one. The field is on the page already. */
  ui.hintFits = function (input, short) {
    var cs = window.getComputedStyle(input), pen = document.createElement('canvas').getContext('2d');
    if (!input.clientWidth) return;
    pen.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    if (pen.measureText(input.getAttribute('placeholder') || '').width > input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2) input.setAttribute('placeholder', short);
  };

  /**
   * Looking for a city, the same wherever one is asked for: the field, Search
   * beside it, and what was found under them. onChoose({name, label, lat, lon,
   * timezone}). opts: focus (the keyboard at once), changed (the list has
   * changed: the page's refreshPager), max (this many at most).
   */
  ui.citySearch = function (onChoose, opts) {
    opts = opts || {};
    var q = ui.input('', 'City name'), found = h('div', { cls: 'city-found' }), asked = 0;
    function put(el) { ui.clear(found).appendChild(el); if (opts.changed) opts.changed(); }
    function run() {
      var term = q.value.replace(/^\s+|\s+$/g, ''), mine = ++asked;
      if (term.length < 2) return ui.need(q, 'Type at least 2 letters');
      ui.untoast(); // (that message)
      put(h('div', { cls: 'muted center', text: 'Searching…' }));
      KOS.get('/api/geocode?q=' + encodeURIComponent(term), function (err, list) {
        if (mine !== asked) return; // another search has begun
        if (err) return put(ui.empty(err.refused ? 'search' : 'wifiOff', 'Couldn’t search', ui.whole(err.message), { icon: 'refresh', label: 'Try again', onclick: run }));
        if (!list || !list.length) return put(ui.empty('search', 'No places found', 'Try another spelling or a nearby larger town.'));
        var ul = h('div', { cls: 'list bare' }); // (the field above it has its own line)
        U.each(opts.max ? list.slice(0, opts.max) : list, function (r) {
          ul.appendChild(ui.row({ icon: 'pin', title: r.name, sub: r.label === r.name ? '' : r.label, onclick: function () { onChoose(r); } }));
        });
        put(ul);
      });
    }
    q.addEventListener('keydown', function (e) { if (e.keyCode === 13) run(); }, false);
    if (opts.focus) setTimeout(function () { try { q.focus(); } catch (e) {} }, 100);
    return h('div', null, [
      h('div', { cls: 'city-q' }, [
        h('div', null, ui.searchField(q)),
        h('div', { cls: 'cq-b' }, h('button', { cls: 'btn primary', text: 'Search', onclick: run }))
      ]),
      found
    ]);
  };

  /** Stepper: [-] value [+]. opts: {min, max, step, format} */
  ui.stepper = function (value, opts, onchange) {
    var fmt = opts.format || function (v) { return v; };
    var word = h('span', { cls: 'st-w', text: fmt(value) }), val = h('span', { cls: 'st-val' }, word);
    ui.midCell(word, val);
    function set(v) {
      v = Math.max(opts.min, Math.min(opts.max, Math.round(v * 1000) / 1000));
      if (v === value) return;
      value = v;
      ui.put(word, fmt(v));
      onchange(v);
    }
    // buttons can't be table cells, so each sits in a real cell (.st-b)
    return h('div', { cls: 'stepper' }, [
      h('span', { cls: 'st-b' }, [h('button', { cls: 'btn-ic', 'aria-label': 'Less', html: KOS.icon('minus'), onclick: function () { set(value - (opts.step || 1)); } })]),
      val,
      h('span', { cls: 'st-b' }, [h('button', { cls: 'btn-ic', 'aria-label': 'More', html: KOS.icon('plus'), onclick: function () { set(value + (opts.step || 1)); } })])
    ]);
  };

  /**
   * A level to slide (the front light): the whole bar is for the finger. It
   * goes where it is tapped and follows a sideways drag; a drag up or down is
   * still the page's. opts: {min, max, step, icon, label, format(v)}.
   * The bar is filled from the left; the icon on it is drawn twice, dark on
   * the empty bar and light on the filled part, so any level cuts it cleanly.
   * el.put(v) moves it without telling anybody.
   */
  ui.slider = function (value, opts, onchange) {
    var min = opts.min || 0, max = opts.max, st = opts.step || 1, ic = KOS.icon(opts.icon || 'light');
    var fill = h('div', { cls: 'sl-f', html: ic + '<i></i>' });
    var el = h('div', { cls: 'slider', role: 'slider', 'aria-label': opts.label || '', 'aria-valuemin': min, 'aria-valuemax': max, 'data-nogesture': '1', html: ic });
    el.appendChild(fill);
    function draw() {
      fill.style.width = Math.round(value / max * 1000) / 10 + '%';
      // no room for the grip beside the icon
      U.toggleClass(el, 'low', value / max < (KOS.settings.get('textScale', 1) > 1.15 ? 0.21 : 0.16));
      el.setAttribute('aria-valuenow', value);
      el.setAttribute('aria-valuetext', opts.format ? opts.format(value) : value);
    }
    el.put = function (v) {
      v = Math.max(min, Math.min(max, Math.round(v / st) * st));
      if (!(v >= min) || v === value) return false;
      value = v;
      draw();
      return true;
    };
    // the bar's last bit at each end is all the way down, or up
    // (opts.late: the change is told once, when the finger lifts; until then opts.say hears it)
    var waits = false;
    function at(x) {
      var r = el.getBoundingClientRect(), e = r.height / 5;
      if (!el.put((x - r.left - e) / (r.width - 2 * e) * max)) return;
      if (!opts.late) return onchange(value);
      waits = true;
      if (opts.say) opts.say(value);
    }
    function told() { if (waits) { waits = false; onchange(value); } }
    var from = null, sliding = false, last = 0;
    function start(x, y) { from = { x: x, y: y, x1: x }; sliding = false; }
    function move(x, y, e) {
      if (!from) return;
      var dx = Math.abs(x - from.x), dy = Math.abs(y - from.y);
      if (!sliding) {
        if (dy > 10 && dy >= dx) { from = null; return; } // it scrolls the page
        if (dx < 6 || dx < dy) return;
        sliding = true;
      }
      e.preventDefault(); e.stopPropagation();
      from.x1 = x;
      at(x);
    }
    function end() {
      if (from && !sliding) at(from.x1);
      if (sliding) KOS.screen.changed(0.3); // a drag leaves ghosts, as scrolling does
      from = null; sliding = false;
      told();
    }
    el.addEventListener('touchstart', function (e) { last = Date.now(); if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY); else from = null; }, false);
    el.addEventListener('touchmove', function (e) { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY, e); }, false);
    el.addEventListener('touchend', function () { last = Date.now(); end(); }, false);
    el.addEventListener('touchcancel', function () { from = null; sliding = false; told(); }, false);
    el.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || Date.now() - last < 800) return; // (the mouse events made up after a touch)
      start(e.clientX, e.clientY);
      function mm(ev) { move(ev.clientX, ev.clientY, ev); }
      function mu() { document.removeEventListener('mousemove', mm, true); document.removeEventListener('mouseup', mu, true); end(); }
      document.addEventListener('mousemove', mm, true);
      document.addEventListener('mouseup', mu, true);
    }, false);
    draw();
    return el;
  };

  /**
   * A slider under its name, with the level at the right of the name: in
   * percent, 0 says Off. opts as ui.slider's, and head: the class of the name's
   * line (a section's title, unless it says otherwise). el.put(v) as there.
   */
  ui.level = function (title, value, opts, onchange) {
    var o = {}, said = h('b'), sl;
    for (var k in opts) o[k] = opts[k];
    o.label = title;
    o.format = opts.format || function (v) { return v ? Math.round(v / o.max * 100) + '%' : 'Off'; };
    function say(v) { said.textContent = o.format(v); }
    o.say = say;
    say(value);
    sl = ui.slider(value, o, function (v) { say(v); onchange(v); });
    var el = h('div', { cls: 'level' }, [h('div', { cls: (opts.head || 'caps section-title') + ' sl-h' }, [said, title]), sl]);
    el.put = function (v) { if (sl.put(v)) say(v); };
    return el;
  };

  // How wide a short text is, in its own font size (measured once per text).
  var emsCache = {}, emsCtx = null;
  function textEms(s) {
    var fam = document.body ? window.getComputedStyle(document.body).fontFamily : 'sans-serif', key = fam + '|' + s;
    if (emsCache[key] === undefined) {
      if (!emsCtx) emsCtx = document.createElement('canvas').getContext('2d');
      emsCtx.font = '100px ' + fam;
      emsCache[key] = emsCtx.measureText(s).width / 100;
    }
    return emsCache[key];
  }

  /**
   * The greeting beside the date (Home, Today): whole ("Good evening, Ana"),
   * without the name when there is no room for it, or not at all. Cut to
   * "Good eve…" (large text) it said nothing. brief: what to say instead when
   * even that is too long (Home's only sign of the Kids profile: "Kids").
   */
  ui.greet = function (el, text, brief) {
    var line = el.parentNode, short = brief || text.split(',')[0];
    function put(t) { ui.put(el, t); return !line || !line.clientWidth || line.scrollWidth <= line.clientWidth + 1; }
    if (!put(text) && !(short !== text && put(short))) put('');
  };

  /**
   * Whether an element with a height of its own hides a line of its text. Not
   * every pixel too many is one: the Kindle's serif letters reach 4 px past a
   * line of 1.2, and Home's Weather gave the sky's place away for that (seen
   * on the Kindle, 25 Dec 2026).
   */
  ui.hidesLine = function (el) {
    var cs = window.getComputedStyle(el), line = parseFloat(cs.lineHeight) || 1.2 * parseFloat(cs.fontSize) || 16;
    return el.scrollHeight - el.clientHeight > Math.max(2, 0.4 * line);
  };

  // a few facts side by side ("Book (PDF) \u00b7 8 MB \u00b7 Today 05:14") go on to a
  // second line at a large size: what was cut there was the time
  // The facts of a line, each whole on it. And no last word alone on a line of
  // its own: a last fact longer than a line keeps its last two words together
  // ("off until you turn it / up"), a short last one stays with the fact before
  // it ("Clock · Work · / Weekdays"; Good night's rows, Mono at 140 %, 27 Dec 2026).
  function factsWhole(t, most) {
    var f = t.split('\u00B7'), n = f.length, prev = 0;
    return f.map(function (x, i) {
      var m = /^(\s*)(.*?)(\s*)$/.exec(x), last = i === n - 1 && i > 0, before = prev;
      prev = m[2].length;
      if (m[2].length > most) return last ? m[1] + ui.lastTwo(m[2]) + m[3] : x;
      // (only a fact that stood apart: the dot of "J\u00b7s" is a sign of the unit, with no space to keep)
      if (last && m[1] && m[2].length <= 8 && !/\s/.test(m[2]) && before + 3 + m[2].length <= most) return '\u00A0' + m[2] + m[3];
      return m[1] + ui.glue(m[2]) + m[3];
    }).join('\u00B7');
  }
  function factsIn(t) {
    var f = typeof t === 'string' && t.length < 80 ? t.split('\u00B7') : [];
    return f.length > 1 && !f.filter(function (x) { return x.length > 32; }).length;
  }
  /**
   * ui.line(el, text): a line of the system's own words, written the same way
   * the first time and every time after: the colon of a time lifted, a fact
   * whole on its line, no last word alone. What changes while its page is open
   * goes through here and never into textContent ("Saved at 20:05" and the
   * minutes of a notification had their colon low again; 24 Dec 2026).
   */
  ui.line = function (el, t) {
    t = t === undefined || t === null ? '' : t;
    if (el.kosLine === t && el.kosWas === el.textContent) return; // nothing new: no redraw
    var facts = factsIn(t), most = factMost();
    // (each whole on its line: “6-day streak” and “Today 06:20” were broken in two)
    var s = facts ? factsWhole(t, most) : typeof t === 'string' ? ui.lastTwo(t) : String(t);
    ui.put(el, ui.dots(s));
    // (a hyphen lets a line end too: “6-” over “day streak”. Fact by fact from what ui.dots made
    // of the line: built from the plain words, the space before a dot could end a line, and
    // Settings' card began one with “· KindleOS 0.3.0-dev”; 28 Dec 2026)
    if (facts && /\w-\w/.test(s)) {
      el.innerHTML = '';
      U.each(ui.dots(s).split('\u00B7'), function (f, i) {
        var m = /^([\s\u00A0]*)(.*?)(\s*)$/.exec(f);
        el.appendChild(document.createTextNode((i ? '\u00B7' : '') + m[1]));
        el.appendChild(h('span', { cls: m[2].length > most ? '' : 'nb', text: m[2] }));
        el.appendChild(document.createTextNode(m[3]));
      });
    }
    el.kosLine = t;
    el.kosWas = el.textContent;
  };

  /**
   * List row. opts: {icon, title, sub, end (string|el), chevron, onclick, cls, left (el),
   * wrap (the sub wraps), titleWrap (the title wraps: long names that must be read whole)}
   */
  ui.row = function (opts) {
    var row = h('div', { cls: 'row' + (opts.onclick ? ' tap' : '') + (opts.cls ? ' ' + opts.cls : '') });
    if (opts.left) row.appendChild(h('div', { cls: 'r-ic' }, opts.left));
    else if (opts.icon) row.appendChild(h('div', { cls: 'r-ic', html: KOS.icon(opts.icon) }));
    var main = h('div', { cls: 'r-main' }, [h('div', { cls: 'r-title' + (opts.titleWrap ? ' wrap' : ''), text: opts.title })]);
    if (opts.sub) {
      var subEl = main.appendChild(h('div', { cls: 'r-sub' + (opts.wrap ? ' wrap' : factsIn(opts.sub) ? ' facts' : '') }));
      ui.line(subEl, opts.sub);
      if (opts.wrap && /\S\/\S/.test(opts.sub)) subEl.innerHTML = ui.breaks(subEl.textContent);
    }
    row.appendChild(main);
    var none = opts.end === undefined || opts.end === null || opts.end === '';
    if (!none || opts.end === '' || opts.chevron) {
      // a bare chevron needs no 7.5rem value column: give the title the room
      var endCls = opts.endCls || (none ? 'chev' : '');
      // a switch or an icon button needs no value column either
      if (!endCls && opts.end && opts.end.className && /\bswitch\b|^btn-ic\b/.test(opts.end.className)) endCls = 'narrow';
      // and a picture alone (a habit's tick) stands where a chevron would
      if (!endCls && opts.end && opts.end.nodeType && !opts.end.textContent && !opts.end.className && opts.end.querySelectorAll('.ic').length === 1) endCls = 'chev';
      var end = h('div', { cls: 'r-end' + (endCls ? ' ' + endCls : '') });
      // a small button ("Start") takes its own width, not the column's: its row
      // said "No focus y…" beside white paper (Mono at 140%, on the Kindle)
      if (!endCls && opts.end && opts.end.nodeName === 'BUTTON' && /\bsmall\b/.test(opts.end.className) && opts.end.textContent.length < 9) {
        end.style.width = Math.min(8.4, textEms(opts.end.textContent) * 0.85 * 1.12 + 3.4).toFixed(2) + 'rem';
      }
      // a short value ("Daily") leaves the rest of its column to the title
      if (!endCls && typeof opts.end === 'string') {
        var room = textEms(opts.end) * 0.85 + (opts.chevron ? 1.5 : 0) + 1.5; // + the gap and a boxed list's padding
        // and a long one ("100% · Big targets") widens it: it used to run over the box's edge
        if (room < 7.5 || room > 8.4) end.style.width = Math.min(room, 11.5).toFixed(2) + 'rem';
      }
      // (words and the arrow after them move together, as the title does: .mid)
      var said = typeof opts.end === 'string' && opts.end || typeof opts.end === 'number' ? end.appendChild(h('span', { cls: 'mid' + figures(opts.end) })) : end;
      if (said !== end) said.appendChild(document.createTextNode(opts.end + ' '));
      else if (typeof opts.end === 'object' && opts.end) end.appendChild(opts.end);
      if (opts.chevron) said.appendChild(ui.icon('chevron'));
      row.appendChild(end);
    }
    if (opts.onclick) ui.tap(row, opts.onclick);
    return row;
  };

  /**
   * A tile: a pictogram over one word, in a frame (Quick settings' tiles, the
   * Companion's care). o = {icon, label, on, kind, onclick(tile)}. Tiles stand
   * in a .qs-grid: four to a row (three at large text), or so many whatever the
   * text size with .c3 or .c5.
   */
  ui.tile = function (o) {
    var t = h('div', { cls: 'qs-tile' + (o.on ? ' on' : ''), role: 'button', 'aria-label': o.label, 'data-kind': o.kind }, [h('div', { html: KOS.icon(o.icon) + '<span>' + U.esc(o.label) + '</span>' })]);
    ui.tap(t, function () { o.onclick(t); });
    // Its word by its ink, as a row of choices has it: a letter's own side
    // room isn't even ("Play" and "Heal" stood a pixel to the right of their
    // tiles' middle on the Kindle, 27 Dec 2026). A word too long for its tile
    // begins at the tile's edge, as before.
    // By the word as it is drawn and where the page has put it, in whole pixels of the
    // screen; half a pixel out stays (a move would only put it half a pixel out the other way).
    var word = t.firstChild.lastChild;
    t.kosCentre = function () {
      if (!word.offsetWidth) return false;
      word.style.left = '';
      if (word.scrollWidth > word.clientWidth + 1) return true;
      var k = ui.inkSpan(word), b = t.firstChild.getBoundingClientRect(), R = ui.canvasRatio();
      if (!k) return true;
      var off = ((k.left + k.right) - (b.left + b.right)) / 2 * R, move = off > 0 ? -Math.ceil(off - 0.5) : Math.ceil(-off - 0.5);
      if (move) word.style.left = move / R + 'px';
      return true;
    };
    // (a tile made before its page is on the screen has no place yet: looked at again)
    var tries = [0, 250, 1000];
    (function again() { setTimeout(function () { if (t.kosCentre() === false && tries.length) again(); }, tries.shift()); })();
    return t;
  };

  /**
   * The black call-to-action card ("Continue reading", "Review 5 highlights"):
   * opts = {eyebrow, title, sub, icon ('play'), extra: el under the title, onclick}.
   * Without onclick it's an outlined, quiet card (nothing to do).
   */
  ui.action = function (opts) {
    return h('div', { cls: 'card action' + (opts.onclick ? ' fill tap' : ''), onclick: opts.onclick }, [
      h('div', { cls: 'a-wrap' }, [
        h('div', { cls: 'a-main' }, [
          h('div', { cls: 'caps', text: opts.eyebrow || '' }),
          h('h2', { text: opts.title || '' }),
          opts.extra || null,
          h('div', { cls: 'small muted a-sub', text: opts.sub || '' })
        ]),
        h('div', { cls: 'a-ic', html: KOS.icon(opts.icon || 'play') })
      ])
    ]);
  };

  ui.NOTHING = NOTHING;
  ui.empty = function (icon, title, text, action) {
    var el = h('div', { cls: 'empty' }, [
      h('div', { cls: 'e-ic', html: KOS.icon(icon) }), h('h3', { text: titled(title) }), h('div', { text: ui.said(text) })
    ]);
    if (action) el.appendChild(h('button', { cls: 'btn primary', style: 'margin-top:1.2rem', html: (action.icon ? KOS.icon(action.icon) : '') + U.esc(action.label), onclick: action.onclick }));
    return el;
  };

  // A <label> only around one form field (a tap on the words focuses it).
  // Around buttons it broke them on the Kindle: its WebKit passes a click
  // anywhere in a label on to the label's first control, so a stepper's +
  // also pressed its − and nothing changed (the Alarm's time, 2026-12-18).
  ui.field = function (label, input) {
    var tag = input && /^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName) ? 'label' : 'div';
    if (input && input.tagName === 'TEXTAREA') ui.grows(input);
    return h(tag, { cls: 'field' }, [h('span', { text: label }), input]);
  };

  /**
   * A writing box in a page is as high as what is written in it, and never lower
   * than its own height: the page shows, scrolls and turns over all of it. (It
   * kept its few lines and hid the rest, and no finger could reach that: a long
   * journal entry ended at its thirteenth line. 2026-12-24.) ui.field makes its
   * boxes so; ta.fit() after a script has written in one.
   */
  ui.grows = function (ta) {
    var was = -1, wide = 0, room = 0, font = '';
    // How far apart its lines are drawn, where the first one begins, and what
    // the browser leaves out under the last when it says how high the text is.
    function lines() {
      var cs = window.getComputedStyle(ta, null), pads = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), t = document.createElement('textarea'), a, b;
      t.className = ta.className;
      t.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;width:10rem;height:0';
      ta.parentNode.appendChild(t);
      t.value = 'x'; a = t.scrollHeight;
      t.value = new Array(41).join('x\n') + 'x'; b = t.scrollHeight;
      ta.parentNode.removeChild(t);
      var pitch = (b - a) / 40, under = Math.round(pads - (b - 41 * pitch));
      return { pitch: pitch, top: parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth), under: under > 3 ? under : 0 };
    }
    ta.fit = function () {
      if (!ta.offsetWidth) return;
      var cs = window.getComputedStyle(ta, null), f = cs.fontSize + cs.fontFamily, sc = ta.parentNode, n = ta.value.length, before = ta.offsetHeight;
      while (sc && !U.hasClass(sc, 'body')) sc = sc.parentNode;
      var at = sc ? sc.scrollTop : 0, r = sc ? sc.clientHeight : 0;
      if (f !== font) { font = f; ta.kosRows = lines(); was = 1e9; }
      if (n < was || ta.offsetWidth !== wide || r !== room) ta.style.height = '';
      was = n; wide = ta.offsetWidth; room = r;
      if (ta.scrollHeight > ta.clientHeight + 1) ta.style.height = ta.offsetHeight - ta.clientHeight + ta.scrollHeight + ta.kosRows.under + 'px';
      U.toggleClass(ta, 'grown', !!ta.style.height);
      ta.scrollTop = 0;
      if (sc && sc.scrollTop !== at) sc.scrollTop = at;
      if (sc && sc.kosPager && ta.offsetHeight !== before) sc.kosPager.update();
    };
    U.each(['input', 'change', 'focus'], function (ev) { ta.addEventListener(ev, ta.fit, false); });
    setTimeout(ta.fit, 0);
    return ta;
  };
  // every such box of a page: it has another width, another font, or the keys take room
  ui.fitBoxes = function (el) {
    U.each(el.querySelectorAll('textarea'), function (ta) { if (ta.fit) ta.fit(); });
  };

  ui.input = function (value, placeholder, type) {
    var i = h('input', { cls: 'input', type: type || 'text', placeholder: placeholder || '' });
    i.value = value || '';
    return i;
  };

  // ------------------------------------------------------------ pictures

  /**
   * A page that shows pictures one at a time, with Previous, "2 of 5" and
   * Next at the bottom. o: { list, at (the first shown, from 0), src(item),
   * title(item), sub(item), actions, failed: {title, text}, fit: true (the
   * whole picture on the page, not the page's width) }. → the page, with now()
   * (the item on screen), redraw() (after the list changed) and img.
   */
  ui.pictures = function (o) {
    var i = o.at || 0;
    var img = h('img', { cls: 'pic-img', alt: '' });
    var pos = h('span', { cls: 'pic-pos' });
    var prev = h('button', { cls: 'btn', html: KOS.icon('back') + 'Previous' });
    var next = h('button', { cls: 'btn', html: 'Next' + KOS.icon('forward', 'pic-trail') });
    var bad = o.failed || { title: 'Can\u2019t show this picture', text: 'The Kindle\u2019s browser can\u2019t open this file.' };
    var p = ui.page({ title: '', actions: o.actions, footer: [h('span', { cls: 'pic-nav' }, prev), pos, h('span', { cls: 'pic-nav' }, next)] });
    img.onload = function () {
      if (o.fit && img.naturalHeight) {
        var cs = window.getComputedStyle(p.body), box = p.body.parentNode;
        p.body.style.paddingBottom = cs.paddingTop; // as much room under it as above it
        var tall = box.clientHeight - parseFloat(cs.paddingTop) * 2, wide = p.body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        img.style.width = Math.floor(Math.min(wide, tall * img.naturalWidth / img.naturalHeight)) + 'px';
        img.style.margin = '0 auto';
      }
      p.refreshPager();
    };
    img.onerror = function () {
      ui.clear(p.body).appendChild(ui.empty('image', bad.title, bad.text));
      p.refreshPager();
    };
    p.img = img;
    p.now = function () { return o.list[i]; };
    p.redraw = function () {
      if (i >= o.list.length) i = o.list.length - 1;
      var x = o.list[i];
      if (!x) return;
      p.setTitle(o.title(x), o.sub ? o.sub(x) : '');
      if (img.parentNode !== p.body) ui.clear(p.body).appendChild(img); // the one before couldn't be shown
      img.src = o.src(x);
      ui.clear(pos).appendChild(ui.mid((i + 1) + ' of ' + o.list.length, true)); // (3 px off the buttons' words in the serif font and Mono)
      // one picture alone: nowhere to go, so the room is the picture's
      U.toggleClass(p.foot, 'hidden', o.list.length < 2);
      U.toggleClass(p.scroller, 'with-foot', o.list.length > 1);
      // At either end the button is hidden, not greyed: it keeps its
      // place, so nothing moves, and no low-contrast label is left.
      prev.style.visibility = i === 0 ? 'hidden' : '';
      next.style.visibility = i === o.list.length - 1 ? 'hidden' : '';
    };
    function go(d) {
      if (!o.list[i + d]) return;
      i += d;
      p.redraw();
      KOS.screen.changed();
    }
    ui.tap(prev, function () { go(-1); });
    ui.tap(next, function () { go(1); });
    p.redraw();
    return p;
  };

  /**
   * ui.longList(page, into, count, row, o): the rows of a list that may be very long. row(i) makes
   * row i (as the thing is now: a row that was scrolled away is made again when it comes back).
   * Up to forty are drawn as they are. More stand in blocks of twelve, and only the blocks near the
   * screen have their rows: what isn't drawn keeps its place by its height, so the scroll bar and
   * the number of pages are right from the start. (Files drew 5,000 rows at once: the page grew to
   * 247 MB and the Kindle ended its browser, 29 Dec 2026.)
   * o.head(i): the name row i stands under; o.cls: the list's class; o.top: how far down the page
   * was before its list was drawn anew (it stays there).
   */
  ui.longList = function (page, into, count, row, o) {
    o = o || {};
    var sc = page.scroller, N = 12, blocks = [], drawn = 0, timer = 0, all = count <= 40, k;
    if (into.longOff) into.longOff();
    function draw(el, from, to) {
      var ul = null, was = o.head && from ? o.head(from - 1) : null;
      for (var i = from; i < to; i++) {
        var head = o.head ? o.head(i) : null;
        if (!ul || head !== was) {
          if (o.head && (head !== was || !i)) el.appendChild(h('div', { cls: 'caps section-title', text: head }));
          el.appendChild(ul = h('div', { cls: (o.cls || 'list') + (from && !ul && head === was ? ' goes-on' : '') }));
        }
        was = head;
        ul.appendChild(row(i));
      }
    }
    function off() { clearTimeout(timer); sc.removeEventListener('scroll', onScroll, false); into.longOff = null; }
    // the first block whose end lies below y (they stand under each other)
    function at(y) {
      var lo = 0, hi = blocks.length - 1;
      while (lo < hi) { var m = (lo + hi) >> 1; if (blocks[m].el.getBoundingClientRect().bottom <= y) lo = m + 1; else hi = m; }
      return lo;
    }
    function fill(b, top) {
      var before = b.el.offsetHeight;
      b.el.style.height = '';
      draw(b.el, b.from, b.to);
      b.on = true;
      drawn++;
      // above the screen and not as high as was thought: what is seen stays where it is
      var more = b.el.offsetHeight - before;
      if (more && b.el.getBoundingClientRect().bottom - more <= top) sc.scrollTop += more;
      return more;
    }
    function empty(b) {
      b.el.style.height = b.el.offsetHeight + 'px';
      ui.clear(b.el);
      b.on = false;
      drawn--;
    }
    // Draws what stands from `up` screens above the screen to `down` below it; tidy: and takes away
    // the rows that are far from it.
    function look(up, down, tidy) {
      var r = sc.getBoundingClientRect(), high = sc.clientHeight, changed = false, i;
      if (!high) return;
      for (i = at(r.top - up * high); i < blocks.length && blocks[i].el.getBoundingClientRect().top < r.top + down * high; i++) if (!blocks[i].on) changed = fill(blocks[i], r.top) !== 0 || changed;
      if (tidy) U.each(blocks, function (b) {
        if (!b.on) return;
        var q = b.el.getBoundingClientRect();
        if (q.bottom < r.top - 7 * high || q.top > r.top + 8 * high) empty(b);
      });
      if (changed) page.pager.update();
    }
    function bare(up, down) {
      var r = sc.getBoundingClientRect(), high = sc.clientHeight;
      for (var i = at(r.top - up * high); i < blocks.length && blocks[i].el.getBoundingClientRect().top < r.top + down * high; i++) if (!blocks[i].on) return true;
      return false;
    }
    function onScroll() {
      if (blocks[0].el.parentNode !== into) return off(); // (drawn anew since)
      if (!sc.clientHeight) return; // (another page lies over it)
      if (bare(0.3, 1.5)) look(1.2, 3, drawn > 24); // (a finger that never rests: 1,500 rows were there at its end)
      clearTimeout(timer);
      timer = setTimeout(function () { if (blocks[0].el.parentNode) look(3, 4, true); }, 300);
    }
    // How high the blocks are that have no rows yet, by the first rows. (To-Do draws its tasks before
    // its page is on the screen: every block was 0 px high and the list grew by two at a time as one
    // scrolled, 29 Dec 2026. page.refreshPager comes back here once there is something to measure.)
    function measure() {
      var each = (lastRow.getBoundingClientRect().bottom - firstRow.getBoundingClientRect().top) / N;
      if (!(each > 0)) return false;
      U.each(blocks, function (b) { if (!b.on) b.el.style.height = Math.round(each * (b.to - b.from)) + 'px'; });
      return true;
    }
    if (all) draw(into, 0, count);
    else {
      var first = h('div'), firstRow, lastRow;
      draw(first, 0, N); // (they stand as a short list does, in no block)
      firstRow = first.querySelector('.' + (o.cls || 'list').split(' ')[0]).firstChild;
      lastRow = first.lastChild.lastChild;
      while (first.firstChild) into.appendChild(first.firstChild);
      for (k = N; k < count; k += N) blocks.push({ from: k, to: Math.min(count, k + N), on: false, el: into.appendChild(h('div', { cls: 'long-b' })) });
      into.longOff = off;
      sc.addEventListener('scroll', onScroll, false);
      if (!measure()) {
        page.firstSize = function () {
          var gone = blocks[0].el.parentNode !== into;
          if (!gone && !measure()) return;
          page.firstSize = null;
          if (!gone) look(1, 1.7);
        };
      }
    }
    if (o.top && sc.scrollTop !== o.top) sc.scrollTop = o.top;
    if (!all) look(1, 1.7);
  };

  // ------------------------------------------------------------ markdown

  /**
   * Minimal Markdown for AI replies and note previews: headings, lists,
   * bold/italic, inline code, fenced code, quotes, links (text only).
   * Input is escaped first, so it is safe to put into innerHTML.
   */
  // A numbered list needs more room on its left from its tenth item on (n2),
  // and more again from its hundredth (n3), or the numbers stick out.
  function listRoom(last) { return last > 99 ? 'n3' : last > 9 ? 'n2' : ''; }
  ui.lists = function (root) {
    U.each(root.querySelectorAll('ol'), function (ol) {
      var n = (parseInt(ol.getAttribute('start'), 10) || 1) - 1, c = ol.firstChild;
      for (; c; c = c.nextSibling) if (c.tagName === 'LI') n++;
      if (listRoom(n)) ol.className = (ol.className + ' ' + listRoom(n)).replace(/^ /, '');
    });
  };
  ui.markdown = function (src) {
    var lines = U.esc(src || '').split('\n');
    var out = [], para = [], list = null, inCode = false, code = [], lang = '';
    // ```graph: one function a line, drawn (graph.js); its text if it can't be
    function graphOf(lines2, name) {
      return name === 'graph' && KOS.graph ? KOS.graph.block(lines2.join('\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&')) : null;
    }
    function inline(s) {
      return ui.dots(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<u>$1</u>');
    }
    function flushPara() { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } }
    function flushList() { if (list) { out.push('<' + list.type + (list.from > 1 ? ' start="' + list.from + '"' : '') + (list.type === 'ol' && listRoom((list.from || 1) + list.items.length - 1) ? ' class="' + listRoom((list.from || 1) + list.items.length - 1) + '"' : '') + '>' + list.items.join('') + '</' + list.type + '>'); list = null; } }
    // an indented point under an item belongs to it: 1. … - …
    function under(s, type) {
      var it = list.items.pop(), end = '</' + type + '></li>';
      list.items.push(it.slice(-end.length) === end ? it.slice(0, -end.length) + s + end : it.slice(0, -5) + '<' + type + '>' + s + end);
    }
    // so does an indented line without a mark: the item's words go on in it
    function goOn(s) {
      var it = list.items.pop(), end = /(<\/li><\/[uo]l>)?<\/li>$/.exec(it)[0];
      list.items.push(it.slice(0, -end.length) + ' ' + s + end);
    }
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/^```/.test(l)) {
        if (inCode) { out.push(graphOf(code, lang) || '<pre>' + code.join('\n') + '</pre>'); code = []; inCode = false; }
        else { flushPara(); flushList(); inCode = true; lang = l.slice(3).replace(/\s+/g, '').toLowerCase(); }
        continue;
      }
      if (inCode) { code.push(l); continue; }
      var m;
      if (/^\s*$/.test(l)) { flushPara(); flushList(); continue; }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flushPara(); flushList(); out.push('<h3>' + inline(m[2]) + '</h3>'); continue; }
      if ((m = /^\s*[-*+]\s+(.*)$/.exec(l))) {
        flushPara();
        var point = '<li>' + inline(m[1].replace(/^\[( |x)\]\s*/, function (a, x) { return x === 'x' ? '☑ ' : '☐ '; })) + '</li>';
        if (list && /^\s{2,}/.test(l)) { under(point, 'ul'); continue; }
        if (!list || list.type !== 'ul') { flushList(); list = { type: 'ul', items: [] }; }
        list.items.push(point);
        continue;
      }
      if ((m = /^\s*(\d{1,4})[.)]\s+(.*)$/.exec(l))) {
        flushPara();
        if (list && /^\s{2,}/.test(l)) { under('<li>' + inline(m[2]) + '</li>', 'ol'); continue; }
        if (!list || list.type !== 'ol') { flushList(); list = { type: 'ol', items: [], from: +m[1] }; } // goes on counting after a blank line
        list.items.push('<li>' + inline(m[2]) + '</li>');
        continue;
      }
      if ((m = /^&gt;\s?(.*)$/.exec(l))) { flushPara(); flushList(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); continue; }
      if (/^(-{3,}|\*{3,})$/.test(l)) { flushPara(); flushList(); out.push('<hr>'); continue; }
      if (list && /^\s{2,}/.test(l)) { goOn(inline(l.replace(/^\s+/, ''))); continue; }
      flushList();
      para.push(l);
    }
    if (inCode) out.push('<pre>' + code.join('\n') + '</pre>');
    flushPara(); flushList();
    return out.join('');
  };

  // ------------------------------------------------------------ held words

  /*
   * ui.words(el, opts): el holds text that is read. Hold a word of it: the
   * word is marked, two handles (or the finger, if it stays down) stretch the
   * mark over more words, and a tap on the mark (or the button beside the
   * words) makes it the sentence, then the paragraph, then the word again. A
   * panel offers what can be done: with one word the Dictionary (its first
   * meaning is there at once when a dictionary on the Kindle has it) and
   * Wikipedia; with more, Translate and Ask come first (ask.js); then Find
   * here, Copy, a note, a card. One piece for every page; text fields have it
   * by themselves (see below), with Cut, Paste and Mark all.
   *
   * opts: lang ('it', or a function): the text's language, if it is known
   *       from ('Lisbon, Wikipedia', or a function): where it is from, for a note
   *       search (function (text)): the page's own search; without one, the
   *         other places in el are gone through one by one
   *       page: its ui.page, whose pager follows such a jump
   *       when (function): false while nothing can be held
   *       root (function): the part of el with the text, when el has other things too
   *       keep (function (s, text)): the page's own way to keep the words, in
   *         place of a note (a book's highlight): { icon, label, run }
   *
   * Everything lies in one overlay over the page, which itself never changes:
   * nothing is redrawn but the mark and the panel.
   */

  // What was copied last: the Kindle has no clipboard of its own. It lives as
  // long as KindleOS is open.
  KOS.clip = { text: '', put: function (s) { KOS.clip.text = String(s || ''); } };

  var W = window.KOSWords; // finds and stretches the words (ui/sdk/kos-words.js)
  W.over = function () { return document.getElementById('overlay'); };

  ui.words = function (el, opts) {
    opts = opts || {};
    ui.hold(el, function (x, y) {
      if (opts.when && !opts.when()) return;
      var s = W.stretch(opts.root ? opts.root() : el);
      if (s.word(x, y)) picked(s, opts, { x: x, y: y });
    });
    return el;
  };
  function say(v) { return typeof v === 'function' ? v() : v; }
  function can(id) { return !!KOS.apps.get(id) && KOS.kids.allows(id); }

  // The mark, its handles and the panel. from: where the finger is that holds
  // the word (null in a Store app, whose own page has the finger). fld: a text
  // field's own (KOSWords.field).
  // way: what the panel does at once ("translate": it had to go while the computer was connected).
  function picked(s, o, from, fld, way) {
    var rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    var lang = say(o.lang) || '', text = '', meaning = null, asked = 0, down = true, drag = false, closed = false, moved = false, off = null, asking = null;
    var box = h('div', { cls: 'wd' }), marks = h('div'), ha = handle('a'), hb = handle('b'), pop = h('div', { cls: 'sheet wd-pop' });
    box.appendChild(marks); box.appendChild(ha); box.appendChild(hb); box.appendChild(pop);
    pop.style.visibility = 'hidden';
    var shut = ui.overlay(box, { clear: true, onclose: function () {
      closed = true;
      if (off) off();
      if (asking) asking();
      if (meaning && o.looked) o.looked(text.replace(/\s+/g, ' '), meaning); // (what was marked last, and what it means)
      if (o.onclose) o.onclose();
      KOS.screen.changed(0.3);
    } });
    ui.tap(marks, grow);
    if (KOS.ask && !fld) KOS.ask.look(function () { if (!closed && !asking) fill(); });

    function handle(end) {
      var el = h('div', { cls: 'wd-h ' + (end === 'a' ? 'wd-a' : 'wd-b2'), 'aria-label': end === 'a' ? 'Start of the marked words' : 'End of the marked words' }, [h('i')]);
      var by = null, last = 0;
      function start(e, x, y) {
        by = { x: el.at.x - x, y: el.at.y - y };
        drag = true;
        e.preventDefault(); e.stopPropagation();
      }
      function move(e, x, y) {
        if (!by) return;
        e.preventDefault(); e.stopPropagation();
        var now = Date.now();
        if (now - last < 70) return; // the panel can't follow faster
        last = now;
        // out of the way when the finger comes under it
        if (pop.style.visibility !== 'hidden') { var p = pop.getBoundingClientRect(); if (y > p.top - rem && y < p.bottom + rem) pop.style.visibility = 'hidden'; }
        if (s.move(end, x + by.x, y + by.y)) draw();
      }
      function stop() {
        if (!by) return;
        by = null;
        drag = false;
        document.removeEventListener('mousemove', mm, true);
        document.removeEventListener('mouseup', stop, true);
        fill();
      }
      function mm(e) { move(e, e.clientX, e.clientY); }
      el.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e, e.touches[0].clientX, e.touches[0].clientY); }, false);
      el.addEventListener('touchmove', function (e) { if (e.touches.length) move(e, e.touches[0].clientX, e.touches[0].clientY); }, false);
      el.addEventListener('touchend', stop, false);
      el.addEventListener('touchcancel', stop, false);
      el.addEventListener('mousedown', function (e) {
        start(e, e.clientX, e.clientY);
        document.addEventListener('mousemove', mm, true);
        document.addEventListener('mouseup', stop, true);
      }, false);
      return el;
    }

    function draw() {
      var l = s.lines(), z = l[l.length - 1];
      markLines(marks, l);
      put(ha, l[0] && { x: Math.round(l[0].left) - 1, top: l[0].top, bottom: l[0].bottom }, -1);
      put(hb, z && { x: Math.round(z.right) + 1, top: z.top, bottom: z.bottom }, 1);
    }
    function put(el, b, side) {
      el.style.display = b && !(fld && fld.empty) ? 'block' : 'none';
      if (!b) return;
      el.at = { x: b.x, y: (b.top + b.bottom) / 2 };
      el.style.left = Math.round(side < 0 ? b.x - el.offsetWidth + 0.4 * rem : b.x - 0.4 * rem) + 'px';
      el.style.top = Math.round(b.top - (side < 0 ? 1.5 * rem : 0)) + 'px';
      el.style.height = Math.round(b.bottom - b.top + 1.5 * rem) + 'px';
      el.firstChild.style.height = Math.round(b.bottom - b.top) + 'px';
    }
    // the panel at the foot of the screen, or at its top when the words are
    // there; with large text and words in the middle it fits at neither: then
    // its buttons do without their pictures
    function place() {
      var l = s.lines(), all = box.parentNode.offsetHeight, low = l.length ? l[l.length - 1].bottom + 1.6 * rem : 0, up = l.length ? l[0].top - 1.6 * rem : 0;
      U.removeClass(pop, 'wd-tight');
      if (l.length && low > all - pop.offsetHeight && up < pop.offsetHeight) U.addClass(pop, 'wd-tight');
      var H = pop.offsetHeight;
      U.toggleClass(pop, 'wd-top', !!l.length && low > all - H && (up > H || up > all - low));
    }

    // word, sentence, paragraph, word again
    function grow() {
      moved = true;
      if (s.grow && s.grow()) { draw(); fill(); }
    }
    // the marked words over the panel, and beside them the button for more
    function heading() {
      var short = text.split(/\s+/).length <= 4 && text.length <= 48, more = s.wider ? s.wider() : '';
      var el = h('div', { cls: 'wd-w' + (short ? '' : ' wd-long'), text: short ? text : KOS.util.quote(text.replace(/\s+/g, ' ')) });
      if (!more) return el;
      return h('div', { cls: 'wd-head' }, [h('div', null, el), h('div', { cls: 'wd-more' }, h('button', { cls: 'btn small', text: more.charAt(0).toUpperCase() + more.slice(1), onclick: grow }))]);
    }

    function fill() {
      if (closed || down || drag) return;
      if (asking) { asking(); asking = null; }
      text = s.text();
      var words = text ? text.split(/\s+/).length : 0, short = words > 0 && words <= 4 && text.length <= 48;
      var one = words === 1 && text.length <= (W.noSpaces.test(text) ? 8 : 48), dict = one && KOS.dict && can('dict');
      var next = h('div'); // put in the panel all at once: it never shows half full
      meaning = null;
      asked++;
      if (text) next.appendChild(heading());
      var g = (dict || short && !fld && KOS.dict && can('dict')) && next.appendChild(h('div', { cls: 'wd-g' }));
      var acts = h('div', { cls: 'wd-acts' });
      function act(on, icon, label, run, stay) {
        if (on) acts.appendChild(h('span', null, [h('button', { cls: 'wd-b', html: KOS.icon(icon) + '<b>' + U.esc(label) + '</b>', onclick: function () {
          if (!stay) shut();
          run();
        } })]));
      }
      act(dict, 'dictionary', 'Dictionary', function () { KOS.dict.open(text, lang); });
      function wiki() { act(words && text.length <= 120 && can('wiki'), 'wiki', 'Wikipedia', function () { KOS.shell.launch('wiki', { q: text.replace(/\s+/g, ' ') }, { stack: true }); }); }
      if (one || fld) wiki();
      if (words && !fld && KOS.ask && !KOS.kids.on()) {
        act(true, 'translate', 'Translate', translate, true);
        act(KOS.ask.ways().length, 'ask', 'Ask', function () { KOS.ask.open(text, say(o.from)); });
      }
      if (!one && !fld) wiki();
      if (fld) {
        act(words, 'copy', 'Copy', copy);
        act(words, 'minus', 'Cut', function () { KOS.clip.put(text); fld.put(''); });
        act(KOS.clip.text, 'enter', 'Paste', function () { fld.put(KOS.clip.text); });
        act(!fld.whole(), 'text', 'Mark all', function () { fld.all(); draw(); fill(); }, true);
      } else {
        act(words && text.length <= 80, 'search', 'Find here', function () { if (o.search) o.search(text); else searchHere(s, o); });
        act(words, 'copy', 'Copy', copy);
        var kept = words && o.keep && o.keep(s, text);
        if (kept) act(true, kept.icon, kept.label, kept.run);
        else act(words && can('notes'), 'notes', 'Add note', function () { makeNote(text, meaning, say(o.from)); });
        act(words && KOS.apps.get('cards') && !KOS.kids.on(), 'cards', 'Add card', function () { makeCard(text, meaning); });
      }
      next.appendChild(KOS.ask ? KOS.ask.rows(acts) : acts);
      if (g) mean(g, text, next, !dict); else seen(next);
    }
    // the answer stands in this panel, under the words (ask.js)
    function translate() {
      asked++;
      asking = KOS.ask.translate({ text: text, lang: lang, head: heading, show: function (el) { if (!closed) seen(el); }, back: fill, shut: shut, copy: copy,
        again: function () { // (a page that drew itself anew has lost the mark: the words alone, then)
          var on = false, w = text;
          try { on = s.text() === w && s.lines().length > 0; } catch (e) { /* the mark's own text is gone from the page */ }
          picked(on ? s : { text: function () { return w; }, lines: function () { return []; }, move: function () { return false; } }, o, null, on ? fld : null, 'translate');
        },
        note: function (m) { makeNote(text, m, say(o.from)); }, card: function (m) { makeCard(text, m); } });
    }
    function seen(what) {
      if (what.parentNode !== pop) ui.clear(pop).appendChild(what);
      var tr = pop.querySelector('.wd-tr'), room = Math.floor(0.4 * box.parentNode.offsetHeight);
      if (tr && !tr.style.height && tr.offsetHeight > room) { // a long translation scrolls, as pages do
        var line = ui.linePitch(tr.firstChild);
        U.addClass(tr, 'wd-roll');
        tr.style.height = Math.round(Math.floor(room / line) * line) + 'px'; // whole lines
        ui.pager(tr);
      }
      place();
      pop.style.visibility = '';
      KOS.screen.changed(0.3);
    }
    function copy(t) { KOS.clip.put(typeof t === 'string' ? t : text); ui.toast('Copied: hold a text field to paste it'); }
    // its first meaning, when a dictionary on the Kindle has it (quiet: nothing is said when none has)
    function mean(g, w, next, quiet) {
      var mine = asked;
      // the dictionary is quick: the panel waits for it, so nothing in it moves
      setTimeout(function () { if (!closed && !drag && mine === asked && next.parentNode !== pop) seen(next); }, 700);
      KOS.dict.look(w, lang, function (err, d) {
        if (closed || mine !== asked) return;
        var m = !err && KOS.dict.first(d);
        if (m) {
          meaning = m;
          g.appendChild(h('div', { cls: 'wd-p', text: [m.w.toLowerCase() !== w.toLowerCase() ? m.w : '', m.p, m.i].filter(function (x) { return x; }).join('  \u00B7  ') }));
          g.appendChild(h('div', { cls: 'wd-t', text: m.g }));
        } else if (!quiet) g.appendChild(h('div', { cls: 'wd-p', text: (d && d.packs ? 'None of your dictionaries has it.' : 'No dictionary on this Kindle yet.') + ' Dictionary asks Wiktionary.' }));
        if (!drag) seen(next);
      }, true);
    }

    draw();
    if (way === 'translate') { down = false; text = s.text(); return translate(); }
    if (from) off = W.follow(s, from, function () { moved = true; draw(); }, function () { down = false; fill(); });
    // Chinese, Japanese and Thai have no spaces: the dictionaries know where a word ends
    if (s.near) KOS.get('/api/dict/word?q=' + encodeURIComponent(s.near.text) + '&at=' + s.near.at + '&lang=' + encodeURIComponent(lang), function (err, d) {
      if (err || closed || moved || !(d.to > d.from)) return;
      s.pick(d.from, d.to);
      draw();
      fill();
    });
    return {
      close: shut,
      draw: function () { if (!closed) { draw(); place(); } },
      lift: function () { down = false; fill(); },
      moved: function () { moved = true; if (!closed) { draw(); fill(); } }
    };
  }
  function markLines(el, lines) {
    ui.clear(el);
    U.each(lines, function (b) {
      el.appendChild(h('div', { cls: 'wd-m', style: 'left:' + Math.round(b.left - 1) + 'px;top:' + Math.round(b.top) + 'px;width:' + Math.round(b.right - b.left + 2) + 'px;height:' + Math.round(b.bottom - b.top) + 'px' }));
    });
  }

  // ---- what is done with them

  ui.words.note = function (text, from, m) { makeNote(text, m || null, from); }; // (a highlight's own menu has it too)
  function makeNote(text, m, from) {
    var db = KOS.kv('notes'), id = U.uid(), now = Date.now(), one = text.replace(/\s+/g, ' ');
    var body = KOS.util.quote(text) + (m ? '\n' + (m.w !== one ? m.w + ': ' : '') + m.g : '') + (from ? '\n\n\u2014 ' + from : '');
    db.get('items', function (err, l) {
      if (err) return ui.toast('Couldn\u2019t save the note');
      db.put('items', [{ id: id, title: one.length > 60 ? one.slice(0, 57) + '\u2026' : one, body: body, pinned: false, tags: [], created: now, updated: now }].concat(l || []), function (e2) {
        if (e2) return ui.toast('Couldn\u2019t save the note');
        ui.toast('Kept in Notes', { action: 'Open', onaction: function () { KOS.shell.launch('notes', { id: id, only: true }, { stack: true }); } });
      });
    }, []);
  }
  // A flashcard: the words on its front; the meaning on its back, or what is
  // written there now. Into the deck used last, one tap away from the others.
  function makeCard(text, m) {
    var db = KOS.kv('cards'), front = text.replace(/\s+/g, ' ');
    function into(id, back) {
      db.get('decks', function (err, l) {
        if (err) return ui.toast('Couldn\u2019t save the card');
        l = (l || []).slice();
        var d = null;
        U.each(l, function (x) { if (x.id === id) d = x; });
        if (!d) { d = { id: U.uid(), name: 'Words', cards: [], created: Date.now() }; l.unshift(d); }
        d.cards = (d.cards || []).concat([{ id: U.uid(), front: front, back: back }]);
        d.updated = Date.now();
        db.put('decks', l, function (e2) {
          if (e2) return ui.toast('Couldn\u2019t save the card');
          db.put('wordDeck', d.id);
          ui.toast('Card added to ' + d.name);
        });
      }, []);
    }
    function deck(back) {
      if (!back) return ui.toast('A card needs an answer');
      db.get('decks', function (err, l) {
        l = l || [];
        if (!l.length) return into('', back);
        var last = db.peek('wordDeck', ''), items = [], own = false;
        U.each(l, function (d) {
          if (d.name === 'Words') own = true;
          if (items.length > 6 && d.id !== last) return;
          var it = { icon: 'cards', label: d.name, onclick: function () { into(d.id, back); } };
          if (d.id === last) items.unshift(it); else items.push(it);
        });
        if (!own) items.push({ icon: 'plus', label: 'A new deck, \u201CWords\u201D', onclick: function () { into('', back); } });
        ui.menu('Into which deck?', items);
      }, []);
    }
    if (m) return deck((m.w.toLowerCase() !== front.toLowerCase() ? m.w + ': ' : '') + m.g);
    ui.prompt('Add card', { message: front.length > 120 ? front.slice(0, 117) + '\u2026' : front, placeholder: 'The answer, on its back', multiline: true, ok: 'Next' }, function (v) { deck(v.replace(/^\s+|\s+$/g, '')); });
  }

  // The same words elsewhere in this text, one place after the other.
  function searchHere(s, o) {
    var f = s.finder ? s.finder() : W.finder(s), box = null, marks, pos, pop;
    function open() {
      if (f.n < 2) return ui.toast('Nowhere else on this page');
      box = h('div', { cls: 'wd' });
      marks = box.appendChild(h('div'));
      pop = box.appendChild(h('div', { cls: 'sheet wd-pop' }, [h('div', { cls: 'wd-w', text: s.text() })]));
      pos = pop.appendChild(h('div', { cls: 'wd-pos' }));
      var shut = ui.overlay(box, { clear: true, onclose: function () { f.shown = null; KOS.screen.changed(0.3); } });
      pop.appendChild(h('div', { cls: 'btn-row' }, [
        h('button', { cls: 'btn', text: 'Previous', onclick: function () { go(-1); } }),
        h('button', { cls: 'btn', text: 'Next', onclick: function () { go(1); } }),
        h('button', { cls: 'btn primary', text: 'Done', onclick: function () { shut(); } })
      ]));
      go(1);
    }
    function go(d) {
      f.go(d, pop.getBoundingClientRect().top);
      if (!s.finder) paint();
    }
    function paint() {
      if (!box) return open();
      if (o.page) o.page.refreshPager();
      markLines(marks, s.lines());
      pos.textContent = (f.at + 1) + ' of ' + f.n + ' on this page';
      KOS.screen.changed(0.5);
    }
    if (s.finder) { f.shown = paint; f.go(0, 0); } // a Store app's own page looks, and answers
    else open();
  }

  // ---- text fields: Cut, Paste and All as well

  function fieldHeld(el, x, y) {
    var f = W.field(el, x, y, !!KOS.clip.text), timers = [], off = null;
    if (!f) return;
    var pk = picked(f.s, { onclose: function () {
      U.each(timers, clearTimeout);
      if (off) off();
      f.done(function () { return !ui.hasOverlay() || el.offsetParent && document.getElementById('overlay').contains(el); });
    } }, { x: x, y: y }, f);
    // the keyboard goes away under the panel, and the page takes its room
    function again() { f.lay(); pk.draw(); }
    if (KOS.keyboard) off = KOS.keyboard.onChange(function () { timers.push(setTimeout(again, 0)); });
    timers.push(setTimeout(again, 350));
  }
  ui.hold(document, function (x, y, t) { fieldHeld(t, x, y); }, W.isField);

  // ---- a Store app's page (KOS.words in the SDK): it has the words and the
  // finger, the shell the marks and the panel over its frame

  ui.words.remote = function (frame, msg, name) {
    var r = frame.remoteWords;
    if (msg.op === 'open') {
      if (r) r.pk.close();
      r = frame.remoteWords = { st: msg };
      var fld = msg.field ? {
        empty: !!msg.empty,
        whole: function () { return !!r.st.whole; },
        all: function () { fld.empty = false; send('all'); },
        put: function (t) { send('put', { text: t }); }
      } : null;
      var s = {
        near: msg.near || null,
        text: function () { return r.st.text; },
        wider: function () { return r.st.wide || ''; },
        grow: function () { send('grow'); return false; }, // (the state comes back)
        lines: function () {
          var b = frame.getBoundingClientRect();
          return (r.st.lines || []).map(function (l) { return { left: l.left + b.left, right: l.right + b.left, top: l.top + b.top, bottom: l.bottom + b.top }; });
        },
        move: function (end, x, y) { var b = frame.getBoundingClientRect(); send('move', { end: end, x: x - b.left, y: y - b.top }); return false; },
        pick: function (a, b) { send('pick', { a: a, b: b }); },
        finder: function () {
          return (r.find = { n: 0, at: 0, go: function (d, foot) { send('find', { d: d, foot: foot ? foot - frame.getBoundingClientRect().top : 0 }); } });
        }
      };
      r.pk = picked(s, { lang: msg.lang, from: msg.from || name, onclose: function () { send('close'); } }, null, fld);
    } else if (r && msg.op === 'state') {
      r.st = msg;
      if (r.find && msg.n !== undefined) { r.find.n = msg.n; r.find.at = msg.at; if (r.find.shown) r.find.shown(); }
      else r.pk.moved();
    } else if (r && msg.op === 'lift') r.pk.lift();
    function send(op, m) {
      if (frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify(U.extend({ type: 'kos-words', op: op }, m || {})), '*');
    }
  };
})(window.KOS);

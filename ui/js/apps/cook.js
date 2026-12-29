/*
 * Cooking — recipes one step at a time, in large type, with a timer per step
 * and the screen kept on while you cook.
 *
 * A recipe comes from a link (the kernel reads the page's schema.org Recipe:
 * POST /api/cook/fetch; a link sent through Receive does the same), or is
 * typed or pasted. The recipe page scales the ingredients to the servings you
 * want, and puts what you haven't ticked on the shopping list (To-Do); Start
 * cooking shows the steps one by one, as large as the longest of them allows,
 * each with what it needs: a step that says "simmer for 25 minutes" offers a
 * 25-minute timer (the Clock's timer, so it rings like any other), and the
 * Kindle stays awake until you leave (at most 3 hours: kernel/recipe.go).
 *
 * kv cook:
 *   recipes  [{ id, title, serves, minutes, ingredients: [..], steps: [..], source, site, added }]
 *
 * KOS.cook: { scale(line, factor), timers(step), parse(text), needs(step,
 * ingredients) } — for the self-test.
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, ui = KOS.ui, h = ui.h;

  // ------------------------------------------------------------ quantities

  var FRAC = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
  var SHOW = [[0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'], [0.5, '½'], [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞']];
  // "1 1/2", "1½", "½", "3/4", "200", "1.5", "1,5"
  var QTY = /^(\d+\s+\d+\/\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]|[½⅓⅔¼¾⅛⅜⅝⅞]|\d+\/\d+|\d+(?:[.,]\d+)?)(\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?))?/;
  function readQty(s) {
    s = s.replace(/\s+/g, ' ');
    var m;
    if ((m = /^(\d+) (\d+)\/(\d+)$/.exec(s))) return +m[1] + m[2] / m[3];
    if ((m = /^(\d+) ?([½⅓⅔¼¾⅛⅜⅝⅞])$/.exec(s))) return +m[1] + FRAC[m[2]];
    if (FRAC[s] !== undefined) return FRAC[s];
    if ((m = /^(\d+)\/(\d+)$/.exec(s))) return m[1] / m[2];
    return parseFloat(s.replace(',', '.'));
  }
  // As a cook reads it: spoons and pieces in eighths and thirds, grams and
  // litres as a scale and a jug show them (o: { metric, comma }).
  function showQty(v, o) {
    o = o || {};
    if (v >= 100) return String(Math.round(v / 5) * 5);
    if (v >= 10) return String(Math.round(v));
    if (o.metric) return String(Math.round(v * (o.metric === 'big' ? 100 : 2)) / (o.metric === 'big' ? 100 : 2)).replace('.', o.comma ? ',' : '.');
    var whole = Math.floor(v + 1e-9), rest = v - whole, best = null;
    if (rest < 0.06 && whole) return String(whole);
    if (rest > 0.94) return String(whole + 1);
    U.each(SHOW, function (f) { if (!best || Math.abs(rest - f[0]) < Math.abs(rest - best[0])) best = f; });
    return (whole || '') + best[1];
  }
  // an ingredient line with its quantity times factor ("200 g flour" ×1.5 → "300 g flour")
  function scale(line, factor) {
    if (factor === 1) return line;
    var m = QTY.exec(line);
    if (!m) return line;
    var a = readQty(m[1]);
    if (isNaN(a)) return line;
    var after = line.substr(m[0].length), unit = /^\s*(?:(kg|l|litres?|liters?|kilos?)|(g|gr|grams?|mg|ml|cl|dl))\b/i.exec(after);
    var o = { metric: unit && !/[^\d.,\s]/.test(m[1]) ? (unit[1] ? 'big' : 'small') : '', comma: /,/.test(m[0]) };
    var out = showQty(a * factor, o);
    if (m[3]) out += '–' + showQty(readQty(m[3]) * factor, o);
    return out + after;
  }

  // ------------------------------------------------------------ what a step needs

  // Words that name no ingredient: measures, and how a thing is or is cut.
  var PLAIN = {};
  U.each(('kilo kilos gram grams litre litres liter liters pound pounds ounce ounces pint pints cup cups tbsp tbsps tsp tsps tablespoon tablespoons teaspoon teaspoons ' +
    'pinch pinches dash dashes handful handfuls clove cloves slice slices can cans tin tins jar jars pack packs packet packets bunch bunches sprig sprigs stick sticks ' +
    'knob piece pieces head heads stalk stalks the and for with plus more some few about each large small medium big fresh freshly dried ground chopped finely ' +
    'roughly thinly sliced diced grated minced crushed peeled beaten whole plain self raising extra virgin good quality ripe cold warm hot boiling melted softened unsalted ' +
    'salted free range taste optional heaped level baking serve serving garnish red green white black yellow brown dark light low fat full skimmed semi raw cooked ' +
    'frozen tinned canned organic half room temperature needed divided drained rinsed pitted boneless skinless').split(' '), function (w) { PLAIN[w] = 1; });
  // "lemon juice" isn't meant by "lemon", nor "tomato paste" by "tomatoes"
  var OWN = /^(juice|zest|sauce|paste|puree|powder|stock|broth|vinegar|milk|cream|butter|seed|extract|syrup|sugar)$/;
  function stem(w) { return w.replace(/(?:(o|ch|sh|ss|x)es|ies|s)$/, function (m, a) { return a ? a : m === 'ies' ? 'y' : ''; }); }
  function wordsOf(s) { return String(s).toLowerCase().split(/[^a-z\u00df-\u024f\u0370-\u04ff]+/).filter(function (w) { return w.length > 2; }).map(stem); }
  // the ingredients a step speaks of, in the recipe's order
  function needs(step, list) {
    var said = {}, best = {}, named = {}, found = [];
    U.each(wordsOf(step), function (w) { said[w] = (said[w] || 0) + 1; });
    U.each(list, function (line, i) {
      var name = line.replace(QTY, '').split(/[,(;]| - /)[0], w = String(name).toLowerCase().split(/[^a-z\u00df-\u024f\u0370-\u04ff]+/);
      w = w.filter(function (x) { return x.length > 2 && !PLAIN[x]; }).map(stem);
      if (!w.length) return;
      var hit = w.filter(function (x) { return said[x]; }), last = w[w.length - 1];
      if (!hit.length || (w.length > 1 && OWN.test(last) && !said[last])) return;
      var part = hit.length / w.length;
      // "sauce" alone is any sauce
      if (hit.length === 1 && w.length > 1 && OWN.test(hit[0]) && !/^(milk|cream|butter|sugar|stock|broth|vinegar)$/.test(hit[0])) return;
      found.push({ i: i, hit: hit, part: part });
      U.each(hit, function (x) { best[x] = Math.max(best[x] || 0, part); if (part === 1) named[x] = Math.max(named[x] || 0, hit.length); });
    });
    return found.filter(function (f) {
      // not when another ingredient is meant: "tomatoes" isn't the tomato
      // paste, and "the lemon juice" isn't the lemon
      for (var j = 0, x; j < f.hit.length; j++) { x = f.hit[j]; if (f.part >= best[x] && !(named[x] > f.hit.length && said[x] < 2)) return true; }
      return false;
    }).map(function (f) { return list[f.i]; });
  }

  // ------------------------------------------------------------ timers in a step

  // "simmer for 25 minutes", "bake 1 hour", "1 h 30 min", "10-12 minutes" (the longer)
  function timers(step) {
    var out = [], seen = {}, re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?))?\s*(hours?|hrs?|h|minutes?|mins?)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?)\b)?/gi, m;
    while ((m = re.exec(step))) {
      var n = parseFloat((m[2] || m[1]).replace(',', '.'));
      var unit = m[3].toLowerCase();
      var min = /^h/.test(unit) ? n * 60 + (m[4] ? +m[4] : 0) : n;
      if (!(min >= 1 && min <= 24 * 60) || seen[min]) continue;
      seen[min] = true;
      out.push(Math.round(min));
    }
    return out;
  }
  function minutesWords(min) {
    if (min < 60) return min + '-minute';
    var hh = Math.floor(min / 60), mm = min % 60;
    return hh + '-hour' + (mm ? ' ' + mm + '-minute' : '');
  }
  function timeWords(min) {
    if (!min) return '';
    var hh = Math.floor(min / 60), mm = min % 60;
    return (hh ? hh + ' h' : '') + (hh && mm ? ' ' : '') + (mm ? mm + ' min' : '');
  }

  // ------------------------------------------------------------ pasted text

  // A recipe typed or pasted: the first line is the title; lines under an
  // "Ingredients" heading are ingredients, under "Method"/"Steps"/… are steps.
  // Without headings, short lines starting with a quantity or a bullet are
  // ingredients and the rest are steps.
  function parse(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n'), r = { title: '', ingredients: [], steps: [], serves: 0 };
    var mode = '', i;
    for (i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/^\s+|\s+$/g, '');
      if (!l) continue;
      if (!r.title) { r.title = l.replace(/^#+\s*/, ''); continue; }
      var head = l.toLowerCase().replace(/[:#*]/g, '').replace(/^\s+|\s+$/g, '');
      if (/^(ingredients|you will need|you’ll need|you'll need)$/.test(head)) { mode = 'i'; continue; }
      if (/^(method|steps|directions|instructions|preparation|how to make it)$/.test(head)) { mode = 's'; continue; }
      var sm = /^(?:serves|servings|for)\s+(\d+)/i.exec(l);
      if (sm && !r.serves) { r.serves = +sm[1]; continue; }
      var bare = l.replace(/^([-*•·]|\d+[.)])\s*/, '');
      if (mode === 'i') r.ingredients.push(bare);
      else if (mode === 's') r.steps.push(bare);
      else if (/^[-*•·]\s/.test(l) || (l.length < 60 && QTY.test(l) && !/^\d+[.)]\s/.test(l))) r.ingredients.push(bare);
      else r.steps.push(bare);
    }
    return r;
  }

  KOS.cook = { scale: scale, timers: timers, parse: parse, needs: needs };
  // a shell that has just started has no recipe open: a hold left by one
  // that went away mid-recipe (a reload, a crash) is let go
  setTimeout(function () { if (KOS.post) KOS.post('/api/cook/awake', { on: false }); }, 2000);

  KOS.find.register(function (term, add) {
    U.each(KOS.kv('cook').peek('recipes', []) || [], function (r) {
      if ((r.title + ' ' + (r.ingredients || []).join(' ')).toLowerCase().indexOf(term) > -1) {
        add({ group: 'Recipes', icon: 'cook', title: r.title, sub: subOf(r), app: 'cook', params: { id: r.id, only: true } });
      }
    });
  });

  function subOf(r) {
    return [r.serves ? 'Serves ' + r.serves : '', timeWords(r.minutes), (r.steps || []).length + ((r.steps || []).length === 1 ? ' step' : ' steps'), r.site]
      .filter(function (x) { return x; }).join(' · ');
  }

  function injectCss() {
    if (document.getElementById('ck-css')) return;
    var css =
      '.ck-step{line-height:1.35;margin:0.2rem 0 0}' +
      '.ck-need{font-size:1.15rem;line-height:1.5}' +
      '.ck-btns .btn{margin-top:1.1rem}' +
      '.ck-ing .row .r-title{font-weight:normal;white-space:normal}' +
      '.ck-timer{font-size:0.8rem;line-height:1.3;font-weight:bold}' +
      '.ck-timer .ic{display:block;width:1.2rem;height:1.2rem;margin:0 auto 0.1rem}' +
      '.ck-steps .row .r-title{font-weight:normal;white-space:normal}';
    var s = document.createElement('style');
    s.id = 'ck-css';
    s.appendChild(document.createTextNode(css));
    document.getElementsByTagName('head')[0].appendChild(s);
  }

  KOS.apps.register({
    id: 'cook', name: 'Cooking', icon: 'cook', category: 'productivity',
    description: 'Recipes step by step, with timers',
    open: function (ctx) {
      injectCss();
      var db = ctx.kv;
      var recipes = db.peek('recipes', []) || [];
      var touched = false, dirty = false;
      function save() { touched = true; db.put('recipes', recipes); }
      function byId(id) { for (var i = 0; i < recipes.length; i++) if (recipes[i].id === id) return recipes[i]; return null; }

      var p = ui.page({ title: 'Cooking', actions: [{ icon: 'plus', label: 'Add a recipe', onclick: addMenu }] });

      function addMenu() {
        ui.menu('Add a recipe', [
          { icon: 'link', label: 'From a link', onclick: fromLink },
          { icon: 'edit', label: 'Type or paste it', onclick: function () { edit(null); } }
        ]);
      }
      function fromLink() {
        ui.prompt('Recipe from a link', { message: 'The address of a recipe page. Most recipe sites work; the recipe is kept on the Kindle.', placeholder: 'https://…', ok: 'Fetch' }, function (url) {
          url = String(url || '').replace(/^\s+|\s+$/g, '');
          if (!url) return;
          ui.toast('Fetching the recipe…');
          KOS.post('/api/cook/fetch', { url: url }, function (err, r) {
            if (err) return ctx.front(p) ? ui.alert('No recipe', err.message) : ui.toast('No recipe came from that link');
            db.get('recipes', function (e2, v) {
              recipes = v || recipes;
              render();
              var it = byId(r.id);
              if (!it) return;
              if (ctx.front(p)) open(it); else ui.toast('In Cooking: ' + it.title);
            }, []);
          }, { timeout: 60000 });
        });
      }

      function render() {
        dirty = false;
        var top = p.scroller.scrollTop, b = ui.clear(p.body);
        p.setTitle('Cooking', recipes.length ? recipes.length + (recipes.length === 1 ? ' recipe' : ' recipes') : '');
        if (!recipes.length) {
          b.appendChild(ui.empty('cook', 'No recipes yet', 'Add one from a link to a recipe page, or type or paste it. Send links from your phone with Receive, too.',
            { icon: 'plus', label: 'Add a recipe', onclick: addMenu }));
          KOS.bin.foot('cook', b);
          return p.refreshPager();
        }
        ui.longList(p, b, recipes.length, function (i) {
          var r = recipes[i];
          return ui.row({ icon: 'cook', title: r.title, sub: subOf(r), chevron: true, onclick: function () { open(r); } });
        }, { top: top });
        KOS.bin.foot('cook', b);
        p.refreshPager();
      }

      // ---------------------------------------------------------- one recipe

      function open(r) {
        var serves = r.serves || 0, got = {};
        var rp = ui.page({ title: r.title, subtitle: subOf(r), whole: 'sub', actions: [
          KOS.beam.can() && { icon: 'send', label: 'Beam to another Kindle', onclick: function () { KOS.beam(ctx, 'recipe', r.id, r.title); } },
          { icon: 'edit', label: 'Edit', onclick: function () { edit(r); } }
        ] });
        function paint() {
          var b = ui.clear(rp.body);
          b.appendChild(h('button', { cls: 'btn primary block', html: KOS.icon('play') + 'Start cooking', onclick: function () { cook(r, serves ? serves / r.serves : 1); } }));
          if (r.serves) {
            b.appendChild(h('div', { cls: 'caps section-title', text: 'Servings' }));
            b.appendChild(ui.stepper(serves, { min: 1, max: 24, format: function (v) { return 'Serves ' + v + (v === r.serves && !U.hasClass(document.body, 'big-text') ? ' (as written)' : ''); } }, function (v) { serves = v; paintIng(); }));
          }
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Ingredients' }));
          var ing = h('div', { cls: 'list ck-ing' });
          b.appendChild(ing);
          function paintIng() {
            ui.clear(ing);
            var f = r.serves && serves ? serves / r.serves : 1;
            U.each(r.ingredients, function (x, i) {
              var mark = h('span', { cls: 'check' + (got[i] ? ' on' : ''), html: KOS.icon('check') });
              var row = ui.row({ title: scale(x, f), cls: got[i] ? 'done' : '', end: mark, endCls: 'narrow', onclick: function () { got[i] = !got[i]; U.toggleClass(row, 'done', got[i]); U.toggleClass(mark, 'on', got[i]); } });
              ing.appendChild(row);
            });
          }
          paintIng();
          b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: canBuy() ? 'Tap what you have: the rest can go to the shopping list.' : 'Tap an ingredient when you have it out.' }));
          if (canBuy()) b.appendChild(h('button', { cls: 'btn block', html: KOS.icon('todo') + 'To the shopping list', onclick: function () {
            var f = r.serves && serves ? serves / r.serves : 1;
            buy(r.ingredients.filter(function (x, i) { return !got[i]; }).map(function (x) { return scale(x, f); }));
          } }));
          b.appendChild(h('div', { cls: 'caps section-title', text: 'Steps' }));
          var st = h('div', { cls: 'list ck-steps' });
          U.each(r.steps, function (s, i) { st.appendChild(ui.row({ title: (i + 1) + '. ' + s })); });
          b.appendChild(ui.words(st, { page: rp, from: r.title }));
          if (r.source) b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:1.1rem', text: 'From ' + r.source }));
          rp.refreshPager();
        }
        rp.onShow = function () { var n = byId(r.id); if (!n) return ctx.back(); r = n; rp.setTitle(r.title, subOf(r)); paint(); };
        ctx.show(rp);
        paint();
      }

      // ---------------------------------------------------------- the shopping list

      // To-Do's list called Shopping (or Groceries), made the first time
      function canBuy() { return KOS.kids.allows('todo') && !KOS.appLock.locked('todo') && !!KOS.apps.get('todo'); }
      function buy(want) {
        if (!want.length) return ui.toast('You have everything');
        var td = KOS.kv('todo');
        td.get('lists', function (e1, ls) {
          ls = ls instanceof Array && ls.length ? ls.slice() : ['Personal', 'Work'];
          var name = ls.filter(function (l) { return /shopping|grocer/i.test(l); })[0];
          if (!name) { name = 'Shopping'; ls.push(name); td.put('lists', ls); }
          td.get('items', function (e2, items) {
            items = (items || []).slice();
            var there = {}, mine = {}, n = 0;
            U.each(items, function (it) { if (!it.done && it.list === name) there[it.text.toLowerCase()] = 1; });
            U.each(want, function (x) {
              if (there[x.toLowerCase()]) return;
              var it = { id: U.uid(), text: x, done: false, due: '', priority: 0, list: name, created: Date.now() };
              there[x.toLowerCase()] = mine[it.id] = 1;
              items.push(it);
              n++;
            });
            if (!n) return ui.toast('Already on the list “' + name + '”');
            td.put('items', items, function () {
              ui.toast(n + ' put on the list “' + name + '”', { action: 'Undo', onaction: function () {
                td.put('items', (td.peek('items', []) || []).filter(function (it) { return !mine[it.id]; }));
              } });
            });
          }, []);
        }, null);
      }

      // ---------------------------------------------------------- cooking

      // (at: the step to begin with, as the top bar and "Time's up" ask for the one their timer belongs to)
      function cook(r, factor, at) {
        var i = Math.max(0, Math.min(r.steps.length - 1, at || 0)), stopClock = null;
        KOS.post('/api/cook/awake', { on: true });
        // Previous and Next at the foot, where they never move
        var prev = h('button', { cls: 'btn', html: KOS.icon('back') + 'Previous' }), next = h('button', { cls: 'btn primary' }), timerEl = h('div', { cls: 'ck-timer' });
        var cp = ui.page({ title: 'Step 1 of ' + r.steps.length, subtitle: r.title, name: true, footer: [h('span', { cls: 'pic-nav' }, prev), h('span', null, timerEl), h('span', { cls: 'pic-nav' }, next)], actions: [{ icon: 'list', label: 'Ingredients', onclick: function () {
          ui.sheet('Ingredients', function (el) {
            var l = h('div', { cls: 'list' });
            U.each(r.ingredients, function (x) { l.appendChild(ui.row({ title: scale(x, factor) })); });
            el.appendChild(l);
          });
        } }] });
        var stepEl = h('div', { cls: 'ck-step' }), needEl = h('div'), btns = h('div', { cls: 'ck-btns' });
        ui.words(cp.body.appendChild(stepEl), { page: cp, from: r.title });
        cp.body.appendChild(needEl);
        cp.body.appendChild(btns);
        function timerNow() { return KOS.kv('clock').peek('timer', null); }
        function running() {
          var t = timerNow();
          return t && t.state === 'run' && t.end > Date.now() ? t : null;
        }
        function minLeft(t) { return Math.ceil((t.end - Date.now()) / 60000) + ' min left'; }
        function paintTimer() {
          var t = running(), s = t ? KOS.icon('timer') + minLeft(t) : '';
          if (timerEl.innerHTML !== s) timerEl.innerHTML = s;
        }
        function startTimer(min) {
          var ms = min * 60000;
          KOS.kv('clock').put('timer', { state: 'run', total: ms, end: Date.now() + ms, remain: 0, cook: { id: r.id, title: r.title, step: i, by: factor } }, function () { paintTimer(); });
          ui.toast('Timer: ' + timeWords(min) + '. It rings even if you leave.');
        }
        function fill(n) {
          // a number stays with what it counts: "200 °C", "8 minutes"
          stepEl.textContent = r.steps[n].replace(/(\d) (?=[^\s\d])/g, '$1\u00a0');
          ui.clear(btns);
          ui.clear(needEl);
          var use = needs(r.steps[n], r.ingredients);
          if (use.length) {
            needEl.appendChild(h('div', { cls: 'caps section-title', style: 'margin-top:1.1rem', text: 'For this step' }));
            needEl.appendChild(h('div', { cls: 'ck-need', text: ui.facts(use.map(function (x) { return scale(x, factor); })) }));
          }
          U.each(timers(r.steps[n]), function (min) {
            btns.appendChild(h('button', { cls: 'btn block', html: KOS.icon('timer') + 'Start ' + (/^(8|11|18)(-|$)|^8\d-/.test(minutesWords(min)) ? 'an ' : 'a ') + minutesWords(min) + ' timer', onclick: function () {
              // one timer at a time: say so before the one that runs is lost
              var t = running();
              if (t) ui.confirm('Another timer is running', 'It has ' + minLeft(t) + '. Starting this one stops it.', 'Start this one', function () { startTimer(min); });
              else startTimer(min);
            } }));
          });
        }
        // As large as the longest step allows without scrolling, the same for
        // every step: read from across the kitchen, with wet hands.
        function fit() {
          var box = cp.scroller, k, sizes = [2.6, 2.3, 2, 1.8, 1.6, 1.4, 1.25], long = r.steps.map(function (x, n) { return n; });
          long.sort(function (x, y) { return r.steps[y].length - r.steps[x].length; });
          for (k = 0; k < sizes.length; k++) {
            stepEl.style.fontSize = sizes[k] + 'rem';
            var fits = true;
            for (var n = 0; fits && n < Math.min(3, long.length); n++) { fill(long[n]); fits = cp.body.offsetHeight <= box.clientHeight; }
            if (fits) return;
          }
        }
        function paint() {
          cp.setTitle('Step ' + (i + 1) + ' of ' + r.steps.length, r.title);
          fill(i);
          prev.disabled = i === 0;
          next.innerHTML = i === r.steps.length - 1 ? KOS.icon('check') + 'Done' : 'Next' + KOS.icon('forward', 'pic-trail');
          paintTimer();
          cp.pager.top();
          cp.refreshPager();
          KOS.screen.changed(1);
        }
        ui.tap(prev, function () { if (i > 0) { i--; paint(); } });
        ui.tap(next, function () {
          if (i < r.steps.length - 1) { i++; paint(); return; }
          ui.toast('Enjoy your meal');
          ctx.back();
        });
        stopClock = KOS.time.everyMinute(paintTimer);
        cp.onClose = function () {
          if (stopClock) stopClock();
          KOS.post('/api/cook/awake', { on: false });
        };
        ctx.show(cp);
        fit();
        paint();
      }

      // ---------------------------------------------------------- edit

      function edit(r) {
        var isNew = !r;
        var ep = ui.page({ title: isNew ? 'New recipe' : 'Edit recipe', actions: [
          !isNew && { icon: 'trash', label: 'Delete', onclick: function () {
            ui.confirm('Delete recipe?', '“' + r.title + '” will be deleted. You can put it back from Recently deleted for 30 days.', 'Delete', function () {
              KOS.bin.put('cook', r, r.title);
              recipes = recipes.filter(function (y) { return y.id !== r.id; });
              save();
              dirty = true;
              // back from the edit page; the recipe page, its recipe gone,
              // steps back to the list itself (its onShow)
              ctx.back();
            }, true);
          } }
        ] });
        var b = ep.body;
        var title = ui.input(r ? r.title : '', 'e.g. Tomato soup');
        b.appendChild(ui.field('Name', title));
        var serves = r ? r.serves || 0 : 0;
        b.appendChild(h('div', { cls: 'caps section-title', text: 'Servings' }));
        b.appendChild(ui.stepper(serves, { min: 0, max: 24, format: function (v) { return v ? 'Serves ' + v : 'Not said'; } }, function (v) { serves = v; }));
        var ing = h('textarea', { cls: 'input', rows: 6, placeholder: 'One per line: 200 g flour' });
        var steps = h('textarea', { cls: 'input', rows: 8, placeholder: 'A step per line or paragraph' });
        ing.value = (r ? r.ingredients : []).join('\n');
        steps.value = (r ? r.steps : []).join('\n\n');
        ing.setAttribute('aria-label', 'Ingredients');
        steps.setAttribute('aria-label', 'Steps');
        b.appendChild(h('div', { style: 'height:1.2rem' }));
        b.appendChild(ui.field('Ingredients', ing));
        b.appendChild(ui.field('Steps', steps));
        if (isNew) b.appendChild(h('div', { cls: 'small muted', style: 'margin-top:0.6rem', text: 'Pasting a whole recipe into Steps works too: the name, the ingredients and the steps are sorted out when you save.' }));
        b.appendChild(h('button', { cls: 'btn primary block', style: 'margin-top:1.6rem', text: isNew ? 'Add recipe' : 'Save', onclick: function () {
          var t = String(title.value).replace(/^\s+|\s+$/g, '');
          var il = lines(ing.value), sl = paras(steps.value);
          // a whole recipe pasted into Steps, nothing else: sort it out
          if (isNew && !il.length && sl.length) {
            var pr = parse((t ? t + '\n' : '') + steps.value);
            if (pr.ingredients.length && pr.steps.length) { t = pr.title; il = pr.ingredients; sl = pr.steps; if (!serves) serves = pr.serves; }
          }
          if (!t) return ui.need(title, 'Give the recipe a name');
          if (!sl.length) return ui.need(steps, 'Add at least one step');
          if (isNew) {
            recipes.unshift({ id: U.uid(), title: t, serves: serves, minutes: 0, ingredients: il, steps: sl, source: '', site: '', added: Date.now() });
            ui.toast('Recipe added');
          } else {
            var it = byId(r.id);
            if (it) { it.title = t; it.serves = serves; it.ingredients = il; it.steps = sl; }
          }
          save();
          dirty = true;
          ctx.back();
        } }));
        ctx.show(ep.form());
      }
      function lines(s) { return String(s || '').split('\n').map(function (x) { return x.replace(/^\s+|\s+$/g, ''); }).filter(function (x) { return x; }); }
      // steps: by paragraph when there are blank lines, else by line
      function paras(s) {
        s = String(s || '').replace(/\r/g, '');
        var parts = /\n\s*\n/.test(s) ? s.split(/\n\s*\n/) : s.split('\n');
        return parts.map(function (x) { return x.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').replace(/^\d+[.)]\s*/, ''); }).filter(function (x) { return x; });
      }

      p.onShow = function () {
        if (KOS.bin.merge(recipes, db.peek('recipes', [])) || KOS.bin.stale('cook', p.body)) dirty = true;
        if (dirty) render();
      };
      render();
      var want = ctx.params && ctx.params.id, found = want ? byId(want) : null;
      if (!(found && ctx.params.only)) ctx.show(p);
      var step = found && ctx.params.step;
      if (typeof step === 'number' && found.steps && found.steps.length) {
        ctx.params.step = null; // (Back is the recipe, and it doesn't jump again)
        open(found);
        cook(found, ctx.params.by > 0 ? ctx.params.by : 1, step);
      } else if (found) open(found);
      else if (want) ui.toast('That recipe was deleted');
      db.get('recipes', function (err, v) { if (!touched && v && JSON.stringify(v) !== JSON.stringify(recipes)) { recipes = v; render(); } }, []);
    }
  });
})(window.KOS);

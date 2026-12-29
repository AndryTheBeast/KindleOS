/* Cooking: the helpers (scaling a quantity, the timers a step mentions, a
 * pasted recipe sorted out); the empty page; a recipe typed in (a name and a
 * step needed) and one pasted whole; the recipe page (servings scale the
 * ingredients, ticking an ingredient); cooking step by step (Previous, Next,
 * a step's timer starts the Clock's timer, the screen kept on and let go,
 * Done); edit; delete, Recently deleted, put back; Find; a link that has no
 * recipe; the kernel's routes.
 */
(function () {
  'use strict';
  if (!window.ST || !ST.daily) return;
  var D = ST.daily, pick = ST.pick;
  var T = function (name, fn, o) { ST.test('Cooking', name, fn, o); };
  ST.alike('cook', /^ST /, 'a recipe');
  ST.alike('cook', /^an item in .+$/, 'a recipe');
  // (the runner writes digits as #: “4 eggs” is “# eggs”)
  ST.alike('cook', /^[#\d]+ (g|eggs?|ml|tbsp|tsp|cups?|slices?)( .+)?$/, 'an ingredient');
  ST.alike('cook', /^\d+\. .+$/, 'a step');
  ST.alike('cook', /^Start an? [\w -]+ timer$/, 'a step’s timer');

  function recipe(id, title, extra) {
    var r = { id: id, title: title, serves: 4, minutes: 30, ingredients: ['200 g flour', '4 eggs', '300 ml milk'],
      steps: ['Whisk the flour, eggs and milk.', 'Rest the batter for 10 minutes.', 'Fry each pancake 2 minutes a side.'], source: '', site: '', added: Date.now() };
    for (var k in extra || {}) if (extra.hasOwnProperty(k)) r[k] = extra[k];
    return r;
  }
  function stepText() { var s = ST.layer().querySelector('.ck-step'); return s ? ST.norm(s.textContent) : null; }
  function ingredients() {
    var out = [], l = ST.layer().querySelectorAll('.ck-ing .r-title');
    for (var i = 0; i < l.length; i++) out.push(ST.norm(l[i].textContent));
    return out.join('|');
  }
  function awake(t, want) {
    return t.api('GET', '/api/standby', null, function (d) { return (d.awake.indexOf('cooking') > -1) === want || 'awake: ' + d.awake.join(','); });
  }

  T('The helpers: quantities scaled, timers found in a step, a pasted recipe sorted out', function (t) {
    var C = KOS.cook;
    t.ok(function () { return C.scale('200 g flour', 1.5) === '300 g flour' && C.scale('1 1/2 cups milk', 2) === '3 cups milk' && C.scale('½ tsp salt', 2) === '1 tsp salt'; }, 'grams, mixed numbers, fractions')
      .ok(function () { return C.scale('2-3 cloves garlic', 2) === '4–6 cloves garlic' && C.scale('1 egg', 1 / 3) === '⅓ egg' && C.scale('250 ml cream', 0.75) === '190 ml cream'; }, 'ranges, thirds, big amounts to 5')
      .ok(function () { return C.scale('½ tsp salt', 0.75) === '⅜ tsp salt' && C.scale('¼ tsp chilli', 0.5) === '⅛ tsp chilli' && C.scale('¼ tsp chilli', 0.25) === '⅛ tsp chilli'; }, 'a spoon in eighths, never 0.4 of one')
      .ok(function () { return C.scale('1.5 kg potatoes', 0.25) === '0.38 kg potatoes' && C.scale('1,5 l stock', 0.5) === '0,75 l stock' && C.scale('15 g yeast', 0.5) === '7.5 g yeast'; }, 'grams and litres as a scale shows them')
      .ok(function () {
        var l = ['400 g tinned tomatoes, chopped', '2 tbsp tomato paste', '500 g chicken thighs', '300 ml chicken stock', '1 lemon', '2 tbsp lemon juice', '1 tsp baking powder', '2 cloves garlic', 'Salt and black pepper'];
        function n(s) { return C.needs(s, l).map(function (x) { return ST.norm(x).split(',')[0]; }).join('|'); }
        return n('Stir in the tomatoes and simmer.') === '400 g tinned tomatoes' && n('Brown the chicken with the garlic.') === '500 g chicken thighs|2 cloves garlic' &&
          n('Pour in the stock and the lemon juice.') === '300 ml chicken stock|2 tbsp lemon juice' && n('Put the baking tray in.') === '' && n('Season with salt and pepper.') === 'Salt and black pepper' ||
          [n('Stir in the tomatoes and simmer.'), n('Brown the chicken with the garlic.'), n('Pour in the stock and the lemon juice.'), n('Put the baking tray in.'), n('Season with salt and pepper.')].join(' / ');
      }, 'what a step needs: that and nothing else')
      .ok(function () { return C.scale('Salt to taste', 2) === 'Salt to taste' && C.scale('200 g flour', 1) === '200 g flour'; }, 'no quantity, no change')
      .ok(function () { return C.timers('Simmer for 25 minutes.').join() === '25' && C.timers('Bake 1 hour 30 minutes, then rest 10 min.').join() === '90,10'; }, 'minutes, hours and minutes, two timers')
      .ok(function () { return C.timers('Cook 10-12 minutes').join() === '12' && C.timers('Add 2 eggs').join() === '' && C.timers('Use a 20cm tin').join() === ''; }, 'a range (the longer), no times')
      .ok(function () {
        var r = C.parse('Pancakes\nServes 4\nIngredients\n- 200 g flour\n- 2 eggs\nMethod\n1. Mix it all.\n2. Fry for 2 minutes a side.');
        return r.title === 'Pancakes' && r.serves === 4 && r.ingredients.join('|') === '200 g flour|2 eggs' && r.steps.join('|') === 'Mix it all.|Fry for 2 minutes a side.';
      }, 'headings, bullets and numbers')
      .ok(function () {
        var r = C.parse('Toast\n2 slices bread\n10 g butter\nToast the bread until golden, about 3 minutes.\nButter it while it is warm.');
        return r.ingredients.join('|') === '2 slices bread|10 g butter' && r.steps.length === 2;
      }, 'no headings: short lines with a quantity are ingredients');
  });

  T('No recipes; type one in (a name and a step needed); paste a whole one', function (t) {
    D.put(t, 'cook', 'recipes', []);
    t.launch('cook')
      .see('No recipes yet')
      .tap('$.empty .btn', 'tap the empty page’s Add a recipe')
      .tap('Type or paste it')
      .ok(function () { return /^New recipe/.test(D.bar()) && !pick('Delete'); }, 'a new recipe, nothing to delete')
      .tap('Add recipe')
      .toast('Give the recipe a name')
      .type('e.g. Tomato soup', 'ST Toast')
      .tap('Add recipe')
      .toast('Add at least one step')
      .type('Ingredients', '2 slices bread')
      .type('Steps', 'Toast the bread for 3 minutes.')
      .tap('More')
      .tap('Add recipe')
      .toast('Recipe added')
      .kv('cook', 'recipes', function (v) { return v && v.length === 1 && v[0].title === 'ST Toast' && v[0].serves === 1 && v[0].steps.length === 1 && v[0].ingredients[0] === '2 slices bread'; })
      .ok(function () { return D.bar() === 'Cooking 1 recipe'; }, 'the title counts it')
      .tap('Add a recipe')
      .tap('Type or paste it')
      .type('Steps', 'ST Pancakes\nServes 2\nIngredients\n- 100 g flour\n- 1 egg\nMethod\n1. Whisk.\n2. Fry for 2 minutes a side.')
      .tap('Add recipe')
      .kv('cook', 'recipes', function (v) { var r = v && v[0]; return r && r.title === 'ST Pancakes' && r.serves === 2 && r.ingredients.join('|') === '100 g flour|1 egg' && r.steps.length === 2; })
      .ok(function () { return D.titles().join('|') === 'ST Pancakes|ST Toast'; }, 'the newest first');
  });

  T('A recipe: servings scale it, ingredients tick off; cooking step by step with a timer, the screen kept on, Done', function (t) {
    D.put(t, 'cook', 'recipes', [recipe('st-c1', 'ST Pancakes')]);
    D.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
    t.launch('cook')
      .tap('ST Pancakes')
      .ok(function () { return D.barIs('ST Pancakes Serves 4 · 30 min · 3 steps'); }, 'the servings, the time and the steps under the name')
      .ok(function () { return ingredients() === '200 g flour|4 eggs|300 ml milk'; }, 'as written')
      .see(/Serves 4( \(as written\))?/)
      .tap('Less')
      .tap('Less')
      .ok(function () { return ingredients() === '100 g flour|2 eggs|150 ml milk'; }, 'serves 2: halved')
      .tap('100 g flour')
      .ok(function () { return !!ST.layer().querySelector('.ck-ing .row.done'); }, 'ticked off');
    // the rest on To-Do's Shopping list, once; Undo takes them off
    D.put(t, 'todo', 'lists', ['Personal', 'Work']);
    D.put(t, 'todo', 'items', [{ id: 'st-t1', text: 'ST Soap', done: false, due: '', priority: 0, list: 'Work', created: 1 }]);
    t.see('Tap what you have: the rest can go to the shopping list.')
      .tap('To the shopping list')
      .toast('2 put on the list “Shopping”')
      .kv('todo', 'items', function (v) { return v && v.length === 3 && v[1].text === '2 eggs' && v[1].list === 'Shopping' && v[2].text === '150 ml milk' && !v[2].done || JSON.stringify(v); })
      .kv('todo', 'lists', function (v) { return v && v.join('|') === 'Personal|Work|Shopping' || JSON.stringify(v); })
      .tap('To the shopping list')
      .toast('Already on the list “Shopping”')
      .tap('100 g flour')
      .tap('To the shopping list')
      .toast('1 put on the list “Shopping”')
      .tap({ text: 'Undo', 'in': '#toast' })
      .kv('todo', 'items', function (v) { return v && v.length === 3 && v[2].text === '150 ml milk' || JSON.stringify(v); })
      .tap('100 g flour')
      .tap('Start cooking')
      .until(function () { return D.bar() === 'Step 1 of 3 ST Pancakes' && stepText() === 'Whisk the flour, eggs and milk.'; }, 'step 1')
      .ok(function () { return pick('Previous').disabled && !pick({ text: /timer$/ }); }, 'no going back from the first; no timer in it');
    var foot = null, size = null;
    function nextTop() { var b = pick('Next') || pick('Done'), r = b.getBoundingClientRect(); return Math.round(r.top) + ' ' + Math.round(r.left); }
    t.ok(function () {
      var n = ST.layer().querySelector('.ck-need');
      foot = nextTop();
      size = parseFloat(getComputedStyle(ST.layer().querySelector('.ck-step')).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize);
      return n && ST.norm(n.textContent) === '100 g flour · 2 eggs · 150 ml milk' && size > (KOS.settings.get('textScale') > 1 ? (KOS.settings.get('font') === 'mono' ? 1.7 : 2.2) : 2.5) || (n && n.textContent) + ' ' + size;
    }, 'what it needs, for 2; in large type');
    awake(t, true)
      .tap('Ingredients')
      .see('100 g flour')
      .back()
      .tap('Next')
      .until(function () { return stepText() === 'Rest the batter for 10 minutes.'; }, 'step 2')
      .tap('Start a 10-minute timer')
      .toast('Timer: 10 min. It rings even if you leave.')
      .kv('clock', 'timer', function (v) { return v && v.state === 'run' && v.total === 600000 && v.end > Date.now(); })
      .see('10 min left')
      .ok(function () { return nextTop() === foot || nextTop() + ' was ' + foot; }, 'Next stays where it was')
      // a second one would stop the first: it asks
      .tap('Start a 10-minute timer')
      .see('Another timer is running')
      .tap('Cancel')
      .tap('Previous')
      .until(function () { return stepText() === 'Whisk the flour, eggs and milk.'; }, 'back to step 1')
      .tap('Next').tap('Next')
      .until(function () { return D.bar() === 'Step 3 of 3 ST Pancakes' && !!pick('Done'); }, 'the last step: Done')
      .tap('Done')
      .toast('Enjoy your meal')
      .until(function () { return /^ST Pancakes/.test(D.bar()); }, 'back on the recipe');
    awake(t, false);
    D.put(t, 'clock', 'timer', { state: 'idle', total: 0, end: 0, remain: 0 });
  });

  T('Edit; delete, Recently deleted, put back; Find opens it alone; a link without a recipe; the kernel', function (t) {
    D.put(t, 'cook', 'recipes', [recipe('st-c1', 'ST Pancakes'), recipe('st-c2', 'ST Soup')]);
    t.launch('cook')
      .tap('ST Soup')
      .tap('Edit')
      .type('e.g. Tomato soup', 'ST Tomato soup')
      .tap('Save')
      .until(function () { return /^ST Tomato soup/.test(D.bar()); }, 'renamed')
      .tap('Edit')
      .tap('Delete')
      .see('You can put it back from Recently deleted for 30 days.')
      .tap('Cancel')
      .ok(function () { return /^Edit recipe/.test(D.bar()); }, 'Cancel keeps it')
      .tap('Delete')
      .tap('$#overlay .btn.danger', 'confirm Delete')
      .until(function () { return D.bar() === 'Cooking 1 recipe'; }, 'one left')
      .tap('Recently deleted')
      .until(function () { return D.barIs('Recently deleted Recipes'); }, 'Recently deleted, for Cooking');
    ST.sa.tapEl(t, '⋯ on the recipe', function () {
      var rows = ST.layer().querySelectorAll('.row');
      for (var i = 0; i < rows.length; i++) if (ST.norm(rows[i].querySelector('.r-title').textContent) === 'ST Tomato soup') return rows[i].querySelector('.btn-ic');
      return null;
    })
      .tap('Put back')
      .toast('Put back in Cooking')
      .tap('Back')
      .until(function () { return D.titles().indexOf('ST Tomato soup') > -1; }, 'it is back')
      .home()
      .tap({ text: 'Find', 'in': '#silk' })
      .until(function () { return KOS.shell.current === '__find'; }, 'Find is open')
      .type('Search apps, notes, tasks, events…', 'pancakes')
      .see('Recipes')
      .tap('ST Pancakes')
      .until(function () { return /^ST Pancakes/.test(D.bar()); }, 'the recipe alone')
      .back()
      .until(function () { return KOS.shell.current === '__find'; }, 'back in Find', 4000)
      .home()
      .launch('cook')
      .tap('Add a recipe')
      .tap('From a link')
      // a link-local address: refused everywhere (the sandbox reaches its own loopback fixtures, and a home-network address is allowed)
      .type('https://…', 'http://169.254.1.1/')
      .tap('Fetch')
      .see('No recipe')
      .see('That address is on this Kindle or a local link; it can’t be fetched.')
      .tap('OK')
      .api('POST', '/api/cook/fetch', { url: 'ftp://x' }, function (d, st) { return st === 400 || 'ftp: ' + st; })
      .api('POST', '/api/cook/awake', { on: true }, function (d) { return d.awake.indexOf('cooking') > -1 || JSON.stringify(d); })
      .api('POST', '/api/cook/awake', { on: false }, function (d) { return d.awake.indexOf('cooking') < 0 || JSON.stringify(d); });
  });
})();

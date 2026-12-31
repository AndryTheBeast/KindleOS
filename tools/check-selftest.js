// Lints the Self-test suites (ui/js/selftest) for checks that judge themselves
// wrongly. In the runner a check's return value is its verdict:
//
//   ok(fn) / until(fn)          pass only on exactly `true`. A string means FAILED
//                               (it is the failure's detail), and so does every
//                               other answer: a number, a list, an element.
//                               (Until 28 Dec 2026 any of those passed: a check
//                               written `n === 60 || n` passed with thirty.)
//   kv / setting / kernel(fn)   pass only on exactly `true` (a string is the detail)
//   api(…, fn)                  passes on `true` or `undefined`
//   do(label, fn)               fails only on `false`: a string is ignored
//
// So `return el && el.textContent` in an ok() fails even when the text is there,
// `return v && v.items` in a kv() never passes, and `return x || 'why'` in a do()
// never fails. Round two found several by hand (rowStarting, find helpers).
//
// It reads each check's callback (inline, or a function it names), follows the
// helpers it calls (in the same file, or `Something.name = function` in any
// suite), and works out what each `return` can give on the path where the check
// means "passed". Strings in failure positions (after `||`, the other branch of
// `cond ? true : …`, literals and `'…' + x`) are messages, which is right.
//
// Usage: node tools/check-selftest.js [dir]   (default ui/js/selftest)
// A line that really means it can say so with `// selftest-lint: ok`.
var acorn = require('acorn');
var fs = require('fs');
var path = require('path');

var dir = process.argv[2] || path.join(__dirname, '..', 'ui', 'js', 'selftest');

// ------------------------------------------------------------ kinds
// A value's kind is a set of tokens:
//   bool   a boolean           num   a number        msg   a string meant as a message
//   str    a string that is a value (text read from the page or data)
//   el     an element or object   arr  an array       strarr  an array of strings
//   falsy  null / undefined / false / ''              unk   can't tell
function K() { var s = {}; for (var i = 0; i < arguments.length; i++) s[arguments[i]] = true; return s; }
function union(a, b) { var s = {}, k; for (k in a) s[k] = true; for (k in b) s[k] = true; return s; }
function has(s, k) { return !!s[k]; }
function only(s, ks) { for (var k in s) if (ks.indexOf(k) < 0) return false; return true; }
function truthy(s) { var o = {}; for (var k in s) if (k !== 'falsy') o[k] = true; return o; }
function names(s) { return Object.keys(s).sort().join('|'); }

var STR_PROPS = /^(textContent|innerText|innerHTML|outerHTML|value|nodeValue|className|tagName|nodeName|href|src|placeholder|title|text|label|name|pin|url|data)$/;
var NUM_PROPS = /^(length|offsetWidth|offsetHeight|offsetTop|offsetLeft|scrollTop|scrollHeight|scrollWidth|clientWidth|clientHeight|width|height|top|left|right|bottom|x|y|nodeType|selectionStart|selectionEnd|status|minutes|count|size)$/;
var EL_PROPS = /^(parentNode|firstChild|lastChild|nextSibling|previousSibling|firstElementChild|lastElementChild|nextElementSibling|previousElementSibling|activeElement|body|documentElement|style|dataset|childNodes|children|options)$/;
var STR_METHODS = /^(join|trim|toLowerCase|toUpperCase|substring|substr|charAt|toFixed|toString|getAttribute|textIn|norm|labelOf|clock|dateLong|dateShort|ymd|getPropertyValue)$/;
var KEEP_METHODS = /^(slice|replace|concat)$/;          // same kind as the receiver
var BOOL_METHODS = /^(test|hasAttribute|contains|some|every|isArray|hasOwnProperty|on|matches|isFinite|isNaN|visible|hasClass)$/;
var NUM_METHODS = /^(indexOf|lastIndexOf|search|charCodeAt|getTime|now|round|floor|ceil|max|min|abs|parseInt|parseFloat|valueOf)$/;
var EL_METHODS = /^(querySelector|getElementById|find|layer|createElement|getBoundingClientRect|getComputedStyle|up|closest)$/;
var ARR_METHODS = /^(querySelectorAll|getElementsByTagName|getElementsByClassName|filter|match|exec|keys|all)$/;
var STRARR_METHODS = /^(split)$/;

// ------------------------------------------------------------ parse every suite

var files = fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).sort();
var progs = [];
var globalFns = {};   // name -> [{fn, prog}] from `X.name = function` / `X.name = localFn`

function walk(node, parent, fn) {
  if (!node || typeof node.type !== 'string') return;
  node.parent = parent;
  fn(node);
  for (var key in node) {
    if (key === 'parent') continue;
    var v = node[key];
    if (Array.isArray(v)) v.forEach(function (c) { if (c && typeof c.type === 'string') walk(c, node, fn); });
    else if (v && typeof v.type === 'string') walk(v, node, fn);
  }
}

files.forEach(function (f) {
  var p = path.join(dir, f);
  var src = fs.readFileSync(p, 'utf8').replace(/\r/g, '');
  var ast = acorn.parse(src, { ecmaVersion: 5, sourceType: 'script', locations: true });
  var prog = { file: path.relative(process.cwd(), p), src: src, lines: src.split('\n'), ast: ast, calls: [] };
  walk(ast, null, function (n) {
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && !n.left.computed) {
      var nm = n.left.property.name;
      if (n.right.type === 'FunctionExpression' || n.right.type === 'Identifier') {
        (globalFns[nm] = globalFns[nm] || []).push({ node: n.right, prog: prog });
      }
    }
    // a helper written as a part of an object: D = { on: function (el) { … } }
    if (n.type === 'Property' && !n.computed && n.value.type === 'FunctionExpression' && (n.key.type === 'Identifier' || typeof n.key.value === 'string')) {
      var pn = n.key.type === 'Identifier' ? n.key.name : n.key.value;
      (globalFns[pn] = globalFns[pn] || []).push({ node: n.value, prog: prog });
    }
    if (n.type === 'CallExpression') prog.calls.push(n);
  });
  progs.push(prog);
});

// ------------------------------------------------------------ scopes

function enclosingFn(n) { for (var p = n.parent; p; p = p.parent) if (/Function/.test(p.type)) return p; return null; }
function scopeOf(n) { for (var p = n.parent; p; p = p.parent) if (/Function/.test(p.type) || p.type === 'Program') return p; return null; }

// what an identifier can hold, looked up from where it is used outwards
function bindings(id) {
  var out = [];
  for (var s = scopeOf(id); s; s = scopeOf(s)) {
    var found = false;
    if (s.params) s.params.forEach(function (pa) { if (pa.name === id.name) { found = true; out.push({ param: true }); } });
    walkScope(s, function (n) {
      if (n.type === 'VariableDeclarator' && n.id.name === id.name) { found = true; if (n.init) out.push({ expr: n.init }); else out.push({ undef: true }); }
      if (n.type === 'FunctionDeclaration' && n.id.name === id.name) { found = true; out.push({ fn: n }); }
      if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && n.left.name === id.name) out.push({ expr: n.right, op: n.operator });
      if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed &&
          n.callee.property.name === 'push' && n.callee.object.type === 'Identifier' && n.callee.object.name === id.name) {
        n['arguments'].forEach(function (a) { out.push({ pushed: a }); });
      }
    });
    if (found) return out;
    if (s.type === 'Program') break;
  }
  return out.length ? out : [{ global: true }];
}
// the nodes of one function scope (inner functions' bodies are searched too, for push/assign)
function walkScope(s, fn) {
  (function rec(n, top) {
    if (!n || typeof n.type !== 'string') return;
    if (!top && n.type === 'FunctionDeclaration') { fn(n); return; }
    if (!top && n.type === 'FunctionExpression') { recInner(n); return; }
    fn(n);
    for (var k in n) {
      if (k === 'parent') continue;
      var v = n[k];
      if (Array.isArray(v)) v.forEach(function (c) { rec(c, false); });
      else if (v && typeof v.type === 'string') rec(v, false);
    }
  })(s, true);
  // assignments and pushes inside callbacks (U.each(…, function (el) { out.push(…) }))
  function recInner(f) {
    walk(f.body, f, function (n) {
      if (n.type === 'CallExpression' || n.type === 'AssignmentExpression') fn(n);
    });
  }
}

// ------------------------------------------------------------ what an expression gives

var depth = 0;
var memo = new Map();

function fnReturns(fnNode) {
  if (memo.has(fnNode)) return memo.get(fnNode);
  memo.set(fnNode, K('unk'));               // recursion guard
  var rets = returnsOf(fnNode);
  var s = rets.length ? {} : K('falsy');
  rets.forEach(function (r) { s = union(s, r.argument ? kinds(r.argument) : K('falsy')); });
  if (rets.some(function (r) { return !r.argument; })) s.falsy = true;
  memo.set(fnNode, s);
  return s;
}
function returnsOf(fnNode) {
  var out = [];
  (function rec(n) {
    if (!n || typeof n.type !== 'string') return;
    if (n !== fnNode && /Function/.test(n.type)) return;
    if (n.type === 'ReturnStatement') out.push(n);
    for (var k in n) {
      if (k === 'parent') continue;
      var v = n[k];
      if (Array.isArray(v)) v.forEach(rec);
      else if (v && typeof v.type === 'string') rec(v);
    }
  })(fnNode);
  if (fnNode.body && fnNode.body.type !== 'BlockStatement') out.push({ argument: fnNode.body });
  return out;
}

function fnsFor(callee) {
  // the user-defined functions a call can reach
  if (callee.type === 'FunctionExpression') return [callee];
  if (callee.type === 'Identifier') {
    var out = [];
    bindings(callee).forEach(function (b) {
      if (b.fn) out.push(b.fn);
      else if (b.expr && b.expr.type === 'FunctionExpression') out.push(b.expr);
      else if (b.expr && b.expr.type === 'Identifier' && depth < 6) { depth++; out = out.concat(fnsFor(b.expr)); depth--; }
    });
    return out;
  }
  if (callee.type === 'MemberExpression' && !callee.computed) {
    var defs = globalFns[callee.property.name] || [];
    var res = [];
    defs.forEach(function (d) {
      if (d.node.type === 'FunctionExpression') res.push(d.node);
      else if (depth < 6) { depth++; res = res.concat(fnsFor(d.node)); depth--; }
    });
    return res;
  }
  return [];
}

function kinds(e) {
  if (!e) return K('falsy');
  if (depth > 40) return K('unk');
  depth++;
  try { return kinds1(e); } finally { depth--; }
}
function kinds1(e) {
  switch (e.type) {
    case 'Literal':
      if (typeof e.value === 'string') return e.value ? K('msg') : K('falsy');
      if (typeof e.value === 'number') return e.value ? K('num') : K('falsy');
      if (typeof e.value === 'boolean') return K('bool');
      if (e.value === null) return K('falsy');
      if (e.regex) return K('el');
      return K('unk');
    case 'ArrayExpression': {
      var el = {};
      e.elements.forEach(function (x) { el = union(el, kinds(x)); });
      return has(el, 'str') ? K('strarr') : K('arr');
    }
    case 'ObjectExpression': case 'FunctionExpression': case 'NewExpression': return K('el');
    case 'UnaryExpression':
      if (e.operator === '!') return K('bool');
      if (e.operator === 'typeof') return K('str');
      if (e.operator === 'void') return K('falsy');
      return K('num');
    case 'BinaryExpression':
      if (/^(===|!==|==|!=|<|>|<=|>=|instanceof|in)$/.test(e.operator)) return K('bool');
      if (e.operator === '+') {
        var l = kinds(e.left), r = kinds(e.right);
        if (has(l, 'msg') || has(r, 'msg')) return K('msg');
        if (has(l, 'str') || has(r, 'str')) return K('str');
        if (only(l, ['num']) && only(r, ['num'])) return K('num');
        return K('unk');
      }
      return K('num');
    case 'LogicalExpression':
      if (e.operator === '&&') return union(kinds(e.right), K('falsy'));
      return union(truthy(kinds(e.left)), failureSide(e.right));
    case 'ConditionalExpression': return condKinds(e, kinds);
    case 'SequenceExpression': return kinds(e.expressions[e.expressions.length - 1]);
    case 'AssignmentExpression': return kinds(e.right);
    case 'ThisExpression': return K('el');
    case 'Identifier': return identKinds(e);
    case 'MemberExpression': return memberKinds(e);
    case 'CallExpression': return callKinds(e);
  }
  return K('unk');
}

// the right side of `x || y`, or the other branch of `cond ? true : y`: a
// string there is the message saying what went wrong
function failureSide(e) {
  var s = kinds(e);
  if (has(s, 'str')) { delete s.str; s.msg = true; }
  return s;
}
function condKinds(e, f) {
  var a = f(e.consequent), b = f(e.alternate);
  if (only(a, ['bool']) && !only(b, ['bool'])) b = failureSide(e.alternate);
  if (only(b, ['bool']) && !only(a, ['bool'])) a = failureSide(e.consequent);
  return union(a, b);
}

var busy = new Set();
function identKinds(id) {
  if (id.name === 'undefined') return K('falsy');
  if (id.name === 'document' || id.name === 'window') return K('el');
  var s = {}, any = false;
  bindings(id).forEach(function (b) {
    any = true;
    if (b.param || b.global) s.unk = true;
    else if (b.undef) s.falsy = true;
    else if (b.fn) s.el = true;
    else if (b.pushed) {
      var k = kinds(b.pushed);
      s[has(k, 'str') ? 'strarr' : 'arr'] = true;
    } else if (b.expr) {
      if (b.op && b.op !== '=') { s.unk = true; return; }
      // `bad = bad || '…'`, three times in one check: each `bad` asked for all
      // three again, and so on forty deep (the lint ran for minutes and never
      // ended, 27 Dec 2026). What is being worked out adds nothing to itself.
      if (busy.has(b.expr)) return;
      busy.add(b.expr);
      var k2;
      try { k2 = kinds(b.expr); } finally { busy['delete'](b.expr); }
      for (var t in k2) s[t] = true;
    }
  });
  // `var out = [] … out.push(text)` is an array of strings, not also a plain array
  if (s.strarr) delete s.arr;
  return any ? s : K('unk');
}

function memberKinds(e) {
  if (e.computed) {
    var o = kinds(e.object);
    if (has(o, 'strarr')) return K('str', 'falsy');
    if (has(o, 'str') && only(o, ['str', 'falsy'])) return K('str', 'falsy');
    // one of a list (rows[i], where rows are a page's parts): a thing, not a yes
    if (has(o, 'arr') && only(o, ['arr', 'falsy'])) return K('el', 'falsy');
    return K('unk');
  }
  var p = e.property.name;
  if (STR_PROPS.test(p)) return K('str');
  if (NUM_PROPS.test(p)) return K('num');
  if (EL_PROPS.test(p)) return K('el');
  return K('unk');
}

function callKinds(e) {
  var c = e.callee;
  if (c.type === 'Identifier') {
    if (/^(String)$/.test(c.name)) return K('str');
    if (/^(Number|parseInt|parseFloat)$/.test(c.name)) return K('num');
    if (/^(Boolean|isNaN|isFinite)$/.test(c.name)) return K('bool');
  }
  if (c.type === 'MemberExpression' && !c.computed) {
    var m = c.property.name;
    if (m === 'stringify') return K('msg');                 // JSON.stringify: only ever a message
    if (KEEP_METHODS.test(m)) { var r = kinds(c.object); return has(r, 'unk') && only(r, ['unk']) ? K('unk') : r; }
    if (m === 'map') {
      var cb = e['arguments'][0];
      var fs2 = cb ? fnsFor(cb) : [];
      var s = {};
      fs2.forEach(function (f) { s = union(s, fnReturns(f)); });
      return has(s, 'str') ? K('strarr') : K('arr');
    }
    if (STR_METHODS.test(m) && !(globalFns[m] && !/^(norm|textIn|labelOf)$/.test(m))) return K('str');
    if (BOOL_METHODS.test(m) && !globalFns[m]) return K('bool');
    if (NUM_METHODS.test(m)) return K('num');
    if (EL_METHODS.test(m) && !globalFns[m]) return K('el', 'falsy');
    if (ARR_METHODS.test(m) && !globalFns[m]) return K('arr', 'falsy');
    if (STRARR_METHODS.test(m)) return K('strarr');
  }
  var fns = fnsFor(c);
  if (!fns.length) {
    if (c.type === 'MemberExpression' && !c.computed) {
      var mm = c.property.name;
      if (STR_METHODS.test(mm)) return K('str');
      if (BOOL_METHODS.test(mm)) return K('bool');
      if (EL_METHODS.test(mm)) return K('el', 'falsy');
      if (ARR_METHODS.test(mm)) return K('arr', 'falsy');
    }
    return K('unk');
  }
  var out = {};
  fns.forEach(function (f) { out = union(out, fnReturns(f)); });
  return out;
}

// What a return gives on the path where the check means "passed": after `&&`,
// the left of `||`, both branches of a conditional.
function success(e) {
  if (e.type === 'LogicalExpression') {
    if (e.operator === '&&') return success(e.right);
    return union(truthy(success(e.left)), failureSide(e.right));
  }
  if (e.type === 'ConditionalExpression') return condKinds(e, success);
  if (e.type === 'SequenceExpression') return success(e.expressions[e.expressions.length - 1]);
  return kinds(e);
}

// ------------------------------------------------------------ the checks

var CHECKS = {
  ok: { arg: 0, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'ok() passes only on exactly true: compare it, or test it with !!; what is wrong is said with a string' },
  until: { arg: 0, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'until() goes on only on exactly true: anything else means "not yet", for ever' },
  kv: { arg: 2, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'kv() passes only on exactly true' },
  setting: { arg: 1, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'setting() passes only on exactly true' },
  kernel: { arg: 2, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'kernel() passes only on exactly true' },
  api: { arg: 3, bad: ['str', 'num', 'el', 'arr', 'strarr'], why: 'api() passes only on true or undefined' },
  'do': { arg: 1, bad: ['msg', 'str'], why: 'do() ignores strings (only false fails): use ok() for a check that explains itself' }
};

var problems = [], checked = 0;
progs.forEach(function (prog) {
  prog.calls.forEach(function (call) {
    var c = call.callee;
    if (c.type !== 'MemberExpression' || c.computed) return;
    var rule = CHECKS[c.property.name];
    if (!rule) return;
    // only the runner's steps: t.ok(…), .until(…) chained on a step, ST helpers excluded
    if (!isStepChain(c.object)) return;
    var args = call['arguments'];
    var cbArg = args[rule.arg];
    if (c.property.name === 'do' && args.length === 1) cbArg = args[0];
    if (!cbArg) return;
    var fns = cbArg.type === 'FunctionExpression' ? [cbArg] : fnsFor(cbArg);
    fns.forEach(function (fn) {
      checked++;
      var rets = returnsOf(fn);
      if (!rets.length && /^(ok|until|kv|setting|kernel)$/.test(c.property.name)) {
        report(prog, fn, c.property.name, '(no return)', 'the check returns nothing, so it can never pass');
      }
      rets.forEach(function (r) {
        if (!r.argument) return;
        var s = success(r.argument);
        var bad = rule.bad.filter(function (k) { return has(s, k); });
        if (bad.length) report(prog, r.argument, c.property.name, names(s), rule.why);
      });
    });
  });
});

// is this the runner's test context (t, or a chain that starts from it)?
function isStepChain(o) {
  for (var n = o; n;) {
    // (a file's own helper that begins the chain, none(t).until(…): 1,940 checks were not read until 29 Dec 2026)
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier') return true;
    if (n.type === 'CallExpression') { n = n.callee.type === 'MemberExpression' ? n.callee.object : null; continue; }
    if (n.type === 'Identifier') return n.name !== 'ST' && n.name !== 'KOS' && n.name !== 'U' && n.name !== 'JSON';
    if (n.type === 'MemberExpression') return false;
    return false;
  }
  return false;
}

function report(prog, node, kind, ks, why) {
  var line = node.loc.start.line;
  var text = prog.lines[line - 1];
  if (/selftest-lint:\s*ok/.test(text) || /selftest-lint:\s*ok/.test(prog.lines[line - 2] || '')) return;
  var snippet = prog.src.slice(node.start, node.end).replace(/\s+/g, ' ');
  if (snippet.length > 110) snippet = snippet.slice(0, 107) + '…';
  problems.push(prog.file + ':' + line + '  ' + kind + '() returns ' + snippet + '\n    can be: ' + ks + '. ' + why);
}

problems.sort(function (a, b) {
  var x = a.split('  ')[0].split(':'), y = b.split('  ')[0].split(':');
  return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : (+x[1]) - (+y[1]);
});
problems.forEach(function (p) { console.log('✗ ' + p); });
if (problems.length) { console.log(problems.length + ' self-test check(s) judge themselves wrongly (' + checked + ' checked)'); process.exit(1); }
console.log('Self-test check lint passed (' + checked + ' checks)');

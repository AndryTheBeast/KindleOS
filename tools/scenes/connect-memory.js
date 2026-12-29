// What connecting the computer (js/pc.js) keeps must not grow (rule 17): the page in Claude, over
// another page and in Settings, opened and left again and again; the question about a computer that
// sleeps; and one page that stands open while the list of computers is drawn anew by itself.
//   node tools/scene.js tools/scenes/connect-memory.js --plain --sample
// Read as computer-memory.js: the second and third line of each must say the same, give or take
// what a page holds anyway.
var M = require('./connect.js').made, HELP = "window.until=function(c,cb){var n=0;(function look(){var ok=false;try{ok=c()}catch(e){}if(ok||n++>400){if(!ok)window.__stuck=(window.__stuck||0)+1;return cb(ok)}setTimeout(look,25)})()};" +
  "window.rep=function(n,fn){return new Promise(function(r){var i=0;(function next(){if(i++>=n)return r(n+(window.__stuck?', '+window.__stuck+' WAITED IN VAIN':''));fn(function(){setTimeout(next,40)})})()})};" +
  "window.atHome=function(cb){KOS.ui.closeSheet&&KOS.ui.closeSheet();KOS.shell.home();until(function(){return KOS.shell.current===null&&document.querySelectorAll('#view .page').length<=1&&!KOS.ui.hasOverlay()},function(){setTimeout(cb,60)})};" +
  "window.has=function(re){var l=document.querySelectorAll('#view .page');l=l[l.length-1];return !!l&&re.test(l.textContent)};" +
  "window.over=function(re){var o=document.getElementById('overlay');return !!o&&re.test(o.textContent)};" +
  "window.need=function(){KOS.computer.need({what:'Send to the computer',head:'Send it to your computer',icon:'upload',line:'kosbridge, a small program there, adds it to a file.'},function(){})};" +
  "window.found=function(k){var l=[],i;for(i=0;i<k;i++)l.push({address:'192.168.1.'+(20+i)+':8018',host:'computer '+i,open:i===0,version:'0.3.0'});KOS.events.emit('bridges',{looking:k===0,found:l})};";
var NOTES = "function(next){KOS.shell.launch('notes');until(function(){return has(/Notes/)},function(){setTimeout(function(){atHome(next)},80)})}";
var CLAUDE = "function(next){KOS.shell.launch('claude');until(function(){return has(/Pairing code/)},function(){found(3);setTimeout(function(){atHome(next)},80)})}";
var OVER = "function(next){KOS.shell.launch('notes');until(function(){return has(/Notes/)},function(){need();until(function(){return has(/Pairing code/)},function(){found(2);setTimeout(function(){atHome(next)},80)})})}";
var SET = "function(next){KOS.shell.launch('settings',{section:'computer',only:true});until(function(){return has(/WHAT IT|What it/)},function(){setTimeout(function(){atHome(next)},80)})}";
var LINE = "function(next){KOS.shell.launch('settings',{section:'computer',only:true});until(function(){return has(/Test the line/)},function(){tap('Test the line');until(function(){return has(/answers in/)},function(){atHome(next)})})}";
var AWAY = "function(next){KOS.shell.launch('notes');until(function(){return has(/Notes/)},function(){need();until(function(){return over(/Try again/)},function(){tap('Cancel');until(function(){return !KOS.ui.hasOverlay()},function(){atHome(next)})})})}";
var LIST = "function(next){window.__k=((window.__k||0)+1)%7;found(window.__k);setTimeout(next,10)}";
function set(name, js) { return { name: name, hidden: true, do: js + 'new Promise(function(r){atHome(function(){r(1)})})', ms: 300 }; }
function thrice(what, fn, n) {
  var out = [];
  ['first', 'second', 'third'].forEach(function (w, i) {
    out.push({ name: what + ': ' + w + ' round', do: 'rep(' + n + ',' + fn + ')', ms: 300 });
    out.push({ name: what + ', after ' + n * (i + 1), weigh: true, do: '1' });
  });
  return out;
}
module.exports = [{ name: 'set up', hidden: true, always: true, do: M.pcIs(M.NONE) + HELP + 'new Promise(function(r){atHome(function(){r(1)})})', ms: 800 }].concat(
  thrice('Notes opened and left', NOTES, 60), // (for comparison, an app that has nothing to do with it)
  thrice('Claude’s page that connects', CLAUDE, 60),
  thrice('the page that connects, over Notes', OVER, 60),
  thrice('Settings › Your computer, none connected', SET, 60),
  [set('connected', M.pcIs(M.HERE))],
  thrice('Settings › Your computer, connected', SET, 60),
  thrice('the line tested', LINE, 30),
  [set('it sleeps', M.pcIs(Object.assign({}, M.HERE, { state: 'away' })))],
  thrice('asked while it sleeps, and cancelled', AWAY, 60),
  [set('none', M.pcIs(M.NONE)), { name: 'one page stands open', hidden: true, do: "KOS.shell.launch('claude');new Promise(function(r){until(function(){return has(/Pairing code/)},r)})", ms: 300 }],
  thrice('the list drawn anew under an open page', LIST, 400)
);

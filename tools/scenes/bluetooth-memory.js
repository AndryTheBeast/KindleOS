// What Bluetooth's part (js/bluetooth.js) keeps must not grow (rule 17): its page opened and left
// again and again, Quick settings with its tile likewise, and both standing open while the state
// changes by itself (what the kernel tells, some of it with thirty things near by).
//   node tools/scene.js tools/scenes/bluetooth-memory.js --plain --sample
// The second and third line of each must say the same, give or take what a page holds anyway.
var HELP = "window.until=function(c,cb){var n=0;(function look(){var ok=false;try{ok=c()}catch(e){}if(ok||n++>400){if(!ok)window.__stuck=(window.__stuck||0)+1;return cb()}setTimeout(look,10)})()};" +
  "window.rep=function(n,fn){return new Promise(function(r){var i=0;(function next(){if(i++>=n)return r(n+(window.__stuck?', '+window.__stuck+' WAITED IN VAIN':''));fn(function(){setTimeout(next,40)})})()})};" +
  "window.atHome=function(cb){KOS.ui.closeSheets();KOS.shell.home();until(function(){return KOS.shell.current===null&&document.querySelectorAll('#view .page').length<=1},cb)};" +
  "window.has=function(re){var l=document.querySelectorAll('#view .page');l=l[l.length-1];return !!l&&re.test(l.textContent)};" +
  "window.told=function(i){var s=JSON.parse(JSON.stringify(KOS.bluetooth.known())),k,near=[];s.at+=1000;s.on=i%2===0;s.busy=i%3===0?'look':'';s.looked=1;for(k=0;k<(i%5)*7;k++)near.push({addr:'02:00:5E:20:00:'+(10+k),name:'Speaker '+k,kind:'sound'});s.near=near;s.mine=[{addr:'02:00:5E:10:00:01',name:'Headphones with a long name '+i%4,kind:'sound',on:s.on&&i%4===0}];KOS.events.emit('bluetooth',s)};";
var PAGE = "function(next){KOS.bluetooth.open();until(function(){return has(/Off by itself/i)},function(){setTimeout(function(){atHome(next)},80)})}";
var QUICK = "function(next){KOS.shell.quickSettings();until(function(){return document.querySelectorAll('#overlay .qs-tile').length===12},function(){setTimeout(function(){atHome(next)},80)})}";
var TOLD = "function(next){window.__k=(window.__k||0)+1;told(window.__k);setTimeout(next,10)}";
function thrice(what, fn, n) {
  var out = [];
  ['first', 'second', 'third'].forEach(function (w, i) {
    out.push({ name: what + ': ' + w + ' round', do: 'rep(' + n + ',' + fn + ')', ms: 300 });
    out.push({ name: what + ', after ' + n * (i + 1), weigh: true, do: '1' });
  });
  return out;
}
function open(name, js) { return { name: name, hidden: true, do: 'new Promise(function(r){atHome(function(){' + js + ';setTimeout(function(){r(1)},900)})})', ms: 300 }; }
module.exports = [{ name: 'set up', hidden: true, always: true, do: HELP + 'new Promise(function(r){KOS.bluetooth.ask(function(){atHome(function(){r(1)})})})', ms: 800 }].concat(
  thrice('Settings › Bluetooth opened and left', PAGE, 60),
  thrice('Quick settings opened and left', QUICK, 60),
  [open('its page stands open', 'KOS.bluetooth.open()')],
  thrice('the page open while the state changes', TOLD, 200),
  [open('Quick settings stands open', 'KOS.shell.quickSettings()')],
  thrice('the tile open while the state changes', TOLD, 200));

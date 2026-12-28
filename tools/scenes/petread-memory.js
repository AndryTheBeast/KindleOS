// What repeats in the reading companion must not grow (rule 17):
//   node tools/scene.js tools/scenes/petread-memory.js --sample
// Each thing is done a number of times, weighed, done as often again and weighed
// again: the second and third line of each must say the same, give or take what a
// page holds anyway (the first round fills what is kept on purpose: the last
// glance, the kernel's tally of the open book). Every step waits for the page,
// not for a clock. A book opened and left without the pet is there to compare.
var BOOK = 'documents/The Left Hand of Darkness - Ursula K. Le Guin.epub';
var HELP = "window.until=function(c,cb){var n=0;(function look(){var ok=false;try{ok=c()}catch(e){}if(ok||n++>400)return cb(ok);setTimeout(look,25)})()};" +
  "window.rep=function(n,fn){return new Promise(function(r){var i=0;(function next(){if(i++>=n)return r(n);fn(function(){setTimeout(next,40)})})()})};" +
  "window.atHome=function(cb){KOS.ui.closeSheets();KOS.shell.home(true);until(function(){return KOS.shell.current===null&&document.querySelectorAll('#view .page').length<=1&&!KOS.ui.hasOverlay()},function(){setTimeout(cb,60)})};" +
  "window.R=function(){return KOS.reader.page&&KOS.reader.page.reader;};" +
  "window.title=function(){var l=document.querySelectorAll('#view .page');l=l[l.length-1];var t=l&&l.querySelector('.bar-t');return t?t.textContent:''};" +
  "window.inBook=function(cb){KOS.shell.launch('library',{open:{path:'" + BOOK + "',title:'The Keeper of the Light'}});until(function(){var r=R();return !!r&&!!r.book()&&r.at().pages>0&&r.at().parts>=3},function(){setTimeout(cb,80)})};" +
  "window.its=function(line,cb){R().menu(true);var b=document.querySelector('#view .bar button[aria-label$=\" reads along\"]');b.click();until(function(){return document.querySelectorAll('#overlay .menu-item').length===3},function(){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if(m[i].textContent.indexOf(line)===0){m[i].click();break;}}cb();})};" +
  "window.pst=function(fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:'12:00',feasts:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.ask(function(){then();});});});});};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;";
// (a book opened with the pet under the page, its picture fetched, and left)
var OPEN = "function(next){inBook(function(){until(function(){return !!document.querySelector('#view .rd-pet svg')},function(){atHome(next)})})}";
// (the same with nothing of the pet in it: what a book costs anyway)
var PLAIN = "function(next){inBook(function(){atHome(next)})}";
var WHO = "function(next){its('Who is who',function(){until(function(){return title()==='Who is who'&&document.querySelectorAll('#view .page:last-child .row').length>0},function(){KOS.shell.back();until(function(){return title()!=='Who is who'},function(){R().menu(false);next()})})})}";
var ASK = "function(next){its('Ask me about this chapter',function(){until(function(){return /^Questions/.test(title())&&(document.querySelectorAll('#view .page:last-child .pq-list .row').length>0||!!document.querySelector('#view .page:last-child .empty'))},function(){var r=document.querySelector('#view .page:last-child .pq-list .row');if(r){r.click();}KOS.shell.back();until(function(){return !/^Questions/.test(title())},function(){R().menu(false);next()})})})}";
var TURN = "function(next){R().turn(1);setTimeout(function(){R().turn(-1);setTimeout(next,30)},30)}";
var TOGETHER = "function(next){KOS.shell.launch('pet',{page:'reading'});until(function(){return /^Reading together/.test(title())&&document.querySelectorAll('#view .page:last-child .row').length>3},function(){atHome(next)})}";
var WORDS = "function(next){KOS.shell.launch('pet',{page:'reading'});until(function(){return /^Reading together/.test(title())&&document.querySelectorAll('#view .page:last-child .row').length>3},function(){var l=document.querySelectorAll('#view .page:last-child .row'),i;for(i=0;i<l.length;i++){var t=l[i].querySelector('.r-title');if(t&&t.textContent==='Words'){l[i].click();break;}}until(function(){return /^Words/.test(title())},function(){atHome(next)})})}";
function thrice(what, fn, n) {
  return [
    { name: what + ': first round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + n, weigh: true, do: '1' },
    { name: what + ': second round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + 2 * n, weigh: true, do: '1' },
    { name: what + ': third round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + 3 * n, weigh: true, do: '1' }
  ];
}
module.exports = [
  { name: 'set up: no pet in the books', hidden: true, always: true, do: HELP + "new Promise(function(r){KOS.settings.set({scrollMode:'pages',pet:{quiet:false,reader:false,foot:false}},function(){KOS.kv('library').put('readerHint',true,function(){pst(function(v,now){" + WELL + "},function(){atHome(function(){r(1)})})})})})", ms: 800 }
].concat(
  thrice('a book opened and left, without the pet', PLAIN, 30),
  [{ name: 'the pet reads along, under the page', hidden: true, do: "new Promise(function(r){KOS.settings.set({pet:{quiet:false,reader:true,foot:true}},function(){KOS.pet.ask(function(){atHome(function(){r(1)})})})})", ms: 600 }],
  thrice('a book opened and left, with it under the page', OPEN, 30),
  [{ name: 'into the book', hidden: true, do: "new Promise(function(r){inBook(function(){R().go(1,function(f){return f.pages.length-1;});setTimeout(function(){r(1)},900)})})", ms: 600 }],
  thrice('pages turned with it seated', TURN, 100),
  thrice('Who is who opened and left', WHO, 40),
  thrice('a round of questions opened, answered once and left', ASK, 40),
  [{ name: 'out of the book', hidden: true, do: "new Promise(function(r){atHome(function(){r(1)})})", ms: 400 }],
  thrice('Reading together opened and left', TOGETHER, 40),
  thrice('its words opened and left', WORDS, 40),
  [{ name: 'back as it was', hidden: true, do: "new Promise(function(r){KOS.settings.set({pet:{quiet:false,today:true,focus:true,habits:true,journal:false,weather:true,reader:true,foot:false}},function(){atHome(function(){r(1)})})})", ms: 600 }]
);

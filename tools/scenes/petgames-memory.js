// What repeats in the games with the Companion must not grow (rule 17):
//   node tools/scene.js tools/scenes/petgames-memory.js --sample [--kept]
// Each thing is done a number of times, weighed, done as often again and weighed
// again: the second and third line of each must say the same, give or take what a
// page holds anyway (the first round fills what is kept on purpose: the last
// glance, the scores). Every step waits for the page, not for a clock.
var HELP = "window.until=function(c,cb){var n=0;(function look(){var ok=false;try{ok=c()}catch(e){}if(ok||n++>400)return cb(ok);setTimeout(look,25)})()};" +
  "window.rep=function(n,fn){return new Promise(function(r){var i=0;(function next(){if(i++>=n)return r(n);fn(function(){setTimeout(next,40)})})()})};" +
  "window.atHome=function(cb){KOS.ui.closeSheets();KOS.ui.untoast();KOS.shell.home(true);until(function(){return KOS.shell.current===null&&document.querySelectorAll('#view .page').length<=1&&!KOS.ui.hasOverlay()},function(){setTimeout(cb,60)})};" +
  "window.last=function(){var l=document.querySelectorAll('#view .page');return l[l.length-1]};" +
  "window.title=function(){var t=last()&&last().querySelector('.bar-t');return t?t.textContent:''};" +
  "window.pst=function(fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:'14:00',feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.ask(function(){then();});});});});};" +
  // its room, Play, Games: the way a person goes
  "window.toGames=function(cb){KOS.shell.launch('pet');until(function(){return !!document.querySelector('#view .qs-tile[aria-label=\"Play\"]')},function(){document.querySelector('#view .qs-tile[aria-label=\"Play\"]').click();until(function(){return document.querySelectorAll('#overlay .menu-item').length>1},function(){var m=document.querySelectorAll('#overlay .menu-item');m[m.length-1].click();until(function(){return /^Games/.test(title())&&last().querySelectorAll('[data-game]').length>5},function(){setTimeout(cb,40)})})})};" +
  "window.game=function(id,cb){last().querySelector('[data-game=\"'+id+'\"]').click();until(function(){return !/^Games/.test(title())},function(){setTimeout(cb,60)})};" +
  "window.key=function(kind){var k=last().querySelector('td[aria-label=\"'+kind+'\"]');if(k){k.click();}return !!k};" +
  "window.cell=function(n){var c=last().querySelectorAll('.keys.ptg td')[n];if(c){c.click();}};" +
  "window.btn=function(label){var b=last().querySelectorAll('.btn'),i;for(i=0;i<b.length;i++){if(b[i].textContent===label){b[i].click();return true;}}return false};" +
  "window.many=function(v,n){var o=[],i;for(i=0;i<n;i++){o.push(v);}return o;};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;delete v.hide;";
// (the games' page, with its rows and its leaves)
var PAGE = "function(next){toGames(function(){atHome(next)})}";
// (rock paper scissors to its end: paper until somebody has three)
var RPS = "function(next){toGames(function(){KOS.petgames.rig(many(0,40));game('rps',function(){var n=0;(function go(){if(!KOS.petgames.peek()||n++>14){return atHome(next);}key('Paper');setTimeout(go,60)})()})})}";
// (noughts and crosses to a draw)
var TTT = "function(next){toGames(function(){KOS.petgames.rig(many(0,9));game('ttt',function(){var c=[4,8,1,6,5],i=0;(function go(){if(i>=c.length){return setTimeout(function(){atHome(next)},80);}cell(c[i++]);setTimeout(go,90)})()})})}";
// (the riddle of the day, read and left)
var RIDDLE = "function(next){toGames(function(){game('riddle',function(){until(function(){return last().querySelectorAll('.row').length>1},function(){atHome(next)})})})}";
// (the scores)
var SCORES = "function(next){toGames(function(){last().querySelector('button[aria-label=\"Scores\"]').click();until(function(){return /^Scores/.test(title())},function(){atHome(next)})})}";
// (hide and seek: it counts, hides, and is found in its app)
var HIDE = "function(next){toGames(function(){game('hide',function(){btn('Count to ten');until(function(){return !!KOS.pet.last&&!!KOS.pet.last.hiding||!!last().querySelector('.ptg-quote')},function(){KOS.get('/api/kv/pet/state',function(e,v){var app=v&&v.hide&&v.hide.app;if(!app){return atHome(next);}KOS.shell.home(true);setTimeout(function(){KOS.shell.launch(app);until(function(){return /Here I am|found/i.test((document.getElementById('toast')||{}).textContent||'')},function(){atHome(next)})},80)})})})})}";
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
  { name: 'set up: a grown Companion, awake and well', hidden: true, always: true, do: HELP + "new Promise(function(r){KOS.settings.set({pet:{quiet:false}},function(){pst(function(v,now){" + WELL + "delete v.scores;delete v.riddle;v.hatched=now-400*86400000;v.egg=v.hatched-3600000;},function(){atHome(function(){r(1)})})})})", ms: 800 }
].concat(
  thrice('the games’ page opened and left', PAGE, 20),
  thrice('rock paper scissors, played to its end', RPS, 15),
  thrice('noughts and crosses, to a draw', TTT, 15),
  thrice('the riddle of the day, read and left', RIDDLE, 15),
  thrice('the scores, opened and left', SCORES, 15),
  thrice('hide and seek: counted, hidden, found in its app', HIDE, 10),
  [{ name: 'back as it was', hidden: true, do: "new Promise(function(r){KOS.petgames.rig([]);pst(function(v,now){" + WELL + "delete v.scores;delete v.riddle;},function(){atHome(function(){r(1)})})})", ms: 600 }]
);

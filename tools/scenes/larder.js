// The Companion's larder and what comes of it: hungry (with its wish on top), scrolled to its last row, and each of
// the newer foods being eaten, with what it leaves on the floor:
// node tools/scene.js tools/scenes/larder.js --sample [--scale=1.4 --big] [--theme=ink] [--set='{"font":"mono"}']
var USE = "window.tile=function(l){document.querySelector('#view .qs-tile[aria-label=\"'+l+'\"]').click();};" +
  "window.spot=function(id){document.querySelector('#view .pt-spot[data-spot=\"'+id+'\"]').click();};" +
  "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  // the pet as it is kept, changed by fn(v, now) at `at` o'clock (or now), and its page opened anew
  "window.pstate=function(at,fn,then){KOS.api('POST','/api/pet/clock',at?{at:at,feasts:false}:{feasts:false},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){again();if(then)setTimeout(then,1500);});});});};";
// looked after a moment ago, and well
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;";
var HOW = "var s=document.querySelector('#overlay .sheet'),b=s.querySelector('.sheet-body'),f=s.querySelectorAll('[data-food]').length;f+' foods, '+(b?'it scrolls: '+b.scrollHeight+' high in '+b.clientHeight:'whole: '+s.offsetHeight+' of a screen of '+window.innerHeight)";
module.exports = [
  { name: 'its room', always: true, do: USE + "pstate('12:00',function(v,now){" + WELL + "v.food=20;});1", ms: 2600 },
  { name: 'the larder, hungry', do: "tile('Feed');1", then: HOW, ms: 1500 },
  { name: 'its last row', do: "var b=document.querySelector('#overlay .sheet-body');if(b)b.scrollTop=99999;1", ms: 900 }
].concat(['pancakes', 'pizza', 'sandwich', 'banana', 'melon', 'mushroom'].map(function (f) {
  return { name: 'eating ' + f, do: "KOS.ui.closeSheets();pstate('12:00',function(v,now){" + WELL + "v.food=30;},function(){tile('Feed');setTimeout(function(){document.querySelector('#overlay [data-food=" + f + "]').click();},900);});1", then: "document.querySelector('#view .pt-line').textContent", ms: 4600 };
}));

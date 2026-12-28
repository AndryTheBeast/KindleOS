// The Companion's things, state by state: node tools/scene.js tools/scenes/petthings.js --sample [--scale=1.4 --big --serif]
// (the shop and its wardrobe, a thing seen on it before it is taken, each
// thing's sheet in every state it can have, the leaves a look has brought,
// the list of them, a toy played. The pet's clock is the test's.)
var USE = "window.tile=function(l){document.querySelector('#view .qs-tile[aria-label=\"'+l+'\"]').click();};" +
  "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.thing=function(id){KOS.ui.closeSheets();var b=document.querySelectorAll('#view .pt-tile[data-thing=\"'+id+'\"]');b[b.length-1].click();};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');b[b.length-1].click();};" +
  "window.press=function(k){document.querySelector('#overlay [data-kind=\"'+k+'\"]').click();};" +
  "window.end=function(){var b=document.querySelectorAll('#view .body');b[b.length-1].scrollTop=1e6;};" +
  // the pet as it is kept, changed by fn(v, now) at `at` o'clock (or now), and its page opened anew
  "window.pstate=function(at,fn,then){KOS.api('POST','/api/pet/clock',at?{at:at,feasts:false}:{feasts:false},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){again();if(then)setTimeout(then,1500);});});});};";
// looked after a moment ago, and well
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;";
var LINE = "document.querySelector('#view .pt-line').textContent";
module.exports = [
  { name: 'its room, with what it has on', always: true, do: USE + "pstate('12:00',function(v,now){" + WELL + "});1", after: LINE, ms: 2800 },
  // the days before yesterday were never counted: this look finds their leaves, and it says so
  { name: 'a look that brings leaves', do: "pstate('',function(v,now){" + WELL + "var k=Object.keys(v.paid).sort();delete v.paid[k[k.length-2]];delete v.paid[k[k.length-3]];delete v.paid[k[k.length-4]];});1", after: LINE, ms: 2800 },
  { name: 'its things', do: "bar('Its things');1", ms: 2200 },
  { name: 'a thing it can get, tried on', do: "thing('party');1", ms: 1600 },
  { name: 'got', do: "press('get this thing');1", after: "document.querySelector('#view .pt-tile[data-thing=party]').getAttribute('aria-label')", ms: 1800 },
  { name: 'what it has on', do: "thing('party');1", ms: 1600 },
  { name: 'taken off', do: "press('take this thing off');1", after: "document.querySelector('#view .pt-tile[data-thing=party]').getAttribute('aria-label')", ms: 1800 },
  { name: 'its own, to put on', do: "thing('cap');1", ms: 1600 },
  { name: 'too dear', do: "thing('crown');1", ms: 1600 },
  { name: 'not in this season', do: "thing('flower');1", ms: 1600 },
  { name: 'glasses, tried on', do: "thing('halfmoon');1", ms: 1600 },
  { name: 'a wallpaper, seen in its room', do: "thing('stars');1", ms: 1600 },
  { name: 'a rug it has', do: "thing('rugdots');1", ms: 1600 },
  { name: 'something for the window', do: "thing('lights');1", ms: 1600 },
  { name: 'a toy it has', do: "thing('kite');1", ms: 1600 },
  { name: 'played from the shop', do: "press('play with this toy');1", after: LINE, ms: 2200 },
  { name: 'the games it knows', do: "tile('Play');1", ms: 1000 },
  { name: 'its things, to the end', do: "KOS.ui.closeSheets();bar('Its things');setTimeout(end,1500);1", ms: 2600 },
  { name: 'its leaves', do: "bar('Leaves');1", ms: 1600 },
  { name: 'its leaves, to the end', do: "end();1", ms: 700 },
  { name: 'everything on, and every thing its own', do: "pstate('12:00',function(v,now){" + WELL + "v.leaves=99999;v.own=['cap','party','nightcap','flower','straw','beanie','tophat','wizard','crown','square','winged','halfmoon','monocle','bell','kerchief','key','scarf','garland','stripes','dots','checks','stars','waves','rugstripes','rugdots','rugstar','cactus','globe','clock','cup','curtains','box','lights','blocks','kite','teddy'];v.on={hat:'wizard',glasses:'halfmoon',neck:'scarf',wall:'stars',rug:'rugstar',shelf:'cup',window:'lights'};});1", after: LINE, ms: 2800 },
  { name: 'every game', do: "tile('Play');1", ms: 1000 },
  { name: 'its things, all its own', do: "KOS.ui.closeSheets();bar('Its things');1", ms: 2200 },
  { name: 'asleep in its nightcap', do: "pstate('21:10',function(v,now){" + WELL + "v.on.hat='nightcap';v.rest=30;},function(){tile('Sleep')});1", after: LINE, ms: 4200 },
  { name: 'in the tub, nothing on', do: "pstate('12:00',function(v,now){" + WELL + "},function(){tile('Wash');setTimeout(function(){tap('Bath')},600)});1", after: LINE, ms: 4200 },
  { name: 'nothing yet: no leaves, no things', do: "pstate('12:00',function(v,now){" + WELL + "v.leaves=0;v.earned=0;v.own=[];v.on={};v.toys={};v.paid={};var d=new Date(now),two=function(n){return(n<10?'0':'')+n};v.paid[d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())]={visit:2,care:6,reading:6,habits:8,focus:4,journal:3,cards:3};v.hatched=now-3600000;},function(){bar('Its things')});1", ms: 4400 },
  { name: 'no leaves yet', do: "bar('Leaves');1", ms: 1600 }
];

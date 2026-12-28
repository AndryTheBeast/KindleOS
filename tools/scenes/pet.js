// The Companion's care, state by state: node tools/scene.js tools/scenes/pet.js --sample [--scale=1.4 --big --serif]
// (what the page sweep can't tap its way to: the bath's steps, a rub by finger,
// the dark room, a cold, a birthday. The pet's clock is the test's.)
var USE = "window.tile=function(l){document.querySelector('#view .qs-tile[aria-label=\"'+l+'\"]').click();};" +
  "window.spot=function(id){document.querySelector('#view .pt-spot[data-spot=\"'+id+'\"]').click();};" +
  "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  // the pet as it is kept, changed by fn(v, now) at `at` o'clock (or now), and its page opened anew
  "window.pstate=function(at,fn,then){KOS.api('POST','/api/pet/clock',at?{at:at,feasts:false}:{feasts:false},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){again();if(then)setTimeout(then,1500);});});});};";
// looked after a moment ago, and well
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;";
module.exports = [
  { name: 'its room at noon', always: true, do: USE + "pstate('12:00',function(v,now){" + WELL + "v.clean=38;v.mess=['crumbs'];});1", ms: 2600 },
  { name: 'how it is', do: "document.querySelector('#view .pt-needs').click();1", ms: 900 },
  { name: 'the larder', do: "KOS.ui.closeSheets();tile('Feed');1", ms: 1500 },
  { name: 'the larder fits', do: "var s=document.querySelector('#overlay .sheet'),b=s.querySelector('.sheet-body');b?'it scrolls: '+b.scrollHeight+' high in '+b.clientHeight:'whole: '+s.offsetHeight+' of a screen of '+window.innerHeight", ms: 100 },
  { name: 'eating', do: "document.querySelector('#overlay [data-food=berries]').click();1", ms: 1200 },
  { name: 'wash', do: "tile('Wash');1", ms: 900 },
  { name: 'in the tub', do: "tap('Bath');1", ms: 1300 },
  { name: 'foam', do: "tile('Soap');1", ms: 1200 },
  { name: 'more foam, by a finger', drag: [470, 430, 640, 430], do: "1", then: "document.querySelector('#view .pt-line').textContent", ms: 1200 },
  { name: 'all foam', do: "tile('Soap');1", then: "document.querySelector('#view .pt-line').textContent", ms: 1200 },
  { name: 'rinsed', do: "tile('Rinse');1", ms: 1200 },
  { name: 'in its towel', do: "tile('Dry');1", ms: 1200 },
  { name: 'clean', do: "tile('Dry');1", ms: 1200 },
  { name: 'play', do: "tile('Play');1", ms: 900 },
  { name: 'a ball', do: "tap('Ball');1", ms: 1300 },
  { name: 'heal', do: "tile('Heal');1", ms: 900 },
  { name: 'tea', do: "tap('Tea');1", ms: 1300 },
  { name: 'has to go', do: "pstate('',function(v,now){" + WELL + "v.due=now-1000;});1", ms: 2600 },
  { name: 'three things on the floor, and dusty', do: "pstate('',function(v,now){" + WELL + "v.clean=18;v.mess=['drop','crumbs','drop'];});1", ms: 2600 },
  { name: 'a cold', do: "pstate('',function(v,now){" + WELL + "v.sick='cold';v.found=true;v.sickAt=now;v.well=now+86400000;});1", ms: 2600 },
  { name: 'wants a cuddle', do: "pstate('',function(v,now){" + WELL + "v.close=12;});1", ms: 2600 },
  { name: 'bedtime', do: "pstate('21:10',function(v,now){" + WELL + "});1", ms: 2800 },
  { name: 'asleep, the lamp off', do: "spot('lamp');1", ms: 1500 },
  { name: 'woken', do: "tile('Wake');1", ms: 1500 },
  { name: 'about', do: "pstate('12:00',function(v,now){" + WELL + "},function(){tap('About')});1", ms: 3600 },
  { name: 'its book', do: "KOS.ui.closeSheets();setTimeout(function(){tap('Its book')},400);1", ms: 1500 },
  { name: 'album', do: "document.querySelector('#overlay [data-kind=\"Album\"]').click();1", ms: 1800 },
  { name: 'a picture of the album', do: "document.querySelectorAll('#view .pt-tile')[3].click();1", ms: 1500 },
  { name: 'growth', do: "KOS.ui.closeSheets();KOS.shell.back();setTimeout(function(){tap('Its book');setTimeout(function(){document.querySelector('#overlay [data-kind=\"Growth\"]').click()},600)},500);1", ms: 2600 }
];

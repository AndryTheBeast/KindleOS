// The Companion's places, one after another: node tools/scene.js tools/scenes/petplaces.js --sample [--scale=1.4 --big --serif]
// (the door in the bar and the list behind it, the kitchen, the bathroom, the
// garden under every sky, by day and at night, the library with the owner's
// books; what it does where. The pet's clock and the sky are the test's.)
var USE = "window.tile=function(l){document.querySelector('#view .qs-tile[aria-label=\"'+l+'\"]').click();};" +
  "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++)if(m[i].textContent.indexOf(l)>=0)m[i].click();},500);return;}b[b.length-1].click();};" +
  "window.line=function(k){var m=document.querySelector('#overlay [data-kind=\"'+k+'\"]');if(m)m.click();};" +
  // the pet as it is kept, changed by fn(v, now) at `at` o'clock (or now) under a sky, and its page opened anew
  "window.pstate=function(at,sky,fn,then){var c0=at?{at:at,feasts:false}:{feasts:false};if(sky){c0.sky=sky;}KOS.api('POST','/api/pet/clock',c0,function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){again();if(then)setTimeout(then,1500);});});});};" +
  "window.snowy=function(sky){KOS.api('POST','/api/pet/clock',{sky:sky,snowy:true},function(){again();});};";
// looked after a moment ago, and well
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';";
var LINE = "document.querySelector('#view .pt-line').textContent+' | '+document.querySelector('#view .pt-room').getAttribute('data-place')";
function inPlace(name, where, sky, at, more) {
  return { name: name, do: "pstate('" + (at || '') + "','" + (sky || '') + "',function(v,now){" + WELL + "v.where='" + where + "';" + (more || '') + "});1", after: LINE, ms: 3200 };
}
module.exports = [
  { name: 'its room, and the door in the bar', always: true, do: USE + "pstate('12:00','none',function(v,now){" + WELL + "delete v.where;});1", after: LINE, ms: 3200 },
  { name: 'the list of its places', do: "bar('Its places');1", after: "document.querySelector('#overlay .sheet').textContent", ms: 1600 },
  { name: 'sent to the garden', do: "line('The garden');1", after: LINE, ms: 2200 },
  { name: 'the list, out in the garden', do: "bar('Its places');1", after: "document.querySelector('#overlay .sheet').textContent", ms: 1600 },
  { name: 'sent to the kitchen', do: "line('The kitchen');1", after: LINE, ms: 2200 },
  inPlace('the kitchen, a quiet moment', 'kitchen'),
  { name: 'eating in the kitchen', do: "pstate('','',function(v,now){" + WELL + "v.where='garden';v.food=30;},function(){KOS.api('POST','/api/pet/do',{what:'feed',food:'porridge'},function(){again();});});1", after: LINE, ms: 4600 },
  inPlace('the bathroom', 'bath'),
  { name: 'in the tub', do: "pstate('','',function(v,now){" + WELL + "v.where='library';},function(){KOS.api('POST','/api/pet/do',{what:'bath'},function(){KOS.api('POST','/api/pet/do',{what:'soap'},function(){again();});});});1", after: LINE, ms: 4800 },
  inPlace('the library', 'library'),
  inPlace('the library, a hat and glasses on', 'library', '', '', "v.own=['tophat','halfmoon','scarf'];v.on={hat:'tophat',glasses:'halfmoon',neck:'scarf'};"),
  inPlace('the garden, a clear day', 'garden', 'clear', '12:00', "v.on={};"),
  inPlace('the garden, clouds', 'garden', 'cloud'),
  inPlace('the garden, fog', 'garden', 'fog'),
  inPlace('the garden, rain', 'garden', 'rain'),
  inPlace('the garden, snow', 'garden', 'snow'),
  inPlace('the garden, a storm', 'garden', 'storm'),
  { name: 'the garden, snow lies under a clear sky', do: "snowy('clear');1", after: LINE, ms: 2600 },
  inPlace('the garden, a clear night', 'garden', 'clear', '22:00', "v.rest=95;"),
  inPlace('the garden, rain at night', 'garden', 'rain', '', "v.rest=95;"),
  inPlace('the garden, nobody knows the weather, at night', 'garden', 'none', '', "v.rest=95;"),
  inPlace('the kitchen at night', 'kitchen', 'none', '', "v.rest=95;"),
  { name: 'a ball in the garden', do: "pstate('12:00','clear',function(v,now){" + WELL + "v.where='garden';v.fun=30;},function(){KOS.api('POST','/api/pet/do',{what:'play',game:'ball'},function(){again();});});1", after: LINE, ms: 4600 },
  { name: 'a ball in the library', do: "pstate('','',function(v,now){" + WELL + "v.where='library';v.fun=30;},function(){tile('Play');setTimeout(function(){line('Ball');},700);});1", after: LINE, ms: 4200 },
  { name: 'ill: it stays in', do: "pstate('','clear',function(v,now){" + WELL + "v.where='garden';v.sick='cold';v.sickAt=now;v.well=now+2*86400000;},function(){bar('Its places');setTimeout(function(){line('The garden');},800);});1", after: LINE, ms: 4600 },
  { name: 'back in its room', do: "pstate('','none',function(v,now){" + WELL + "delete v.where;});1", after: LINE, ms: 3000 }
];

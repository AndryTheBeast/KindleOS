// The Companion's "How it is": its six levels, each word on its row's middle, the sheet's first
// rows and its last (28 Dec 2026: "Close to you" stood 100 px under its row's top and 104 over
// its foot at 140 % with larger targets).
// node tools/scene.js tools/scenes/petneeds.js --sample [--scale=1.4 --big --serif]
var USE = "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.pstate=function(at,fn,then){KOS.api('POST','/api/pet/clock',at?{at:at,feasts:false}:{feasts:false},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){again();if(then)setTimeout(then,1500);});});});};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;";
// each row: its word, the row's height, and how far the word's line, its title's and its end
// cell's middles are from the row's (px, + is lower)
var ROWS = "(function(){var r=document.querySelectorAll('#overlay .pt-how .row'),o=[],i;function mid(b){return (b.top+b.bottom)/2;}for(i=0;i<r.length;i++){var b=r[i].getBoundingClientRect(),e=r[i].querySelector('.r-end'),m=e.querySelector('.mid'),t=r[i].querySelector('.r-main'),x=r[i].querySelector('.r-ic');o.push((m.textContent+'').replace(/\\s+$/,'')+': row '+Math.round(b.top*10)/10+' +'+Math.round(b.height*10)/10+', word '+Math.round((mid(m.getBoundingClientRect())-mid(b))*10)/10+', cell '+Math.round((mid(e.getBoundingClientRect())-mid(b))*10)/10+' ('+Math.round(e.getBoundingClientRect().height)+'), main '+Math.round((mid(t.getBoundingClientRect())-mid(b))*10)/10+', icon '+(x?Math.round((mid(x.getBoundingClientRect())-mid(b))*10)/10:'-'));}return o.join(' | ');})()";
module.exports = [
  { name: 'its room, well', always: true, do: USE + "pstate('12:00',function(v,now){" + WELL + "});1", ms: 2600 },
  { name: 'how it is: the first rows', always: true, do: "document.querySelector('#view .pt-needs').click();1", after: ROWS, ms: 1100 },
  { name: 'how it is: the last rows', always: true, do: "var b=document.querySelector('#overlay .sheet-body')||document.querySelector('#overlay .sheet');b.scrollTop=b.scrollHeight;1", after: ROWS, ms: 900 },
  { name: 'its room, from Today with the keys up', do: "KOS.ui.closeSheet&&KOS.ui.closeSheet();KOS.shell.home();KOS.shell.launch('today');setTimeout(function(){document.querySelector('#view input').focus();setTimeout(function(){KOS.shell.launch('pet',null,{stack:true});},700);},900);1", ms: 2600 },
  { name: 'in need of everything', do: "KOS.ui.closeSheet&&KOS.ui.closeSheet();pstate('12:00',function(v,now){" + WELL + "v.food=v.rest=v.clean=v.fun=v.close=12;},function(){document.querySelector('#view .pt-needs').click();});1", after: ROWS, ms: 4200 }
];

// What is going on, in the top bar (ui/js/live.js): one thing, three, a long time, the list, the
// mark where the bar has no room, Quick settings with it, its page in Settings:
// node tools/scene.js tools/scenes/live.js --sample [--scale=1.4 --big --serif --theme=ink | --set='{"oneHand":"right"}']
var USE = "window.M=60000;window.ck=KOS.kv('clock');window.fo=KOS.kv('focus');window.run=function(m){ck.put('timer',{state:'run',total:m*M,end:Date.now()+m*M-2000,remain:0});};" +
  "window.three=function(){run(12);fo.put('state',{mode:'work',running:true,endAt:Date.now()+18*M-2000,remaining:18*M,length:25*M,cycle:0});ck.put('stopwatch',{run:true,start:Date.now()-4*M-5000,acc:0,laps:[],first:Date.now()-4*M});};" +
  // a recipe's step, an AI at work (no model: only what it would say of itself), a battery nearly empty (held, as the real reading comes in between)
  "window.step=function(m){ck.put('timer',{state:'run',total:m*M,end:Date.now()+m*M-2000,remain:0,cook:{id:'x',title:'Pancakes',step:2,by:1}});};window.asks=function(s){KOS.live.ai.set('gemini/1',{app:'gemini',title:'Trains to Porto',state:s,open:function(){}});};" +
  "window.low=function(b){clearInterval(window.lowT);window.own=window.own||KOS.util.clone(KOS.shell.status);if(!b)KOS.events.emit('system',window.own);else window.lowT=setInterval(function(){if(KOS.shell.status.battery!==b)KOS.events.emit('system',KOS.util.extend(KOS.util.clone(KOS.shell.status),{battery:b,charging:false,plugged:false}));},60);};";
var HAS = "(function(){var p=document.querySelector('#view > .page:last-child .bar .lv'),m=document.querySelector('#silk .sk-live');return p?p.textContent:m&&m.offsetWidth?'the mark':'nothing';})()";
module.exports = [
  { name: 'home, a timer', always: true, do: USE + "run(12);KOS.shell.home();1", after: HAS, ms: 1500 },
  { name: 'home, a long category', do: "KOS.settings.set('homeCategory','productivity');KOS.shell.home();1", after: HAS, ms: 1500 },
  { name: 'home, three things', do: "KOS.settings.set('homeCategory','all');three();KOS.shell.home();1", after: HAS, ms: 1500 },
  { name: 'the list', do: "KOS.live.sheet();1", ms: 900 },
  { name: 'quick settings', do: "KOS.ui.closeSheets();KOS.shell.quickSettings();1", ms: 900 },
  { name: 'notes', do: "KOS.ui.closeSheets();KOS.shell.launch('notes');1", after: HAS, ms: 1300 },
  { name: 'weather', do: "KOS.shell.launch('weather');1", after: HAS, ms: 1600 },
  { name: 'calendar', do: "KOS.shell.launch('calendar');1", after: HAS, ms: 1300 },
  { name: 'to-do', do: "KOS.shell.launch('todo');1", after: HAS, ms: 1300 },
  { name: 'journal', do: "KOS.shell.launch('journal');1", after: HAS, ms: 1300 },
  { name: 'library', do: "KOS.shell.launch('library');1", after: HAS, ms: 1900 },
  { name: 'companion', do: "KOS.shell.launch('pet');1", after: HAS, ms: 1900 },
  { name: 'calculator', do: "KOS.shell.launch('calculator');1", after: HAS, ms: 1300 },
  { name: 'clock, not its own', do: "KOS.shell.launch('clock');1", after: HAS, ms: 1300 },
  { name: 'two hours', do: "fo.put('state',null);ck.put('stopwatch',null);run(125);KOS.shell.launch('notes');1", after: HAS, ms: 1300 },
  { name: 'the last minute', do: "ck.put('timer',{state:'run',total:M,end:Date.now()+48000,remain:0});1", after: HAS, ms: 900 },
  { name: 'a cooking step', do: "step(8);KOS.shell.launch('notes');1", after: HAS, ms: 1500 },
  { name: 'an AI writes', do: "ck.put('timer',null);asks('writing');KOS.shell.launch('todo');1", after: HAS, ms: 1500 },
  { name: 'an AI has answered', do: "asks('done');KOS.shell.launch('weather');1", after: HAS, ms: 1600 },
  { name: 'a low battery', do: "KOS.live.ai.clear('gemini/1');low(12);KOS.shell.launch('todo');1", after: HAS, ms: 1700 },
  { name: 'all three on home', do: "step(8);asks('done');KOS.shell.home();1", after: HAS, ms: 1600 },
  { name: 'all three in the list', do: "KOS.live.sheet();1", ms: 900 },
  { name: 'nearly empty', do: "KOS.ui.closeSheets();KOS.live.ai.clear('gemini/1');ck.put('timer',null);low(4);KOS.shell.launch('calendar');1", after: HAS, ms: 1700 },
  { name: 'its page in settings', do: "low(0);KOS.shell.launch('settings',{section:'live',only:true});1", ms: 1300 },
  { name: 'home screen in settings', do: "KOS.shell.launch('settings',{section:'home',only:true});setTimeout(function(){var b=document.querySelector('#view .page:last-child .body');b.scrollTop=b.scrollHeight;},700);1", ms: 1700 },
  { name: 'nothing any more', do: "ck.put('timer',null);KOS.shell.home();1", after: HAS, ms: 1300 }
];

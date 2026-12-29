// Local AI (the chat with the computer's own AI), Settings › AI assistants and the brief in
// sentences: node tools/scene.js tools/scenes/computer.js [--scale=1.4 --big --serif --theme=ink]
// (the computer and its answers are made up here)
var READY = "{computer:{paired:true,ready:true,chosen:true,model:'Qwen 3.5 2B',by:'kosbridge',state:'asleep'},gemini:true,claude:true,only:false,week:{week:'2026-12-21',asked:{computer:[12,340]}},waiting:0}";
var STUB = "(function(){var g=KOS.get,p=KOS.post,a=KOS.api;window.__ai=" + READY + ";window.__slow=200;window.__job={text:'',length:0,done:true};window.__brief={day:'2099-01-01',on:true,text:'',fits:false};" +
  "window.__ways=[{id:'computer',name:'Local AI',to:'your computer, and no further'},{id:'gemini',name:'Gemini',to:'Google'},{id:'claude',name:'Claude',to:'your computer, and from there to Anthropic'}];" +
  "KOS.get=function(u,cb,o){" +
  "if(/^.api.ai(\\?|$)/.test(u))return void setTimeout(function(){cb(null,JSON.parse(JSON.stringify(window.__ai)))},30);" +
  "if(u==='/api/claude/status')return void cb(null,{paired:!!window.__ai.computer.paired,bridge:'192.168.1.20:8018'});" +
  "if(u==='/api/secrets/gemini')return void cb(null,{set:true,hint:'AIza…9xQ'});" +
  "if(u==='/api/ai/brief')return void cb(null,window.__brief);" +
  "if(u==='/api/ask')return g.call(KOS,u,function(e,d){if(d)d.ways=window.__ai.only?[window.__ways[0]]:window.__ways;cb(e,d);},o);" +
  "if(/^.api.ai.jobs/.test(u))return void setTimeout(function(){var j=window.__job;cb(null,typeof j==='function'?j():j)},window.__slow);" +
  "return g.apply(KOS,arguments);};" +
  "KOS.post=function(u,b,cb){if(u==='/api/ai/ask'||u==='/api/ask'){window.__sent=b;return void cb(null,{id:'j1',brain:'computer',name:'Local AI',model:'Qwen 3.5 2B'});}" +
  "if(u==='/api/ai/brief')return void setTimeout(function(){cb(null,window.__brief)},window.__slow);return p.apply(KOS,arguments);};" +
  "KOS.api=function(m,u,b,cb){if(/^.api.ai.jobs/.test(u))return cb&&cb(null,{});return a.apply(KOS,arguments);};KOS.ask.look();})();";
var NOW = 1798300000000;
var CHATS = "KOS.kv('computer').put('convos',[{id:'c1',title:'What is in my calendar this week?',updated:" + NOW + ",model:'Qwen 3.5 2B'},{id:'c2',title:'A rather long question about the lighthouse keepers of the coast and their lamps',updated:" + (NOW - 86400000) + ",model:'Qwen 3.5 2B'}]);" +
  "KOS.kv('computer').put('c-c1',{messages:[{role:'user',text:'What is in my calendar this week?',at:" + NOW + "},{role:'assistant',text:'From your Calendar: the **dentist** on Thursday at 09:30, and lunch with Rui on Friday at 13:00.',at:" + NOW + ",usage:{model:'Qwen 3.5 2B',here:true,from:'Calendar',secs:14}}," +
  "{role:'user',text:'And is it going to rain?',at:" + NOW + "},{role:'assistant',text:'I can’t see the forecast from here. The Weather app has it.',at:" + NOW + ",usage:{model:'Qwen 3.5 2B',here:true,from:'',secs:6}}]});";
function type(text) { return "(function(){var t=document.querySelector('#view .composer textarea');t.value='" + text + "';var e=document.createEvent('Event');e.initEvent('input',true,true);t.dispatchEvent(e);tap('Send');return 1})()"; }
var BACK = 'for(var i=0;i<8;i++){if(KOS.ui.hasOverlay()||document.querySelectorAll("#view .page").length>1)KOS.shell.back();}';
module.exports = [
  { name: 'no computer yet', do: STUB + "window.__ai={computer:{paired:false},gemini:false,claude:false,only:false,week:{asked:{}},waiting:0};KOS.kv('computer').del('convos');KOS.kv('computer').del('prefs');KOS.shell.launch('computer');1", ms: 1300 },
  { name: 'connected, no model there', do: "KOS.shell.home();window.__ai.computer={paired:true,ready:false,chosen:false,why:'The local AI isn’t set up yet: open kosbridge on the computer.',state:'asleep'};setTimeout(function(){KOS.shell.launch('computer')},300);1", ms: 1500 },
  { name: 'ready, no chats', do: "KOS.shell.home();window.__ai=" + READY + ";setTimeout(function(){KOS.shell.launch('computer')},300);1", ms: 1500 },
  { name: 'the model is starting', do: "window.__slow=300;window.__job={text:'',length:0,done:false,stage:'loading',ahead:0};tap('New chat');setTimeout(function(){" + type('Tell me of lamps') + "},500);1", ms: 1900 },
  { name: 'its turn', do: "window.__job={text:'',length:0,done:false,stage:'waiting',ahead:2};1", ms: 1200 },
  // (a first sentence is there and more is on its way: the owner had to guess whether it had ended, 28 Dec 2026)
  { name: 'still writing', do: "window.__n=0;window.__job=function(){return ++window.__n>1?{text:'',length:42,done:false,stage:'answering'}:{text:'A lamp is a light that is carried by hand.',length:42,done:false,stage:'answering'}};1", ms: 1700 },
  { name: 'answered', do: "window.__n=0;window.__job=function(){return ++window.__n>1?{text:'',length:118,done:true,model:'Qwen 3.5 2B'}:{text:' People hung one at the harbour, where the boats came home before dark.',length:118,done:false,stage:'answering'}};1", ms: 1900 },
  { name: 'a change asks first', do: "window.__n=0;window.__job=function(){return{text:'',length:0,done:true,tool:{name:'add_task',args:{text:'Buy milk',due:KOS.util.ymd(new Date(Date.now()+86400000))},change:true,from:'To-Do',doing:'Asking you to add a task'}}};" + type('Add milk to my to-do for tomorrow'), ms: 1900 },
  { name: 'away', do: "tap('Don’t');window.__job={text:'',length:0,done:true,error:'Your computer doesn’t answer: is it awake, with kosbridge open, on this Wi-Fi?'};1", ms: 1700 },
  // (a sentence of the Kindle's own: an event without a day; no model wrote it, and the line under it says so)
  { name: 'the Kindle asks for the day', do: "window.__job={text:'I can put that into your Calendar. Which day is it, and at what time?',length:69,done:true,brain:'kindle'};" + type('Add an event called Dinner with Ana'), ms: 1900 },
  // (an event with its end and its place; then the time put right, as the owner tried to on 28 Dec 2026)
  { name: 'an event with its end and its place', do: "KOS.kv('calendar').put('events',[]);window.__job={text:'',length:0,done:true,tool:{name:'add_event',args:{title:'Work',date:KOS.util.ymd(new Date(Date.now()+86400000)),time:'08:30',end:'19:30',location:'Lamp Works, Harbour Row'},change:true,from:'Calendar',doing:'Asking you to add an event'}};" + type('Can you add an event for tomorrow between 8:30 and 19:30? Name it work, it is located at Lamp Works, Harbour Row'), ms: 1900 },
  { name: 'added, in the Kindle’s own words', do: "tap('Add event');1", ms: 1500 },
  { name: 'the event put right', do: "window.__job={text:'',length:0,done:true,tool:{name:'change_event',args:{time:'09:00',end:'18:15'},change:true,from:'Calendar',doing:'Asking you to change the event'}};" + type('You set the time wrong its from 09:00 to 18:15'), ms: 2100 },
  { name: 'put right', do: "tap('Change event');1", ms: 1500 },
  { name: 'chats', do: BACK + "KOS.shell.home();" + CHATS + "setTimeout(function(){KOS.shell.launch('computer')},700);1", ms: 2100 },
  { name: 'a chat, with where it looked', do: "tap('What is in my calendar this week?');1", ms: 1300 },
  { name: 'its settings', do: BACK + "setTimeout(function(){KOS.shell.launch('computer');setTimeout(function(){var b=document.querySelector('#view .page:last-child [aria-label=\"Settings\"]');if(b)b.click()},600)},300);1", ms: 1900 },
  { name: 'settings, ai', do: BACK + "KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings',{section:'ai',only:true})},300);1", ms: 1700 },
  { name: 'settings, ai, the end', do: "(function(){var s=document.querySelector('#view .page:last-child').scroller||document.querySelector('#view .page:last-child .body');var p=document.querySelectorAll('#view .page');p=p[p.length-1];var e=p.querySelector('.scroll')||p.querySelector('.body');e.scrollTop=e.scrollHeight;return 1})()", ms: 700 },
  { name: 'settings, ai, asked and waiting', do: "window.__ai.waiting=2;window.__slow=200;window.__n=0;window.__job=function(){return ++window.__n>1?{text:'',length:60,done:true}:{text:'Hello, and good reading to you on this quiet evening.',length:60,done:false,stage:'answering'}};KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings',{section:'ai',only:true});setTimeout(function(){tap('Ask it a test question')},500)},300);1", ms: 2600 },
  { name: 'settings, ai, only my computer', do: "KOS.shell.home();window.__ai.only=true;KOS.settings.set('ai.only',true);KOS.ask.look();setTimeout(function(){KOS.shell.launch('settings',{section:'ai',only:true})},400);1", ms: 1900 },
  { name: 'settings, ai, the brief in sentences', do: "KOS.shell.home();window.__ai.only=false;KOS.settings.set({ai:{only:false},lockscreen:{brief:true,briefAI:true}});window.__brief={day:'2099-01-01',on:true,text:'Partly cloudy, up to 15°. The dentist is at 09:30, and 2 tasks are due.',fits:true};KOS.ask.look();setTimeout(function(){KOS.shell.launch('settings',{section:'ai',only:true});setTimeout(function(){var p=document.querySelectorAll('#view .page');p=p[p.length-1];var e=p.querySelector('.scroll')||p.querySelector('.body');e.scrollTop=e.scrollHeight},700)},400);1", ms: 2300 },
  { name: 'lock screen, the brief in sentences', do: "KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings',{section:'lockscreen',only:true});setTimeout(function(){var l=document.querySelectorAll('#view .row .r-title'),i;for(i=0;i<l.length;i++)if(l[i].textContent==='In sentences')l[i].scrollIntoView()},900)},400);1", ms: 2600 },
  { name: 'ask, three to choose from', do: "KOS.settings.set({lockscreen:{brief:false,briefAI:false}});KOS.shell.home();setTimeout(function(){KOS.ask.open('A light burned in it, and the boats ran home before dark.','The harbour, chapter 3')},400);1", ms: 1700 }
];
module.exports.STUB = STUB; module.exports.READY = READY; // (for computer-memory.js)

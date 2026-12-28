// "Ask <name>": the Companion in Find's place, one picture after another:
// node tools/scene.js tools/scenes/petask.js --sample [--scale=1.4 --big --serif --theme=ink]
// (Nothing typed; what is on tomorrow and today; notes by a word, tasks due,
// what was written last week, somebody; a word's meaning; a sum; a sentence
// with something to do; spoken to; asleep at night; kept to its room.)
var USE =
  "window.pst=function(at,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:at,feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){if(v){fn(v,c.now);}KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.changed();KOS.pet.ask(function(){if(then){then();}});});});});};" +
  "window.set=function(patch,then){KOS.settings.set(patch,function(){if(then){then();}});};" +
  "window.find=function(){KOS.shell.home(true);setTimeout(function(){KOS.shell.openFind();},400);};" +
  "window.ask=function(t){var q=document.querySelector('#view .page:last-child .search input');q.value=t;var e=document.createEvent('Event');e.initEvent('input',true,true);q.dispatchEvent(e);};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;";
var SAID = "(function(){var p=document.querySelector('#view .page:last-child'),l=p.querySelector('.ask-says'),g=p.querySelectorAll('.find-res .section-title'),o=[],i;for(i=0;i<g.length;i++){o.push(g[i].textContent+' '+g[i].nextSibling.querySelectorAll('.row').length);}" +
  "return (document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,24)+' | '+(l&&l.offsetHeight?l.textContent:'(no line)')+' | '+o.join(', ');})()";
function q(name, text, ms) { return { name: name, do: "ask(" + JSON.stringify(text) + ");1", after: SAID, ms: ms || 1500 }; }
module.exports = [
  { name: 'Ask Pip: nothing typed', always: true, do: USE + "set({pet:{quiet:false,find:true}},function(){pst('12:00',function(v,now){" + WELL + "},function(){find();});});1", after: SAID, ms: 4200 },
  q('What is on tomorrow', 'what\u2019s tomorrow'),
  q('Good morning: today', 'good morning'),
  q('Notes by a word', 'notes about lisbon'),
  q('What is due', 'what is due?'),
  q('What I wrote last week', 'what did I write last week'),
  q('Somebody', 'anything with maria'),
  q('This week', 'this week'),
  q('Nothing for it', 'notes from 2019'),
  q('A word\u2019s meaning', 'what does quay mean', 2600),
  q('Who somebody was', 'who was thoreau', 2600),
  q('A sum', '12*7'),
  q('Something to do', 'remind me to call mum friday', 2600),
  q('A word alone', 'harbour', 2600),
  q('Spoken to', 'how are you?'),
  q('What it can do', 'what can you do'),
  { name: 'Asleep at night', do: "pst('23:40',function(v,now){" + WELL + "v.seen=v.touched=now-3*3600000;},function(){ask('hello');});1", after: SAID, ms: 3200 },
  { name: 'Asleep: looking works', do: "ask('tasks due');1", after: SAID, ms: 1500 },
  { name: 'Kept to its room: Find as ever', do: "set({pet:{find:false}},function(){ask('lisbon');});1", after: SAID, ms: 2200 },
  { name: 'back as it was', do: "set({pet:{quiet:false,today:true,focus:true,habits:true,journal:false,weather:true,find:true,reader:true,foot:false}},function(){pst('12:00',function(v,now){" + WELL + "},function(){KOS.shell.home(true);});});1", after: "1", ms: 2600, hidden: true }
];

// The Companion's own voice, and what it was told, where it is asked:
// node tools/scene.js tools/scenes/petvoice.js --sample [--scale=1.4 --big --serif --theme=ink]
// (The row "What do you think, Pip?" with who would write the answer; its
// line while it thinks; its answer in two sentences with who wrote it; the
// row for this Kindle's own model; "remember that …" as a row to tap; a
// question answered with what it was told; and Settings › Companion › Its
// voice with each of the three choices and the line that says what is
// missing. The model's answer is the scene's own: no computer is asked.)
var USE =
  "window.pst=function(at,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:at,feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){if(v){fn(v,c.now);}KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.changed();KOS.pet.ask(function(){if(then){then();}});});},null);});};" +
  "window.set=function(patch,then){KOS.settings.set(patch,function(){if(then){then();}});};" +
  "window.find=function(){KOS.shell.home(true);setTimeout(function(){KOS.shell.openFind();},400);};" +
  "window.ask=function(t){var q=document.querySelector('#view .page:last-child .search input');q.value=t;var e=document.createEvent('Event');e.initEvent('input',true,true);q.dispatchEvent(e);};" +
  "window.tapRow=function(l){var r=document.querySelectorAll('#view .page:last-child .find-res .row'),i;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].click();return true;}}return false;};" +
  "window.seg=function(l){var b=document.querySelectorAll('#view .seg.col button'),i;for(i=0;i<b.length;i++){if(b[i].textContent===l){b[i].click();return true;}}return false;};" +
  "window.toSeg=function(){var b=document.querySelector('#view .page .body'),e=document.querySelector('#view .seg.col');if(b&&e){b.scrollTop+=e.getBoundingClientRect().top-b.getBoundingClientRect().top-90;}};" +
  // which models there are, and what one of them says, are the scene's own
  "window.CAN={kindle:true,computer:true};window.VOICE='computer';" +
  "if(!window.kget){window.kget=KOS.get;KOS.get=function(p,cb){if(/^\\/api\\/pet\\/voice/.test(p)){return setTimeout(function(){cb(null,{voice:window.VOICE,can:window.CAN});},30);}return window.kget.apply(KOS,arguments);};}" +
  "if(!window.kpet){window.kpet=KOS.ask.pet;KOS.ask.pet=function(text,part,done){window.sayNow=function(){done('','Snow is the sky going quiet. I would like to walk in it with you, and then come home and read.',{by:window.VOICE,name:'x'});};return function(){};};}" +
  "window.knowsPut=function(told,then){var l=[],i;for(i=0;i<told.length;i++){l.push({id:i+1,text:told[i],at:1});}KOS.api('PUT','/api/kv/pet/knows',{told:l,next:told.length+1},function(){KOS.petask.untold();then();});};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;delete v.struck;";
var SAID = "(function(){var p=document.querySelector('#view .page:last-child'),l=p.querySelector('.ask-says'),g=p.querySelectorAll('.find-res .section-title'),o=[],i;for(i=0;i<g.length;i++){o.push(g[i].textContent+' '+g[i].nextSibling.querySelectorAll('.row').length);}" +
  "return (document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,24)+' | '+(l&&l.offsetHeight?l.textContent:'(no line)')+' | '+o.join(', ');})()";
var NOTE = "(function(){var s=document.querySelector('#view .seg.col'),on=s&&s.querySelector('button.on');return (on?on.textContent:'(none)')+' | '+(s&&s.nextSibling?s.nextSibling.textContent:'(no line)');})()";
var COMPANION = "KOS.shell.home(true);setTimeout(function(){KOS.shell.launch('settings',{section:'companion',only:true});setTimeout(toSeg,1500);},400);";
module.exports = [
  { name: 'a row to tap: What do you think, Pip?', always: true, do: USE + "set({pet:{quiet:false,find:true,voice:'computer'}},function(){knowsPut([],function(){pst('12:00',function(v,now){" + WELL + "},function(){find();setTimeout(function(){ask('what do you think of snow');},1800);});});});1", after: SAID, ms: 5200 },
  { name: 'it thinks', do: "tapRow('What do you think');1", after: SAID, ms: 1500 },
  { name: 'its answer, and who wrote it', do: "window.sayNow();1", after: SAID, ms: 1500 },
  { name: 'this Kindle\u2019s own model: the row says how long', do: "window.VOICE='kindle';set({pet:{voice:'kindle'}},function(){find();setTimeout(function(){ask('what do you think of snow');},1800);});1", after: SAID, ms: 4600 },
  { name: 'its answer by this Kindle\u2019s model', do: "tapRow('What do you think');setTimeout(function(){window.sayNow();},700);1", after: SAID, ms: 2200 },
  { name: 'remember that \u2026: a row to tap', do: "ask('remember that my grandmother Wilhelmina bakes an apple cake every Sunday');1", after: SAID, ms: 2200 },
  { name: 'what it was told answers first', do: "knowsPut(['I like rain on the roof','My grandmother Wilhelmina lives in a small house by the sea and bakes an apple cake with cinnamon every single Sunday afternoon in winter'],function(){ask('rain and my grandmother');});1", after: SAID, ms: 2600 },
  { name: 'what do you know about me', do: "ask('what do you know about me');1", after: SAID, ms: 2200 },
  { name: 'Settings: its voice, by its own rules', do: "window.CAN={kindle:false,computer:false};set({pet:{voice:'rules'}},function(){" + COMPANION + "});1", after: NOTE, ms: 4200 },
  { name: 'Settings: this Kindle\u2019s model, and none here yet', do: "seg('This Kindle\u2019s model');setTimeout(toSeg,300);1", after: NOTE, ms: 1500 },
  { name: 'Settings: your computer\u2019s model, and none connected', do: "seg('Local AI');setTimeout(toSeg,300);1", after: NOTE, ms: 1500 },
  { name: 'back as it was', do: "KOS.get=window.kget;window.kget=null;KOS.ask.pet=window.kpet;window.kpet=null;knowsPut([],function(){set({pet:{quiet:false,today:true,focus:true,habits:true,journal:false,weather:true,find:true,reader:true,foot:false,voice:'rules'}},function(){pst('12:00',function(v,now){" + WELL + "},function(){KOS.shell.home(true);});});});1", after: "1", ms: 2600, hidden: true }
];

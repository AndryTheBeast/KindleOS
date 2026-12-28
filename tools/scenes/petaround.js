// The Companion around the OS, one place after another:
// node tools/scene.js tools/scenes/petaround.js --sample [--scale=1.4 --big --serif]
// (Home's widget in each state it has; Today's section; Focus before, during
// and after a session; Habits with none, some and all done; the Journal's
// question; Weather's line; Settings › Companion, with Quiet; About's row;
// the lock screen's "Pet" card in Settings. The pet's clock is the test's.)
var USE =
  // the pet as it is kept, changed by fn(v, now) at `at` o'clock; then what the OS knows of it is asked anew
  "window.pst=function(at,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:at,feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){if(v){fn(v,c.now);}KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.ask(function(){if(then){then();}});});});});};" +
  "window.homeAgain=function(){KOS.shell.launch('clock');setTimeout(function(){KOS.shell.home(true);},500);};" +
  "window.app=function(id,params){KOS.shell.home(true);setTimeout(function(){KOS.shell.launch(id,params);},400);};" +
  "window.set=function(patch,then){KOS.settings.set(patch,function(){if(then){then();}});};" +
  "window.end=function(){var b=document.querySelector('#view .page .body');if(b){b.scrollTop=b.scrollHeight;}};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return;}}},600);return;}b[b.length-1].click();};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button, #view button'),i;for(i=b.length-1;i>=0;i--){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.tick=function(n){var c=document.querySelectorAll('#view .hb-row .check'),i;for(i=0;i<c.length&&i<n;i++){if(!/\\bon\\b/.test(c[i].className)){c[i].click();}}};" +
  "window.sw=function(title){var r=document.querySelectorAll('#view .row'),i;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent===title){r[i].querySelector('.switch').click();return true;}}return false;};" +
  "window.seg=function(l){var b=document.querySelectorAll('#view .seg button'),i;for(i=0;i<b.length;i++){if(b[i].textContent===l){b[i].click();return true;}}return false;};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;if(window.h0){v.hatched=window.h0;v.warm=6;}";
var ALL = "{homeWidgets:true,homeWidgetIds:['weather','pet','tasks'],pet:{quiet:false,today:true,focus:true,habits:true,journal:true,weather:true}}";
var WID = "(function(){var w=document.querySelector('#view .widget[data-widget=\"pet\"]');return w?w.textContent:'no widget';})()";
var PETLINE = function (sel) { return "(function(){var e=document.querySelector('" + sel + "');return e?e.textContent+' | '+(e.offsetHeight?'shown':'hidden'):'none';})()"; };
var PAGE = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+document.querySelectorAll('#view .row').length+' rows'";
var SHEET = "(document.querySelector('#overlay .sheet, #overlay .dialog')||{}).textContent";
function home(name, at, more) { return { name: name, do: "pst('" + at + "',function(v,now){" + WELL + more + "},homeAgain);1", after: WID, ms: 3200 }; }
module.exports = [
  { name: 'Home: its widget, content', always: true, do: USE + "set(" + ALL + ",function(){pst('12:00',function(v,now){" + WELL + "},homeAgain);});1", after: WID, ms: 4200 },
  home('Home: hungry', '12:00', "v.food=6;"),
  home('Home: asleep at night', '23:30', "v.seen=v.touched=now-3*3600000;"),
  home('Home: an egg', '12:00', "window.h0=v.hatched;v.hatched=0;v.warm=2;"),
  { name: 'Home: Quiet', do: "set({pet:{quiet:true}},function(){pst('12:00',function(v,now){" + WELL + "},homeAgain);});1", after: WID, ms: 3600 },
  { name: 'Home: the Companion asks for the PIN', do: "set({pet:{quiet:false}},function(){KOS.appLock.hasPin=true;KOS.settings.apply({appLock:{apps:['pet']}});homeAgain();});1", after: WID, ms: 2600 },
  { name: 'Today: its section', do: "KOS.appLock.hasPin=false;KOS.settings.apply({appLock:{apps:[]}});pst('12:00',function(v,now){" + WELL + "},function(){app('today');});1", after: PETLINE('#view .td-sec + .list'), ms: 3200 },
  { name: 'Focus: before a session', do: "app('focus');1", after: PETLINE('#view .fo-pet'), ms: 2400 },
  { name: 'Focus: it works beside you', do: "btn('Start');1", after: PETLINE('#view .fo-pet'), ms: 1600 },
  { name: 'Focus: paused', do: "btn('Pause');1", after: PETLINE('#view .fo-pet'), ms: 1600 },
  { name: 'Focus: a break', do: "btn('Skip');1", after: PETLINE('#view .fo-pet'), ms: 1600 },
  { name: 'Habits: none done', do: "app('habits');1", after: PETLINE('#view .hb-pet'), ms: 2600 },
  { name: 'Habits: one done', do: "tick(1);1", after: PETLINE('#view .hb-pet'), ms: 1600 },
  { name: 'Habits: all done', do: "tick(99);1", after: PETLINE('#view .hb-pet'), ms: 2000 },
  { name: 'Journal: it asks', do: "app('journal');1", after: PETLINE('#view .jr-pt'), ms: 2600 },
  { name: 'Weather: what it makes of the day', do: "app('weather');1", after: PETLINE('#view .wx-pet'), ms: 3600 },
  { name: 'Settings: Companion', do: "app('settings',{section:'companion',only:true});1", after: PAGE, ms: 2600 },
  { name: 'Settings: Companion, its end', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'Settings: Quiet', do: "sw('Quiet');1", after: PAGE, ms: 1600 },
  { name: 'Settings: the lock screen, Pet', do: "sw('Quiet');set({lockscreen:{widget:'pet',style:'tab'}},function(){app('settings',{section:'lockscreen',only:true});});1", after: PAGE, ms: 4600 },
  { name: 'Settings: the lock screen, its card', do: "var s=document.querySelectorAll('#view .seg'),i;for(i=0;i<s.length;i++){if(/Pet/.test(s[i].textContent)){s[i].scrollIntoView();}}1", after: PAGE, ms: 1600 },
  { name: 'About: around KindleOS', do: "app('pet');setTimeout(function(){bar('About');},2400);1", after: SHEET, ms: 4600 },
  { name: 'back as it was', do: "KOS.ui.closeSheets();set({homeWidgetIds:['weather','agenda','tasks'],lockscreen:{widget:'quote'},pet:{quiet:false,today:true,focus:true,habits:true,journal:false,weather:true}},function(){KOS.api('POST','/api/pet/clock',{reset:true},function(){KOS.shell.home(true);});});1", after: WID, ms: 2600 }
];

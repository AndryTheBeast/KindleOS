// The Companion's collection book and its feast days, one after another:
// node tools/scene.js tools/scenes/petbook.js --sample [--scale=1.4 --big --serif]
// (its book in the bar: album, growth, collection; the collection of a new
// one and a full one down to its end; About with the owner's birthday, the
// days of a month to tap and the twelve months; a cake in every place
// on a birthday, a hundredth day, a feast day's leaves, About in the Kids
// profile, a book that does not open. The pet's clock is the test's: the
// feast days are days of the calendar, whatever day this runs on.)
var USE = "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu button, #overlay .sheet button, #overlay .row');for(var i=0;i<m.length;i++){if((m[i].textContent||'').replace(/\\s+/g,' ').indexOf(l)>=0){m[i].click();return;}}},500);return;}b[b.length-1].click();};" +
  // a row of what is open on top (a sheet, or the page), by the beginning of its title
  "window.row=function(l){var r=document.querySelectorAll('#overlay .row'),i;if(!r.length){r=document.querySelectorAll('#view .row');}for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].click();return true;}}return false;};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button'),i;for(i=0;i<b.length;i++){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.cell=function(n){var c=document.querySelectorAll('#overlay .pk td'),i;for(i=0;i<c.length;i++){if(c[i].textContent===String(n)&&!/other|gap/.test(c[i].className)){c[i].click();return true;}}return false;};" +
  // a line of the menu on top, by the beginning of its words
  "window.item=function(l){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return true;}}return false;};" +
  "window.shut=function(){KOS.ui.closeSheets();};" +
  // the pet as it is kept, changed by fn(v, now) at noon of a day of the calendar (y, m, d), with the feast days on or put aside, and its page opened anew
  "window.bstate=function(day,feasts,sky,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:'12:00',feasts:!!feasts,sky:sky||'none'},function(e,c){var add=day?new Date(day[0],day[1]-1,day[2],12,0,0).getTime()-c.now:0;KOS.api('POST','/api/pet/clock',{add:add},function(e1,c1){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c1.now);KOS.api('PUT','/api/kv/pet/state',v,function(){(then||again)();});});});});};" +
  "window.end=function(){var b=document.querySelector('#view .page .body');if(b){b.scrollTop=b.scrollHeight;}};" +
  "window.day9=function(y,m,d){return new Date(y,m-1,d,9,0,0).getTime();};";
// looked after a moment ago, and well
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;";
var NEW = "v.own=[];v.on={};v.tastes={};v.toys={};v.been=[];v.skies=[];v.seasons=[];v.feasts=[];delete v.yours;delete v.where;";
var FULL = "v.own=['cap','party','nightcap','flower','straw','beanie','tophat','wizard','crown','square','winged','halfmoon','monocle','bell','kerchief','key','scarf','garland','stripes','dots','checks','stars','waves','rugstripes','rugdots','rugstar','cactus','globe','clock','cup','curtains','box','lights','blocks','kite','teddy'];" +
  "v.tastes={porridge:1,soup:1,fish:1,pancakes:1,pizza:1,sandwich:1,apple:1,berries:1,carrot:1,banana:1,melon:1,mushroom:1,nuts:1,cheese:1,seeds:1,cake:1,honey:1,biscuit:1};v.toys={ball:2,peekaboo:2,blocks:2,kite:2,teddy:2};" +
  "v.been=['room','kitchen','bath','garden','library'];v.skies=['clear','cloud','fog','rain','snow','storm'];v.seasons=['spring','summer','autumn','winter'];v.feasts=['yours','its','days','newyear'];";
var LINE = "document.querySelector('#view .pt-line').textContent+' | '+document.querySelector('#view .pt-room').getAttribute('data-place')+' | '+document.querySelector('#view .pt-room').getAttribute('data-mood')";
var SHEET = "(document.querySelector('#overlay .sheet')||{}).textContent";
var PAGE = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+document.querySelectorAll('#view .list.boxed .row').length+' rows'";
// a birthday seen in a place: the leaves' line has had its turn (two looks), then the cake's line
function feast(name, day, more, sky) {
  return { name: name, do: "bstate(" + JSON.stringify(day) + ",true,'" + (sky || 'none') + "',function(v,now){" + WELL + more + "},function(){KOS.get('/api/pet?w=984&h=804',function(){KOS.api('POST','/api/pet/clock',{add:60000},function(){again();});});});1", after: LINE, ms: 4200 };
}
var YEAR = "v.hatched=v.egg=day9(2026,5,10);v.aged='';v.paid={};";
module.exports = [
  { name: 'its room on a day like others: the book in the bar', always: true, do: USE + "bstate([2027,5,10],false,'none',function(v,now){" + WELL + NEW + "v.hatched=v.egg=day9(2027,5,9);v.aged='';});1", after: LINE, ms: 3600 },
  { name: 'its book: album, growth, collection', do: "bar('Its book');1", after: SHEET, ms: 1600 },
  { name: 'the collection of a new one', do: "item('Collection');1", after: PAGE, ms: 2200 },
  { name: 'the collection of a new one, its end', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'About: no birthday told', do: "KOS.shell.back();setTimeout(function(){bar('About');},900);1", after: SHEET, ms: 2600 },
  { name: 'Your birthday: the days of a month', do: "row('Your birthday');1", after: SHEET, ms: 1800 },
  { name: 'Your birthday: the twelve months', do: "document.querySelector('#overlay .pk-said').click();1", after: SHEET, ms: 1200 },
  { name: 'February: 29 days', do: "document.querySelectorAll('#overlay .pk td')[1].click();1", after: SHEET, ms: 1200 },
  { name: 'the 14th tapped: it will remember', do: "cell(14);1", after: LINE, ms: 2200 },
  { name: 'About: the birthday told', do: "bar('About');1", after: SHEET, ms: 1600 },
  { name: 'Your birthday again: the day marked, and Forget it', do: "row('Your birthday');1", after: SHEET, ms: 1800 },
  { name: 'forgotten again', do: "btn('Forget it');1", after: LINE, ms: 2200 },
  { name: 'a full collection', do: "bstate([2027,5,10],false,'none',function(v,now){" + WELL + FULL + "v.hatched=v.egg=day9(2025,12,1);v.aged='';v.yours='03-14';},function(){again();setTimeout(function(){bar('Its book');setTimeout(function(){item('Collection');},900);},2600);});1", after: PAGE, ms: 6200 },
  { name: 'a full collection, its end', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'the book of a wise one', do: "KOS.shell.back();setTimeout(function(){bar('Its book');},900);1", after: SHEET, ms: 2600 },
  { name: 'About a wise one, a birthday told', do: "shut();setTimeout(function(){bar('About');},500);1", after: SHEET, ms: 2200 },
  { name: 'a collection that does not open', do: "shut();window.kget=KOS.get;KOS.get=function(p,cb){if(/pet\\/collection/.test(p)){return setTimeout(function(){cb(new Error('The Kindle is busy'));},50);}return window.kget.apply(KOS,arguments);};bar('Its book');setTimeout(function(){item('Collection');},900);1", after: "document.querySelector('#view').textContent.replace(/\\s+/g,' ').slice(0,120)", ms: 2800 },
  feast('its birthday: a cake in its room', [2027, 5, 10], YEAR + "delete v.where;delete v.yours;"),
  feast('its owner\u2019s birthday: a cake in the garden', [2027, 5, 10], "v.hatched=v.egg=day9(2027,5,1);v.aged='';v.paid={};v.yours='05-10';v.where='garden';", 'clear'),
  feast('both birthdays: a cake in the kitchen', [2027, 5, 10], YEAR + "v.yours='05-10';v.where='kitchen';"),
  feast('a cake in the bathroom', [2027, 5, 10], YEAR + "v.where='bath';"),
  feast('a cake in the library', [2027, 5, 10], YEAR + "v.where='library';"),
  feast('a cake in the snow', [2028, 1, 14], "v.hatched=v.egg=day9(2027,1,14);v.aged='';v.paid={};v.where='garden';", 'snow'),
  feast('its birthday, things on and in its room', [2027, 5, 10], YEAR + "delete v.where;v.on={hat:'party',glasses:'square',neck:'garland',wall:'stars',rug:'rugstar',shelf:'globe',window:'lights',toy:'teddy'};"),
  feast('a hundredth day: a word, and no cake', [2027, 5, 10], "v.hatched=v.egg=day9(2027,1,30);v.aged='';v.paid={};delete v.where;v.on={};delete v.yours;"),
  feast('New Year\u2019s Day', [2028, 1, 1], "v.hatched=v.egg=day9(2027,12,20);v.aged='';v.paid={};delete v.where;"),
  { name: 'the first look of a feast day: its leaves', do: "bstate([2027,5,10],true,'none',function(v,now){" + WELL + YEAR + "delete v.where;});1", after: LINE, ms: 3600 },
  { name: 'the leaves of a feast day', do: "bar('Its things');setTimeout(function(){bar('Leaves');},1600);1", after: PAGE, ms: 4200 },
  { name: 'About in the Kids profile: nothing of its owner\u2019s', do: "KOS.shell.back();KOS.settings.apply({kids:{on:true,apps:['clock','pet']}});setTimeout(function(){again();setTimeout(function(){bar('About');},2200);},600);1", after: SHEET, ms: 4600 },
  { name: 'back as it was', do: "shut();KOS.get=window.kget||KOS.get;KOS.settings.apply({kids:{on:false}});bstate(null,false,'none',function(v,now){" + WELL + "delete v.where;});1", after: LINE, ms: 3600 }
];

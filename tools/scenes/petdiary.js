// The Companion's diary and the page of what it knows about its owner:
// node tools/scene.js tools/scenes/petdiary.js --sample [--scale=1.4 --big --serif]
// (its book with the diary as its first line; the diary of the first day, of
// seventy days with "On this day" and a Sunday's letter, down to its end; a
// page's menu and the question before it is torn out; an empty diary; About
// with the line to the page; what it knows with nothing, with every kind of
// line and three sentences told, the question before a line is struck out,
// what is struck out below, and forty sentences down to the last. The pet's
// clock is the test's, at noon of a day of the calendar.)
var USE = "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu button, #overlay .sheet button, #overlay .row');for(var i=0;i<m.length;i++){if((m[i].textContent||'').replace(/\\s+/g,' ').indexOf(l)>=0){m[i].click();return;}}},500);return;}b[b.length-1].click();};" +
  "window.row=function(l){var r=document.querySelectorAll('#overlay .row'),i;if(!r.length){r=document.querySelectorAll('#view .row');}for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].click();return true;}}return false;};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button, #view .page button'),i;for(i=0;i<b.length;i++){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.item=function(l){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return true;}}return false;};" +
  "window.shut=function(){KOS.ui.closeSheets();};" +
  "window.end=function(){var b=document.querySelector('#view .page .body');if(b){b.scrollTop=b.scrollHeight;}};" +
  "window.to=function(sel){var b=document.querySelector('#view .page .body'),e=document.querySelector(sel);if(b&&e){b.scrollTop+=e.getBoundingClientRect().top-b.getBoundingClientRect().top-12;}};" +
  "window.ymd=function(ms){return KOS.util.ymd(KOS.time.of(ms));};" +
  // the pet as it is kept, changed by fn(v, now) at noon of a day of the calendar, then(now)
  "window.dstate=function(day,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:'12:00',feasts:false,tips:false,sky:window.SKY},function(e,c){var add=new Date(day[0],day[1]-1,day[2],12,0,0).getTime()-c.now;KOS.api('POST','/api/pet/clock',{add:add},function(e1,c1){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c1.now);KOS.api('PUT','/api/kv/pet/state',v,function(){then(c1.now);});});});});};" +
  // its diary written by hand: make(now) gives the pages, the oldest first
  "window.written=function(pages,then){KOS.api('PUT','/api/kv/pet/diary',{pages:pages},function(){KOS.get('/api/pet/diary',function(){then();});});};" +
  "window.seventy=function(now){var out=[{day:ymd(new Date(2026,4,16,12).getTime()),text:'A year ago today you gave me my first cap. I wore it to bed.'}],i;for(i=70;i>=1;i--){out.push({day:ymd(now-i*86400000),text:i===7?'A week ago we read forty pages, and I did not want you to stop.':i%3===0?'You fed me porridge and we read '+(i+3)+' pages of \\u201CThe Wind in the Willows\\u201D together. I won at noughts and crosses, twice. It snowed over the garden.':i%3===1?'A quiet day. You looked in, and that was enough.':'A bath today! I am clean behind the ears. You tucked me in at 21:10.',letter:KOS.time.of(now-i*86400000).getDay()===0?'Dear Ana,\\nI saw you on 6 of the 7 days of this week.\\nWe read 84 pages together.\\nYou fed me 9 times and washed me twice.\\nNext week I should like to see the garden in the rain.\\nYours, Pip':undefined});}return out;};" +
  "window.knowsPut=function(told,then){var l=[],i;for(i=0;i<told.length;i++){l.push({id:i+1,text:told[i],at:1});}KOS.api('PUT','/api/kv/pet/knows',{told:l,next:told.length+1},function(){then();});};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;";
var NEW = "v.hatched=v.egg=now-3600000;v.aged='';delete v.today;delete v.tornDay;delete v.struck;delete v.readsAt;delete v.looksAt;delete v.yours;v.diaryN=0;";
var KNOWN = "v.yours='03-14';v.readsAt=[0,10,90,0];v.looksAt=[14,2,1,0];v.read=v.read||{};v.read.book={path:'/b/emma.epub',title:'Emma',percent:42,at:now};" +
  "v.read.words=[{w:'vex',g:'to annoy',from:'Emma',at:now},{w:'quay',g:'a landing place',from:'Emma',at:now,right:5},{w:'ell',g:'a measure',from:'Emma',at:now}];v.scores={rps:{played:7,won:3},ttt:{played:2}};";
var SHEET = "(document.querySelector('#overlay .sheet')||document.querySelector('#overlay .dialog')||{}).textContent";
var PAGE = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+document.querySelectorAll('#view .pt-day').length+' cards, '+document.querySelectorAll('#view .list.boxed .row').length+' rows'";
var SETTINGS = "KOS.settings.set({owner:'Ana',clock24h:true,notify:{quiet:true,quietFrom:'22:30',quietTo:'06:15'},pet:{suggestKinds:{backup:false}}},function(){});";
var OPEN = "function(){again();setTimeout(function(){bar('Its book');setTimeout(function(){item('Diary');},900);},2600);}";
var KNOWS = "function(){again();setTimeout(function(){bar('About');setTimeout(function(){row('What I know about you');},900);},2600);}";
var TOLD = "['My sister is called Ana.','I like tea more than coffee','My grandmother Wilhelmina lives in a small house by the sea and bakes an apple cake with cinnamon every single Sunday afternoon in winter']";
var FORTY = "(function(){var l=[],i;for(i=1;i<=40;i++){l.push('Thing number '+i+' that I told my pet about myself.');}return l;})()";
module.exports = [
  { name: 'the first day: its book begins with the diary', always: true, do: USE + "KOS.settings.set({owner:'',notify:{quiet:false}},function(){});dstate([2027,5,16],function(v,now){" + WELL + NEW + "v.today={day:ymd(now),n:{looks:1,fed:1,pages:12,minutes:15,games:2,'play:rps':2,'lost:rps':2},got:['hatched','ate:porridge','book:The Wind in the Willows']};},function(){KOS.api('PUT','/api/kv/pet/diary',{pages:[]},function(){KOS.api('PUT','/api/kv/pet/knows',{},function(){again();setTimeout(function(){bar('Its book');},2600);});});});1", after: SHEET, ms: 5200 },
  { name: 'the diary of the first day', do: "item('Diary');1", after: PAGE, ms: 2200 },
  { name: 'seventy days: on this day, and day by day', do: "KOS.shell.back();dstate([2027,5,16],function(v,now){" + WELL + "v.hatched=v.egg=now-400*86400000;v.aged='';v.today={day:ymd(now),n:{looks:1,fed:1,washed:1},got:['ate:soup','sky:rain']};},function(now){written(seventy(now)," + OPEN + ");});1", after: PAGE, ms: 7200 },
  { name: 'a Sunday\u2019s letter under its day', do: "to('#view .pt-letter');1", after: PAGE, ms: 1200 },
  { name: 'the thirtieth, and Earlier days', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'all of them, down to the page of a year ago', do: "btn('Earlier days');setTimeout(function(){btn('Earlier days');setTimeout(end,1500);},1500);1", after: PAGE, ms: 4600 },
  { name: 'a page\u2019s menu', do: "var c=document.querySelectorAll('#view .pt-day[data-day]');c[c.length-2].click();1", after: SHEET, ms: 1400 },
  { name: 'tear this page out?', do: "item('Tear this page out');1", after: SHEET, ms: 1400 },
  { name: 'nothing written yet', do: "btn('Cancel');KOS.shell.back();dstate([2027,5,16],function(v,now){" + WELL + "delete v.today;v.tornDay=ymd(now);v.diaryN=0;if(v.read){delete v.read.words;delete v.read.book;}delete v.scores;},function(){written([]," + OPEN + ");});1", after: PAGE, ms: 7200 },
  { name: 'About: the line to what it knows', do: "KOS.shell.back();setTimeout(function(){bar('About');},900);1", after: SHEET, ms: 2600 },
  { name: 'it knows nothing yet', do: "row('What I know about you');1", after: PAGE, ms: 2200 },
  { name: 'what it knows: every kind of line, and three sentences told', do: "KOS.shell.back();window.SKY='rain';" + SETTINGS + "dstate([2027,5,16],function(v,now){" + WELL + KNOWN + "},function(){knowsPut(" + TOLD + "," + KNOWS + ");});1", after: PAGE, ms: 8200 },
  { name: 'what it knows, its end', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'strike it out?', do: "document.querySelector('#view .row[data-kind=\"words\"]').click();1", after: SHEET, ms: 1400 },
  { name: 'three struck out, below', do: "btn('Strike out');setTimeout(function(){KOS.api('POST','/api/pet/knows',{strike:'name'},function(){KOS.api('POST','/api/pet/knows',{strike:'reads'},function(){KOS.shell.back();setTimeout(function(){bar('About');setTimeout(function(){row('What I know about you');setTimeout(end,1500);},900);},900);});});},900);1", after: PAGE, ms: 6200 },
  { name: 'forty sentences told: no field for more', do: "KOS.shell.back();knowsPut(" + FORTY + "," + KNOWS + ");1", after: PAGE, ms: 6200 },
  { name: 'forty sentences, the last', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'the page that does not open', do: "KOS.shell.back();window.kget=KOS.get;KOS.get=function(p,cb){if(/pet\\/knows/.test(p)){return setTimeout(function(){cb(new Error('The Kindle is busy'));},50);}return window.kget.apply(KOS,arguments);};setTimeout(function(){bar('About');setTimeout(function(){row('What I know about you');},900);},900);1", after: "KOS.get=window.kget;" + PAGE, ms: 3600 }
];

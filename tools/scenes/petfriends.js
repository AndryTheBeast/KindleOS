// The Companion's friends: a visit to a Kindle this one knows, a visitor, and
// the postcards:
// node tools/scene.js tools/scenes/petfriends.js --sample [--scale=1.4 --big --serif --theme=ink]
// (Its places with "A friend's" as the last; the page with no Kindle known;
// with two; the question before it goes; its empty room for the hour and the
// question that calls it home; the page while it is out; a visitor in its
// line and on the page; why it stays in; three postcards, one with the
// longest names; the page that does not open; then a goodbye: two in a
// friend's garden above the ten, one on its last day, the question before
// one is let go for good; the same two in Settings › Recently deleted under
// a deleted note, what to do about one, what Empty says, Settings' own
// line; and the one called back in its room. The known
// Kindles, the visit and the postcards are the scene's own: no other Kindle
// is asked.)
var USE = "window.again=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu button, #overlay .sheet button, #overlay .row');for(var i=0;i<m.length;i++){if((m[i].textContent||'').replace(/\\s+/g,' ').indexOf(l)>=0){m[i].click();return;}}},500);return;}b[b.length-1].click();};" +
  "window.row=function(l){var r=document.querySelectorAll('#view .page:last-child .row'),i;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].click();return true;}}return false;};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button, #view .page button, #view .qs-tile'),i;for(i=0;i<b.length;i++){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.item=function(l){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return true;}}return false;};" +
  "window.end=function(){var b=document.querySelector('#view .page:last-child .body');if(b){b.scrollTop=b.scrollHeight;}};" +
  "window.to=function(sel){var b=document.querySelector('#view .page:last-child .body'),e=document.querySelector(sel);if(b&&e){b.scrollTop+=e.getBoundingClientRect().top-b.getBoundingClientRect().top-12;}};" +
  // the pet as it is kept, changed by fn(v, now) at noon, then(now)
  "window.fstate=function(fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:'12:00',feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){then(c.now);});});});};" +
  // (a known Kindle has a key that no page can write: the scene puts its two into the page's answer, and the rest of it is the kernel's own)
  "window.known=function(l,then){window.KNOWN=l;then();};" +
  "if(!window.fget){window.fget=KOS.get;KOS.get=function(p,cb,o){if(/^\\/api\\/pet\\/friends/.test(p)&&window.KNOWN&&window.KNOWN.length){return window.fget.call(KOS,p,function(e,d){if(d){d.list=window.KNOWN;}cb(e,d);},o);}return window.fget.apply(KOS,arguments);};}" +
  "window.cardsPut=function(l,then){KOS.api('PUT','/api/kv/pet/cards',l,function(){then();});};" +
  "window.friends=function(){again();setTimeout(function(){bar('Its places');setTimeout(function(){item('A friend');},900);},2600);};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;delete v.hide;";
var HOME = "delete v.visit;delete v.guest;delete v.visitDay;delete v.cardDue;";
var TWO = "[{id:'0123456789abcdef0123456789abcdef',name:'Kitchen Kindle',addr:'127.0.0.1:9',since:1},{id:'fedcba9876543210fedcba9876543210',name:'Grandmother\u2019s old Kindle in the kitchen by the window',addr:'127.0.0.1:9',since:1}]";
var OUT = "v.visit={peer:'0123456789abcdef0123456789abcdef',at:'Kitchen Kindle',host:'Momo',look:{kind:'owl',age:'grown'},mine:{kind:'fox',age:v.aged||'young'},since:now,until:now+3600000};v.visitDay=KOS.util.ymd(KOS.time.of(now));";
var GUEST = "v.guest={peer:'0123456789abcdef0123456789abcdef',from:'Kitchen Kindle',name:'Momo',look:{kind:'owl',age:'grown',hat:'cap'},since:now,until:now+3600000};";
var CARDS = "[{id:3,day:'2027-05-16',with:'Bartholomew Wilhelm',at:'Grandmother\u2019s old Kindle in the kitchen by the window',mine:{kind:'fox',age:'young',hat:'cap'},look:{kind:'tortoise',age:'wise'}}," +
  "{id:2,day:'2027-05-09',with:'Momo',at:'Kitchen Kindle',here:true,mine:{kind:'fox',age:'young'},look:{kind:'owl',age:'grown'}},{id:1,day:'2027-04-30',with:'Momo',at:'Kitchen Kindle',mine:{kind:'fox',age:'child'},look:{kind:'owl',age:'baby'}}]";
var SHEET = "(document.querySelector('#overlay .sheet')||document.querySelector('#overlay .dialog')||{}).textContent";
var PAGE = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+document.querySelectorAll('#view .pt-card').length+' postcards, '+document.querySelectorAll('#view .row[data-kind]').length+' Kindles | '+((document.querySelector('#view .pt-whot')||{}).textContent||'nobody')+' | '+((document.querySelector('#view .pt-line')||{}).textContent||'')";
var BIN = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+[].map.call(document.querySelectorAll('#view .page:last-child .section-title'),function(e){return e.textContent;}).join()+' | '+[].map.call(document.querySelectorAll('#view .page:last-child .row .r-sub'),function(e){return e.textContent;}).join(' / ')";
module.exports = [
  { name: 'its places: a friend\u2019s is the last', always: true, do: USE + "KOS.settings.set({owner:'',clock24h:true,notify:{quiet:false}},function(){});cardsPut([],function(){known([],function(){fstate(function(v,now){" + WELL + HOME + "v.cards=0;},function(){again();setTimeout(function(){bar('Its places');},2600);});});});1", after: SHEET, ms: 5200 },
  { name: 'no Kindle known, no postcards', do: "item('A friend');1", after: PAGE, ms: 2600 },
  { name: 'two Kindles it knows', do: "KOS.shell.back();known(" + TWO + ",function(){friends();});1", after: PAGE, ms: 6200 },
  { name: 'send it over?', do: "row('Kitchen Kindle');1", after: SHEET, ms: 1400 },
  { name: 'its room for the hour', do: "btn('Cancel');KOS.shell.back();fstate(function(v,now){" + WELL + HOME + OUT + "},function(){again();});1", after: PAGE, ms: 5200 },
  { name: 'call it home?', do: "btn('Call home');1", after: SHEET, ms: 1400 },
  { name: 'the page while it is out', do: "btn('Cancel');setTimeout(function(){btn('Friends');},600);1", after: PAGE, ms: 3600 },
  { name: 'a visitor: its line', do: "KOS.shell.back();fstate(function(v,now){" + WELL + HOME + GUEST + "},function(){again();});1", after: PAGE, ms: 5200 },
  { name: 'a visitor: its places', do: "bar('Its places');1", after: SHEET, ms: 1600 },
  { name: 'a visitor: the page', do: "item('A friend');1", after: PAGE, ms: 2600 },
  { name: 'it has been out today, and three postcards', do: "KOS.shell.back();cardsPut(" + CARDS + ",function(){fstate(function(v,now){" + WELL + HOME + "v.visitDay=KOS.util.ymd(KOS.time.of(now));v.cards=3;},function(){friends();});});1", after: PAGE, ms: 7200 },
  { name: 'the postcards', do: "to('#view .pt-card');1", after: PAGE, ms: 1200 },
  { name: 'the postcards, the last', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'the page that does not open', do: "KOS.shell.back();window.kget=KOS.get;KOS.get=function(p,cb){if(/pet\\/friends/.test(p)){return setTimeout(function(){cb(new Error('The Kindle is busy'));},50);}return window.kget.apply(KOS,arguments);};setTimeout(function(){bar('Its places');setTimeout(function(){item('A friend');},900);},900);1", after: PAGE, ms: 4200 },
  { name: 'a goodbye: two in a friend’s garden', do: "KOS.get=window.kget;KOS.shell.back();KOS.post('/api/pet/do',{what:'goodbye',sure:true,keep:true},function(){KOS.get('/api/kv/petaway/list',function(e,l){l=l||[];l.push({id:'zz',at:l[0].at-29.6*86400000,name:'Bartholomew Wilhelm',look:{kind:'tortoise',age:'wise'},keys:{state:{kind:'tortoise',name:'Bartholomew Wilhelm',egg:1,hatched:2}}});KOS.api('PUT','/api/kv/petaway/list',l,function(){again();});});});1", after: "document.querySelectorAll('#view .card[data-away]').length+' in the garden, '+document.querySelectorAll('#view .pt-tile').length+' to choose from | '+(document.querySelector('#view .card[data-away]')||{}).textContent", ms: 6500 },
  { name: 'let it stay?', do: "document.querySelectorAll('#view .card[data-away]')[1].querySelector('.btn').click();1", after: SHEET, ms: 1500 },
  // the same two in Settings › Recently deleted, under a deleted note
  { name: 'recently deleted: a note and two companions', do: "btn('Cancel');KOS.bin.put('notes',{id:'sc-n1',title:'Paint for the fence',body:'Two litres',tags:[],created:1,updated:2},'Paint for the fence',null,function(){KOS.shell.launch('settings',{section:'bin'});});1", after: BIN, ms: 3400 },
  { name: 'recently deleted: what to do about one', do: "row('Pip');1", after: SHEET, ms: 1500 },
  { name: 'recently deleted: empty leaves them', do: "KOS.ui.closeSheets();setTimeout(function(){btn('Empty');},700);1", after: SHEET, ms: 2000 },
  { name: 'settings: its line', do: "btn('Cancel');var l=KOS.bin.list(),i;for(i=0;i<l.length;i++){if(l[i].title==='Paint for the fence'){KOS.bin.forget(l[i].id,function(){});}}KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings');setTimeout(function(){var r=document.querySelectorAll('#view .page:last-child .row'),b=document.querySelector('#view .page:last-child .body'),j;for(j=0;j<r.length;j++){if(/^Recently deleted/.test(r[j].textContent)){b.scrollTop+=r[j].getBoundingClientRect().bottom-b.getBoundingClientRect().bottom+60;}}},1500);},400);1", after: "[].map.call(document.querySelectorAll('#view .page:last-child .row'),function(r){return /^Recently deleted/.test(r.textContent)?r.textContent:'';}).join('')", ms: 3400 },
  { name: 'called back: its room', do: "again();setTimeout(function(){document.querySelectorAll('#view .card[data-away]')[0].querySelectorAll('.btn')[1].click();},3400);1", after: PAGE, ms: 8000 },
  { name: 'back as it was', do: "KOS.api('PUT','/api/kv/petaway/list',[],function(){});KOS.get=window.fget;window.fget=null;window.KNOWN=null;KOS.shell.home(true);cardsPut([],function(){known([],function(){fstate(function(v,now){" + WELL + HOME + "v.cards=0;},function(){});});});1", after: "1", ms: 2600, hidden: true }
];

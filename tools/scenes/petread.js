// The Companion as a reading companion, one picture after another:
// node tools/scene.js tools/scenes/petread.js --sample [--scale=1.4 --big --serif --theme=ink]
// (Under the page, by day and asleep at night; a chapter's end; the book's
// menu with its button; its three lines; "Who is who" and somebody's sheet;
// a round of questions before an answer, after one, the next one, and
// how it went; "Reading together" with a streak, a finished book and its idea
// for the next; its words, one of them, a round about them; Settings ›
// Companion. The sample's book has people: tools/sweep-data.js.)
var BOOK = 'documents/The Left Hand of Darkness - Ursula K. Le Guin.epub';
var USE =
  "window.pst=function(at,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:at,feasts:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){if(v){fn(v,c.now);}KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.ask(function(){if(then){then();}});});});});};" +
  "window.set=function(patch,then){KOS.settings.set(patch,function(){if(then){then();}});};" +
  "window.app=function(id,params){KOS.shell.home(true);setTimeout(function(){KOS.shell.launch(id,params);},400);};" +
  "window.R=function(){return KOS.reader.page&&KOS.reader.page.reader;};" +
  "window.book=function(then){KOS.kv('library').put('readerHint',true,function(){KOS.kv('library').del('places',function(){app('library',{open:{path:'" + BOOK + "',title:'The Keeper of the Light'}});if(then){setTimeout(then,2600);}});});};" +
  "window.to=function(n,last){R().go(n,function(f){return last?f.pages.length-1:0;});};" +
  "window.menuOn=function(){R().menu(true);};" +
  "window.bar=function(l){var b=document.querySelectorAll('#view button[aria-label=\"'+l+'\"]');if(!b.length){b=document.querySelectorAll('#view button[aria-label=\"More\"]');b[b.length-1].click();setTimeout(function(){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return;}}},600);return;}b[b.length-1].click();};" +
  "window.item=function(l){var m=document.querySelectorAll('#overlay .menu-item'),i;for(i=0;i<m.length;i++){if((m[i].textContent||'').indexOf(l)===0){m[i].click();return true;}}return false;};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button, #view button'),i;for(i=b.length-1;i>=0;i--){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.row=function(l,n){var r=document.querySelectorAll('#overlay .row, #view .page:last-child .row'),i,k=n||0;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0&&k--===0){r[i].click();return true;}}return false;};" +
  "window.ans=function(i){var r=document.querySelectorAll('#view .page:last-child .pq-list .row');if(r[i]){r[i].click();}};" +
  "window.post=function(path,body,then){KOS.post(path,body,function(){if(then){then();}});};" +
  "window.end=function(){var n=document.querySelector('button[aria-label=\"Next page\"]');if(n&&!n.disabled){n.click();}};" +
  "window.until=function(text,k){k=k||0;var r=document.querySelectorAll('#view .page:last-child .r-title'),i,v=document.querySelector('#view .page:last-child .body').getBoundingClientRect();for(i=0;i<r.length;i++){var b=r[i].getBoundingClientRect();if(r[i].textContent===text&&b.top>=v.top&&b.bottom<=v.bottom-60){return;}}if(k<8){end();setTimeout(function(){until(text,k+1);},350);}};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=90;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;";
// a fortnight of reading with a rest day in it, a finished book, three words and a round of questions
var READ = "var d=new Date(now),k,days={};for(k=0;k<9;k++){if(k!==3){var x=new Date(now-k*86400000);days[x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)+'-'+('0'+x.getDate()).slice(-2)]=18+k*7;}}" +
  "v.read={pages:214,minutes:508,days:days,level:2,quizzes:3,right:9,asked:13,book:{path:'" + BOOK + "',title:'The Keeper of the Light',percent:35,left:42,at:now}," +
  "books:[{path:'documents/Walden.epub',title:'Walden',author:'Henry David Thoreau',at:now-9*86400000,days:21,note:'Ada and I finished \\u201cWalden\\u201d by Henry David Thoreau. 21 days from the first page to the last. I kept the best sentence for myself.'}]," +
  "words:[{w:'quay',g:'a wall by the water where boats are tied up',from:'The Keeper of the Light',at:now-4*86400000,asked:3,right:3}," +
  "{w:'lantern',g:'a lamp with a case that keeps the wind from its flame',from:'The Keeper of the Light',at:now-2*86400000,asked:2,right:1}," +
  "{w:'shutter',g:'a cover of wood for a window, which swings on hinges and is closed against wind and weather',from:'The Keeper of the Light',at:now-3600000,asked:0,right:0}]};";
var FOOT = "(function(){var e=document.querySelector('#view .rd-ch'),s=document.querySelector('#view .rd-pet');return (e?e.textContent:'no line')+' | seat '+(s&&s.offsetHeight?s.offsetWidth+'x'+s.offsetHeight+(s.querySelector('svg')?' with its picture':' empty'):'hidden');})()";
var PAGE = "(document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,60)+' | '+document.querySelectorAll('#view .page:last-child .row').length+' rows'";
var SHEET = "((document.querySelector('#overlay .sheet, #overlay .dialog')||{}).textContent||'').slice(0,160)";
var ASK = "(function(){var a=document.querySelector('#view .page:last-child .pq-ask'),s=document.querySelector('#view .page:last-child .pq-said');return (a?a.textContent:'no question')+' | '+(s?s.textContent:'');})()";
module.exports = [
  { name: 'Under the page: it sits there', always: true, do: USE + "set({scrollMode:'pages',pet:{quiet:false,reader:true,foot:true}},function(){pst('12:00',function(v,now){" + WELL + READ + "},function(){book();});});1", after: FOOT, ms: 5200 },
  { name: 'Under the page: a chapter\u2019s end', do: "to(0,true);1", after: FOOT, ms: 1800 },
  { name: 'Under the page: the book\u2019s end', do: "to(3,true);1", after: FOOT, ms: 2200 },
  { name: 'Under the page: asleep at night', do: "pst('23:40',function(v,now){" + WELL + "v.seen=v.touched=now-3*3600000;},function(){to(1,true);});1", after: FOOT, ms: 2600 },
  { name: 'The book\u2019s menu, with its button', do: "pst('12:00',function(v,now){" + WELL + "},function(){to(1,false);setTimeout(menuOn,700);});1", after: "document.querySelectorAll('#view .bar .btn-ic').length+' buttons in the bar'", ms: 2600 },
  { name: 'Its three lines', do: "bar('Pip reads along');1", after: SHEET, ms: 1800 },
  { name: 'Who is who', do: "item('Who is who');1", after: PAGE, ms: 3200 },
  { name: 'Who is who: somebody', do: "row('Marta');1", after: SHEET, ms: 1600 },
  { name: 'Too little to ask about', do: "KOS.ui.closeSheets();KOS.shell.back();setTimeout(function(){to(3,false);setTimeout(function(){R().menu(true);bar('Pip reads along');setTimeout(function(){item('Ask me about this chapter');},900);},900);},600);1", after: "(document.querySelector('#view .page:last-child .empty')||{}).textContent||'questions all the same'", ms: 5200 },
  { name: 'A question about the chapter', do: "KOS.shell.back();setTimeout(function(){to(1,true);setTimeout(function(){R().menu(true);bar('Pip reads along');setTimeout(function(){item('Ask me about this chapter');},900);},900);},600);1", after: ASK, ms: 5600 },
  { name: 'A question: answered', do: "ans(0);1", after: ASK, ms: 1400 },
  { name: 'A question: the next one', do: "btn('Next');1", after: ASK, ms: 1400 },
  { name: 'Reading together', do: "KOS.shell.back();setTimeout(function(){R().menu(false);KOS.shell.launch('pet',{page:'reading'},{stack:true});},500);1", after: PAGE, ms: 3200 },
  { name: 'Reading together: its end', do: "end();1", after: PAGE, ms: 1200 },
  { name: 'Its words', do: "row('Words');1", after: PAGE, ms: 2200 },
  { name: 'Its words: one of them', do: "row('shutter');1", after: SHEET, ms: 1600 },
  { name: 'Its words: it asks', do: "KOS.ui.closeSheets();setTimeout(function(){btn('Ask me');},400);1", after: ASK, ms: 2600 },
  { name: 'Its words: an answer', do: "ans(1);1", after: ASK, ms: 1400 },
  { name: 'Settings: Companion, in your books', do: "app('settings',{section:'companion',only:true});setTimeout(function(){until('Under the page');},1800);1", after: PAGE, ms: 5600 },
  { name: 'back as it was', do: "set({pet:{quiet:false,today:true,focus:true,habits:true,journal:false,weather:true,reader:true,foot:false}},function(){pst('12:00',function(v,now){" + WELL + "delete v.read;},function(){KOS.shell.home(true);});});1", ms: 2600 }
];

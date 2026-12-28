// Games with the Companion: node tools/scene.js tools/scenes/petgames.js --sample [--scale=1.4 --big --serif --theme=ink]
// (The games' page; each game at its start, in the middle and at its end; the
// scores; hide and seek with its empty room and a look in an app. Chance is
// laid down by KOS.petgames.rig, so every look shows the same game.)
var USE =
  "window.tile=function(l){document.querySelector('#view .qs-tile[aria-label=\"'+l+'\"]').click();};" +
  "window.again=function(){KOS.shell.home(true);setTimeout(function(){KOS.shell.launch('pet');},300);};" +
  "window.pstate=function(at,fn,then){KOS.api('POST','/api/pet/clock',{reset:true,at:at,feasts:false,tips:false,sky:'none'},function(e,c){KOS.get('/api/kv/pet/state',function(e2,v){fn(v,c.now);KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.pet.changed();if(then){then();}});});});};" +
  // its room, Play, Games
  "window.games=function(then){again();setTimeout(function(){tile('Play');setTimeout(function(){var m=document.querySelectorAll('#overlay .menu-item');m[m.length-1].click();setTimeout(then||function(){},900);},700);},1500);};" +
  "window.game=function(id){document.querySelector('#view .page:last-child [data-game=\"'+id+'\"]').click();};" +
  "window.key=function(kind,n){var k=document.querySelectorAll('#view .page:last-child td[aria-label=\"'+kind+'\"]');k[n||0].click();};" +
  "window.cell=function(n){document.querySelectorAll('#view .page:last-child .keys.ptg td')[n].click();};" +
  "window.btn=function(label){var b=document.querySelectorAll('#view .page:last-child .btn'),i;for(i=0;i<b.length;i++){if(b[i].textContent===label){b[i].click();return;}}};" +
  "window.rig=function(l){KOS.petgames.rig(l);};" +
  "window.many=function(v,n){var o=[],i;for(i=0;i<n;i++){o.push(v);}return o;};";
var WELL = "v.at=v.seen=v.touched=now;v.food=v.rest=v.clean=v.fun=v.close=80;v.mess=[];v.bed=0;v.sick='';v.well=0;v.grumpy=0;v.due=0;v.bath=0;v.did='';v.say='';delete v.found;delete v.where;delete v.hide;";
var SAID = "(function(){var p=document.querySelector('#view .page:last-child'),l=p.querySelector('.ask-says');return (p.querySelector('.tab')||p).textContent.replace(/\\s+/g,' ').slice(0,30)+' | '+(l?l.textContent:'(no line)');})()";
var ROWS = "(function(){var p=document.querySelector('#view .page:last-child'),r=p.querySelectorAll('.row'),o=[],i,s;for(i=0;i<r.length;i++){s=r[i].querySelector('.r-sub');o.push(r[i].querySelector('.r-title').textContent+(s?' ('+s.textContent+')':'')+(r[i].querySelector('.r-end')?' '+r[i].querySelector('.r-end').textContent:''));}return " + SAID + "+' | '+o.join('; ');})()";
function open(id, rig) { return "KOS.shell.back();setTimeout(function(){rig(" + (rig || '[]') + ");game('" + id + "');},700);1"; }
module.exports = [
  { name: 'The games', always: true, do: USE + "KOS.settings.set({pet:{quiet:false}},function(){pstate('14:00',function(v,now){" + WELL + "delete v.scores;delete v.riddle;v.hatched=now-400*86400000;v.egg=v.hatched-3600000;},function(){games();});});1", after: ROWS, ms: 5200 },
  // rock, paper, scissors
  { name: 'Rock paper scissors: the start', do: "rig([]);game('rps');1", after: SAID, ms: 1500 },
  { name: 'Rock paper scissors: one to you', do: "rig([0]);key('Paper');1", after: ROWS, ms: 1200 },
  { name: 'Rock paper scissors: won', do: "rig([0,0.9,0]);key('Paper');setTimeout(function(){key('Paper');},500);1", after: ROWS, ms: 2400 },
  // noughts and crosses
  { name: 'Noughts and crosses: the start', do: open('ttt'), after: SAID, ms: 2200 },
  { name: 'Noughts and crosses: two moves', do: "rig(many(0,9));cell(4);setTimeout(function(){cell(8);},500);1", after: SAID, ms: 1800 },
  { name: 'Noughts and crosses: a draw', do: "rig(many(0,9));cell(1);setTimeout(function(){cell(6);setTimeout(function(){cell(5);},400);},400);1", after: SAID, ms: 2600 },
  // pairs
  { name: 'Pairs: the start', do: open('pairs', 'many(0,60)'), after: SAID, ms: 2200 },
  { name: 'Pairs: one card', do: "cell(0);1", after: SAID, ms: 1200 },
  { name: 'Pairs: no pair', do: "(function(){var c=KOS.petgames.peek().cards,i;for(i=1;i<16;i++){if(c[i]!==c[0]){cell(i);return;}}})();1", after: SAID, ms: 1200 },
  { name: 'Pairs: its turn', do: "rig(many(0.99,40));btn('Go on');1", after: ROWS, ms: 1400 },
  { name: 'Pairs: a pair of yours', do: "(function(){var c=KOS.petgames.peek().cards,t=document.querySelectorAll('#view .page:last-child .keys.ptg td'),i,j;for(i=0;i<16;i++){if(/face down/.test(t[i].getAttribute('aria-label'))){for(j=i+1;j<16;j++){if(c[j]===c[i]&&/face down/.test(t[j].getAttribute('aria-label'))){cell(i);setTimeout(function(){cell(j);},500);return;}}}}})();1", after: ROWS, ms: 2000 },
  // catch
  { name: 'Catch: watch', do: open('catch', '[0,0.3,0.6,0.9]'), after: SAID, ms: 2200 },
  { name: 'Catch: your turn', do: "btn('Ready');1", after: SAID, ms: 1200 },
  { name: 'Catch: three to watch', do: "key('Left');setTimeout(function(){btn('Ready');setTimeout(function(){key('Left');setTimeout(function(){key('High');},400);},400);},400);1", after: SAID, ms: 2600 },
  { name: 'Catch: missed', do: "btn('Ready');setTimeout(function(){key('Right');},500);1", after: ROWS, ms: 2400 },
  // guess the word
  { name: 'Guess the word: the start', do: open('word', '[0.99,0,0]'), after: SAID + "+' | '+KOS.petgames.peek().word", ms: 2600 },
  { name: 'Guess the word: three letters in', do: "key('the letter E');setTimeout(function(){key('the letter T');setTimeout(function(){key('the letter Z');},400);},400);1", after: SAID, ms: 2400 },
  { name: 'Guess the word: guessed', do: "(function(){var w=KOS.petgames.peek().word.toUpperCase().split(''),i=0;(function next(){if(!KOS.petgames.peek()){return;}var k=document.querySelector('#view .page:last-child td[aria-label=\"the letter '+w[i]+'\"]');i++;if(k&&!/off/.test(k.className)){k.click();}if(i<w.length){setTimeout(next,250);}})();})();1", after: SAID, ms: 4200 },
  // fetch
  { name: 'Fetch: the start', do: open('fetch'), after: SAID, ms: 2200 },
  { name: 'Fetch: nine steps of swing', do: "rig([0.9,0.7]);btn('Swing');setTimeout(function(){btn('Swing more');},500);1", after: SAID, ms: 1800 },
  { name: 'Fetch: thrown', do: "btn('Throw');1", after: ROWS, ms: 1300 },
  { name: 'Fetch: in the hedge', do: "rig([0.9,0.9,0.9]);btn('Swing');setTimeout(function(){btn('Swing more');setTimeout(function(){btn('Swing more');},400);},400);1", after: ROWS, ms: 2200 },
  { name: 'Fetch: the end', do: "rig([0.5]);btn('Another stick');setTimeout(function(){btn('Swing');setTimeout(function(){btn('Throw');},400);},400);1", after: ROWS, ms: 3000 },
  // the riddle of the day
  { name: 'Riddle of the day', do: open('riddle'), after: ROWS, ms: 2200 },
  { name: 'Riddle of the day: answered', do: "document.querySelectorAll('#view .page:last-child .row')[0].click();1", after: ROWS, ms: 1800 },
  // the scores, and the games' page after all that
  { name: 'The games, played', do: "KOS.shell.back();1", after: ROWS, ms: 2000 },
  { name: 'Scores', do: "document.querySelector('#view .page:last-child button[aria-label=\"Scores\"]').click();1", after: ROWS, ms: 2000 },
  // hide and seek
  { name: 'Hide and seek: before', do: "KOS.shell.back();setTimeout(function(){game('hide');},700);1", after: SAID, ms: 2400 },
  { name: 'Hide and seek: its clue', do: "btn('Count to ten');setTimeout(function(){KOS.get('/api/kv/pet/state',function(e,v){v.hide={app:'clock',clue:'I am where the time is kept, and something rings.',since:v.hide.since};KOS.api('PUT','/api/kv/pet/state',v,function(){KOS.shell.back();setTimeout(function(){game('hide');},500);});});},700);1", after: SAID + "+' | '+document.querySelector('#view .page:last-child .ptg-quote').textContent", ms: 3200 },
  { name: 'Hide and seek: its room is empty', do: "again();1", after: "document.querySelector('#view .pt-line').textContent", ms: 3200 },
  { name: 'Hide and seek: not in here', do: "KOS.get('/api/kv/pet/state',function(e,v){var a=['calculator','calendar','weather'],i;for(i=0;i<a.length;i++){if(a[i]!==v.hide.app){KOS.shell.home(true);(function(id){setTimeout(function(){KOS.shell.launch(id);},400);})(a[i]);return;}}});1", after: "(document.getElementById('toast')||{}).textContent", ms: 2600 },
  { name: 'Hide and seek: found', do: "KOS.get('/api/kv/pet/state',function(e,v){KOS.shell.home(true);setTimeout(function(){KOS.shell.launch(v.hide.app);},400);});1", after: "(document.getElementById('toast')||{}).textContent", ms: 2600 },
  // when it cannot play
  { name: 'The games: too tired to run', do: "KOS.ui.untoast();" + "pstate('14:00',function(v,now){" + WELL + "v.rest=12;},function(){games();});1", after: ROWS, ms: 5200 },
  { name: 'The games: asleep', do: "pstate('23:30',function(v,now){" + WELL + "v.bed=now-600000;v.tucked=true;},function(){games();});1", after: ROWS, ms: 5200 },
  { name: 'back as it was', hidden: true, do: "rig([]);pstate('12:00',function(v,now){" + WELL + "},function(){KOS.shell.home(true);});1", ms: 2500 }
];

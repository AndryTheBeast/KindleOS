// Translate and Ask, on marked words: node tools/scene.js tools/scenes/ask.js [--scale=1.4 --big --serif] (the answers are made up here)
var STUB = "(function(){var g=KOS.get,p=KOS.post,n=0,last={};window.__ways=[{id:'gemini',name:'Gemini',to:'Google'},{id:'claude',name:'Claude',to:'your computer, and from there to Anthropic'}];window.__slow=300;" +
  "KOS.get=function(u,cb,o){if(u==='/api/ask')return g.call(KOS,u,function(e,d){if(d)d.ways=window.__ways;cb(e,d);},o);" +
  "if(/^.api.ai.jobs/.test(u))return void setTimeout(function(){if(window.__err)return cb(null,{text:'',length:0,done:true,error:window.__err});var t=window.__answer||'Havia uma luz sobre a água.';cb(null,{text:t,length:t.length,done:true});},window.__slow);return g.apply(KOS,arguments);};" +
  "KOS.post=function(u,b,cb){if(u==='/api/ask'){window.__sent=b;return cb(null,{id:'1'});}return p.apply(KOS,arguments);};KOS.ask.look();})();";
var BODY = "The old lantern stood by the harbour. A light burned in it, and the boats ran home before dark.\\n\\nNobody knew who lit the lantern, or when. It was simply there, a light over the water that nobody spoke of, and every child in the village had a story about it that began in the same way.";
function hold(word) {
  return "(function(){var v=document.querySelector('.md'),w=document.createTreeWalker(document.querySelector('#view .page:last-child'),4,null,false),n,r=document.createRange(),i;while((n=w.nextNode()))if((i=n.nodeValue.indexOf('" + word + "'))>=0&&n.parentNode.offsetWidth){r.setStart(n,i);r.setEnd(n,i+" + word.length + ");var b=r.getBoundingClientRect(),x=(b.left+b.right)/2,y=(b.top+b.bottom)/2,e=n.parentNode;fire(e,'mousedown',x,y);setTimeout(function(){fire(e,'mouseup',x,y);},700);return 1;}return 'no word';})()";
}
var MARK = "(function(){var m=document.querySelector('.wd-m'),b=m.getBoundingClientRect();fire(m,'click',b.left+5,b.top+5);return 1})()";
var SHUT = 'for(var i=0;i<6&&KOS.ui.hasOverlay();i++)KOS.shell.back();';
var ASK = "(function(){" + SHUT + "KOS.ask.open('A light burned in it, and the boats ran home before dark.','The harbour, chapter 3');return 1})()";
module.exports = [
  { name: 'nobody set up', do: STUB + "window.__ways=[];KOS.ask.look();KOS.kv('notes').put('items',[{id:'n1',title:'The harbour',body:'" + BODY + "',tags:[],created:1,updated:1}],function(){KOS.shell.launch('notes',{id:'n1',only:true})});1", ms: 900 },
  { name: 'word, nobody to ask', do: hold('light burned'), ms: 1900 },
  { name: 'translate, nobody', do: "KOS.settings.set('ask.lang','pt');tap('Translate');1", ms: 900 },
  { name: 'word', do: SHUT + "window.__ways=[{id:'gemini',name:'Gemini',to:'Google'},{id:'claude',name:'Claude',to:'your computer, and from there to Anthropic'}];KOS.ask.look();" + hold('light burned'), ms: 1900 },
  { name: 'sentence', do: MARK, ms: 700 },
  { name: 'paragraph', do: MARK, ms: 700 },
  { name: 'word again', do: MARK, ms: 900 },
  { name: 'languages', do: "KOS.settings.set('ask.lang','');tap('Sentence');tap('Translate');1", ms: 900 },
  { name: 'translating', do: "window.__slow=2500;tap('Deutsch');1", ms: 700 },
  { name: 'translated', do: "1", ms: 2400 },
  { name: 'a long one', do: "window.__slow=100;window.__answer=new Array(9).join('Ninguém sabia quem acendia a lanterna, nem quando. ');tap('Claude');1", ms: 900 },
  { name: 'no Wi-Fi', do: "window.__err='Couldn’t reach that server. Is the Kindle online?';tap('Gemini');1", ms: 900 },
  { name: 'ask', do: "window.__err='';window.__answer='It is a **lamp** that is carried by hand, with glass around its flame.\\n\\nPeople hung one where the boats came home.';" + ASK, ms: 900 },
  { name: 'asking', do: "window.__slow=2500;tap('Explain simply');1", ms: 700 },
  { name: 'answered', do: "1", ms: 2500 },
  { name: 'no answer', do: "window.__slow=100;window.__err='Your computer doesn’t answer: is it awake, with kosbridge open, on this Wi-Fi?';tap('Who is this?');1", ms: 900 },
  { name: 'ask, long and one way', do: "KOS.shell.back();window.__ways=[{id:'gemini',name:'Gemini',to:'Google'}];KOS.ask.look();setTimeout(function(){KOS.ask.open(new Array(7).join('Nobody knew who lit the lantern, or when. It was simply there. '),'A book with a rather long name, by Somebody Whose Name Is Long Too, chapter 12')},400);1", ms: 1400 },
  { name: 'all of it', do: "(function(){var e=document.querySelector('.aq-w'),b=e.getBoundingClientRect();fire(e,'click',b.left+20,b.top+20);return 1})()", ms: 500 },
  { name: 'ask, nobody', do: "KOS.shell.back();window.__ways=[];KOS.ask.look();setTimeout(function(){KOS.ask.open('light','')},400);1", ms: 1300 },
  { name: 'settings', do: "KOS.shell.back();window.__ways=[{id:'gemini',name:'Gemini',to:'Google'},{id:'claude',name:'Claude',to:'x'}];KOS.shell.launch('settings',{section:'ai',only:true});1", ms: 1300 }
];

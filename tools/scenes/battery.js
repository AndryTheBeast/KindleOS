// Settings, Battery and Battery details, with every kind of answer a Kindle can give (the figures
// are played here): node tools/scene.js tools/scenes/battery.js [--scale=1.4 --big --serif]
var STUB = "if(!window.__bt){window.__bt=1;var g=KOS.get;KOS.get=function(u,cb,o){if(u==='/api/system/battery/details'){var d=window.__d;return void setTimeout(function(){d==='error'?cb({message:'no'}):cb(null,JSON.parse(JSON.stringify(d)));},30);}return g.apply(KOS,arguments);};}" +
  "window.day=function(n){var d=KOS.time.now();d=new Date(d.getFullYear(),d.getMonth(),d.getDate()-n,12);return d.getFullYear()+'-'+KOS.util.pad(d.getMonth()+1)+'-'+KOS.util.pad(d.getDate());};" +
  "window.NOW=Math.floor(Date.now()/1000);window.month=function(n,f){var l=[],i,u;for(i=n-1;i>=0;i--){u=f||12+i*7%23;l.push({day:day(i),used:u,low:30,high:90,fulls:i%6===2?1:0,uses:{locked:{min:1080,mah:u*3},light:{min:90,mah:u*5},dark:{min:70,mah:u*2.2}}});}return l;};" +
  "window.base=function(x){var d={now:NOW,battery:63,charging:false,plugged:false,sim:false,mah:643,full:1021,volts:3.94,maNow:-17.4,maAvg:-31,mw:69,tempC:21,'new':1023,lasts:20.7,since:NOW-40*86400,days:month(31),fulls:[{t:NOW-40*86400,mah:1021}],fullMoves:false,run:{t0:NOW-9*86400,t1:NOW-5*86400,from:96,to:20,mah:780}};for(var k in x)if(x[k]===null)delete d[k];else d[k]=x[k];return d;};";
function details(x) { return STUB + "window.__d=" + (x === 'error' ? "'error'" : 'base(' + x + ')') + ";KOS.shell.launch('settings',{section:'batterymore',only:true});1"; }
function battery(x, span) { return STUB + "window.__d=" + (x === 'error' ? "'error'" : 'base(' + x + ')') + ";KOS.shell.launch('settings',{section:'battery',only:true});" + (span ? "setTimeout(function(){tap('" + span + "')},900);" : '') + '1'; }
var END = "(function(){var p=document.querySelectorAll('#view .page'),b=p[p.length-1].querySelector('.body');b.scrollTop=b.scrollHeight;return b.scrollHeight})()";
module.exports = [
  { name: 'battery', do: battery('{}'), ms: 1500 },
  { name: 'battery 7 days', do: battery('{}', '7 days'), ms: 2100 },
  { name: 'battery 30 days', do: battery('{}', '30 days'), ms: 2100 },
  { name: 'battery 30 days, below', do: END, ms: 400 },
  { name: 'battery 7 days, day one', do: battery('{days:[],since:NOW}', '7 days'), ms: 2100 },
  { name: 'battery 7 days, two days, heavy', do: battery('{days:month(2,140)}', '7 days'), ms: 2100 },
  { name: 'battery 30 days, no answer', do: battery('error', '30 days'), ms: 2100 },
  { name: 'details', do: details('{}'), ms: 1200 },
  { name: 'details, below', do: END, ms: 400 },
  { name: 'charging', do: details("{charging:true,plugged:true,lasts:null,maNow:412,maAvg:398,mw:1623,cable:{kind:'charger',volts:5.1,state:'charging',fullAt:NOW+3420}}"), ms: 1200 },
  { name: 'full', do: details("{battery:97,mah:992,plugged:true,lasts:null,maNow:-0.7,maAvg:-2,mw:3,cable:{kind:'charger',volts:5.1,state:'full'}}"), ms: 1200 },
  { name: 'nothing comes in', do: details("{plugged:true,lasts:null,cable:{kind:'computer',volts:4.6,state:'nothing'}}"), ms: 1200 },
  { name: 'slow', do: details("{charging:true,plugged:true,lasts:null,maNow:61,maAvg:58,mw:240,cable:{kind:'cable',volts:4.7,state:'slow',fullAt:NOW+23420}}"), ms: 1200 },
  { name: 'one that ages', do: details("{full:871,fullMoves:true,age:77,cycles:412,'new':1130,fulls:[30,24,18,12,6,1].map(function(w,i){return{t:NOW-w*7*86400,mah:1010-i*28}}),lasts:0.4}"), ms: 1200 },
  { name: 'one that ages, below', do: END, ms: 400 },
  { name: 'an old Kindle, day one', do: details("{mah:null,full:null,volts:null,maNow:null,maAvg:null,mw:null,tempC:null,'new':null,lasts:null,days:[],since:NOW,run:null,fulls:[]}"), ms: 1200 },
  { name: 'counting still', do: details("{lasts:311,run:null,days:month(1),running:{t0:NOW-86400,t1:NOW,from:98,to:63,mah:351}}"), ms: 1200 },
  { name: 'no answer', do: details('error'), ms: 1200 },
  { name: 'fahrenheit', do: "KOS.settings.set('units','imperial');" + details('{}'), ms: 1200 }
];

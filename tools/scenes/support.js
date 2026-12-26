// Support and what this Kindle has: node tools/scene.js tools/scenes/support.js [--scale=1.4 --big --serif] (KOS_SIM_KINDLE=oasis plays another Kindle)
var STUB = "(function(){var g=KOS.get;window.__r=null;KOS.get=function(u,cb){if(u==='/api/report'&&window.__r)return cb(null,window.__r);return g.apply(KOS,arguments);};KOS.shell.launch('settings',{section:'support'});})();1";
var WHAT = "The alarm for 07:00 rings, and when I stop it, it rings a second time a minute later.";
module.exports = [
  { name: 'support', do: STUB, ms: 1200 },
  { name: 'problem', do: "tap('Report a problem');1", ms: 700 },
  { name: 'no title', do: "tap('See what will be sent');1", ms: 500 },
  { name: 'filled in', do: "(function(){var f=document.querySelectorAll('#view .page:last-child .input');f[0].value='The alarm rings twice';f[1].value='" + WHAT + "';f[2].value='1. Set an alarm for 07:00\\n2. Stop it';for(var i=0;i<3;i++)f[i].dispatchEvent(new Event('input',{bubbles:true}));tap('Always');})();1", ms: 3500 },
  { name: 'where', do: "tap('Where');1", ms: 700 },
  { name: 'what will be sent', do: "KOS.shell.back();tap('See what will be sent');1", ms: 1200 },
  { name: 'sent', do: "tap('Send');1", ms: 2500 },
  { name: 'waiting and sent', do: "window.__r={can:true,why:'',next:Date.now()+240000,crashes:0,waiting:[{id:'a',kind:'bug',title:'[Bug] The alarm rings twice',body:'" + WHAT + "\\n',at:Date.now()},{id:'b',kind:'idea',title:'[Idea] A longer title than fits, about tasks in two columns when the Kindle lies on its side',body:'x',at:Date.now(),error:'GitHub takes no more reports for the moment'}],sent:[{title:'[Feature] A crossword app',n:41,at:Date.now()-86400000*3}]};KOS.shell.launch('settings',{section:'support'});1", ms: 1200 },
  { name: 'one that waits', do: "tap('[Bug] The alarm');1", ms: 700 },
  { name: 'no key', do: "window.__r={can:false,why:'This copy of KindleOS was built without the key that sends reports.',next:0,waiting:[],sent:[]};KOS.shell.launch('settings',{section:'support'});1", ms: 1000 },
  { name: 'what this Kindle has', do: "KOS.shell.launch('settings',{section:'kindle'});1", ms: 1000 },
  { name: 'about', do: "KOS.shell.launch('settings',{section:'about'});1", ms: 1200 },
  { name: 'night light', do: "KOS.shell.launch('settings',{section:'night'});1", ms: 1000 },
  { name: 'new alarm', do: "KOS.shell.launch('clock',{tab:'alarm'});setTimeout(function(){tap('New alarm')},500);1", ms: 1600 },
  { name: 'quick settings', do: "KOS.shell.quickSettings();1", ms: 900 }
];

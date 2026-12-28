// Settings' own card: its line of facts in every look (28 Dec 2026: "KindleOS 0.3.0-" stood
// over "dev" in Mono at 140 % with larger targets, and a second line began with its dot).
// node tools/scene.js tools/scenes/settingscard.js --sample [--scale=1.4 --big --set={"font":"mono"}]
var CARD = "(function(){var c=document.querySelector('#view .page:last-child .card');if(!c){return 'no card';}var f=c.querySelector('.small'),nb=f?f.querySelectorAll('.nb'):[],i,bad=[];for(i=0;i<nb.length;i++){if(nb[i].getClientRects().length!==1){bad.push(nb[i].textContent+' is on '+nb[i].getClientRects().length+' lines');}}return (f?f.textContent.replace(/\\s+/g,' '):'no facts')+' | '+nb.length+' facts'+(bad.length?' | '+bad.join('; '):'');})()";
module.exports = [
  { name: 'the card', always: true, do: "KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings');},300);1", after: CARD, ms: 2600 }
];

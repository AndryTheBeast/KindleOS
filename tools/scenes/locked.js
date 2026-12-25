// Locked apps and the PIN page, which the page sweep can't reach: node tools/scene.js tools/scenes/locked.js [--scale=1.4 --big --serif]
var P = function (keys) { return "(function(){var k=" + JSON.stringify(keys) + ";[].forEach.call(k,function(c){var l=document.querySelectorAll('.pin-keys td');for(var i=0;i<l.length;i++)if(l[i].textContent.trim()===c){l[i].click();break;}});var u=[].filter.call(document.querySelectorAll('.pin-pad button, #overlay button'),function(b){return /^(Unlock|Next|Leave|Turn off|Save)$/.test(b.textContent.trim())})[0];if(u)u.click();return u&&u.textContent})()"; };
module.exports = [
 { name: 'lock on', do: "KOS.post('/api/applock/pin',{pin:'2468',old:''},function(e){KOS.post('/api/applock/apps',{pin:'2468',apps:['todo','calendar']},function(){location.reload();});});1", ms: 6000 },
 { name: 'home locked', fresh: true, do: "1" },
 { name: 'pin page', do: "KOS.shell.launch('todo');1", ms: 900 },
 { name: 'pin two digits', do: "(function(){var l=document.querySelectorAll('.pin-keys td');l[0].click();l[1].click();return l.length})()", ms: 400 },
 { name: 'pin wrong', do: P('11'), ms: 900 },
 { name: 'pin wrong2', do: P('1111'), ms: 600 }, { name: 'pin wrong3', do: P('1111'), ms: 600 }, { name: 'pin wrong4', do: P('1111'), ms: 600 },
 { name: 'pin wait', do: P('1111'), ms: 900 },
 { name: 'lock settings asks', fresh: true, do: "KOS.shell.home();KOS.shell.launch('settings',{section:'applock'});1", ms: 900 }
];

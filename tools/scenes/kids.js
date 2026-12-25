// The Kids profile while it runs: node tools/scene.js tools/scenes/kids.js [--scale=1.4 --big --serif]
module.exports = [
 { name: 'kids settings empty', do: "KOS.shell.launch('settings',{section:'kids'});1", ms: 900 },
 { name: 'kids on', do: "KOS.post('/api/kids/pin',{pin:'2468'},function(e){KOS.post('/api/kids/start',{apps:['clock','weather','calculator','sketch','dict']},function(e2,o){window.KK=JSON.stringify([e,o]);location.reload();});});1", ms: 6000 },
 { name: 'kids home', fresh: true, do: "document.body.className" },
 { name: 'kids quick', do: "KOS.shell.quickSettings();1", ms: 900 },
 { name: 'kids leave', do: "(function(){var l=document.querySelectorAll('#overlay *');for(var i=l.length-1;i>=0;i--)if(/^Leave Kids$/.test(l[i].textContent.trim())){l[i].click();return 'tapped '+l[i].className}return 'none'})()", ms: 900 },
 { name: 'kids find', fresh: true, do: "KOS.shell.openFind();1", ms: 900 },
 { name: 'kids clock', do: "KOS.shell.home();KOS.shell.launch('clock');1", ms: 900 }
];

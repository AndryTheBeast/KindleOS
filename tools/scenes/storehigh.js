// Every Store app at the contrast's High step, on Paper and on Ink, where all words are bold: is
// everything still whole and on one line? node tools/scene.js tools/scenes/storehigh.js --sample
// [--scale=1.4 --big --serif]
var fs = require('fs'), path = require('path'), out = [];
fs.readdirSync(path.join(__dirname, '../../store/apps')).forEach(function (id) {
  var name = id.replace(/^.*\./, '');
  out.push({ name: name + ' is fetched', do: "KOS.settings.set({theme:'paper',contrast:5});KOS.post('/api/store/install',{id:'" + id + "'},function(){KOS.shell.launch('store');});1", ms: 5000 });
  ['paper', 'ink'].forEach(function (theme) {
    out.push({ name: name + ', ' + theme, do: "KOS.settings.set({theme:'" + theme + "',contrast:5});KOS.shell.home();KOS.shell.launch('" + id + "');1", ms: 4500 });
    // its first big button, if it has one: the game itself
    out.push({ name: name + ', ' + theme + ', begun', do: "(function(){var f=document.querySelector('#view iframe'),d=f&&f.contentWindow.document,l=d?d.querySelectorAll('.btn'):[],i;for(i=0;i<l.length;i++){if(l[i].offsetWidth>0){l[i].click();return l[i].textContent;}}return 'no button';})()", ms: 1800 });
  });
});
module.exports = out;

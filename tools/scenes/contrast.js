// The five steps of the contrast (ui/js/tone.js), on Paper and on Ink: Home, Quick settings,
// Settings, a page of figures and a Store app: node tools/scene.js tools/scenes/contrast.js --sample
// [--scale=1.4 --big --serif]
var CHESS = 'com.andrythebeast.chess', WORDS = ['low', 'normal', 'medium', 'strong', 'high'];
// (the Store app is fetched from the source tree's own Store first)
var out = [{ name: 'chess is fetched', do: "KOS.post('/api/store/install',{id:'" + CHESS + "'},function(e){window.__got=e?String(e):'there';KOS.shell.launch('store');});1", ms: 9000 }];
['paper', 'ink'].forEach(function (theme) {
  [1, 2, 3, 4, 5].forEach(function (n) {
    var name = theme + ' ' + n + ' ' + WORDS[n - 1];
    out.push(
      { name: name + ', home', do: "KOS.ui.closeSheets();KOS.settings.set({theme:'" + theme + "',contrast:" + n + "});KOS.shell.home();1", ms: 1400 },
      { name: name + ', quick', do: 'KOS.shell.quickSettings();1', ms: 700 },
      { name: name + ', appearance', do: "KOS.ui.closeSheets();KOS.shell.launch('settings',{section:'appearance',only:true});1", ms: 900 },
      { name: name + ', weather', do: "KOS.shell.launch('weather');1", ms: 1600 },
      { name: name + ', chess', do: "KOS.shell.launch('" + CHESS + "');1", ms: 3500 });
  });
});
module.exports = out;

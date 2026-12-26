// Backgrounds, the three ways to a new one: node tools/scene.js tools/scenes/backgrounds.js [--scale=1.4 --big --serif]
// (the photos and the assistants are played here: nothing leaves the computer)
var STUB = "(function(){var g=KOS.get,o=KOS.url;" +
  "KOS.get=function(u,cb,x){if(u==='/api/backgrounds/scenes')return g.call(KOS,u,function(e,d){d.ways=window.__ways;cb(e,d);},x);" +
  "if(u.indexOf('/api/backgrounds/photos')===0){var l=[],i;for(i=1;i<=(window.__n||9);i++)l.push({id:'File:'+i,name:i%4?'Milky Way over the bay '+i:'M 31, the Andromeda galaxy, through a small telescope in winter',by:i%3?'Ana Silva':'NASA, ESA, and the Hubble Heritage Team (STScI/AURA)',licence:'CC BY-SA 4.0'});return cb(null,{photos:window.__n===0?[]:l,more:24});}" +
  "return g.apply(KOS,arguments);};" +
  "KOS.url=function(u){var m=/photo\\.png\\?id=File%3A(\\d+)/.exec(u);return o.call(KOS,m?'/api/backgrounds/scene.png?scene='+['night','sea','mountains'][m[1]%3]+'&seed='+m[1]+'&w=268':u);};" +
  "window.__ways=[{id:'gemini',name:'Gemini',to:'Google'},{id:'claude',name:'Claude',to:'your computer, and from there to Anthropic'}];KOS.shell.launch('settings',{section:'lockscreen'});})();1";
module.exports = [
  { name: 'lock screen', do: STUB, ms: 900 },
  { name: 'backgrounds, none yet', do: "tap('Picture');setTimeout(function(){tap('Backgrounds')},500);1", ms: 1400 },
  { name: 'draw a scene', do: "tap('Draw a scene');1", ms: 2600 },
  { name: 'one scene', do: "tap('Mountains in mist');1", ms: 1400 },
  { name: 'another one', do: "tap('Another one');1", ms: 1200 },
  { name: 'the night sky', do: "KOS.shell.back();setTimeout(function(){tap('A night sky')},400);1", ms: 1900 },
  { name: 'kept', do: "tap('Keep');1", ms: 1500 },
  { name: 'backgrounds, one', do: "KOS.shell.back();KOS.shell.back();1", ms: 1200 },
  { name: 'from words', do: "tap('Make one from words');1", ms: 900 },
  { name: 'from words, nobody', do: "window.__ways=[];KOS.shell.back();setTimeout(function(){tap('Make one from words')},400);1", ms: 1300 },
  { name: 'find a photo', do: "KOS.shell.back();setTimeout(function(){tap('Find a photo')},400);1", ms: 1300 },
  { name: 'photos', do: "tap('Galaxy');1", ms: 2600 },
  { name: 'no photos', do: "window.__n=0;tap('Old map');1", ms: 900 }
];

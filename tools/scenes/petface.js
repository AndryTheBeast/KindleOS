// The Companion's icon in every place it stands (ui/js/icons.js, KOS.face): the animal that was chosen,
// its egg, and the paw while nobody lives here. Home with its widget and the dock, Weather's line, Today,
// Settings, Ask, the reader's menu, the page of the Companion's games; and all of them side by side.
//   node tools/scene.js tools/scenes/petface.js --sample [--theme=ink] --out=DIR
var KINDS = 'owl fox blot cat hedgehog tortoise worm bird hamster rabbit'.split(' ');
var out = [];
// all twelve in the three sizes of the OS: a row's, Home's, an empty page's
out.push({ name: 'all of them', do: "KOS.shell.home();setTimeout(function(){var p=KOS.ui.page({title:'Icons'}),n=['pet','pet-egg'].concat(" + JSON.stringify(KINDS) + ".map(function(k){return 'pet-'+k;})),l=KOS.ui.h('div',{cls:'list'});" +
  "n.forEach(function(k){var r=KOS.ui.row({icon:k,title:k==='pet'?'Nobody yet':k.slice(4)}),e=KOS.ui.h('span',{html:KOS.icon(k)});e.firstChild.style.width=e.firstChild.style.height='2.4rem';e.style.cssText='position:absolute;right:0.4rem;top:0.2rem';r.style.cssText='position:relative;float:left;width:50%';r.appendChild(e);l.appendChild(r);});p.body.appendChild(l);KOS.shell.launch('settings');setTimeout(function(){var b=document.querySelector('#view .page .body,#view .page-body');b.innerHTML='';b.appendChild(l);},900);},500);1", ms: 2600 });
KINDS.concat(['egg', '']).forEach(function (k) {
  out.push({ name: 'Home: ' + (k || 'nobody'), do: "KOS.ui.closeSheets();KOS.settings.set({homeWidgets:true,homeWidgetIds:['pet','weather','tasks'],dock:['pet','notes','todo','calendar']});KOS.face.wear('" + k + "');KOS.shell.home();setTimeout(function(){KOS.face.wear('" + k + "');},1500);1", ms: 2400 });
});
[['weather', "KOS.shell.launch('weather')"], ['today', "KOS.shell.launch('today')"], ['settings', "KOS.shell.launch('settings')"], ['about around', "KOS.shell.launch('settings',{section:'companion',only:true})"],
  ['find', "KOS.shell.launch('settings');KOS.shell.search&&KOS.shell.search('companion')"], ['bar', "KOS.shell.launch('settings',{section:'home',only:true})"], ['deleted', "KOS.shell.launch('settings',{section:'deleted',only:true})"]].forEach(function (p) {
  out.push({ name: p[0], do: "KOS.ui.closeSheets();KOS.face.wear('fox');" + p[1] + ";1", ms: 2600 });
});
module.exports = out;

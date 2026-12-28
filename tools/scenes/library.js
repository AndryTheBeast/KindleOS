// The Library without Amazon's books (28 Dec 2026): what KindleOS doesn't read is
// not listed, and one line under the list says how many there are; Files and the
// reader say why such a book doesn't open; Settings › Memory with Amazon's
// programs stopped from the start:
// node tools/scene.js tools/scenes/library.js --sample [--scale=1.4 --big --serif --theme=ink]
// (The list with one book left out, its last row; with twelve; a search and a
// kind's filter, where the line has no place; no book of its own and the line
// alone; the locked book asked for by its path; Files: a tap on the locked one,
// on Amazon's kind, and what ⋯ offers for it; Settings › Memory.)
var LOCKED = "'%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\\n3 0 obj<</Filter/ShopLock/V 1>>endobj\\ntrailer<</Root 1 0 R/Encrypt 3 0 R>>\\n'";
var USE = "window.put=function(p,s,then){KOS.api('POST','/api/fs/write?path='+encodeURIComponent(p),s,function(){if(then){then();}},{raw:true});};" +
  "window.del=function(p,then){KOS.api('POST','/api/fs/delete',{path:p},function(){if(then){then();}});};" +
  "window.lib=function(params){KOS.shell.home();setTimeout(function(){KOS.shell.launch('library',params);},300);};" +
  "window.end=function(){var b=document.querySelector('#view .page:last-child .body');if(b){b.scrollTop=b.scrollHeight;}};" +
  "window.row=function(l){var r=document.querySelectorAll('#view .page:last-child .row'),i;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].click();return true;}}return false;};" +
  "window.dots=function(l){var r=document.querySelectorAll('#view .page:last-child .row'),i;for(i=0;i<r.length;i++){var a=r[i].querySelector('.r-title');if(a&&a.textContent.indexOf(l)===0){r[i].querySelector('.btn-ic').click();return true;}}return false;};" +
  "window.btn=function(l){var b=document.querySelectorAll('#overlay button, #view .page:last-child button'),i;for(i=0;i<b.length;i++){if((b[i].textContent||'').replace(/\\s+/g,' ').replace(/^ | $/g,'')===l||b[i].getAttribute('aria-label')===l){b[i].click();return true;}}return false;};" +
  "window.many=function(n,then){var i=0;(function next(){if(i>=n){return then();}i++;put('documents/Scene Shop '+i+'.kfx','x',next);})();};" +
  "window.few=function(n,then){var i=0;(function next(){if(i>=n){return then();}i++;del('documents/Scene Shop '+i+'.kfx',next);})();};";
var LEFT = "(function(){var e=document.querySelector('#view .lib-left');return (document.querySelector('#topbar')||document.body).textContent.replace(/\\s+/g,' ').slice(0,50)+' | '+document.querySelectorAll('#view .page:last-child .list:not(.boxed) .row').length+' rows | '+(e?e.textContent.replace(/\\s+/g,' '):'no line');})()";
var OVER = "(document.querySelector('#overlay .sheet')||document.querySelector('#overlay .dialog')||{}).textContent";
var PAGE = "(document.querySelector('#view .page:last-child')||document.body).textContent.replace(/\\s+/g,' ').slice(0,220)";
module.exports = [
  { name: 'one book is left out', always: true, do: USE + "put('documents/Scene Guide.pdf'," + LOCKED + ",function(){lib();});1", after: LEFT, ms: 4200 },
  { name: 'one book is left out: the last row and the line', do: "end();1", after: LEFT, ms: 1200 },
  { name: 'twelve are left out', do: "many(11,function(){lib();});1", after: LEFT, ms: 6500 },
  { name: 'twelve are left out: the line', do: "end();1", after: LEFT, ms: 1200 },
  { name: 'a search: no line', do: "var f=document.querySelector('#view .page:last-child input');f.value='the';var e=document.createEvent('Event');e.initEvent('keyup',true,true);f.dispatchEvent(e);1", after: LEFT, ms: 1600 },
  { name: 'asked for by its path: locked', do: "lib({open:{path:'documents/Scene Guide.pdf',title:'Scene Guide'}});1", after: PAGE, ms: 4200 },
  { name: 'asked for by its path: Amazon\u2019s kind', do: "lib({open:{path:'documents/Scene Shop 1.kfx',title:'Scene Shop 1'}});1", after: "(document.getElementById('toast')||{}).textContent", ms: 2600 },
  { name: 'files: a locked book', do: "KOS.shell.home();setTimeout(function(){KOS.shell.launch('files',{path:'documents'});setTimeout(function(){row('Scene Guide.pdf');},1800);},300);1", after: OVER, ms: 4200 },
  { name: 'files: Amazon\u2019s kind', do: "btn('OK');setTimeout(function(){row('Scene Shop 1.kfx');},600);1", after: OVER, ms: 2200 },
  { name: 'files: what \u22ef offers for it', do: "btn('OK');setTimeout(function(){dots('Scene Guide.pdf');},600);1", after: OVER, ms: 2200 },
  { name: 'settings: memory', do: "KOS.ui.closeSheets();KOS.shell.home();setTimeout(function(){KOS.shell.launch('settings');setTimeout(function(){row('Advanced');setTimeout(function(){row('Memory');},900);},1500);},300);1", after: PAGE, ms: 6200 },
  { name: 'settings: memory, the programs', do: "end();1", after: PAGE, ms: 1500 },
  { name: 'the list again, tidied', do: "few(11,function(){del('documents/Scene Guide.pdf',function(){lib();});});1", after: LEFT, ms: 7200 }
];

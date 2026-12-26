// A book of pages (a PDF) in the reader: node tools/scene.js tools/scenes/pages.js --books=SOME.pdf [--scale=1.4 --big --serif]
// (any PDF with a few pages, contents and text will do; its name is asked of the Library)
var R = 'KOS.reader.page.reader', V = "(function(){[].filter.call(document.querySelectorAll('.rd .bar button'),function(b){return /^(View|Text)$/.test(b.getAttribute('aria-label'))})[0].click();return 1})()";
function menu(then) { return "(function(){var v=document.querySelector('.rd-view'),r=v.getBoundingClientRect();if(!/menu/.test(document.querySelector('.rd').className))fire(v,'click',r.left+r.width/2,r.top+30);" + (then || 'return 1') + '})()'; }
var SHUT = '(function(){for(var i=0;i<4&&KOS.ui.hasOverlay();i++)KOS.shell.back();return 1})();';
var AT = 'JSON.stringify(' + R + '.at())+" "+' + R + '.printed()+" "+document.querySelectorAll(".rd-pages img").length';
module.exports = [
  { name: 'first page', do: "new Promise(function(r){KOS.get('/api/books',function(e,l){var b=l.filter(function(x){return /pdf$/.test(x.path)&&!/Self-test|Tides of the harbour/.test(x.path)})[0];window.__b=b.path;KOS.shell.launch('library',{open:{path:b.path,title:b.name.replace(/\\.pdf$/,'')},only:true});r(b.path)})})", wait: "document.querySelector('.rd-pages img')", ms: 1500 },
  { name: 'page 8', do: R + '.toPage(7);1', ms: 1500 },
  { name: 'page 8 place', do: AT, ms: 100 },
  { name: 'on', do: R + '.turn(1);1', ms: 1500 },
  { name: 'menu', do: menu(), ms: 500 },
  { name: 'view sheet', do: V, ms: 500 },
  { name: 'margins', do: "tap('As printed');1", ms: 1500 },
  { name: 'margins page', do: SHUT, ms: 900 },
  { name: 'whole', do: menu() + ';' + V + ";tap('Cut off');tap('The whole page');1", ms: 1500 },
  { name: 'whole page', do: SHUT, ms: 900 },
  { name: 'dark', do: menu() + ';' + V + ";tap('As wide as the screen');tap('Darker');" + SHUT, ms: 1800 },
  { name: 'zoomed', do: SHUT + R + '.zoom(2);1', ms: 2500 },
  { name: 'zoomed place', do: AT + '+" "+document.querySelector(".rd-clip").scrollLeft', ms: 100 },
  { name: 'zoomed out', do: R + '.zoom(1);' + R + '.toPage(7);1', ms: 1800 },
  { name: 'held word', do: "(function(){var w=[].filter.call(document.querySelectorAll('.tw'),function(e){var b=e.getBoundingClientRect();return b.top>150&&b.top<560&&b.left>20&&b.left<300&&/[a-z]{5}/.test(e.textContent)})[0];return hold(w,/[a-z]{5,}/.exec(w.textContent)[0]).then(function(){return w.textContent})})()", ms: 900 },
  { name: 'highlighted', do: "tap('Highlight');1", ms: 900 },
  { name: 'contents', do: menu("[].filter.call(document.querySelectorAll('.rd .bar button'),function(b){return b.getAttribute('aria-label')==='Contents'})[0].click();return 1"), ms: 900 },
  { name: 'as text', do: SHUT + 'KOS.shell.back();' + R + ".as('text');1", ms: 2500 },
  { name: 'as text place', do: AT, ms: 100 },
  { name: 'text sheet', do: menu() + ';' + V, ms: 700 },
  { name: 'pages again', do: SHUT + R + ".as('');1", ms: 2500 },
  { name: 'pages again place', do: AT, ms: 100 }
];

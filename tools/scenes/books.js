// The Library with books from everywhere (29 Dec 2026): in folders of one's own, sorted by their
// writer, their series and their folder, and "Where I look": node tools/scene.js
// tools/scenes/books.js --sample [--scale=1.4 --big --serif --theme=ink]
var USE = "window.put=function(p,s,then){KOS.api('POST','/api/fs/write?path='+encodeURIComponent(p),s,function(){if(then){then();}},{raw:true});};" +
  "window.fb=function(t,f,l,s,n){return '<?xml version=\"1.0\" encoding=\"utf-8\"?><FictionBook><description><title-info><genre>prose</genre><author><first-name>'+f+'</first-name><last-name>'+l+'</last-name></author><book-title>'+t+'</book-title>'+(s?'<sequence name=\"'+s+'\" number=\"'+n+'\"/>':'')+'</title-info></description><body><section><p>'+t+'.</p></section></body></FictionBook>';};" +
  "window.lay=function(l,then){var i=0;(function next(){if(i>=l.length){return then();}var b=l[i++];put(b[0],fb(b[1],b[2],b[3],b[4],b[5]),next);})();};" +
  "window.lib=function(){KOS.shell.home();setTimeout(function(){KOS.shell.launch('library');},300);};" +
  "window.end=function(){var b=document.querySelector('#view .page:last-child .body');b.scrollTop=b.scrollHeight;};" +
  "window.sort=function(s){KOS.kv('library').put('prefs',{sort:s,type:'',fontSize:1.15});lib();};";
var BOOKS = "[['Novels/one.fb2','The Harbour Lights','Mara','Finch','The Coast',1],['Novels/two.fb2','The Winter Ferry','Mara','Finch','The Coast',2],['Novels/three.fb2','A Lighthouse in March','Mara','Finch','The Coast',3]," +
  "['Novels/four.fb2','Bread and Salt','Tomas','Alder','',0],['Novels/Old/five.fb2','The Clockmaker of the Long and Winding Street by the River','Ines','Quill','The Clockmaker of the Long Street',1],['Novels/Old/six.fb2','Small Maps','Ines','Quill','',0]," +
  "['A folder of my own with a long name/seven.fb2','Letters to a Gardener','Otto','Bram','',0],['documents/eight.fb2','Night Trains','Otto','Bram','',0]]";
var PAGE = "(document.querySelector('#view .page:last-child')||document.body).textContent.replace(/\\s+/g,' ').slice(0,260)";
module.exports = [
  { name: 'lately read', always: true, do: USE + "lay(" + BOOKS + ",function(){sort('recent');});1", after: PAGE, ms: 6000 },
  { name: 'by author', do: "sort('author');1", after: PAGE, ms: 3000 },
  { name: 'by author, below', do: "end();1", ms: 900 },
  { name: 'by series', do: "sort('series');1", after: PAGE, ms: 3000 },
  { name: 'by folder', do: "sort('folder');1", after: PAGE, ms: 3000 },
  { name: 'by folder, below', do: "end();1", ms: 900 },
  { name: 'where I look', do: "sort('recent');setTimeout(function(){var b=document.querySelector('#view .page:last-child [aria-label=\"Where I look\"]');if(b){b.click();return;}document.querySelector('#view .page:last-child [aria-label=\"More\"]').click();setTimeout(function(){var l=document.querySelectorAll('#overlay button,#overlay .menu-item'),i;for(i=0;i<l.length;i++){if(/Where I look/.test(l[i].textContent)){l[i].click();return;}}},500);},2200);1", after: PAGE, ms: 5200 },
  { name: 'where I look, below', do: "end();1", ms: 900 }
];

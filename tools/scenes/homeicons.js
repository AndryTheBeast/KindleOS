// Home's icons, each by what is drawn: how wide and high its drawing is, of the 24 units of an
// icon's square, the smallest first (28 Dec 2026: the owner saw that "Your computer"'s laptop,
// 19 by 13.5, was smaller than the others).
// node tools/scene.js tools/scenes/homeicons.js --sample
function part(from) {
  return "(function(){var a=document.querySelectorAll('#view .app'),o=[],i;for(i=0;i<a.length;i++){var s=a[i].querySelector('.a-ic svg'),n=a[i].querySelector('.a-name');if(!s){continue;}var b=s.getBBox();o.push([b.width*b.height,(n?n.textContent:'?')+' '+Math.round(b.width*10)/10+'x'+Math.round(b.height*10)/10]);}o.sort(function(x,y){return x[0]-y[0];});var t=[];for(i=" + from + ";i<o.length&&i<" + (from + 9) + ";i++){t.push(o[i][1]);}return o.length+' icons, from the '+(" + from + "+1)+'th smallest: '+t.join(', ');})()";
}
module.exports = [
  { name: 'home', always: true, do: "KOS.shell.home();1", after: part(0), ms: 1500 },
  { name: 'the next nine', always: true, do: "1", after: part(9), ms: 300 },
  { name: 'and nine more', always: true, do: "1", after: part(18), ms: 300 },
  { name: 'and the rest', always: true, do: "1", after: part(27), ms: 300 },
  { name: 'the largest', always: true, do: "1", after: part(36), ms: 300 }
];

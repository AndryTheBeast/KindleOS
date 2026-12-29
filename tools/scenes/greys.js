// Can every word be read? The contrast of each word with what it stands on, on the first page of every
// app and section of Settings, at a step of the contrast (ui/js/tone.js), on Paper and on Ink. What is
// under 4.5 to 1 is said: what can't be used just now (gray on purpose) and a word in an empty field are
// counted apart, from 3 to 1.
//   node tools/scene.js tools/scenes/greys.js --sample --plain [--scale=1.4 --big]      STEPS=1,3 (1)
var STEPS = (process.env.STEPS || '1').split(','), out = [];
var APPS = 'calculator calendar cards claude clock computer cook dict files focus gemini habits highlights journal koreader library news notes pet receive settings sketch store today todo wall wallet weather web wiki'.split(' ');
var PARTS = 'name appearance accessibility keyboard home lock display night time location ai wifi kids applock store known apps backup notifications battery markdown manual support advanced about'.split(' ');
var AUDIT = "(function(){" +
  "function rgb(s){var m=s.match(/[\\d.]+/g);return m?m.map(Number):[0,0,0,0];}" +
  "function lum(c){var a=c.slice(0,3).map(function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2];}" +
  "function bg(el){for(;el&&el.nodeType===1;el=el.parentNode){var c=rgb(getComputedStyle(el).backgroundColor);if(c.length<4||c[3]>0.5)return c;}return /t-ink/.test(document.body.className)?[0,0,0]:[255,255,255];}" +
  "function ratio(c,b){var x=lum(c),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}" +
  "var bad={},n=0,low=99;[].forEach.call(document.querySelectorAll('body *'),function(el){var own='',i;if(el.ownerSVGElement)return;for(i=0;i<el.childNodes.length;i++)if(el.childNodes[i].nodeType===3)own+=el.childNodes[i].nodeValue;own=own.replace(/\\s+/g,' ').trim();" +
  "var f=/^(INPUT|TEXTAREA)$/.test(el.tagName)&&!el.value&&el.placeholder;if(!own&&!f)return;var r=el.getBoundingClientRect();if(r.width<1||r.height<1||r.bottom<0||r.top>innerHeight)return;var cs=getComputedStyle(el);if(cs.visibility==='hidden')return;" +
  "for(var p=el,o=1;p&&p.nodeType===1;p=p.parentNode)o*=+getComputedStyle(p).opacity;if(!o)return;" +
  "var b=bg(el),c=rgb(f?getComputedStyle(el,'::placeholder').color:cs.color),x;c=[0,1,2].map(function(k){return c[k]*o+b[k]*(1-o);});x=ratio(c,b);n++;" +
  "var dim=f||o<1||el.disabled||(el.closest&&el.closest('[disabled],.off,.dis,[aria-disabled=true],.d-off,.out'));low=Math.min(low,x);if(x<(dim?3:4.45)){var k=x.toFixed(2)+' '+(el.className||el.tagName)+' '+(f?'(empty field) ':'')+'\\u201c'+(own||f).slice(0,28)+'\\u201d';bad[k]=1;}});" +
  "var l=Object.keys(bad);return (l.length?'UNDER: '+l.slice(0,6).join(' | ')+(l.length>6?' and '+(l.length-6)+' more':''):'all')+' ('+n+' words, the least '+low.toFixed(2)+')';})()";
STEPS.forEach(function (n) {
  ['paper', 'ink'].forEach(function (theme) {
    var at = theme + ' ' + n + ', ';
    out.push({ name: at + 'home', do: "KOS.ui.closeSheets();KOS.settings.set({theme:'" + theme + "',contrast:" + n + "});KOS.shell.home();1", after: AUDIT, ms: 1500 },
      { name: at + 'quick', do: 'KOS.shell.quickSettings();1', after: AUDIT, ms: 800 });
    APPS.forEach(function (id) { out.push({ name: at + id, do: "KOS.ui.closeSheets();KOS.shell.launch('" + id + "');1", after: AUDIT, ms: 1500 }); });
    PARTS.forEach(function (id) { out.push({ name: at + 'settings ' + id, do: "KOS.shell.launch('settings',{section:'" + id + "',only:true});1", after: AUDIT, ms: 700 }); });
  });
});
module.exports = out;

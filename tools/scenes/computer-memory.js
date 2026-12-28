// What repeats in the computer's chat and in Settings › AI assistants must not grow (rule 17):
//   node tools/scene.js tools/scenes/computer-memory.js --plain
// Each thing is done a number of times, weighed, done as often again and weighed again: the
// second and third line of each must say the same, give or take what a page holds anyway (the
// first round fills what is kept on purpose). Every step waits for the page, not for a clock.
// The computer and its answers are made up (computer.js).
var C = require('./computer.js'), STUB = C.STUB;
var HELP = "window.until=function(c,cb){var n=0;(function look(){var ok=false;try{ok=c()}catch(e){}if(ok||n++>400)return cb(ok);setTimeout(look,25)})()};" +
  "window.rep=function(n,fn){return new Promise(function(r){var i=0;(function next(){if(i++>=n)return r(n);fn(function(){setTimeout(next,40)})})()})};" +
  "window.atHome=function(cb){KOS.shell.home();until(function(){return KOS.shell.current===null&&document.querySelectorAll('#view .page').length<=1&&!KOS.ui.hasOverlay()},function(){setTimeout(cb,60)})};" +
  "window.title=function(){var l=document.querySelectorAll('#view .page');l=l[l.length-1];var t=l&&l.querySelector('.bar-t');return t?t.textContent:''};" +
  "window.rowSub=function(name){var l=document.querySelectorAll('#view .page:last-child .row'),i;for(i=0;i<l.length;i++){var t=l[i].querySelector('.r-title');if(t&&(t.textContent===name||name==='Ask it a test question'&&t.textContent==='Stop')){var s=l[i].querySelector('.r-sub');return s?s.textContent:''}}return null};" +
  "window.idle=function(){var b=document.querySelector('#view .composer .c-send button');return !!b&&b.getAttribute('aria-label')!=='Stop'};" +
  "window.send=function(q){var t=document.querySelector('#view .composer textarea');t.value=q;var e=document.createEvent('Event');e.initEvent('input',true,true);t.dispatchEvent(e);tap('Send')};" +
  "window.wipe=function(cb){var d=KOS.kv('computer');d.get('convos',function(e,l){(l instanceof Array?l:[]).forEach(function(c){d.del('c-'+c.id)});d.del('convos',cb)},[])};";
var ANSWER = "window.__n=0;window.__slow=30;window.__job=function(){return ++window.__n%2?{text:'A lamp is a light that is carried by hand.',length:42,done:false,stage:'answering'}:{text:'',length:42,done:true,model:'Qwen 3.5 2B'}};";
var APP = "function(next){KOS.shell.launch('computer');until(function(){return /Local AI/.test(title())&&!!document.querySelector('#view .page:last-child .empty, #view .page:last-child .list')},function(){atHome(next)})}";
var NOTES = "function(next){KOS.shell.launch('notes');until(function(){return /Notes/.test(title())},function(){setTimeout(function(){atHome(next)},80)})}";
var SET = "function(next){KOS.shell.launch('settings',{section:'ai',only:true});until(function(){return rowSub('Ask it a test question')!==null},function(){atHome(next)})}";
var TEST = "function(next){KOS.shell.launch('settings',{section:'ai',only:true});until(function(){return rowSub('Ask it a test question')!==null},function(){tap('Ask it a test question');until(function(){return /· in \\d|all in/.test(rowSub('Ask it a test question')||'')},function(){atHome(next)})})}";
var NEW = "[].some.call(document.querySelectorAll('#view .page:last-child button'),function(b){return /New chat/.test(b.textContent)})";
// (a visit goes back to the chat it left: the chat is deleted through its own menu, as a person does it)
var inOver = "function(label){return [].some.call(document.querySelectorAll('#overlay button, #overlay .menu-item, #overlay .row'),function(b){return b.textContent.replace(/\\s+/g,' ').trim().indexOf(label)===0})}";
var CHAT = "function(next){var over=" + inOver + ";KOS.shell.launch('computer');until(function(){return /^Local AI/.test(title())&&" + NEW + "},function(){setTimeout(function(){tap('New chat');until(function(){return !!document.querySelector('#view .composer textarea')},function(){send('Tell me of lamps');until(function(){return idle()&&/carried by hand/.test(document.querySelector('#view .chat').textContent)},function(){tap('Chat options');until(function(){return over('Delete chat')},function(){tap('Delete chat');until(function(){return over('Delete')&&over('Cancel')},function(){tap('Delete');until(function(){return /^Local AI/.test(title())&&!KOS.ui.hasOverlay()},function(){atHome(next)})})})})})},60)})}";
function thrice(what, fn, n) {
  return [
    { name: what + ': first round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + n, weigh: true, do: '1' },
    { name: what + ': second round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + 2 * n, weigh: true, do: '1' },
    { name: what + ': third round', hidden: true, do: 'rep(' + n + ',' + fn + ')', ms: 300 },
    { name: what + ', after ' + 3 * n, weigh: true, do: '1' }
  ];
}
module.exports = [
  { name: 'set up', hidden: true, always: true, do: STUB + HELP + ANSWER + "KOS.kv('computer').del('convos');KOS.kv('computer').del('prefs');new Promise(function(r){atHome(function(){r(1)})})", ms: 800 }
].concat(
  // (for comparison, an app that has nothing to do with it)
  thrice('Notes opened and left', NOTES, 60),
  thrice('the app opened and left', APP, 60),
  thrice('Settings › AI assistants opened and left', SET, 60),
  thrice('a test question asked and answered', TEST, 30),
  thrice('a chat asked, answered and deleted', CHAT, 30),
  [
    // its turn never comes: the page asks the kernel again and again by itself
    { name: 'to a waiting chat', hidden: true, do: "window.__slow=100;window.__job={text:'',length:0,done:false,stage:'waiting',ahead:2};window.__looks=0;new Promise(function(r){KOS.shell.launch('computer');until(function(){return /Local AI/.test(title())&&" + NEW + "},function(){setTimeout(function(){tap('New chat');until(function(){return !!document.querySelector('#view .composer textarea')},function(){send('Tell me of lamps');setTimeout(function(){r(1)},3000)})},60)})})", ms: 300 },
    { name: 'waiting for its turn, at the start', weigh: true, do: '1' },
    { name: 'waiting', hidden: true, do: "new Promise(function(r){setTimeout(function(){r(1)},90000)})", ms: 300 },
    { name: 'waiting for its turn, 90 s and some 800 looks later', weigh: true, do: '1' },
    { name: 'waiting on', hidden: true, do: "new Promise(function(r){setTimeout(function(){r(1)},90000)})", ms: 300 },
    { name: 'waiting for its turn, 180 s later', weigh: true, do: '1' },
    { name: 'stopped', hidden: true, do: "tap('Stop');new Promise(function(r){atHome(function(){wipe(function(){r(1)})})})", ms: 500 }
  ]
);

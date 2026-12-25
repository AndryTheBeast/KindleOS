// What the page sweep's taps don't come to: the timer while it runs, the world clock's
// own menu, the alarm's screen, the Wall full of tiles and its editing, pictures of
// several sizes: node tools/scene.js tools/scenes/rest.js [--scale=1.4 --big --serif]
var MIN = 60000;
function kv(ns, k, v) { return "KOS.kv('" + ns + "').put('" + k + "'," + JSON.stringify(v) + ")"; }
function alarm(o) { return "KOS.shell.showAlarm({active:" + JSON.stringify(o) + "});1"; }
function pic(name, w, h) {
  return "new Promise(function(ok){var c=document.createElement('canvas');c.width=" + w + ";c.height=" + h + ";var g=c.getContext('2d');g.fillStyle='#ddd';g.fillRect(0,0,c.width,c.height);g.fillStyle='#000';" +
    "for(var i=0;i<c.height;i+=200){g.fillRect(0,i,c.width,4);g.font='60px serif';g.fillText('line '+i,40,i+80);}" +
    "c.toBlob(function(b){var x=new XMLHttpRequest();x.open('POST',KOS.apiBase+'/api/fs/write?path='+encodeURIComponent('documents/pics/" + name + "'));if(KOS.token)x.setRequestHeader('X-KOS-Token',KOS.token);x.onload=function(){ok(x.status);};x.send(b);});})";
}
var TILES = ['sensor.living_room_temperature', 'sensor.outside_humidity', 'light.kitchen', 'light.bedroom', 'switch.coffee_machine', 'binary_sensor.front_door', 'climate.living_room', 'scene.movie_night'];
var pages = "(function(){KOS.shell.home();KOS.shell.launch('";
module.exports = [
  { name: 'timer runs', do: "KOS.shell.launch('clock',{tab:'timer'});setTimeout(function(){tap('Start timer')},500);1", ms: 1300 },
  { name: 'timer paused', do: "tap('Pause')", ms: 600 },
  { name: 'timer again', do: "tap('Resume')", ms: 600 },
  { name: 'timer one more', do: "tap('1 min')", ms: 600 },
  { name: 'times up', fresh: true, do: "KOS.kv('clock').put('timer',{state:'run',total:45*60000,end:Date.now()+2600,remain:0});setTimeout(function(){KOS.shell.launch('clock',{tab:'timer'})},300);1", ms: 4200 },
  { name: 'stopwatch', fresh: true, do: "KOS.shell.launch('clock',{tab:'stopwatch'});setTimeout(function(){tap('Start')},400);1", ms: 1500 },
  { name: 'stopwatch laps', do: "tap('Lap');setTimeout(function(){tap('Lap');setTimeout(function(){tap('Stop')},900)},900);1", ms: 2600 },
  { name: 'world', fresh: true, do: kv('clock', 'cities', [{ id: 'a', name: 'Lisbon', label: 'Lisbon, Portugal', tz: 'Europe/Lisbon', off: 0, dst: 'eu' }, { id: 'b', name: 'Llanfairpwllgwyngyll', label: 'Llanfairpwllgwyngyll, Anglesey, United Kingdom', tz: 'Europe/London', off: 0, dst: 'eu' }, { id: 'c', name: 'Kathmandu', label: 'Kathmandu, Nepal', tz: 'Asia/Kathmandu', off: 345, dst: '' }]) + ";KOS.shell.launch('clock',{tab:'world'});1", ms: 1200 },
  { name: 'world menu', do: "(function(){var r=document.querySelectorAll('#view .row, #view .clk-city');for(var i=0;i<r.length;i++)if(/Llanfair/.test(r[i].textContent)){r[i].click();return r[i].className}return 'no row'})()", ms: 700 },
  { name: 'world remove', do: "tap('Remove')", ms: 700 },
  { name: 'alarm sunrise', fresh: true, do: alarm({ id: 'x', at: 1766640600000, state: 'light', label: '' }), ms: 700 },
  { name: 'alarm rings', fresh: true, do: alarm({ id: 'x', at: 1766640600000, state: 'ring', label: '', snooze: true }), ms: 700 },
  { name: 'alarm long name', fresh: true, do: alarm({ id: 'x', at: 1766640600000, state: 'ring', label: 'Take the bread out of the oven and call grandmother before nine' }), ms: 700 },
  { name: 'wall full', fresh: true, do: kv('wall', 'config', { tiles: TILES }) + ";KOS.shell.launch('wall');1", ms: 2200 },
  { name: 'wall menu', do: "tap('More')", ms: 700 },
  { name: 'wall edit', do: "tap('Edit the wall')", ms: 1200 },
  { name: 'wall edit tiles', do: "(function(){var s=document.querySelector('#view .page:last-child .scroll')||document.querySelectorAll('#view .scroll');s=s.length?s[s.length-1]:s;s.scrollTop=700;return s.scrollTop})()", ms: 700 },
  { name: 'wall tile menu', do: "tap('Kitchen light')", ms: 700 },
  { name: 'wall connect', fresh: true, do: "KOS.shell.launch('wall');setTimeout(function(){tap('More');setTimeout(function(){tap('Edit the wall');setTimeout(function(){tap('Not connected')},600)},500)},900);1", ms: 3000 },
  { name: 'wall add', fresh: true, do: "KOS.shell.launch('wall');setTimeout(function(){tap('More');setTimeout(function(){tap('Edit the wall');setTimeout(function(){tap('Add a tile')},600)},500)},900);1", ms: 3400 },
  { name: 'pictures made', fresh: true, do: pic('a tall one.png', 800, 4000) + ".then(function(){return " + pic('b wide.png', 3000, 500) + "}).then(function(){return " + pic('c tiny.png', 24, 24) + "})", ms: 300 },
  { name: 'pictures list', do: "KOS.shell.launch('files',{path:'documents/pics'});1", ms: 1200 },
  { name: 'picture tall', do: "tap('a tall one.png')", ms: 1200 },
  { name: 'picture tall end', do: "(function(){var s=document.querySelector('#view .pic-img').parentNode;while(s&&s.scrollHeight<=s.clientHeight+2)s=s.parentNode;if(!s)return 'no scroller';s.scrollTop=99999;return s.scrollTop})()", ms: 700 },
  { name: 'picture wide', do: "tap('Next')", ms: 1200 },
  { name: 'picture tiny', do: "tap('Next')", ms: 1200 },
  { name: 'picture info', do: "tap('Info')", ms: 700 },
  { name: 'picture delete', do: "KOS.shell.back();setTimeout(function(){tap('Delete')},400);1", ms: 1100 }
];

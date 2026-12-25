// Pages that come up by themselves: the desk clock on the charger, a wait for Amazon's
// programs, what Claude asks before it changes something, the end of a focus session,
// a crash's message: node tools/scene.js tools/scenes/appear.js [--scale=1.4 --big --serif]
function ask(tool, args) { return "KOS.shell.launch('claude');setTimeout(function(){KOS.claudeTools.change('" + tool + "'," + JSON.stringify(args) + ",function(r){window.ANSWER=r},function(){})},700);1"; }
var LONG = 'Ask the plumber about the leaking tap in the upstairs bathroom and whether he can come before the holidays';
module.exports = [
  { name: 'desk clock', do: "KOS.standby.show();1", ms: 1500 },
  { name: 'desk clock 12 hours', fresh: true, do: "KOS.settings.set('clock24h',false);KOS.standby.show();1", ms: 1500 },
  { name: 'waiting for home', fresh: true, do: "KOS.settings.set('clock24h',true);KOS.shell.waitStock('Starting the Kindle’s Home');1", ms: 700 },
  { name: 'did not start', do: "KOS.events.emit('stockReady',{error:'The Kindle didn’t answer in three minutes'});1", ms: 700 },
  { name: 'add a task', fresh: true, do: ask('add_task', { text: LONG, due: '2026-12-31', list: 'House and garden', priority: 2, repeat: 'weekly', notes: 'He was here in spring' }), ms: 1900 },
  { name: 'complete a task', fresh: true, do: "KOS.kv('todo').put('items',[{id:'t1',text:'" + LONG + "',list:'Personal',due:'2026-12-31',created:1}]);" + ask('complete_task', { id: 't1' }), ms: 1900 },
  { name: 'add an event', fresh: true, do: ask('add_event', { title: 'Christmas lunch at grandmother’s house', date: '2026-12-27', time: '12:30', end: '16:00', location: 'Rua das Flores 12, third floor', repeat: 'yearly' }), ms: 1900 },
  { name: 'add a note', fresh: true, do: ask('add_note', { title: 'Packing list', body: 'Passport\nCharger\nThe Kindle\nA light jacket\nTickets\nThe blue umbrella\nMedicine' }), ms: 1900 },
  { name: 'add to a note', fresh: true, do: ask('append_to_note', { id: 'n1', text: 'Sun cream' }).replace("KOS.shell", "KOS.kv('notes').put('items',[{id:'n1',title:'Packing list for the winter holidays in the mountains',body:'Boots',created:1,updated:1}]);KOS.shell"), ms: 1900 },
  { name: 'focus done', fresh: true, do: "KOS.kv('focus').put('state',{mode:'work',running:true,length:25*60000,endAt:Date.now()+2500,remaining:0,cycle:3});setTimeout(function(){KOS.shell.launch('focus')},300);1", ms: 4200 },
  { name: 'an app crashed', fresh: true, do: "KOS.ui.alert('Weather crashed','TypeError: undefined is not an object (evaluating f.hourly.temperature_2m)');1", ms: 700 },
  { name: 'open kindle home', fresh: true, do: "KOS.shell.quickSettings();setTimeout(function(){tap('Kindle UI')},600);1", ms: 1500 }
];

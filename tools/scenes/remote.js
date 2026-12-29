// Remote testing's question, with how long it lasts (4 hours, or 8, or 12 for a night):
//   node tools/scene.js tools/scenes/remote.js [--scale=1.4 --big --serif --theme=ink]
// (nothing is turned on: the question is answered with Cancel)
var OPEN = "KOS.shell.home();setTimeout(function(){KOS.shell.launch('selftest')},300);1";
var ASK = "(function(){var s=document.querySelector('#view .page:last-child .row .switch');s.click();return 1})()";
module.exports = [
  { name: 'self-test, remote testing off', do: OPEN, ms: 1600 },
  { name: 'the question, four hours', do: ASK, ms: 900 },
  { name: 'the question, eight hours', do: "tap('8 hours');1", ms: 700 },
  { name: 'the question, twelve hours', do: "tap('12 hours');1", ms: 700 },
  { name: 'cancelled, the switch back', do: "tap('Cancel');1", ms: 800 }
];

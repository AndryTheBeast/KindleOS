/*
 * Local AI (named “Your computer” until 28 Dec 2026; its id stays “computer”): a chat with the small AI that runs on the owner's own
 * computer (kosbridge's local AI; kernel/aidoor.go). No account and no key,
 * and what is asked goes to the computer and no further; only the words of a
 * web search do, as its settings say (js/ailocal.js). The chat itself is in aichat.js.
 */
(function (KOS) {
  'use strict';

  KOS.apps.register({
    id: 'computer', name: 'Local AI', icon: 'localai', category: 'ai',
    description: 'Chat with your own AI: on your computer, or on this Kindle',
    open: function (ctx) {
      KOS.aiChat(ctx, { provider: 'computer', appName: 'Local AI', who: 'your computer', icon: 'pcai' });
    }
  });
})(window.KOS);

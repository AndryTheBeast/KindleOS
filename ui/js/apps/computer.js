/*
 * Local AI (named “Your computer” until 28 Dec 2026; its id stays “computer”): a chat with the small AI that runs on the owner's own
 * computer (kosbridge's local AI; kernel/aidoor.go). No account and no key,
 * and what is asked goes to the computer and no further. The chat itself is
 * in aichat.js.
 */
(function (KOS) {
  'use strict';

  KOS.apps.register({
    id: 'computer', name: 'Local AI', icon: 'pcai', category: 'ai',
    description: 'Chat with the AI on your own computer',
    open: function (ctx) {
      KOS.aiChat(ctx, { provider: 'computer', appName: 'Local AI', who: 'your computer', icon: 'pcai' });
    }
  });
})(window.KOS);

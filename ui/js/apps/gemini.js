/*
 * Gemini — chat with Google's Gemini models using your own API key.
 * The chat itself is in aichat.js; the models' prices and limits come from
 * kernel/gemini.go.
 */
(function (KOS) {
  'use strict';

  KOS.apps.register({
    id: 'gemini', name: 'Gemini', icon: 'star4', category: 'ai',
    description: 'Chat with Google Gemini',
    open: function (ctx) {
      KOS.aiChat(ctx, {
        provider: 'gemini',
        appName: 'Gemini',
        icon: 'star4',
        secretName: 'gemini',
        settingModelPath: 'ai.geminiModel',
        defaultModel: 'gemini-3.8-flash',
        // (kernel/gemini.go, geminiGone: read on Google's page 24 Dec 2026. The user missed 2.5 Flash in the list.)
        modelsNote: 'Looking for Gemini 2.5 Flash or 2.5 Pro? Google retired both on 1 December 2026. What is asked of them is now answered by Gemini 3.5 Flash-Lite and 3.8 Flash.',
        keyHelp: 'Create a free API key in Google AI Studio (aistudio.google.com → Get API key) and paste it here.',
        // a picture for the lock screen (backgrounds.js, kernel/backgrounds.go)
        extras: [{ icon: 'image', title: 'Make a background', sub: 'A picture for your lock screen', onclick: function (c) { KOS.backgrounds.make(c); } }]
      });
    }
  });
})(window.KOS);

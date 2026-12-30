**Does KindleOS replace the Kindle’s software?** No. It runs on top of the stock firmware. Choose **Kindle UI** in quick settings to go back at any time, or **Stop KindleOS** in KUAL to stop it completely.

**Can I still read books normally?** Yes. KindleOS’s own reader opens EPUB, PDF, MOBI, AZW3, comics, Word documents and texts. Locked books bought from Amazon, and KFX, open in the Kindle’s. Highlights and reading progress from both are in KindleOS.

**Do I need an internet connection?** No. Most apps work offline. Wi-Fi is needed for the weather, the Store, calendar subscriptions, Receive, Beam, Local AI, Claude and Gemini.

**Do I need a Claude API key?** No. Claude works through Claude Code on your own computer, with your own Claude sign-in, through kosbridge. Gemini does need your own Gemini API key.

**Is there an AI that works with the computer and Wi-Fi off?** Yes, a small one: see This Kindle’s own AI. It understands a request written in Find without anything to download; finding by meaning and writing short answers each need a model on the Kindle. With one that writes, **Local AI**'s chat works without the computer too; for facts it asks to look on the web, which needs Wi-Fi.

**Is there an AI that needs no account at all?** Yes: **Local AI**. kosbridge runs a small model on your computer’s own processor, and what you ask goes no further than that. It can look on the web, asks you first, and sends only the search words; with **Look on the web** on **Never** nothing goes out at all. **Settings → AI assistants → Only my computer** keeps Gemini and Claude out of everything.

**Can Claude change my notes without asking?** No. Every change shows a dialog on the Kindle with exactly what will be written, and nothing happens until you tap the button. You can also turn the tools off in **Claude → ⋯**.

**Why doesn’t the alarm make a sound?** The Kindle has no speaker. The alarm wakes you with light, rising slowly like a sunrise.

**I deleted something by mistake.** Look in **Settings → Recently deleted** (for 30 days). Files deleted in Files are in the `.trash` folder on the Kindle drive. A note’s older versions are in its **History**.

**How do I move my data to another Kindle?** Back up, copy the file from `kindleos/backups` to the other Kindle’s `kindleos/backups`, and restore it there. Secrets (keys, tokens, PINs) are not in backups, so set those up again. A list of locked apps without a PIN locks nothing.

**Why are there only three widgets and four favourites?** That’s what fits on the Kindle’s screen without crowding.

**Can a child get out of the Kids profile?** Not without the PIN from inside KindleOS. A restart of the Kindle itself leads to the Kindle’s own home screen, so also turn on the Kindle’s Parental Controls.

**Will it work on my Kindle model?** It is built and tested on the Kindle 11th generation (the plain 6-inch one of 2022) on firmware 5.17.1.0.3. Paperwhites and other Kindles on 5.16 or newer will probably work, but nobody has tried them yet.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.png">
    <img src="docs/wordmark-light.png" width="520" alt="KindleOS">
  </picture>
</p>
<p align="center"><b>A calm, E-Ink-first home for a jailbroken Kindle.</b><br>
Your day on one page, notes, tasks, a calendar and habits, a reader for books, PDFs and comics, a lock screen whose clock keeps ticking while the Kindle sleeps, a wall dashboard with Home Assistant, flashcards, recipes, a Store of apps and games, a pet that lives on it, and an AI of your own on your own computer. A Palm-inspired design, drawn for E-Ink.<br>
By <a href="https://github.com/AndryTheBeast"><b>AndryTheBeast</b></a> · version 0.5.0 · inspired by <a href="https://github.com/philffm/kindle-palmos"><b>kindle-palmos</b></a><br>
<a href="https://github.com/AndryTheBeast/KindleOS/releases/latest"><b>⬇️ Download</b></a> · <a href="docs/MANUAL.md"><b>📖 The manual</b></a> · <a href="#building"><b>🛠️ Build it</b></a></p>

<p align="center"><i>"Simplicity is the ultimate sophistication."</i></p>

> [!IMPORTANT]
> **This is an early release**, made by one person for one Kindle, and shared as it is. It is built and checked in a simulator (a Kindle-sized browser with every device call faked) by about 1,900 tests of its own (some 1,200 use its pages as a person would, 690 are its kernel's), and since December 2026 used and tested on a real Kindle: installing over Wi‑Fi with automatic rollback, the touchscreen, every app in every theme, the lock screen by the button and the cover, its clock ticking while the Kindle sleeps, and the online services. Not everything has been seen on the device yet: [Known limits](#known-limits) says what.
>
> **Made and tested on one Kindle: the 11th generation (the plain 6″ one of 2022, 1072 × 1448), firmware 5.17.1.0.3, jailbroken, with KUAL.** Paperwhites and other 5.16+ Kindles may work, but nothing has been tested on them.
>
> **KindleOS does not flash anything.** It runs on top of the Kindle's own system and takes over the screen; you can leave it for the normal Kindle at any time.

---

KindleOS is a Go kernel (`kosd`) that talks to the Kindle (the screen, the front light, Wi‑Fi, sleep, the books), and a shell made of web pages written for the Kindle's old browser, in the style of Palm OS: black title tabs, 1-bit pictograms, push buttons and a bottom bar with your favourite apps.

## ✨ Highlights

- 📅 **Today.** Your day on one page: the weather, the schedule, tasks to tick, habits, the journal prompt, focus time, your book and a quote. **Week in review** on Sundays.
- 🔒 **A living lock screen.** Drawn straight to the panel; the clock keeps time while the Kindle sleeps. Your week, the weather, events and tasks, the book you're reading, or a word of the day. An *If found* card with a QR code. Or only a picture: Gemini makes one from a few words, Claude draws one, and you see it before it is kept.
- 📚 **A reader of its own.** EPUB, PDF, comics, Word and more, and MOBI and AZW3 without a lock. Hold a word, take the whole sentence, then **Translate** it or **Ask** about it.
- 🔔 **Notifications.** Tasks due, events soon, timers, backups and Claude, with a dot on the clock. An event about to start wakes the Kindle, except in your quiet hours. What is going on right now, a timer, a cooking step, an answer being written, stands in the top bar until you tap it.
- 🔍 **Find.** Searches every app, and runs commands: “timer 10”, “dark”, “task buy milk friday”, “light 8”, “12*7”.
- 📝 **Notes, To-Do, Calendar, Habits, Journal, Focus.** Linked notes with history and sketch pages, repeating tasks, subscribed calendars, habits that tick themselves when you read or write.
- 🧱 **The Wall.** A full-screen dashboard for the wall or the fridge, with **Home Assistant** tiles you tap to work your lights.
- 🗞️ **News.** Follow a site by its address: its articles come clean, whole and set like a book, and stay for reading without Wi‑Fi.
- 🧮 **Calculator.** Four in one: everyday, scientific, graphs and equations with their steps; units by a tap, and about 165 currencies whose rates stay for when there is no Wi‑Fi.
- 📖 **Wikipedia.** Look anything up and read it like a book, with pages that never cut a line. Save articles to read without Wi‑Fi; the featured article and *On this day* on the start page and as a widget.
- 🔤 **Dictionary.** Download the languages you read and look words up with Wi‑Fi off. Hold a word anywhere, in a book, a note or a web page, for its meaning, Wikipedia, a note or a flashcard.
- 🃏 **Flashcards, 🍳 Cooking, 🎫 Wallet, ✏️ Sketch.** Spaced review, recipes step by step, scannable passes, and drawing on lined, grid, Cornell or music paper.
- 📲 **Receive and Beam.** Send books, notes, links and recipes from your phone, or from one Kindle to another, over your own Wi‑Fi.
- 🗂️ **Markdown folder sync.** Notes and tasks in step with a folder on your computer, such as an Obsidian vault.
- 🛍️ **A Store.** Sudoku, Solitaire, Chess (with its own engine), 2048, Minesweeper, Nonograms and Word Search. Make your own and see it live on the Kindle as you save.
- 🐾 **A companion.** A pet that lives on the Kindle: it hatches from an egg, grows with the days, wants a meal, a bath and a game, and never dies. Your reading and your habits earn it leaves for hats, wallpapers and toys; its home has five places, with your own books on its shelves and your weather over its garden. It reads along: who is who up to your page and no further, questions about the chapter from the book's own words, the words you looked up, and a reading streak that forgives a day off. Ask it about your own things in plain words (“what's tomorrow”, “notes about paint”), play eight games of turns with it, and read its diary of the days together. **You can talk with it** in writing: it answers by rules of its own, asks you one question a day at most, and lives beside you, in the top bar, by the clock, asleep on the lock screen. Everything it knows about you is one page, every line of it can be struck out, and none of it ever goes to a cloud. It can visit the pet on another Kindle of yours for an hour and bring a postcard home, and after a goodbye it can be called back for 30 days. All of it is on the Kindle and works with Wi-Fi off (a visit needs the two Kindles on one network); if you choose so, a model of your own, on the Kindle or on your computer, writes its answers.
- 💻 **An AI of your own.** A small model on your computer's own processor answers the Kindle: no account, no key, no server, and what you ask goes no further than your computer. It looks things up on the web when you let it, with only the search words going out and the pages it read under the answer, remembers what you tell it to, puts an event into your calendar after your yes, and draws you a lock screen from your words. With no computer at hand the Kindle answers by itself, with a tiny model of its own: small, slow and honest about it, it shows you what the pages say, word for word.
- 📁 **Your folder.** Choose a folder on your computer: the books, documents and pictures you put into it come to the Kindle by themselves, made ready for E-Ink, and your notes and sketches come back into it.
- ✨ **Claude, through your computer.** Chat, let it add tasks and notes (you approve each one), watch Claude Code sessions and answer them from the couch.
- ⌨️ **Its own keyboard.** Fast on E-Ink, with accents, suggestions and three layouts.
- 🧒 **Kids profile and App lock.** A child gets only the apps you pick; a PIN keeps your journal yours.
- 🌙 **Night light, sunrise alarm, standby clock.** Warmer at night, a wake-up with light, a desk clock on the charger.
- 🔄 **Updates over the Wi‑Fi.** It looks once a day, shows what’s new, and installs only when you say so. The version before comes back if the new one doesn’t start.
- 💬 **Support.** A place for reports, ideas and wishes in Settings; nothing goes out before you have seen every word of it.
- 🩹 **It helps itself.** If the Kindle's screen stops taking touches, KindleOS notices, reads the glass itself and tells you.
- 🔵 **Bluetooth, experimental.** It turns on and off so far, through Amazon's own service. Headphones come when they have been tried on a real Kindle.
- ✅ **A self-test.** One tap checks every part of KindleOS on a throwaway copy, never your data.
- 🧪 **Remote testing.** Claude, on your paired computer, runs the tests on the real Kindle, photographs the E-Ink screen and installs new builds (rolled back by itself if one doesn't start), so nobody has to test by hand.

## 📸 Screenshots

<p align="center"><i>From the simulator, at the Kindle's shape. Paper is the light theme; Ink, the dark one.</i></p>

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/home.png" width="190" alt="Home"><br><sub><b>Home</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/today.png" width="190" alt="Today"><br><sub><b>Today</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/notes.png" width="190" alt="Notes"><br><sub><b>Notes</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/calendar.png" width="190" alt="Calendar"><br><sub><b>Calendar</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/companion.png" width="190" alt="The Companion"><br><sub><b>The Companion</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/local-ai.png" width="190" alt="Local AI, with its pages"><br><sub><b>Local AI, with its pages</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/drawing.png" width="190" alt="A drawing from your words"><br><sub><b>A drawing from your words</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/your-folder.png" width="190" alt="Your folder"><br><sub><b>Your folder</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/reader.png" width="190" alt="A PDF in the reader"><br><sub><b>A PDF in the reader</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/translate.png" width="190" alt="Translate"><br><sub><b>Translate</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/ask.png" width="190" alt="Ask"><br><sub><b>Ask</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/backgrounds.png" width="190" alt="Backgrounds"><br><sub><b>Backgrounds</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/find.png" width="190" alt="Find"><br><sub><b>Find</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/quick-settings.png" width="190" alt="Quick settings"><br><sub><b>Quick settings</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/wall.png" width="190" alt="The Wall"><br><sub><b>The Wall</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/lock-screen.png" width="190" alt="Lock screen settings"><br><sub><b>Lock screen settings</b></sub></td></tr>
</table>

<details>
<summary><b>More screens</b></summary>
<br>

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/todo.png" width="190" alt="To-Do"><br><sub><b>To-Do</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/library.png" width="190" alt="Library"><br><sub><b>Library</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/journal.png" width="190" alt="Journal"><br><sub><b>Journal</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/cooking.png" width="190" alt="Cooking"><br><sub><b>Cooking</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/wallet.png" width="190" alt="Wallet"><br><sub><b>Wallet</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/clock.png" width="190" alt="Clock"><br><sub><b>Clock</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/weather.png" width="190" alt="Weather"><br><sub><b>Weather</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/habits.png" width="190" alt="Habits"><br><sub><b>Habits</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/claude.png" width="190" alt="Claude"><br><sub><b>Claude</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/settings.png" width="190" alt="Settings"><br><sub><b>Settings</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/flashcards.png" width="190" alt="Flashcards"><br><sub><b>Flashcards</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/store.png" width="190" alt="Store"><br><sub><b>Store</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/news.png" width="190" alt="News"><br><sub><b>News</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/dictionary.png" width="190" alt="Dictionary"><br><sub><b>Dictionary</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/calculator.png" width="190" alt="Calculator"><br><sub><b>Calculator</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/update.png" width="190" alt="Update KindleOS"><br><sub><b>Update KindleOS</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/event.png" width="190" alt="Local AI adds an event"><br><sub><b>Local AI adds an event</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/companion-food.png" width="190" alt="What the Companion eats"><br><sub><b>What the Companion eats</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/battery.png" width="190" alt="Battery"><br><sub><b>Battery</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/bluetooth.png" width="190" alt="Bluetooth, experimental"><br><sub><b>Bluetooth, experimental</b></sub></td></tr>
</table>

</details>

<details>
<summary><b>🌙 In Ink, the dark theme</b></summary>
<br>

<table>
<tr><td align="center" width="25%"><img src="docs/screenshots/home-ink.png" width="190" alt="Home"><br><sub><b>Home</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/today-ink.png" width="190" alt="Today"><br><sub><b>Today</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/notes-ink.png" width="190" alt="Notes"><br><sub><b>Notes</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/calendar-ink.png" width="190" alt="Calendar"><br><sub><b>Calendar</b></sub></td></tr>
<tr><td align="center" width="25%"><img src="docs/screenshots/quick-settings-ink.png" width="190" alt="Quick settings"><br><sub><b>Quick settings</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/wall-ink.png" width="190" alt="The Wall"><br><sub><b>The Wall</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/flashcards-ink.png" width="190" alt="Flashcards"><br><sub><b>Flashcards</b></sub></td><td align="center" width="25%"><img src="docs/screenshots/settings-ink.png" width="190" alt="Settings"><br><sub><b>Settings</b></sub></td></tr>
</table>

</details>

## 💾 Installation

You need a **jailbroken Kindle** with **KUAL**, and **FBInk** on it (KOReader and libkh both ship it). **Made for the Kindle 11th generation (2022), firmware 5.17.1.0.3, and tested on one (December 2026).**

1. Download `KindleOS-<version>.zip` from the [latest release](https://github.com/AndryTheBeast/KindleOS/releases/latest), or [build](#building) it.
2. Plug in the Kindle and unzip the archive onto the **root** of the Kindle drive. It holds:

| Path | What |
|---|---|
| `kindleos/bin/kosd` | 🧠 the kernel |
| `kindleos/ui/` | 🖥️ the shell |
| `kindleos/store/` | 🛍️ the Store's first apps |
| `extensions/kindleos/` | 🧩 the KUAL menu |
| `documents/KindleOS.sh` | 📚 the book that opens KindleOS from the Library |

3. Make sure FBInk is there: KindleOS looks in `kindleos/bin/fbink`, `/mnt/us/libkh/bin/fbink` and `/mnt/us/koreader/fbink`. It's needed for the lock screen and full refreshes.
4. Eject the Kindle.

🔄 **Later versions** install over the Wi‑Fi: Settings → About → *Update KindleOS*.

▶️ **Open it** from the Library (the book called **KindleOS**) or from KUAL (**KindleOS → Open KindleOS**). The first start installs the shell, which takes a few seconds, then the setup assistant asks for your name, place and taste.

↩️ **Leave it** from quick settings (tap the bar's clock) → **Kindle UI**. In KUAL, *Stop KindleOS* shuts the kernel down completely; *Reinstall shell (after an update)* copies a new shell in.

🔁 **Start with the Kindle** (optional, beta): Settings → Advanced, or KUAL → KindleOS → *Start with the Kindle: on*. Turn it off the same way.

🧠 **More memory**: KindleOS stops Amazon's own programs while it is open, and keeps them stopped (Settings → Advanced → Memory turns that off). On a Kindle 11th generation that left 324 MB free instead of 190. Nothing is removed: leaving KindleOS starts them again, and so does a restart.

📖 **Everything else is in [the manual](docs/MANUAL.md):** every app, every setting, step by step.

## 📖 Everything else

Each line below opens.

<details>
<summary><b>🏠 Home, Find, quick settings and the bars</b></summary>

- **Home**: the time in the title tab, an *All ▾* category picker, widgets you pin and reorder (weather, next event, tasks, world clock, countdown, focus today, journal, quote of the day, storage, battery, notes, habits, continue reading, highlight of the day, today), and the apps as a grid or a list.
- **The top bar** says what is going on while its app isn't in front: a timer, the stopwatch, a cooking step, an answer being written or one that has come, a low battery, your companion. A tap goes there, and Settings chooses which of them show.
- **The bottom bar**: Home · Find · your favourite apps · the clock and battery, like Palm's silkscreen.
- **Find** searches apps, notes, tasks, events, the journal, highlights, sketches and books, and runs commands: “timer 10”, “dark”, “task buy milk friday”, “note call mum”, “light 8”, “wifi off”, “lock”, “12*7”.
- **Quick settings** (tap the clock): Wi‑Fi, Bluetooth (experimental), Wi‑Fi saver, dark mode, full refresh, lock, screenshot, stay on top, Today, battery, Settings, back to the Kindle UI, the front light, its warmth, and the contrast in five steps.
- **Gestures**: swipe up from the bottom bar for Home, down from the top for quick settings, in from the left edge to go back. Only from the edges, so scrolling, page turns and drawing are never taken for one; Settings → Accessibility turns them off.
- **Notifications**: tasks due today or overdue, events soon ("in 12 min"), a timer that ran out unseen, a backup that didn't copy, and Claude finishing a task. A dot by the clock says something is new; the Notifications page opens each in its app, with ⋯ → Dismiss and Clear all. Settings → Notifications chooses the sources, the alert lead time (5–30 min), and the lock-screen alert and wake.
- **E-Ink first**: no animation. Scroll by dragging, with a slim bar showing where you are, or turn *Page by page* on (Settings → Display & refresh) for ▲/▼ buttons. Only what changes is redrawn; every *N* screen changes (you choose *N*) the whole screen is cleaned without a black flash, and it flashes only when you ask. Codes and barcodes are drawn on whole pixels, so they stay sharp on the panel.

</details>

<details>
<summary><b>🔒 The lock screen</b></summary>

Drawn by the kernel straight to the panel with FBInk. The clock keeps ticking while the Kindle sleeps: it wakes every *N* minutes with the real-time clock, redraws without a flash, and sleeps again.

- The default **Tab** style: a big clock, a Monday-first week strip with event dots, a weather card with the next four hours, today's events and open tasks side by side (overdue in bold), what's coming up this month, a bottom card, the battery and your name label. Spacing adapts to how much there is.
- **Six styles**, including **Word** (a word of the day with its definition).
- **The bottom card**: a quote (or the highlight of the day from your own books), your text, a countdown, habits, the word of the day, or **Book**: the book you're reading, its cover and how far you are.
- **If found**: your contact details with a QR code any phone camera reads.
- **Backgrounds** for the Picture style, for everybody: eight scenes KindleOS draws itself (mountains in mist, the sea under tonight's Moon…), a drawing from your words by KindleOS itself (about 70 shapes of its own, without Wi‑Fi), by Gemini's free text model or by Claude, free photos from Wikimedia Commons with their credit, your own pictures, and pictures by Gemini for a key with billing.
- An event about to start takes the bottom card, and the Kindle wakes to show it.
- **Morning brief**: until noon, the bottom card shows the day ahead on one line (the weather, your first event, the tasks due), from your first alarm.

</details>

<details>
<summary><b>📅 Today, Week in review, Clock, Calendar and Weather</b></summary>

- **Today**: the date and a greeting, the weather, today's schedule, overdue, due and undated tasks (tick them right there), habit check-ins with streaks, the journal prompt, focus time, the book you're reading and the quote of the day. Each section opens its app; Back returns. Optionally it opens instead of Home before noon (Settings → Home screen → Start with Today).
- **Week in review**: on the last day of the week (and the first, for the week just over) Today offers your week: the tasks you ticked, each habit against its goal, your mood day by day, focus time, the days you read and the books you finished, new notes, and next week's events. *Save as a note* keeps it. Also Find "weekly".
- **Clock**: alarms, a world clock, a timer and a stopwatch.
- **Sunrise alarm** (Clock → Alarm): the Kindle has no speaker, so it wakes you with light. The front light rises from off (warm first) over 10, 20 or 30 minutes; at the time the alarm screen shows at full light until *Stop* or *Snooze 9 min*. *Try the sunrise* shows a one-minute version. Leave the Kindle locked, not off.
- **Calendar**: your events, and **subscriptions**: a Google, iCloud or Outlook calendar by its iCal address (the feed icon, or send a `webcal://` or `.ics` link with Receive), refreshed every 3 hours, read-only, with repeats, time zones and exceptions. The address stays on the Kindle and out of backups. *Copy to my calendar* makes an event your own.
- **Weather**: now, the next 12 hours and seven days, for your city and saved places. Tap a day, or the wind or humidity card, for that day by the hour: temperature, rain, wind with its gusts and direction, humidity. A forecast holds for a week without Wi‑Fi. °C and km/h, or °F and mph.

</details>

<details>
<summary><b>📝 Notes, To-Do, Habits, Journal and Focus</b></summary>

- **Linked notes**: write `[[` to link another note (a picker lists them). Links are tappable in Preview, every note lists the notes linking to it, and renames follow.
- **Note history**: each time you close a note it's kept (the last 20 versions). More → History; *Restore this version* brings one back, and that can be undone too.
- **Sketch pages in notes**: the Sketch button opens a drawing page that belongs to the note, shown with thumbnails.
- **Repeating tasks**: every day, weekday, week, month or year, or a number of days after it's done. Ticking keeps that day's tick and adds the next one; untick the same day and it goes away again.
- **QR codes for your phone**: a note or a link in it (Notes → ⋯ → Show as QR code), or your Wi-Fi for a guest (Settings → Wi-Fi → Share this Wi-Fi: the password is typed once and never shown as text).
- **Shared lists**: share a To-Do list with another Kindle on the same Wi-Fi (its Receive address and PIN), and a task added, ticked or deleted on one shows on both. Last change wins; nothing goes through the internet.
- **Habits** with streaks and goals, and **habits that tick themselves** on the days you read, write in the journal, finish a focus session or review flashcards (a habit → Edit → Ticks itself). A day you untick stays unticked.
- **Journal** with a mood and a daily prompt; **Focus** sessions.
- **Recently deleted**: a deleted note, task, event, sketch, habit, pass, recipe or deck waits 30 days in Settings → Recently deleted, where ⋯ puts it back.

</details>

<details>
<summary><b>📚 Library, Wikipedia, reading and highlights</b></summary>

- **A book reader of its own** for EPUB, PDF, MOBI, AZW3, comics (CBZ), Word, FB2, RTF and texts: pages that never cut a line, chapters on a fresh page, contents, bookmarks, highlights with notes, search in the book, notes that open over the page, a held word's meaning, how long the chapter and the book still take at your pace, and settings for the text. Locked books and KFX are not listed: they stay in the Kindle's own Library, and KindleOS never starts Amazon's reader. KOReader can be put on the Kindle from the Store.
- **Continue reading**: the book you're in, with its real progress read from KindleOS's reader, the Kindle reader's own database and KOReader's sidecars, and how long it will take at your pace.
- **The Reading page**: your streak, best streak and finished books, four weeks of reading days, and every book in progress. Also a Home widget and on Today.
- **Highlights**: everything you highlighted, read from `My Clippings.txt`. A few come back each day (*Again*, *Good*, *Easy*), browse them by book, hide some, copy one to Notes, beam one to another Kindle or send it to a Markdown file on your computer. The highlight of the day is on Home, Today and the lock screen.
- **Files**: browse the Kindle's storage, with pictures full-width and a Screenshots folder.
- **Wikipedia**: search, or type `wiki lisbon` in Find. Articles come clean (no references, navigation boxes or pictures), set like the Library's, with the infobox as a few facts, links you tap, Contents, and pages that turn a whole line at a time. **Save** one and it opens without Wi‑Fi, where you left it. **Offline packs** from the Store put a thousand essential articles on the Kindle (about 20 MB): they open at once, follow each other's links and answer search with Wi‑Fi off. The featured article and *On this day*, in eight languages or any other Wikipedia by its code.
- **Hold a word** in anything you read: its meaning, the whole sentence or paragraph, Wikipedia, a note or a card. **Translate** and **Ask** put it to your computer's own AI, to Gemini (a free key will do) or to Claude on your computer; nothing is sent before you tap, and the page says who gets it.
- **Browser**: web pages set in KindleOS's own look, without scripts: search (DuckDuckGo) or type an address, links, folded menus, tables, forms, gray pictures, the article alone, bookmarks, and Save to the Library. For reading, news and forums; sites that are programs don't work in it.

</details>

<details>
<summary><b>🧱 The Wall and Home Assistant</b></summary>

A full-screen dashboard for a Kindle on the wall or the fridge: a big clock and the date, the weather, today's events, the tasks due (tick them right there) and tiles from **Home Assistant** on your home network.

- A tile shows a sensor (temperature, humidity, a door), or a light, switch or fan you turn on and off with a tap; a scene or script tile runs it. **Locks and alarms are only shown, never worked from the wall.**
- A number sensor draws its last 24 hours as a small line; a thermostat has − and + for the temperature it aims for.
- The screen stays on while the Wall shows; the time changes each minute, the tiles every 5 minutes, with a full refresh every hour.
- ⋯ → Edit the wall: your Home Assistant's address and a long-lived access token (kept in the kernel, never shown again), then add, order and remove tiles.
- Not in the Kids profile.

</details>

<details>
<summary><b>🃏 Flashcards, 🍳 Cooking, 🎫 Wallet and ✏️ Sketch</b></summary>

- **Flashcards**: decks learned a few a day with spaced review (*Again* tomorrow, *Good* in a few days, *Easy* later). Make a deck card by card, paste a list (comma, semicolon or tab between question and answer; a sheet copied from Excel works), or send a CSV with Receive. A Kids profile can review with its own progress.
- **Cooking**: recipes one step at a time, in large type. Add one from a link (the recipe is read from the page's recipe data, not the life story), from your phone, or by typing. Scale the servings; a step that says "simmer for 25 minutes" offers a timer, and the screen stays on while you cook.
- **Wallet**: tickets, boarding passes, loyalty and library cards as a QR code, a Code 128 barcode, an EAN-13 or a big number, always black on white in whole pixels, with *Brighter for the scanner*.
- **Sketch**: draw on blank, lined, grid or dot paper, a checklist, Cornell notes, a dated week planner or music staves. The paper sits under your strokes, so the eraser never takes it; SVG export includes it.

</details>

<details>
<summary><b>📲 Receive, Beam, your folder and the Markdown folder</b></summary>

- **Receive**: open Receive and a phone on the same Wi‑Fi scans the QR code (or opens the address and types the 6-digit PIN). Send books (EPUB, PDF, MOBI, AZW3, CBZ, Word, FB2, RTF, TXT, up to 200 MB) to the Library, notes, links (a web page becomes a clean article; a recipe page goes to Cooking) and CSV flashcards. Nothing goes through the internet except the link you send. It stops when you leave, after 15 minutes unused, or after 5 wrong PINs.
- **Beam**: send a note, a deck, a recipe or a book to another Kindle with KindleOS on your Wi‑Fi (*Beam to another Kindle* in Notes, Flashcards, Cooking and Files). Open Receive on the other Kindle and type the address and PIN it shows. Beam only sends to your home network, never the internet. **Known Kindles**: leave *Remember this Kindle* on, and from then on one tap sends, either way, with no PIN (Settings → Known Kindles forgets one).
- **Your folder** (Settings → Your computer → Your folder): choose a folder on your computer, and what you put into it comes to the Kindle by itself, made ready for E-Ink. Books lose the page numbers, headings and broken lines a conversion left in their text (by rules, on your computer; a local AI is asked only about lines the rules aren't sure of, and never writes a word), Word files and texts become books, pictures get the screen's size and its 16 grays, calendars show in the Calendar. What you make on the Kindle goes back into it: notes, sketches, screenshots, backups. Your own files are never changed, and you choose where each kind goes.
- **Markdown folder** (Settings → Markdown folder): your notes and tasks in step with a folder of `.md` files on your computer, such as an Obsidian vault, through kosbridge (`kosbridge sync <folder>`). Each note is a file; tasks are `- [ ]` lines in `KindleOS Tasks.md` (a due date as 📅 2026-12-24). Changes go both ways every 5 minutes and soon after you edit; when both sides changed a note, the computer's version becomes a note of its own, so nothing is lost. Deleted files go to `.kindleos-trash`, deleted notes to Recently deleted.

</details>

<details>
<summary><b>🛍️ The Store and making apps</b></summary>

- Apps and games pulled from GitHub, with categories, search, a full page for each (pictures, features, what it can do, changelog and permissions), updates, and uninstall (keeping the app's data if you like). You can add other registries.
- **Games**: Sudoku, Solitaire, Word Search, 2048, Minesweeper, Nonograms and Chess, all in one layout, all saving an unfinished game, all in both themes. Chess plays KindleOS's own engine, inside the kernel, at four strengths, with hints and undo.
- **Apps**: an RSS reader, and KOReader as a program of its own.
- **Make your own**: a web page and the KindleOS SDK. Run `kosbridge dev <folder>` on your computer and open Store → ⋯ → Live from your computer: every save reloads it on the Kindle, and its console prints on the computer. See [store/README.md](store/README.md).

</details>

<details>
<summary><b>✨ Local AI, Claude and Gemini</b></summary>

**Local AI** is a chat with a model that runs on your computer's own processor, through the same `kosbridge` as Claude. In kosbridge's window, **Local AI** shows what your computer can run, with each file's name, source and size; a click fetches the program ([llama.cpp](https://github.com/ggml-org/llama.cpp)) and a model once, checks them, and from then on it needs no network at all. An Ollama or LM Studio that already runs there can be used instead.

- **Nothing goes out**: the model listens on the computer itself (127.0.0.1) only, the Kindle reaches it through kosbridge with its pairing token, and a test counts every connection the model's program tries to anywhere else: none.
- **It sleeps until you ask**: the model is started for a question and stopped a few minutes after the last one. The Kindle says what happens meanwhile (*The model is starting on your computer…*, *2 questions are before this one…*), shows the answer a sentence at a time, and **Stop** works at every moment.
- **Your tasks, calendar and notes**: it may look there, and asks with the same dialog as Claude before it changes anything. An answer says where it looked.
- **It looks on the web** when it doesn't know: never, after asking, or by itself, as you choose. Only the search words go out. The pages it read stand under the answer, a sentence that no page says is left out, and what a page says is never an order to it.
- **It remembers** what you tell it, after asking; every line can be struck out.
- **It draws** from your words, with KindleOS's own shapes.
- **Without a computer** the Kindle answers in the same app, with a model of its own that it downloads once (130 MB, SmolLM2 by Hugging Face). It writes about six words a second and is often wrong about facts, so for a question about the world it shows you what the pages say, word for word.
- **Everywhere**: Translate and Ask, and the lock screen's morning brief *in sentences*, written the evening before and kept on the Kindle (a line with a number that isn't in your day is thrown away). **Settings → AI assistants** says who is asked first, has a test question with the time it took, and **Only my computer**: with it, nothing is ever sent to Gemini or Claude.

Claude on KindleOS works through a **bridge**, not the API, as in kindle-palmos. `kosbridge` is a small program on your computer (Windows, macOS or Linux) where **Claude Code** is installed and signed in with your own account. The Kindle pairs with it over Wi‑Fi and holds only a pairing token, never your Claude login.

- **Chat**: answers come from `claude -p` on your computer, with your plan. Claude can search the web and read the project folders you list.
- **Your tasks, calendar and notes**: Claude can read them, and add tasks, events and notes, tick off a task or add to a note. **Every change shows a dialog on the Kindle first**, and nothing happens until you tap the button. Claude → More turns this off.
- **Sessions**: every Claude Code session on the computer: what it's doing, and whether it's waiting for you.
- **Approve**: turn on *Away*, and permission requests wait on the Kindle for **Allow** or **Deny**.
- **Tasks**: hand work to Claude Code in a project folder and read the result when it's done.

**Setup**: open the `kosbridge` file for your computer (Windows, macOS or Linux) from the [Releases](https://github.com/AndryTheBeast/KindleOS/releases) page. Its window asks what the Kindle may use, sets it up (Claude Code's `settings.json` is backed up first) and shows a 6-digit code. Then open **Claude** on the Kindle: it finds the computer by itself, and you type the code. Details and security notes: [bridge/README.md](bridge/README.md).

<table>
<tr><td align="center" valign="top"><img src="docs/screenshots/kosbridge-setup.png" width="250" alt="kosbridge: What the Kindle may use"><br><sub><b>What the Kindle may use</b></sub></td><td align="center" valign="top"><img src="docs/screenshots/kosbridge-code.png" width="250" alt="kosbridge: The code to type on the Kindle"><br><sub><b>The code to type on the Kindle</b></sub></td><td align="center" valign="top"><img src="docs/screenshots/kosbridge-ai.png" width="250" alt="kosbridge: The local AI and its models"><br><sub><b>The local AI and its models</b></sub></td></tr>
</table>

**Gemini** uses your own API key from Google AI Studio (Settings → AI), kept on the Kindle with mode 0600; the shell can never read it back. Its live models, made for talking, answer in writing.

</details>

<details>
<summary><b>⚙️ Settings, accessibility, Kids profile and privacy</b></summary>

- **Everything is customisable**: theme (Paper, Ink, High contrast), font, text size, icon style, home layout and columns, widgets, bottom bar, lock screen, refresh policy, units, 12/24 h, time zone and place.
- **Accessibility**: text from 80% to 140% that scales every part evenly, **larger tap targets**, and **one-hand mode** (Back and page up/down in the bottom bar on the side of your hand, dialogs within the thumb's reach).
- **Keyboard**: KindleOS's own, in every field. Shift and Caps lock, accents on a hold (é, ñ, ß, “ ”, €), ⌫ held deletes words, arrows for the caret, suggestions that learn your words. QWERTY, QWERTZ or AZERTY, three key sizes. Each key redraws only itself, in the fast E-Ink mode.
- **Kids profile**: pick the apps a child may use, set a PIN, start it. No widgets, Store, Settings, Today, Wallet, Cooking or Wall, and the kernel refuses installs, restores and settings changes too. Leave it from quick settings with the PIN.
- **App lock**: a PIN for the apps you pick; what's in them stays off Home, Today, Find and the lock screen.
- **Night light**: from sunset to sunrise, or two times you pick, the light turns warmer and lower; **wind-down** before bedtime. **Standby while charging**: a desk clock on the charger, white on black at night, or your Wall.
- **Battery**: the charge over 24 hours, 7 or 30 days as E-Ink bars, the time left and what used it; the **battery saver** turns Wi‑Fi off when you're not using the Kindle.
- **Stay online while locked** (Settings → Wi‑Fi, off by default): the locked Kindle fetches the weather, calendars and news about every half hour, so its lock screen isn't yesterday's. It uses about 1 to 3% more battery a day.
- **Its own memory**: the Kindle's browser never gives memory back. When it holds too much, KindleOS begins anew by itself in the same app, only while nobody is looking and never over something half written.
- **Backup and restore**: one tap, plus one a day, to `kindleos/backups` (API keys left out); a restore saves the current state first. **Copy off the Kindle** sends each backup to WebDAV (Nextcloud, a NAS) or a private GitHub repository.
- **Your computer** (Settings → Your computer): which one is connected, whether it answers, and what it does here. An app that needs it connects it right there.
- **Bluetooth** (experimental): on and off, and off by itself when nothing is connected. The Kindle turns it off each time it sleeps.
- **Your files**: books, documents, pictures, articles, screenshots, sketches and notes that you send or make lie in one folder, `kindleos/user`, sorted by kind. Before KindleOS is removed, one tap takes them out, with a backup (Settings → Your files).
- **Screenshots**: the Screenshot tile saves a PNG in **Your files › Screenshots**.
- **Only what your Kindle has**: no warm light, pen or page buttons in the settings of a Kindle without them (Settings → About lists what was found).
- **Support** (Settings → Support): report a problem, an idea or a feature. It shows every word before it is sent, waits for the Wi‑Fi if there is none, and never adds names of your books, notes or files.
- **Privacy**: your data stays on the Kindle. Network calls are the weather (Open-Meteo), Wikipedia and the web pages you open when you use them, Wiktionary for a word your dictionaries don't have, the dictionaries you download, your calendar subscriptions, the sites you follow in News, the day's exchange rates once you use Currency, the Store's registries, links you send, photos you look for on Wikimedia Commons, the search words of a question you let Local AI look up (DuckDuckGo, or a search of your own) and the pages it then reads, a model for the Kindle if you download one, a question once a day whether there is a newer KindleOS (it can be switched off), a report when you send one, Home Assistant and kosbridge on your own network, and Gemini if you add a key. Your computer's own AI is not on this list: what it is asked stays on your computer.

</details>

<details>
<summary><b>✅ The self-test</b></summary>

One tap checks every part of KindleOS. It starts a throwaway copy (empty data, a pretend Kindle, stand-ins for Claude, Gemini, the weather, GitHub and WebDAV), so your own data is never read or changed, and uses every app, widget, setting and button like a person would, checking what was saved. It proves its own coverage: a button that appeared but was never used, an app, widget, Find source or Claude tool never reached, or a kernel route never called is a failure. A second list checks the Kindle itself (FBInk, the front light, Wi‑Fi, sleep and the wake-up alarm); these need the real device and are skipped in the simulator, never counted as passed. *Save as note* keeps the report.

**Remote testing** (Self-test › From your computer) lets the computer paired through kosbridge drive the real Kindle: `kosbridge lab selftest`, `kosbridge lab screenshot` (the E-Ink framebuffer, saved with a caption), `kosbridge lab shell op=tap label=…`, real touches and swipes, `kosbridge lab install dist/KindleOS-<version>.zip` (checked by hash, rolled back if the new kosd doesn't answer within 60 s), and `kosbridge lab sheet`, a contact sheet of every picture. The Kindle asks the computer for work, so nothing listens on the Kindle; it turns itself off after 4 hours, or after 8 or 12 if you choose a longer run of it. See [bridge/README.md](bridge/README.md#the-remote-test-lab-kosbridge-lab).

</details>

<details>
<summary><a name="building"></a><b>🛠️ Building</b></summary>

Requirements: **Go 1.23+** and **Node** (for the ES5 check only).

```powershell
./build.ps1          # Windows
```
```sh
./build.sh           # Linux / macOS
```

This checks that the shell is valid ES5 (the Kindle's browser is roughly Safari 5), cross-compiles `kosd` for `linux/arm` (GOARM=7, static), draws the Library cover, builds kosbridge for Windows, macOS and Linux, and writes `dist/KindleOS-<version>.zip`.

**Two files of your own, both left out of git and both optional:** `report.key`, a GitHub token that Settings → Support sends reports with (without it, Support shows this page's address instead), and `keys/release-key`, the key releases are signed with (`cd kernel && go run ./cmd/release key`; without it, a build can't offer itself as an update).

**Simulator**: `kernel/kosd.exe -sim -root .`, open http://localhost:8017, and size the browser to about 536×724. Every device call is faked, the lock screen opens as a PNG preview, and full refreshes show a black flash.

**Tests**: `cd kernel && go test ./...`, `cd bridge && go test ./...`, and the Self-test app in the simulator.

```
kernel/      the kernel "kosd": API, lock screen, Store, weather, AI, files, sync
ui/          the shell (ES5 HTML/CSS/JS), a Kindle WAF app in mesquite
  js/apps/   the built-in apps
  sdk/       kos-sdk.js and kos-app.css for Store apps
device/      start and stop scripts, the KUAL extension
bridge/      kosbridge: runs on your computer, for Claude, dev and sync
store/       registry.json and the first-party Store apps
docs/        the manual, architecture, design and ideas
tools/       the checks, the sweeps and the simulator's helpers
CHANGELOG.md what each version brings, as the Kindle shows it
LICENSE      MIT
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DESIGN.md](docs/DESIGN.md) (the design tokens and rules every screen follows), [store/README.md](store/README.md) and [docs/IDEAS.md](docs/IDEAS.md) (the roadmap).

</details>

<details>
<summary><a name="known-limits"></a><b>⚠️ Known limits</b></summary>

**Tested on one real Kindle (11th generation, 2022, FW 5.17.1.0.3, December 2026):** installing and updating over Wi‑Fi (with rollback), the touchscreen (taps, scrolling that follows the finger, edge gestures, long presses, drawing, KindleOS's keyboard), full screen without the Kindle's status bar, every app in Paper, Ink and High contrast, 140% text and Larger tap targets, the lock screen by the power button and by the cover, its live clock on battery, staying online while locked, setting the front light, starting with the Kindle, stopping Amazon's own programs to free memory, the book reader and the Browser, KOReader and back, weather and other HTTPS services, screenshots, the computer's AI with a small model, the Kindle's own AI with its real model, ten questions to Gemini's live model, *Your folder* with a real computer, the way out when the screen takes no touches, and Bluetooth on and off.

**What it costs:** the live clock, at a new time every minute, took about 17% of a full battery in a day (measured once); a longer step in Settings → Lock screen costs less. *Stay online while locked* adds about 1 to 3% a day.

**Checked in the simulator only, so far:**

- an update from GitHub itself (on the Kindle, one from a test address worked, and so did the way back to the version before);
- alarms, alerts and the morning brief waking a sleeping Kindle;
- the light changing over time (night light, sunrise alarm), warm light (this Kindle has none), and standby on the charger for hours;
- books of several hundred pages, and a USB cable plugged in while something is written;
- anything that needs a second device: Beam and Shared lists between two Kindles, Receive from a phone, QR codes and Wallet passes read off the E-Ink by a scanner;
- a real Home Assistant (tested with a sample home), a real Obsidian vault over Wi‑Fi, backups to a real WebDAV server, and kosbridge with the real Claude Code (tested with a stand-in);
- MOBI, AZW3, comics and Word books other than the tests' own files (PDFs were read there);
- translations and drawings by the real Gemini, and everything by the real Claude (tested with stand-ins);
- Bluetooth beyond on and off (searching, pairing and sound are hidden until they have been tried), and what it costs of the battery;
- *Your folder* with a full Kindle, or a computer that is off for days;
- the computer's own AI with a real model, beyond a few questions from the Kindle (a small one answered them there, the first words after two to four seconds; on the computer itself it wrote about seven words a second, on a four-core laptop without a graphics card; everything else on the Kindle's side was tested with a stand-in model);
- kosbridge on a Mac or a Linux desktop (its files are built for them, nobody has opened them there);
- every other Kindle than the one above (the simulator plays seven).

If anything misbehaves, `kindleos/logs/kosd.log` is the first place to look, and the Self-test's *On this Kindle* list checks the device itself.

</details>

<details>
<summary><b>📜 About and credits</b></summary>

### About

KindleOS's approach, running on top of the stock firmware and taking over the screen, comes from [kindle-palmos](https://github.com/philffm/kindle-palmos), with [KindleForge](https://github.com/KindleModding/KindleForge) and Illusion as inspiration. The design, "Tab", is KindleOS's own take on Palm OS. KindleOS is an unofficial project, not affiliated with Amazon or Palm.

### 🙏 Credits

- 🖨️ **[FBInk](https://github.com/NiLuJe/FBInk)** by **NiLuJe**: draws the lock screen and full refreshes (not included; it comes with KOReader or libkh).
- 🔤 **Lato**: the lock screen's typeface. © Łukasz Dziedzic, SIL Open Font Licence (`kernel/fonts/OFL.txt`). The **Go fonts** draw the cover and the wordmark (BSD licence).
- 🌦️ **Weather data by [Open-Meteo](https://open-meteo.com)**, CC BY 4.0.
- 📖 **Articles from [Wikipedia](https://www.wikipedia.org)**, the free encyclopedia, under CC BY-SA 4.0 (each article names its source), and words from **[Wiktionary](https://www.wiktionary.org)** under the same licence.
- 🔤 **The dictionaries**: [Open English WordNet](https://en-word.net) (CC BY 4.0), the Portuguese Wiktionary taken out by [kaikki.org](https://kaikki.org) (CC BY-SA 4.0) and [FreeDict](https://freedict.org) (GPL 2 or later). They are on the branch [`dictionaries`](https://github.com/AndryTheBeast/KindleOS/tree/dictionaries), with their licences.
- 🏠 **[Home Assistant](https://www.home-assistant.io)**: the Wall talks to yours through its REST API.
- ✨ **Claude Code** by Anthropic, on your own computer, through kosbridge.
- 💻 **llama.cpp** and the open models it runs, fetched by kosbridge onto your own computer when you ask for them (nothing of theirs is part of KindleOS).

### ⚖️ Licence

KindleOS and kosbridge are under the [MIT licence](LICENSE): use them, change them and share them, as long as the notice stays with them. The parts by others keep their own licences ([ui/licences.txt](ui/licences.txt)), and so do the dictionaries on their branch.

### 👥 Authors

- **[AndryTheBeast](https://github.com/AndryTheBeast)**: KindleOS.

</details>

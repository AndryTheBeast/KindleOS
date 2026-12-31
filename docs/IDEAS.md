# Ideas and roadmap

These are ideas for making KindleOS the best thing a Kindle can run, roughly in
order of value per effort.

## Next (0.2)
- ~~**Reading hub**~~ (done in 0.1: Library › Reading, the Home widget and Today).
- **Reading goals**: a yearly book goal ("12 books in 2027") and a daily minutes or
  pages goal, with the ring on the lockscreen's bottom card.
- **Reading time, not just progress**: log the minutes the stock reader is in front
  (from the `appmgrd` foreground app) so time-to-finish uses real reading speed.
- **Book notes**: a note linked to each book in the Reading list, opened from the
  book's row, which later links to its highlights.
- **Finished shelf**: a year-in-books page with covers (from the cc.db thumbnails),
  shareable as a PNG to `documents/`.
- ~~**Highlights review**~~ (done in 0.1: the Highlights app, the lockscreen Quote card,
  Home and Today).
- **Vocabulary review**: the vocabulary builder's words (`vocab.db`, read with
  `sqlite3` like `cc.db`) as cards in Highlights, with the sentence they came from.
- **Cloze cards**: hide a key phrase of a highlight and reveal it on tap, for
  passages you want to remember word for word.
- **Review streak and goal**: a small "reviewed 5 of 5 today" ring on Today and a
  streak, like Habits.
- **Highlight sharing**: a highlight as a clean PNG card (the lockscreen renderer)
  saved to `documents/`, to send from a computer.
- **Tags and favourites** for highlights, and a "favourites only" lockscreen pick.
- ~~**Send to Kindle, locally**~~ (done: the Receive app, a PIN- and QR-protected
  `/drop` page on the Wi‑Fi address; books, notes and links, links as clean
  articles). Next:
  - save articles as EPUB with their pictures (greyscaled, small), so the stock
    reader shows them with a table of contents;
  - "Read later" in bulk: paste several links, or send a whole RSS feed's last
    five posts;
  - send from the computer: kosbridge forwards to the Kindle's drop page, so a
    browser bookmarklet saves the page you're on;
  - Receive in Quick settings, with the PIN shown on the lockscreen while it runs;
  - an Articles shelf in the Library with "read" marks and a weekly digest on
    Today;
  - send a photo from the phone as a lockscreen wallpaper, dithered for E-Ink;
  - hyphenation for the text reader (lang on paragraphs) so justified lines
    don't open wide gaps.
- ~~**Calendar sync**~~ (done: read-only ICS subscriptions in the Calendar, Today,
  Home, Find and on the lockscreen; add by URL or with Receive). Next:
  - a colour-free mark per calendar (outline, dot, square) so two feeds can be
    told apart in the month grid;
  - "Leave by" on the lockscreen for an event with a location, from a travel time
    you set once;
  - two-way CalDAV (Nextcloud, Fastmail, iCloud app passwords) for your own
    events;
  - holiday calendars by country one tap away (Google's public feeds);
  - a "Free / busy" week view for planning, from all calendars at once;
  - smart wake for the first event of the day.
- **To‑do sync**: CalDAV/Todoist import.
- **RSS → EPUB digest**: every morning, build a newspaper-style EPUB from your feeds,
  ready when you wake up.

## Fresh ideas (after the 0.1 backlog, December 2026)

Picked for a Kindle on E-Ink: things it's good at (always on, glanceable, a
week on a charge, a light instead of a speaker) and fixes for what it's bad at
(typing, no sound, no notifications).

**Make the device test easy**
- **Self-test app**: runs the "still untested" list on the Kindle itself and shows
  pass/fail per line: draw a test card through FBInk, an RTC wake in 2 minutes,
  fbgrab, sqlite3 on cc.db, the iptables rule for port 8017, TLS to GitHub, free
  space, the WebKit features we rely on. Exports a report through Receive.
- **Diagnostics bundle**: kosd's log, settings without secrets and the self-test
  report as one zip, for bug reports.

**Typing without the on-screen keyboard**
- ~~**Our own keyboard**~~ (done, item 16: Settings → Keyboard). (No phone
  companion and no stroke-writing strip for now: the user's call.)
- **Keyboard, next**: a Greek and a Cyrillic layout (switched with a globe key),
  next-word suggestions after a space (from the learned pairs), a thumb split
  layout for one-hand mode, swipe the space bar to move the caret, and text
  shortcuts ("omw" → "On my way") kept with the learned words.
- ~~**Find runs commands**~~ (done, item 22: `ui/js/commands.js`, a *Do* row at
  the top of Find).
- **Find commands, next**: "event dentist friday 10:00"; "journal …" adds to
  today's entry; "habit read" ticks one off; "remind me in 20 min to …" (a timer
  with a label); unit conversions ("5 km in miles"); a Find widget on Home that
  opens with the keyboard up.

**Things only a light can do**
- ~~**Sunrise alarm**~~ (done, item 23: Clock → Alarm, `kernel/alarm.go`, the
  shell's alarm screen).
- **Sunrise alarm, next**: a Home widget and a lock-screen line with the next
  alarm; "skip the next one" (holiday) without turning it off; an alarm that
  follows sunrise at the saved location; Today's "Good morning" summary on the
  alarm screen (weather, first event, tasks due).
- ~~**Night light schedule**~~ and ~~**Wind-down**~~ (done, item 24: Settings →
  Night light, `kernel/nightlight.go`).
- **Night light, next**: during wind-down Home shows only reading, the journal
  and tomorrow's first event; the Kids profile gets a bedtime that locks every
  app but Library; a "reading in bed" quick setting (lowest light, warmest,
  Ink) for one tap; the lock screen dims its card to grey at night.

**Glanceable, always on**
- ~~**Standby while charging**~~ (done, item 25: Settings → Display & refresh,
  `ui/js/standby.js`, `kernel/standby.go`).
- **Standby, next**: a highlight of the day under the lines; "Standby only at
  night" (from the night light's schedule); a page of the book you are reading
  instead of the clock; the next alarm on the desk clock; a slow drift of the
  whole layout every hour so no pixel stays lit for days.
- ~~**Wall dashboard**~~ (done, item 34: `ui/js/apps/wall.js`, Home Assistant
  through `kernel/homeassistant.go`).
- **Wall, next**: a thermostat tile with − and +; a media player tile; Home
  Assistant's own areas as sections; the Wall starting by itself on the charger
  (with Standby); a family message board tile written from the phone through
  Receive; the tiles updated live over Home Assistant's websocket.
- ~~**Wallet**~~ (done, item 27: `ui/js/apps/wallet.js`, QR from the kernel).
- **Wallet, next**: a pass sent through Receive (a photo of the code read on
  the computer by kosbridge); the pass of the day as a lock-screen card and a
  Today row; Aztec and PDF417 for airline boarding passes (they are neither
  QR nor Code 128); a pass's code shown at the lock screen without unlocking.
- ~~**Now reading on the lockscreen**~~ (done, item 26: the Book bottom card,
  `kernel/lockscreen_reading.go`).
- **Now reading, next**: "about 3 days left" under the bar from the reading
  pace; a full-screen cover as a lock-screen style of its own; tap the card
  on wake to open the book in the stock reader.

**A real OS needs these**
- ~~**Notifications**~~ (done, item 17: the dot by the clock, quick settings'
  bell, the Notifications page, Settings → Notifications, the alert card on the
  lock screen and the RTC wake for it).
- **Notifications, next**: snooze an event's alert ("again in 5 min") from ⋯;
  a habit not ticked by 20:00 as an optional source; a weekly "3 tasks overdue
  for a week" nudge instead of one line each; quiet hours (no wake at night);
  the front light pulsing once for an alert while the Kindle is in use, since
  it has no speaker.
- ~~**Recently deleted**~~ (done, item 19: `KOS.bin`, Settings → Recently
  deleted, a button at the end of each app's list).
- **Recently deleted, next**: Undo in the toast right after a delete (one tap,
  10 seconds); journal entries and highlights hidden from review in the bin too;
  a note put back relinks its sketch pages; the lock screen's "If found" card
  never shows deleted text.
- ~~**Note history**~~ (done, item 20: Note → More → History, kv
  `notes/hist-<id>`).
- **Note history, next**: show what changed between two versions (added lines
  in bold, removed ones struck through); copy a paragraph out of an old version
  without restoring all of it; a version kept every hour while a long editing
  session stays open.
- ~~**App lock**~~ (done, item 21: Settings → App lock, `kernel/applock.go`,
  `KOS.appLock`).
- **App lock, next**: stay unlocked for a few minutes after leaving an app
  (a setting: at once / 1 min / 5 min); lock single notes (a 🔒 in the note's
  ⋯) instead of the whole app; the PIN on the Kindle's own lock screen too, with
  the Kids profile's pad; a hint on the lock screen after three wrong tries.
- ~~**Recurring tasks**~~ (done, item 18: To-Do's Repeat menu, `KOS.todoUtil`).
- **Repeating tasks, next**: "every 2 weeks" and "on Mon and Thu"; an end
  ("until 30 June", "10 times"); a streak line ("done 12 times in a row") on the
  task; skip this one (move it to the next date without ticking it); "every
  week" typed in quick add ("water plants every week").
- ~~**Gestures**~~ (done, item 28: `ui/js/gestures.js`, Settings → Accessibility).
- **Gestures, next**: in from the right edge for Find; a two-finger tap for a
  full refresh; a long press on the bottom bar's clock for the front light.
- ~~**Cooking mode**~~ (done, item 29: the Cooking app, `ui/js/apps/cook.js`,
  `kernel/recipe.go`).
- **Cooking, next**: a shopping list from a recipe's ingredients into To-Do;
  several timers at once, each named after its step; metric and US units
  converted; "cook again" history with notes ("less salt").
- ~~**Flashcards**~~ (done, item 30: `ui/js/apps/cards.js`,
  `kernel/flashcards.go`).
- **Flashcards, next**: reversed cards (answer first) per deck; a card of the
  day on the lock screen like the highlight of the day; a picture on a card
  (from Sketch); typing the answer for spelling practice; a deck shared to
  another KindleOS with Beam; Anki `.apkg` import.
- ~~**Paper templates for Sketch**~~ (done, item 31: dot grid, checklist,
  Cornell notes, week planner, music staff, from the paper menu).
- **Sketch papers, next**: a month planner; graph paper with a bolder line
  every fifth; isometric dots for drawing in 3-D; handwriting lines (the
  school kind, with a dashed middle line) for the Kids profile; a paper of
  your own, from a PDF page or a picture sent through Receive.
- ~~**Weekly review**~~ (done, item 32: Today › Week in review, saved as a
  note). Not done: sending it to the phone as a PDF, which needs a way from the
  Kindle to the phone (see Beam, and a Receive "outbox" below).
- **Week in review, next**: a month in review; the week's highlights and
  flashcards; a "best day" line; the review on the lock screen on Sunday.
- **Receive outbox**: files the Kindle offers to the phone on the Receive page
  (a week in review as a PDF, an exported sketch, a note as text).
- ~~**Reading habit by itself**~~ (done, item 33: any habit can tick itself
  from reading, the journal, focus or Flashcards).
- **Habits that tick themselves, next**: minutes rather than days ("read 20
  minutes" from the reader's own time), a Sketch habit, a "no phone" habit
  from Focus streaks.

**Platform**
- ~~**kosbridge dev**~~ (done, item 35: `kosbridge dev <folder>`, Store › Live
  from your computer).
- **kosbridge dev, next**: a screenshot of the Kindle's screen sent back to the
  computer on each reload; `kosbridge new <name>` making a starter app folder;
  publishing a finished app to a Store source from the computer.
- ~~**Two-way sync with a folder of Markdown files**~~ (done, item 36:
  Settings › Markdown folder, `kosbridge sync <folder>`).
- **Markdown folder, next**: tags as `#tags` and pinned notes as front matter;
  a renamed file followed as a rename rather than delete-and-new; the journal
  as daily notes (`Journal/2026-12-16.md`); highlights as one file a book.
- ~~**Beam**~~ (done, item 37: notes, decks, recipes and books, through the
  other Kindle's Receive and its PIN).
- **Beam, next**: finding the other Kindle without typing its address (a
  broadcast on the Wi‑Fi, Palm IR style); events and tasks; a sketch as a
  picture; several items at once; Beam from a Kids profile to the owner's.

**After the self-test (December 2026)**
- **Self-test on a schedule**: run the KindleOS suites at night while charging
  and put a line on the lockscreen only when something broke.
- **Report to the computer**: send the self-test report through kosbridge, so a
  failure on the Kindle can be read (and fixed) at the desk.
- **Screenshots in the report**: on a failure, keep a picture of the sandbox's
  screen at that moment next to the step that failed.
- **Timing budget**: remember how long each suite took and flag one that got
  much slower, so a slow screen on the Kindle's CPU is caught early.
- **Store apps declare their tests**: a Store app ships a small test file the
  self-test runs after installing it, so third-party apps are covered too.

**After Round two (December 2026)**
- ~~**A lint for the self-test's checks**~~ (done: `tools/check-selftest.js`, run
  by the build, reads 2,155 checks and follows their helpers; it found one more,
  a Notifications check that gave a bare number as its failure). Next:
  - learn the kinds of data fields from the kernel's Go structs, so `v && v.items`
    in a kv() check (an object, never `true`) is caught too;
  - run it inside the Self-test app at the start of a run, so a run on the
    Kindle reports a bad check before it wastes half an hour.
- **Shared lists between Kindles**: a shopping list or a reading list kept in
  step between two KindleOS on the same Wi-Fi, built on Beam and Receive.
- **Send a highlight**: Beam a passage to another Kindle, or to the computer
  through kosbridge, with the book and the page.
- **The Wall starts on the charger**: a Kindle on the wall shows the Wall
  instead of the standby clock when it's plugged in.
- **Morning brief on the lock screen**: at the alarm's time, the bottom card
  shows the weather, the first event and the tasks due, ready when you wake.
- **Quiet hours**: Notifications that wait until morning, with the lock-screen
  alert and wake held back at night.
- **Undo after a tick**: ticking a task or a habit shows *Undo* in the toast
  for a few seconds, for a slip of the finger on a touchscreen.
- **Home Assistant, more**: a tile's history as a small E-Ink graph, and
  thermostat tiles with − and + steps.

## Lockscreen
- More styles: a photo or E-Ink art wallpaper with an overlay. ~~"Word of the day"~~ (done:
  a style and a bottom card, 60 built-in words). Next:
  - words in Greek (or the dictionary language of the Kindle), and a "learn a word"
    list fed from Library lookups;
  - tap the word on Home or Today to see it again, with a "Know it / Learn it" choice.
- A widget that shows the page you're on in the current book.
- ~~QR code with "If found, please return to…"~~ (done: a card with a built-in
  encoder, tested by decoding the drawn pixels). Next:
  - a Wi-Fi sharing QR (`WIFI:T:WPA;S:…;P:…;;`) on a quick-settings tile, with a
    warning that the password shows on screen;
  - QR codes in Notes ("show as QR" for a link or text, to move it to a phone);
  - a "pair with kosbridge" QR holding the Kindle's IP and a one-time code.
  - a sealed line between Kindle and kosbridge: the 6-digit code as the password of a key
    exchange (PAKE, such as SPAKE2 or CPace), and everything after it encrypted. Today the
    token travels in the clear on the home Wi-Fi. Found while building the search, December 2026.
- ~~Smart wake interval~~ (done: every minute while charging, at least 15 minutes
  below 20% battery; Settings → Lock screen → Smart updates).

## Productivity
- **Pomodoro + focus stats** (Focus already exists): weekly charts drawn as E-Ink
  friendly bars.
- ~~Handwriting into Notes: Sketch pages attached to notes~~ (done: the Sketch
  button in a note; pages show in Preview and on the Links page).
- ~~Markdown notes with backlinks~~ (done: `[[Title]]` links, a `[[` picker, the
  Links page, renames follow).
- **Links to other things**: `[[book:Title]]` opens a book, `[[2027-05-12]]` opens
  that day in the Calendar, `[[task:…]]` a to-do; the same picker with tabs.
- **Daily notes**: one tap makes today's note (titled with the date) from a
  template, linked to the day before; Journal could live on top of it.
- **Orphans and stubs**: a Notes filter for notes nothing links to, and for links
  to notes not written yet (the dashed ones), as a to-write list.
- **Embed a sketch in the text**: `![[Sketch title]]` shows the drawing inline in
  Preview, so a page can mix handwriting and typing.
- **Global search** from the home header, across apps, notes, tasks, events, books
  and settings.
- ~~**Daily page**~~ (done: the Today app, a Home widget, a Find entry and
  Settings → Home screen → Start with Today).
- **Today, next**: an evening mode after 18:00 (what got done, tomorrow's first
  event, a "plan tomorrow" button that moves undone tasks); a "Day review" line
  on the lockscreen; reorder and hide Today's sections in Settings.
- **Quick add from Today**: a + in the title bar that adds a task due today, an
  event or a journal line without leaving the page.
- **Stacked app links everywhere**: widgets and Find results could open apps on
  top of Home (`launch(..., {stack: true})`), so Back always returns where you were.

## AI
- **Ask about this book**: send the current highlight or page text to Claude or
  Gemini for an explanation, a translation or a summary.
- **Voice-free dictation alternative**: a shorthand keyboard row of AI prompts
  (Summarise, Explain, Translate, Define).
- ~~Claude with tools~~ (done: nine tools over MCP through kosbridge, a confirm dialog
  for every change, the chat lists what changed).
- **More Claude tools**: habits ("did I run this week?"), the reading log and
  highlights ("quiz me on what I highlighted"), the journal (read-only unless you
  say so), and Focus sessions. Each new write tool gets its own dialog.
- **"Always allow" for small things**: a per-tool switch to skip the dialog for
  ticking off a task, never for deleting or rewriting.
- **Undo after confirming**: the toast after a change gets an Undo for 10 seconds.
- **Claude from Home**: a long-press on the Tasks widget opens Claude with "plan my
  day" filled in, using the tools to read today's tasks and events.
- **Tools without the app open**: let the kernel answer reads while the Claude app is
  closed (it already has the data), and queue changes as a badge on the Claude icon.
- **Offline dictionary + AI fallback**.
- **A local AI, no cloud** (the user asked, 2026-12-21: a better morning brief,
  simple automated tests, a simple chat). Two tiers:
  - *Main: a small model on the PC, through kosbridge.* kosbridge already pairs,
    finds the PC again when its address changes, and carries Claude. It would
    run a local model (llama.cpp's server or Ollama, a 1–4B model such as
    Qwen 2.5 3B or Llama 3.2 3B, quantised to 4 bits: 2–3 GB of RAM, fast on any
    recent PC) and offer it to the Kindle as a second "brain" next to Claude,
    with the same chat page and the same tools (read-only by default, a confirm
    dialog for every change). It needs no account and no internet.
    Uses: the chat; a morning brief written in sentences from the weather, the
    calendar, the tasks and the reading log, prepared by the kernel before
    the alarm and shown on the lock screen; "explain this self-test failure"
    (the failure's steps and the log lines in, a short likely cause out); a
    nightly lab run on the charger, with a summary in the morning brief.
  - *Fallback: a tiny model on the Kindle itself, for when the PC is away.*
    The Kindle has 140–210 MB of free memory (its browser was killed at about
    250 MB), so only a 15–50M-parameter model fits (4-bit, 10–30 MB), run by
    llama.cpp built for ARMv7 inside kosd (never in the browser). Expect a few
    words a second: good for turning the brief's data into one or two plain
    sentences from templates, not for chat.
  - *What to prove first:* llama.cpp's ARMv7 build runs on the Kindle; its memory
    peak while mesquite is open stays under 60 MB; words per second for the
    tiny model; whether it changes battery life over a night (run it only on
    the charger); kosbridge streaming a local model's replies at E-Ink-friendly
    speed (whole sentences, not a word at a time, to avoid refreshes).
  - *Settings:* AI › Brain: Claude / Local on PC / Off; "Write the morning
    brief with AI" (off by default; the plain brief stays as is).

## Store and platform
- ~~**KindleOS from the first second with Amazon's home screen stopped**~~ (built,
  item 59; both are off until switched on).
- ~~**A full page for every app and game**~~ (done, item 56). Next to it: "More like
  this", and the best time or last played.
- ~~**Our own book reader**~~ (its first version, item 57: `ui/js/apps/reader.js`; with
  bookmarks, search, notes in a sheet and held words). Next, in the order they'd help
  most: hyphenation by language, so even lines have no wide gaps (it would also allow
  even lines at 140%); the marks below; page numbers for the whole book; TXT and FB2
  in the same reader; the cover on the lock screen.
- **Marks in our own reader:** hold a word, then *Mark the sentence*: a line
  under it on the page, a list beside Bookmarks, and in the Highlights app and
  its daily review with the ones from Amazon's reader.
- **Words you looked up:** every held word kept with its sentence and book; one
  tap makes a Flashcards deck of a book's words.
- **Time left in the chapter,** from your own pace in this book, at the foot of
  the page instead of the percentage when you tap it.
- **Dictionaries without Wi-Fi, in every language, and looking up any text anywhere**
  (asked by the user, 2026-12-23; the plan is items 61 and 62 in NEXT-SESSION.md).
- **The full self-test at Kindle speed every night** (`SIM_SLOW=6`), while the PC
  has nothing else to do.
- **The assistant tidies a badly made book** (asked by the user, 2026-12-23; the plan
  is item 60 in NEXT-SESSION).
- ~~**Our reader opens every known format, PDF too**~~ (asked by the user, 2026-12-23;
  done 26 December, item 65; left: CBR, DjVu, KFX, JBIG2 in PDFs).
  Books bought from Amazon are locked and stay with Amazon's reader or closed.
- ~~**KOReader as a Store app**~~ (done; asked by the user, 2026-12-23; item 66): its tile, and
  the Store fetches it from its own repo when it isn't there. The Library then reads
  in our own reader only.
- ~~**Report a bug, an idea or a feature from the Kindle**~~ (done 26 December; asked by
  the user, 2026-12-23, item 67): a form in Settings › Support as
  in Songate, sent only when Send is pressed, with a look at everything it sends.
- **Our own browser** (asked by the user, 2026-12-22; the plan is item 58; the light one is built, 2026-12-23: next are tabs, sending a passage to a note, a sign-in kept over a restart if asked).
- **Signed apps**: ed25519 signatures on releases, with registry entries pinned to a
  key.
- **App permissions UI**: per-app network and storage toggles enforced by kosd.
- **More games**: crosswords, Go (9×9, with a small engine in kosd like chess's),
  Kakuro, Mastermind, and a daily puzzle shared by all the logic games.
- **Chess extras**: open a position from a FEN or from a PGN sent through Receive;
  save finished games as PGN in documents/; a puzzle mode with mate-in-2 problems;
  an "analysis" view that shows the engine's best line; two players on one
  Kindle (pass and play).
- **Games hub**: one Home widget with the game in progress and today's best
  times, so a game is one tap away; streaks for the daily puzzle.
- **Nonograms from pictures**: turn a cover or a sketch from Sketch into a puzzle.
- **Widget API for store apps**: apps can contribute home and lockscreen widgets.
- **Themes in the Store**: icon packs, fonts and lockscreen styles.
- **Over-the-air updates** of KindleOS itself, from GitHub Releases, with rollback.

## System
- ~~**Battery saver**~~ (done: Settings → Battery, idle Wi-Fi off and back on,
  a 24-hour chart, used % and time left). Next:
  - a drain report per feature (Wi-Fi on time, frontlight level, live-clock wakes);
  - a "Low battery" mode at 15% that dims the frontlight, slows the lockscreen
    clock and turns the saver on;
  - the battery chart as a lockscreen bottom card and a Home widget;
  - "Charge to 80%" reminders and a notice when charging is done.
- ~~**Backups**~~ (done: Settings → Backup & restore, one JSON file per backup, daily
  automatic backups, a safety copy before every restore). ~~Push to a Git repo or
  WebDAV~~ (done: Copy off the Kindle). Next:
  - restore straight from the WebDAV folder or the repo, for a new or reset Kindle;
  - encrypt pushed backups with a passphrase (age-style, so the server never sees
    the journal);
  - push to kosbridge on the computer, no account needed;
  - prune old copies on the WebDAV folder (keep 30).
- ~~**Multiple profiles**~~ (done as the Kids profile: allowed apps, no Store or
  Settings, a PIN to leave with a growing wait after wrong tries). Next:
  - a daily time limit per app or in total, with a gentle "time's up" page;
  - bedtime: the profile locks itself after a set hour (the lockscreen says so);
  - a kids' own Notes and Sketch space, so a child never sees the grown-up's data;
  - a "Ask a grown-up" button that shows a QR for the parent's phone to approve
    one more app for today;
  - a Kids lockscreen style (big clock, a picture, no events or tasks);
  - a reading reward: minutes read in the Library unlock game time;
  - remember the last allowed app and reopen it after the Kindle wakes.
- ~~**Accessibility**~~ (done: text size 80–140% for the whole OS and the text
  apps from the Store, larger tap targets, one-hand mode with Back and page
  up/down in the bottom bar). Next:
  - page-turn buttons mapped on devices that have them (Oasis), to page up/down;
  - a bold-text switch (every weight one step up) for low light on E-Ink;
  - swap the sides of the title tab and its actions in one-hand mode, so the
    actions also sit by the thumb;
  - a reach-down gesture: pull the top bar down by half the screen;
  - a "Read aloud" page for highlights via the PC's TTS through kosbridge;
  - remember the text size per app (Library bigger, Calendar smaller);
  - a preview row on the Accessibility page that shows the change before you
    leave it;
  - store apps that declare `"textScale": false` in the manifest get the
    Settings note "This app keeps its own size".
- ~~**Screenshot**~~ (done: a quick-settings tile, `documents/screenshots/`, a
  picture viewer in Files). Next:
  - a delayed shot (3 s) so menus and the keyboard can be captured;
  - "Share to computer" from the viewer through kosbridge;
  - a Screenshots album in Library;
  - a picture grid view in Files for folders of images;
  - "Use as lockscreen wallpaper" from the viewer.
- ~~**Wikipedia**~~ (done, item 37b: `ui/js/apps/wiki.js`, `kernel/wiki.go`;
  search, clean articles read like a book, Saved for offline, the featured
  article and On this day, a widget, Find). Next:
  - a "Download for offline" pack: an article plus every article it links to,
    for a trip without Wi‑Fi;
  - "Look up" from a highlight or a selected word in the Library text reader,
    in a sheet over the page;
  - the article's pictures, dithered for E-Ink, behind a "Show pictures" switch
    (one picture per section, never more than 200 KB);
  - Wikipedia's tables as simple boxed lists (a table with two columns
    becomes rows);
  - "Read later" from Find's `wiki …` without opening the article;
  - a reading list on the lock screen's bottom card: the next saved article
    and its reading time;
  - Wiktionary through the same kernel code, for the Dictionary app.
- ~~**Undo after a tick**~~ (done, item 39: `ui.toast(msg, {action})`,
  `KOS.util.undoList`; To-Do, Today, the Wall, Habits). Next:
  - Undo for the other quick changes: Clear completed, a deleted note or
    task (today it goes through Recently deleted, two taps away), a moved
    widget;
  - Undo for Claude's approved changes on the reply ("Take back"), within a
    minute;
  - a longer Undo (10 s) in the Accessibility settings, for slower hands;
  - shaking off a whole morning of ticks: "Undo all ticks from the Wall today"
    in To-Do's ⋯ menu.
- ~~**Quiet hours**~~ (done, item 40: Settings › Notifications, `notify.go`).
  Next:
  - "Quiet until tomorrow morning" as a quick-settings tile (one tap, ends on
    its own);
  - let chosen people through: events from one calendar (a family feed) still
    alert;
  - quiet hours that follow the night light's schedule (sunset to sunrise);
  - a morning line on the lock screen: "2 notifications while it was quiet"
    (item 41's brief could carry it).
- ~~**Morning brief on the lock screen**~~ (done, item 41). Next:
  - on a day with nothing due and no events, a kind line instead ("A free
    day");
  - "2 notifications while it was quiet" from quiet hours (item 40);
  - an evening brief: tomorrow's first event and the alarm, from 20:00;
  - in the Tab style, leave the weather line out of the brief (the weather card
    is just above), and use the room for a second event.
- ~~**The Wall on the charger**~~ (done, item 42). Next:
  - the Wall at night: white on black from the night light's schedule, like
    the desk clock;
  - a "kitchen" layout of the Wall with a big timer tile (Clock's timer) for
    when it sits on the counter;
  - standby picking by time: the Wall by day, the desk clock at night.
- ~~**Home Assistant, more**~~ (done, item 43). Next:
  - tap a graph tile for a full-screen day (and week) with the hours marked;
  - the thermostat's mode (Heat, Off, Auto) from a hold on its tile;
  - covers (blinds) with up, stop and down, behind a confirm;
  - a Home Assistant "area" as a page of tiles, for a Kindle per room.
- ~~**Send a highlight**~~ (done, item 44). Next:
  - "Send the whole book": every highlight of a book to its Markdown file at
    once, skipping the ones already sent;
  - a highlight as a lock-screen QR code, so a phone can take the passage;
  - Readwise-style export: a CSV of all highlights for other apps.
- ~~**Shared lists between Kindles**~~ (done, item 45). Next:
  - share with more than one Kindle (a family list on three Kindles): one share
    id, several peers, the same merge;
  - share a Notes note the same way (a shopping note, a packing list), merged by
    line;
  - "who ticked it": a shared task remembers which Kindle ticked it, shown in
    its sub line;
  - the To-Do title's "N open" counts every list, even on one list's view (where
    "Work · 4 open" can sit over an empty Work): count that list's open tasks?
- ~~**QR codes in Notes**~~ and ~~**Share Wi‑Fi as a QR code**~~ (done, items
  46 and 47). Next:
  - a QR code for a calendar event (an iCalendar VEVENT a phone adds to its
    calendar) and for a contact card (vCard), from Calendar and a future
    Contacts app;
  - Show as QR code for a To-Do list (the open tasks as lines of text);
  - the Wi-Fi code as a lock-screen card while guests are over ("Guest mode":
    the code on the lock screen until a set time).

## After Round three (fresh ideas)

- ~~**Pairing once, for good**~~ (done, item 50: Known Kindles): Beam and Shared lists both ask for a fresh PIN.
  A "Known Kindles" page (Settings › Beam) would remember a paired Kindle by
  its key, so the next Beam needs one tap and no PIN, and a share can find its
  peer again after the router hands out a new address.
- ~~**The To-Do title on a list view**~~ (done, item 51) counts the open tasks of every list
  ("12 open") even when one list is shown; it should count that list's (seen
  while testing Shared lists, left as it was).
- ~~**Offline Wikipedia packs**~~ (done, item 53: `kernel/wikipack.go`, `kosd wikipack`; next: packs by subject (science, history, a country), a pack made on the computer from the articles a book mentions, pack titles in Find, Wiktionary packs for the Dictionary): a Store download of a small Wikipedia (the
  top 1,000 articles in a language, text only) for reading with Wi-Fi off,
  using the Saved articles view.
- **Read later from the phone**: a link sent with Receive goes straight into
  Library's Articles and Today's "To read" line.
- **A QR scanner is impossible** (no camera), but the reverse is not: a code
  on the lock screen that opens Receive's phone page with the PIN filled in.
- ~~**Self-test timing report**~~ (done, item 52): the full run lists its ten slowest tests, so
  slow suites can be split or sped up before the run passes 40 minutes.

## During Round four (fresh ideas)

- ~~**A remote test lab**~~ (done in Round four: Self-test › Remote testing,
  `kosbridge lab`).
- **A picture diff in the lab**: `kosbridge lab compare` takes the same screen
  before and after a change and marks the pixels that moved, so a one-pixel
  shift shows up on the contact sheet without anyone looking for it.
- **Touch calibration by itself**: the lab taps a known button with a real
  touch, sees where it landed (`shell op=where`) and sets
  `lab.touch.swap|mirrorX|mirrorY` on its own.
- **A refresh timer**: the lab times a key press from the touch to the end of
  the panel's update (fbink's wait-for-complete), to prove "one fast redraw
  per key" with a number.
- **Battery cost of a feature**: the lab runs a feature for 30 minutes and
  reads the battery log before and after, so the battery saver's claims have
  numbers.
- **The lab's mark could take no room**: like the notification dot, the
  antenna could sit where it doesn't push a favourite out of the bar.

## From the first device pass (2026-12-17)

- **A touch log in Settings › Advanced**: the lab's `touchrec` as a page, so a
  touch problem on another Kindle model can be shown in a picture.
- **A network check page**: the lab's `dns` as Settings › Wi‑Fi › Check
  connection (names, the router's answers, TLS), for routers like the one that
  broke Go's lookups.
- **The full-screen setting per app**: some apps (Library, the reader) may
  want the Kindle's own bar for its sync spinner and Wi‑Fi state.
- **The weather widget's condition on one line**: "13° Overcast" wraps on the
  Kindle's fonts; shorten the word or drop the size a step when it would wrap.
- **The lab's late-press offset measured, not fixed**: the Back edge allows
  48 px for the Kindle's late sideways press; a short calibration swipe in
  the setup assistant could measure it per device.
- **No stock screensaver flash**: unload the blanket "screensaver" module while
  KindleOS runs (and load it back on Stop), and have the shell freeze on the
  "power: lock" event it already gets: no clock ticks, no repaint, until
  "unlock". The test showed that mesquite's own repaints are what drew over the
  lock screen, so the freeze is the missing half. Then the lock screen could
  draw at once instead of after 1.5 s.
- **A sleep test off the charger**: the lab could ask the user once to unplug,
  then prove RTC wake-ups, the morning brief and alarms from real sleep in one
  run.
- **Close Amazon's "Application Error" dialog after a crash**: kosd brings
  KindleOS back, but the dialog stays on top until tapped. pillowd may take a
  lipc request to hide its alert (`appmgrAppFailedFatal`); try it with the lab's
  `lipc` before anything that touches the screen by itself.
- **The self-test in smaller pieces**: the Kindle's browser crashed after 45
  minutes to 3 hours of testing. The run now goes on after a crash, but a run
  that reloads its sandbox frame every suite or two may never get there.
- **Memory on Settings › About**: the lab's `facts` reads memory and the
  browser's size; a line there ("Memory: 228 MB free, swap full") would explain
  a slow Kindle.
- **A canvas helper for the whole shell**: `KOS.ui.imageData` reads a canvas
  back right on the Kindle (its WebKit keeps canvases at 1.8×). Check that
  crisp codes (QR, Wallet barcodes) really land on whole device pixels there:
  drawn at 1.8× and scaled back, their edges may be a little grey.
- Stop mesquite's activity-indicator errors: with the stock status bar gone,
  every request logs "com.lab126.chromebar was not provided" (about 8% of
  /var/log/messages, which rotates every few minutes on the Kindle).
- The lab's `lock` presses the power button: on a Kindle that is already
  locked it unlocks. Make it lock only (check the lock screen's state first).

## From the device pass (2026-12-21)

- **The pixel audit inside Self-test.** kosd already grabs the framebuffer
  (fbgrab); a Self-test suite could open each screen, take its own picture
  and run tools/pixel-audit.js's checks on the Kindle itself (Go, in kosd),
  so every full run proves centring on the real panel, not only the lab.
- **Every canvas on whole pixels.** Wallet and the QR view now draw boxes
  (the Kindle shrinks a 1.8× canvas backing onto the screen, so edges go
  grey). Sketch, the Wall's charts and the lock-screen preview still use a
  canvas: find a mapping that lands 1:1 (or draw them in kosd with FBInk),
  and add a crispness check from a lab picture to each.
- **Say why the battery isn't at 100% on the charger.** With the charger in,
  the Kindle holds the battery just under full and reports "Discharging";
  the status could say "Plugged in · held at 98%" instead of looking stuck.
- **A widget carousel at big text.** At 140% and up the widgets are lines;
  a swipe across the line could show the next widget instead, so Home keeps
  room for the apps.
- **Hang reports.** When the hang watch restarts KindleOS, keep the last
  screen it was on and the time, and show "KindleOS stopped answering and
  was restarted" once, with a Report button for the lab log.
- ~~**Whole rows on Home.**~~ (done 2026-12-21, with rests on a row and the grid centred) The app grid scrolls under a fixed top, so its
  last visible row is cut by the bar (at 100% the 4th row's icons, at 160%
  the 1st row's labels). Size the grid's window to whole rows (the leftover
  goes to the gap above), so Home never shows half an app.

## From the day session (2026-12-21)

- ~~**Backgrounds made by the assistants**~~ (done 2026-12-21, item 54:
  Gemini makes a picture, Claude draws an SVG, the kernel turns either into
  a 16-gray picture of the panel's exact size; the "Picture" lock screen
  shows it alone, with the clock as a switch). Next, from building it:
  - **"Use as background"** in Files' picture viewer, in Sketch (a drawing
    of your own on the lock screen) and in Receive (a photo from the phone):
    the kernel path takes any PNG or JPEG already.
  - **A picture a day**: a prompt kept with a picture ("the weather outside,
    as a woodcut") is made again each morning on the charger, shown as a
    notification to accept, never changed without the OK.
  - **A graph as the picture** (with item 55): the Calculator's plot, drawn
    by the same rasteriser.
  - **The picture as the Standby face**, and a slow rotation among the kept
    ones (one change at each lock, which costs nothing).
  - **Where the clock card sits**: bottom, top or none, and a small date-only
    line for those who want the picture nearly bare.
  - **Gemini's chat can call it too** ("make my lock screen a lighthouse"):
    today only its own page does; the chat has no tools yet.
- **Our own hint line in every field.** The Kindle draws a browser
  placeholder 2 px higher than typed text and in a lighter gray than the
  rest of the OS (measured in the chat box, where `ui.composer` now draws
  its own). `ui.input` could do the same for every field, so Find, Notes'
  title and the dialogs line up to the pixel too.
- **Nothing moves when a value changes size**: the Calculator's display,
  Clock's big line and the PIN pad's hint now keep their height. A Self-test
  helper `t.still(el, fn)` (the element's box before and after a step) would
  let every suite assert it: Units' result, Focus' countdown, the Wall's
  clock, Weather's big temperature.
- **Known Kindles, next**: a known Kindle's name on its row in To-Do's
  "Share with another Kindle"; "Send to every known Kindle"; a note kept in
  step between two known Kindles as a shared list is; and showing which of
  them is awake (the /peer/hello answer) before you tap.
- **A tap-free pairing**: the Receive screen's QR code carries the address
  and PIN already; a Kindle has no camera, but the phone page could offer
  "Pair these two Kindles" when it sees two on the network.
- **Rests on a row in every paged list**: Home's grid now comes to rest on a
  whole row after a drag. Lists of fixed-height rows (Settings, To-Do, the
  Store) could do the same through `ui.pager`'s `rows` option.
- **Remote testing puts things back when it ends.** The lab ran out with
  the Kindle at 140% text and it stayed so for hours. The lab could note
  the settings it was asked to change (text size, targets, theme, layout)
  and restore them when Remote testing ends or runs out; and show "ends
  in 12 min" in its mark, with one tap to add an hour.
- **The lab keeps the Kindle awake while it is on.** The Kindle slept from
  its own 10-minute idle timer in the middle of a lab test; while Remote
  testing is on, kosd could put the sleep off (as it does on the charger).
- **An audit at every text size, by itself.** `auditall.sh` could take a
  `scale=` list (80, 100, 140, 160 with Larger targets), set each, audit,
  and restore and read back at the end: today's two faults (Gemini's
  button, Clock's time at 140%) were both found by looking at one more
  size. Add "nothing wider than its column" (scrollWidth against
  clientWidth for every element) to the audit's checks.
- **The hang watch as a device check.** Today's proof (the shell's event
  requests turned away for five minutes) could be check 30 of "On this
  Kindle", run only on request since it restarts the shell.
- **A lock picture ready before the lock.** Drawing takes 0.9 to 3.1 s on
  the Kindle; a picture kept ready (redrawn when a card's content changes,
  not every minute; only the clock's digits composed at the lock) could be
  shown the instant the Kindle's screensaver is done. And ask the user
  about replacing the Kindle's own screensaver picture with ours (outside
  KindleOS's folders: their decision), which would remove the 3 s of the
  firmware's picture altogether.
- **The live clock's cost asleep.** With it on, the Kindle on battery is
  awake about 85 s of every 185 s (the firmware's 90 s minimum sleep plus
  powerd's countdown). Measure a night's drain with it on and off; offer
  "every 5 minutes" on battery, and say the cost in Settings.
- **The lab reaches a locked Kindle.** On battery `lab lock` cannot come
  back (asleep, Wi‑Fi off). The lab could ask kosd to unlock by itself at
  the wake-up it set (`powerButton`), and keep that across a kosd restart.

## The assistants and the OS (2026-12-21, evening; the user: "think of more ideas for the local AI and Claude, interaction that both might have with the OS itself")

Two helpers with different strengths. **The local helper** is the kernel's own
code (parsers, solvers, search, rules): instant, private, no Wi-Fi, no key.
**Claude and Gemini** come through the bridge or a key: slower, far more able.
The rule stays: an assistant reads freely what the person allowed, and every
change is shown first and needs an OK.

The local helper (works with Wi-Fi off):
- **Solve and plot from anywhere** (backlog item 55): an equation typed in
  Find or the AI chat opens the Calculator with it solved and drawn.
- **Find that understands**: "notes from last week about the trip", "tasks
  due before Friday", "what did I read in November": dates, kinds and words
  parsed by rules, answered from the Kindle's own data.
- **Quiet suggestions, never nagging**: a journal line "must call the
  dentist" offers a task (one tap, or ignore); a note with a date offers an
  event; a recipe opened three Sundays in a row offers a habit. Shown once,
  on Today, with "Don't suggest this kind again".
- **Tidy-up**: notes without a title get one from their first line; near
  duplicates in To-Do are pointed out; highlights grouped by theme (shared
  words), all as proposals in one list.
- **A reading coach**: words looked up more than once become flashcards;
  the lock screen's word of the day comes from the book being read.
- **Smart power**: it learns when the Kindle is picked up (mornings,
  evenings) and holds Wi-Fi syncs, backups and the weather for just before.

Claude and Gemini (with the bridge or a key):
- **"Do it for me" across apps**: "plan my week" reads Calendar, To-Do and
  Habits and proposes a week as one preview (events, tasks, a focus block a
  day); "turn this article into flashcards"; "summarise this month's
  journal into a note"; "make a packing list for Lisbon" (a To-Do list with
  the weather read first).
- **A morning brief written for the day**: three lines on the lock screen
  made the evening before from tomorrow's calendar, tasks and weather, kept
  on the Kindle, so the morning needs no Wi-Fi.
- **Reading help in the Library and Wikipedia**: hold a passage → Explain,
  Translate, Simplify, "Quiz me on this chapter" (answers checked, wrong
  ones become flashcards), "Who is this character?" without spoilers past
  the page reached.
- **The assistant can show, not only tell**: tools that open an app on a
  prepared screen: a graph in the Calculator (item 55), a route of dates in
  Calendar, a drawn diagram in Sketch (SVG, as item 54's pictures), a
  comparison table as a note. A chat answer gets a card with "Open in …".
- **Ask about the Kindle itself**: "why is my battery draining?" reads the
  battery history and the wake-up log and answers with the cause and a
  switch to change; "what changed since yesterday?"; "free up space".
- **Build a small app by talking**: "make me a tip calculator" → Claude
  writes a Store app with the SDK, `kosbridge dev` installs it live, the
  self-test's SDK checks run on it before it is offered to keep.
- **Routines in words**: "every Sunday evening, show next week's plan on
  the lock screen" becomes a visible rule (when, what, where) the person
  can read, switch off and delete; the kernel runs it, no assistant needed
  after it is made.
- **A second opinion on the OS**: Claude reads a lab contact sheet or the
  self-test's report on the Kindle and files what looks wrong as tasks.
- **Hand-off both ways**: start a question on the Kindle, continue it in
  Claude Code on the computer with the same session, and the other way:
  "send this to my Kindle" puts an answer, a plan or a file there as a note,
  a task list or a book.

Both together:
- **The local helper first, the assistant only when asked**: every screen
  that can ask an assistant shows what the Kindle already knows at once
  (a definition from the offline pack, a sum, a search of its own data)
  and offers "Ask Claude" beside it. Fast, private, and the battery thanks.
- **One memory, on the Kindle, readable**: what the assistants may remember
  about the person is a note ("About me") they can read and edit; nothing
  is remembered anywhere else.

## From the evening session (2026-12-21)

- **Backgrounds, next:** a picture from a phone through Receive straight
  into Backgrounds; a different picture each day from the kept ones
  ("Shuffle daily"); crop and move before keeping (now the middle is
  taken); Sketch's "Use as lock screen"; a book's cover as the picture
  while it is being read.
- **The Picture style and its switches:** Settings › Lock screen shows
  Weather, Events, Tasks and Battery switches that the Picture style
  doesn't draw: hide them there, or let the clock card grow a second line.
- **Wikipedia packs, next:** a pack per language and per size (Vital 3 is
  1,000 articles; level 4 is 10,000, about 250 MB: needs the user's word on
  space), pictures left out on purpose; "Download for offline" on an
  article page (a personal pack); a pack's articles in Find.
- **Self-test:** the run's owner is now kept; show "A run is going on in
  another window" on the Self-test page instead of nothing.

## From the first full run on the Kindle (2026-12-22)

- **Keep the evidence of a browser crash:** when kosd sees the Kindle's
  browser gone and starts it again, save the last lines of kosd.log and of
  the system log beside it (`logs/crash-<time>.txt`). The one crash in the
  full run could not be explained two hours later: both logs had rolled.
- **Coverage that survives a crash:** save what was used with the run's
  progress (the controls seen and fired, the routes' counts), so a run
  that went on after a crash can still be judged. Now it says "not known".
- **A clock the tests can set:** three checks broke at midnight and one at
  a minute's turn. A run with the sandbox's clock set to 23:58, and one to
  the last day of a month, would find the rest of that family in minutes.
- **Widgets by the minute:** the World clock follows the minute now; the
  Countdown, Today and Agenda widgets should turn at midnight the same way
  (Home left open overnight).
- **The run's time on the Self-test page:** "about 2 hours on the charger"
  before it starts, from the last run's real time.

## What using every app showed (Round five, items 63 and 64, 23 December 2026)

Every app was used as a person would, and all 993 pictures of the first full
sweep (100%, Paper) were looked at side by side. First what is weak, then what
is new. "Why" is what it means on E-Ink: a tap costs a redraw of half a second,
typing costs ten, and a black box that moves leaves a ghost.

### In every app

- **Dates and times are typed** ("2026-12-23", "14:00") in To-Do, Calendar,
  Wallet and the Countdown widget. Why: ten keys, each a redraw, for what a
  month on the screen does with one tap. → A month to tap, and a time to tap,
  the same everywhere; dates written as people say them ("Wed 23 Dec").
- **A toast lies over the buttons at the foot of a page** (Notes, Sketch, a
  chat, "Add task") and, black on a black button, looks like part of it.
  → Above the foot, with a white edge.
- **Two lines under each other** where a list follows a title or a search
  field (Calendar's day, Link to a note, Beam, Weather & location).
- **A button with words in the title bar** ("Clear all", "Empty") ends 5
  pixels from the edge; everything else ends at the margin.
- **Two buttons that are on, side by side** (Read and Pin in a note) melt into
  one black block.
- **⋯ isn't always last** (Wikipedia, Browser): the finger looks for it in the
  corner.
- **Menus can't explain**: "Highlight of the day · A passage you highlighted,
  a new one each day" runs on under its own icon. → A second, smaller line.
- **"Retry" and "Try again", "Could not" and "Couldn’t"**, straight and curly
  apostrophes, an icon that doesn't exist (a dot in its place). → One wording,
  and a check that keeps it.
- **An error in a programmer's words** (Files' folder, Receive's port).

### App by app

- **Files**: a tap on a book, a text or a folder should open it; a book and a
  text ask first what to do. Why: one page more between you and the text.
  → A tap opens, ⋯ has the rest. Screenshots before the first one was an error.
- **Library**: the same question before every book, and two readers to choose
  from. → A tap opens the book in KindleOS (item 66).
- **Our own reader** is the reader now, so it needs what the others had: a
  passage kept as a highlight (into Highlights and its review), bookmarks, and
  how long the chapter still takes.
- **Notes**: a note opens as its raw text (`- [ ] Tram 28`), so ticking an item
  takes a tap on Preview first, and a held word isn't to be had. → A note opens
  to read; the pencil writes. "Link" and "Links" side by side say nothing.
- **Today**: a task, an event and the book open their app, not themselves.
  Nothing can be added there. → The thing itself, and one field to add a task,
  an event or a note ("dentist friday 10:00").
- **To-Do**: "Today · 5 open" over three tasks; "Never / Once"; "Overdue
  (2026-12-20)". Repeating every two weeks can't be said.
- **Calendar**: see dates and times. An event page is a form, even to read it.
- **Cooking**: Next and Previous sit under the text, so they jump from step to
  step; the step is small for a kitchen; ¾ of ½ tsp is "0.4 tsp". The
  ingredients can't go to a shopping list. → Buttons at the foot, big type,
  "⅜ tsp", and "To the shopping list".
- **Wallet**: the QR code takes a quarter of the page, and scanners like it
  big. The gaps between the fields aren't even.
- **Clock**: starting the stopwatch makes everything jump; three timers in a
  row of four.
- **Weather**: "100%100%100%" runs together on a wet day; "-1°" with a hyphen;
  Home's tile cuts "73% rain" off.
- **Wall**: "Overdue" is wider than its column; the big number is shaved.
- **Calculator**: the tabs move by a few pixels between modes; the history
  shows `x^2` where the page shows x².
- **Sketch**: Undo with nothing to undo says so in a toast over the pens.
  → Gray when there is nothing.
- **Habits**: 18 icons in rows of 7, 7 and 4. → Three rows of six.
- **Wikipedia**: Claude's icon stands for "a random article".
- **Settings**: "Book pages in the Library reader always turn page by page" is
  no longer so; a time zone is typed; "About" lets the device's name run out of
  its box.
- **News Reader (Store)** is the weakest page of all: a bar under the bar, it
  always turns pages whatever Settings says, and it has only the two lines most
  feeds send. A morning paper is the best thing E-Ink can do.

### New, chosen for this round

1. **News, part of KindleOS**: the sites you follow, the newest of all of them
   by day, whole articles kept on the Kindle to read with Wi-Fi off.
2. **A month and a clock to tap**, for every date and time in the OS.
3. **Highlights and bookmarks in our own reader**, and the time left.
4. **Today's one field**: a task, an event or a note, as you would say it.
5. **A recipe's ingredients to a shopping list.**

### For later

- News: a morning edition as a book (title page, contents), at an hour you set.
- Clock: several timers at once, each with a name (the kernel's notice reads one, kv
  `clock/timer`).
- News: pictures kept with the articles; a site's articles as a book for the evening.
- Files: what was moved to the trash, in Recently deleted with the rest. (Empty trash and
  “Delete” inside it for good: done 2026-12-25.)
- The words looked up this week as cards, offered at the end of the week.
- **Home page by page, large text**: the three lines on top (weather, calendar, tasks)
  stay on every page, so at the largest size one row of apps fits under them (7 pages;
  28 as a list). They could stay on the first page only: 3 pages, or 8.

### Weather, fuller (item 68; the user asked for ideas, 2026-12-23)

Asked for: each day of the week opens and shows its hours; the Wind and Humidity
cards open theirs. Around that, the most useful first:

1. ~~**One page for a day**, with tabs Temperature, Rain, Wind, Humidity; ‹ › go to
   the next day. Everything above opens it.~~ Done 2026-12-25, with bars instead of a curve.
2. **The rain in a sentence**: "Rain from 16:00 to 19:00", "Dry until tomorrow".
   On top of Weather, in Home's tile and on the lock screen.
3. ~~**The whole week kept on the Kindle**, so the days open with Wi-Fi off, with
   the time it was fetched.~~ Done 2026-12-25, every figure by the hour.
4. **Compared with yesterday**: "4° colder than yesterday"; "the coldest night is
   Friday's".
5. **A good time to go out**: the longest dry, light and calm stretch of the day.
6. **More in the cards**: wind with its direction and gusts, humidity with the
   dew point in words (dry, pleasant, sticky), UV, pressure rising or falling.
7. **A quiet notice the evening before**, each with its switch: rain in the
   morning, frost, strong wind.
8. **The weather beside an event** in Calendar and Today: "Dinner 20:00, rain".
9. **Length of the day and the Moon**, on the day's page.
10. **Your places side by side**: today in each on one page.
11. **Air quality and pollen** (another Open-Meteo service; pollen only in Europe
    and in its season).
12. **Two weeks instead of one**, the second one marked as uncertain.

Not suggested: a moving rain radar. Many pictures, much Wi-Fi, and on E-Ink every
one of them is a flash.

## From the night of 26 December 2026 (updater, PDFs, Translate and Ask, backgrounds)

The PC AI, the tiny AI and the Companion Pet have their own lists in NEXT-SESSION (76, 77, 75).

### The reader
1. **Fit to the ink for a whole PDF at once**: the margins of all pages measured on the
   charger, so that a turn never changes the size of the letters.
2. **Two columns read as one**: a paper's page cut at its gutter, the left half first.
3. **A comic's panels one by one**, large, in reading order (and from right to left for manga).
4. **"Where was that?"**: a small map of a PDF, forty pages on a screen, to jump by eye.
5. **Handwritten remarks in a PDF** as Sketch strokes over the page, kept beside the file.
6. **JBIG2 and CBR**: the two kinds left out that people really have.

### Words
7. **A translation that stays**: a marked sentence and its translation as a card
   (Flashcards), in one tap.
8. **Two languages, line by line**: an article with its translation under each paragraph,
   fetched only for what is on the screen.
9. **What I asked**: the last twenty questions with their books, on the Kindle only.

### Backgrounds
10. **A new scene each morning**: the lock screen's picture drawn from the day's date and
    weather (rain over the sea when it rains). No Wi-Fi, no battery to speak of.
11. **The covers of the books you finished** as one picture, a shelf that grows.
12. **The real stars over your place tonight** (a catalogue of the 1 500 brightest is 20 KB).

### The system
13. **Update from another Kindle** over Beam's pairing, for one that has no Wi-Fi out.
14. **What changed since I last looked**: after an update, a dot on each page that is new.
15. **A report's answer**: when an issue is closed, Support says "mended in 0.3", asked with
    the daily look for updates.
16. **A page "This computer"** on the Kindle: is it on, what does kosbridge allow, wake it up
    (Wake-on-LAN).

## From building the computer's own AI (27 December 2026, item 76)

Done unasked while building it (rule 11), and told in the briefing: a computer that is
switched off or asleep says so instead of handing the words to a cloud; questions that can
wait are kept and asked when the computer is back; the morning line is thrown away when a
number in it is not in the day; a round button in Translate and Ask for three ways.

### What the door makes possible (each is one question to `POST /api/ai/ask`)
1. **"What did I mean?"** A note written in a hurry, tidied into sentences, shown beside
   the old one; nothing is changed until you tap Keep.
2. **Tags that suggest themselves**: three for a new note, from the tags you already use
   (a list in a JSON shape, checked), asked later when the computer is off.
3. **A week in two sentences** on top of Week in review, written on Sunday evening and
   kept, as the morning line is.
4. **The chapter so far**: a summary of what you read since you last opened the book, in
   parts, with "Reading part 2 of 5…"; never the pages ahead.
5. **A task out of a sentence**: "dentist Thursday half past nine" → the dialog with the
   date filled in (a yes or no first: is this a task or an event?).
6. **A recipe from what is in the house**: Cooking's list of what you have, one question.
7. **Find by a description**: "the note about the boat trip" when no word of it matches
   (item 77's finding-by-meaning does this without the computer; this is the big brother).
8. **A highlight explained in its book's own words**: the paragraph before and after go
   along, and nothing else.

### The computer and its window
9. **A model that fits the moment**: a small one for a yes or no, the larger one for a
   summary, chosen by the kind of question; only one in memory at a time.
10. **"While you sleep"**: what can wait is done when the computer is idle, shown in
    kosbridge's window as a short list with Stop.
11. **The figures on the Kindle**: Settings › AI assistants keeps the last five test
    questions with their times, so one sees a computer getting slower.
12. **Wake the computer** (Wake-on-LAN) from the page that says it doesn't answer, where
    the computer allows it.
13. **A second computer**: the laptop when the desktop is off, asked in the order you set.

### On the lock screen
14. **The morning line in the owner's language**, where the model can (item 77 measures
    European Portuguese).
15. **An evening line**: what is left of today, in one sentence, from 18:00.

Not suggested: letting the model write to the owner's things without the dialog, however
small the change. A small model is sure of itself more often than it is right.

## From putting a real model on the Kindle (27 December 2026, item 77)

Done unasked while building it, and told in the briefing: the helper stops itself when the
Kindle's memory is too full for its model, instead of bringing the whole Kindle to a
standstill; a model's memory need is reckoned from its own size; kosd is the last program
the Kindle would close when memory is short.

1. **Weights of 4 bits.** The 135-million model is 130 MB at 8 bits a weight and leaves
   the Kindle little spare. At 4 bits it would be near 70 MB: room for it and a book at once.
   To measure first: how much worse it writes.
2. **A vocabulary cut to what is used.** Most of a small model's file is its table of word
   pieces; pieces of languages nobody here writes can go. English and European Portuguese
   only would cut the table to a fraction.
3. **A model of 8 million weights, trained for a pet's voice.** The size a hobbyist ran on a
   chip with 300 KB of memory. Here it would answer in a second or two, and it only has to
   say short, kind things in the pet's own words: the right size for item 75. Its
   training sentences can be made up by the PC AI. (The weights of the TinyTalk model that
   showed it can be done are CC BY-NC-SA: they may be tried, not shipped; one trained here
   is ours.)
4. **Two models, one in memory:** the small voice stays ready, the larger one is fetched
   for a summary and let go.
5. **"How sure" under an answer:** the helper knows how likely each word was; an answer it
   was unsure of gets a quiet "may be wrong".
6. **Models as Store packs**, with their size and what they need said before the download,
   as dictionaries are.
7. **Finding by meaning with a real meaning model** (the made-up one finds by shared
   words): the smallest sentence-embedding models are 20 to 30 MB.

Not suggested: a larger model than fits with 60 MB to spare. The standstill of 26 December
is what happens then.

## From building the pet's look and room (27 December 2026, item 75)

Done unasked while building it, and told in the briefing: ten animals instead of three
(the owner asked for more, and named three of them); every picture written in the
screen's own pixels, after the Kindle showed scaled dots as grey; a pet that is wise wears
glasses; a save that was damaged or written by hand is taken as far as it makes sense; a
clock that fell back never puts the pet back in its egg; the picture in a sheet shrinks at
the biggest text so its button stays on the screen.

### Its look
1. **Seasons in the window:** snow in December, leaves in October, by the Kindle's date;
   rain when Weather says rain (only what the Kindle already knows; nothing is fetched for it).
2. **The owner's own books on its shelf:** as many spines as books were finished, the last
   one lying open.
3. **A way of sitting for each kind:** the cat loafs, the owl turns its head, the tortoise
   pulls in: three poses a kind, chosen by the hour, never moving while you look.
4. **Markings:** a patch over one eye, socks, a striped tail: one of a few, by chance, when
   it hatches, so no two foxes are alike. A sibling Kindle's fox looks different.
5. **It looks where you touched last:** its eyes follow the side of the screen the last
   tap was on (one new picture, no animation).
6. **A portrait to keep:** its picture as a file in Backgrounds, for the lock screen, at
   each age: an album of how it grew.

### Its room
7. **A room that fills with what it did with you:** a lamp after a week of evening
   reading, a globe after ten words looked up, a kettle after the first recipe.
8. **Day's light on the floor:** the window's light falls as a pale shape on the floor,
   long in the morning and evening.
9. **The room is the Kindle:** when the battery is low the lamp dims; while charging, a
   little plug shows by the wall; with Wi-Fi off the window's cloud is gone.

### The egg
10. **An egg that tells:** hold it to your ear (hold a finger on it) and it says one thing
    about who is inside, a different thing each day.
11. **A second egg, much later:** found in the room at a hundred days; a friend for the
    first one, or a gift to another Kindle by Beam.

Not suggested: any change of the picture by itself while it is looked at (blinking,
breathing). On E-Ink every one is a flash of the screen and a sip of the battery.

## From building its care and growing up (27 December 2026, item 75)

Done unasked while building it, and told in the briefing: every pet has its own taste (two
foxes love different things), found out by offering; what it grows up to be follows what
was done with it most; a finger rubs the foam on, a held finger picks it up, a tap on the
lamp puts it to bed; potty training (five times in time, and it goes by itself); a bath
left half done has a consequence that passes (a cold), never a punishment; bedtime follows
the owner's quiet hours; the album takes a picture by itself at each age; a growth chart;
a kept state with one value of the wrong kind no longer costs the pet.

### Care
1. **A rest cure:** an ill pet that sleeps gets well faster; "tuck it in" as the kindest
   medicine. (Thought of while building, not built.)
2. **Cooking:** two foods together make a dish (porridge and berries), and a dish it
   loves is remembered in a little recipe book of its own, next to Recipes.
3. **A favourite spot:** it sits somewhere else in the room by the hour: by the window in
   the morning, under the lamp at night. One picture a look, nothing moves.
4. **Seasons of its coat:** thicker in winter, and a bath takes longer to dry.
5. **It learns its owner's hours:** after two weeks it is sleepy when you usually stop
   reading and awake when you usually start, whatever the clock says.
6. **A weighing day:** once a week it steps on the scale by itself; the chart gets a
   little flag, and its line that day is about how it grew.

### Growing up
7. **A report at each age:** one page, kept in the album: what it loved, what it learnt,
   how many baths, its longest day awake. Written by the tiny AI on the Kindle when there
   is one, by fixed sentences when not.
8. **Milestones it tells about once:** its first night through, its first word looked up
   with you, the day it went by itself. Each is a line in its diary (the diary is part 8).
9. **Traits that show in small things:** a neat one tidies a crumb by itself now and then;
   a sporty one brings the ball; a dreamy one is found looking out of the window.
10. **A second shape at a hundred and twenty days:** what the wise one is known for, from
    the whole of its life and not the last weeks.

### The page
11. **One-hand care:** in One hand mode the five tiles move to the thumb's side as a
    column, the room keeps its width.
12. **A care day at a glance:** hold the level bars for a strip of the last 24 hours
    (when it ate, slept, was washed), drawn as a line of pictograms.

Not suggested: anything that makes the owner come back out of fear (a pet that falls ill
because nobody opened the app, a counter of days missed). It is glad to see you; that is all.

## From building its things, its places and its book (27 December 2026, item 75)

Done unasked, with part 3 (each is told in the briefing):

- A home of five places instead of five rooms to scroll through: the pet stays where it
  stands, the place is drawn round it, and a meal, a bath and the potty take it to the
  kitchen and the bathroom by themselves.
- The garden under the sky of the forecast the Kindle already has; nothing is fetched.
- The library with a spine for each of the owner's own books (the Library has no covers).
- A collection of 77 finds that names what was found and only counts the rest.
- Feast days: both birthdays with a cake, every hundredth day, New Year's Day, 20 leaves
  each, once. The owner's birthday is a day and a month, and can be forgotten again.
- "Its book" in the bar (Album, Growth, Collection), so About fits the screen again.
- `ui.pickDay`: a day of the year without a year, for any app that keeps a birthday.
- In the Kids profile the pet can't be sent away, renamed or robbed of a picture.
- Two rules for every title bar: its buttons stand on its middle in every font, and a
  button with words keeps the icons' own distance.
- The lint refuses a function declared twice in one scope.

### Its things
1. **Things found, not only bought:** now and then something lies in the garden after a
   storm, or behind a book in the library: a feather, a shell, a bookmark. A row of its
   own in the collection ("Found things"), and never in the shop.
2. **A present on your birthday:** on the owner's day the pet has made something (a
   drawing for the wall), given once, and kept in the collection under the year.
3. **A wardrobe that remembers outfits:** three sets ("for the garden", "for bed"), put
   on with one tap, and it picks one by itself for a feast day.
4. **Things that do something:** the clock on its shelf shows the Kindle's hour, the globe
   turns a little with each look, the window box grows from day to day in spring.
5. **Hand-me-downs:** what a baby wore is too small for a grown one and goes into a box in
   the album, drawn small.

### Its places
6. **The garden grows:** what is planted in spring (with leaves) is a flower in summer and
   seeds in autumn: one picture a look, by the calendar, no watering to forget.
7. **The library knows what you read:** the book you have open lies on the little table,
   and a finished one gets a ribbon on its spine.
8. **A sixth place by the season:** a beach in summer, a hill with a sledge when snow lies
   in the forecast; in the list only then.
9. **The kitchen's shelf fills with what it loves:** the three foods it has turned out to
   like most stand there, drawn small.
10. **Rain on the window of its own room** when the forecast says rain, and a line about it.

### Its book and its feasts
11. **The collection's pages as pictures:** a tap on a row shows the found things drawn,
    the missing ones as grey outlines without a name.
12. **More feasts, picked by the owner:** a list of days of the year in About ("Our
    anniversary", a friend's birthday) with `ui.pickDay`; the pet remembers them for you
    the evening before. Stays on the Kindle.
13. **Half-birthdays for the young:** in its first year a small candle every month.
14. **A feast table:** on a feast day the larder has one dish that is there only that day.
15. **The year in review on New Year's Day:** one page from its own records (days
    together, baths, favourite food and game, places, pictures taken), kept in the album.

Not suggested: things for real money, things that wear out, a shop that changes its prices,
or a collection that can only be completed on certain dates of one year.

## From taking the pet around the OS (27 December 2026, item 75)

Done without being asked, while building it:

- **A glance is no visit.** Home's widget and the lines in other apps read how the pet is
  without greeting anybody: no leaves, no "looked in", nothing in its book. A widget can't
  keep it company by being there, and nobody can farm leaves by opening Home.
- **It asks for nothing on the lock screen.** Hungry is said on Home and in its room. On
  the lock screen it is asleep at night and keeps your place in your book by day, drawn calm.
- **Quiet**, one switch that keeps it to its room, and a switch for each place besides.
- **Its lock screen card is its own height** and its portrait is drawn in its own dots: the
  kernel's drawing learnt the pet's patterns (`svgRasterTones`) for it.
- **The charger and a low battery are felt, in words only**, in a quiet moment.
- **The Journal's question is off until asked for**, as the plan said: "if wanted".
- **Its pride rides in Focus's own dialog.** No message of its own, anywhere.
- **The lock screen's eight cards stand four and four** (`ui.seg` learnt "at most so many
  to a line"): side by side their words had 6 px of room at 100 %.
- **Mended on the way:** with the highlight of the day chosen, the morning brief's card stood
  44 px too high; a lock screen line was cut after a space ("Pip …"); the icons `pet` and
  `bubbles` stood 0.2 and 0.1 off their grid.

Ideas it left:

1. **It keeps your place by name in the reader too:** closing a book, one line in the
   toast that is shown anyway ("Pip keeps your place, page 112").
2. **Its card shows what it wears** on the lock screen at a size where a hat can be read
   (it does already; a party hat on a birthday would be the day's only hint there).
3. **A second widget, its portrait alone,** for people who want to see it rather than read
   about it. Needs a widget that is a picture: a new kind of tile.
4. **To-Do:** when the last task of the day is ticked, the toast that comes anyway says so
   with it ("All done. Pip noticed.").
5. **Calendar:** on a day with nothing in it, the empty state has its line ("A free day:
   Pip has plans.").
6. **The standby clock** (charging, on a desk): asleep beside the time at night.
7. **Its line in Weather knows tomorrow** in the evening ("Rain tomorrow: Pip puts the
   umbrella by the door.").
8. **A weekly word in Week in review:** how many days you looked in, what it liked best.
9. **Quiet for a while:** "until tomorrow" or "this week", for a week of exams.
10. **It notices a long reading night** in the reader's own end-of-chapter line, never over
    the page: "Pip fell asleep two chapters ago."

Not suggested: a pet that sends notifications, a badge on its icon when it wants something,
or a line that comes over what you are reading.

## From making it a reading companion (27 December 2026, item 75)

Done without asking, each for a reason:

- **"Who is who" is made by rules on the Kindle, from the text before your page only.** No
  list of characters is fetched and no model is asked: it works with Wi-Fi off, it cannot
  spoil a book, and it answers in the time a page takes. It says so on the page.
- **A streak of its own that forgives one day in seven.** The Library's streak stays the
  strict one. A pet that never blames cannot break a streak over one evening out.
- **Levels by pages together** (New to books … Keeper of the library), and a seventh way to
  grow up: **a reader**.
- **A round of questions about the chapter brings 3 leaves, once a day,** right or wrong:
  it is for looking back, not an exam.
- **Words looked up are kept only where "Reading along" is on;** the counting of pages goes
  on in Quiet and behind the PIN, because the pet lives on whether it is seen or not.
- **Under the page it is off until asked for,** a portrait of 1.8 × 2 rem, and its word at
  a chapter's end is never cut: a long one, a short one, or the chapter's name as ever.
- **One part for every round of questions** (`KOS.pet.round`): the first page in the OS with
  answers to choose from, described in DESIGN.md so the games can use it.
- **"What next?" comes when the book in hand is at 90 %,** not only when nothing is open.
- **Mended on the way** (each found on a picture or by a test of this part):
  - a book read by finger stood at the top of its chapter after Contents, a note's page or
    any page over it (the browser forgets a hidden page's scroll);
  - a chapter that arrived while another page lay over the book was measured there and
    stayed one empty page;
  - a text of a book between quotation marks that itself begins with somebody speaking
    stood between two pairs of marks, in Highlights, Today, the widget, the lock screen,
    held words and Ask (`KOS.util.quote`, `quoted`);
  - the name of the chapter under a page kept 9.5 rem free for the right side whatever
    stood there, and was cut beside "3 of 9 · 12%";
  - the menu's "Page 1 of 10 · 34% of the book" broke inside "of the book" in Mono at
    140 %;
  - the sweep counted text that is not drawn (the chapter laid out ahead) as lying behind
    the page;
  - a chapter laid out above the one on the screen, after another page had lain over the
    book, moved the page by its own height (the place is put back first now);
  - a page that looked at the Companion and was left (a book, most of all) was kept in
    memory with all that was on it until the next look: 310 parts of a page for each book
    opened, thirty in a minute if one tried. It is let go when the next one comes;
  - at 140 % with larger targets, the answer to a question left "Not this time." and
    "Next" two pages further down, and nothing said so: the page goes to its end now;
  - "Which came first?" asked about two lines of a refrain that differed in one number.
- **For finding such things:** `tools/scene.js --kept` says, with each weighing of the
  page's memory, what is held without being on the page ("2 x div.page.home (245 in
  it)"). It found the kept book pages in one run, and showed the rest to be one page each.
- **The sample book** of the pictures has an afterword of two sentences (the empty state
  of the questions) and 28 different sentences instead of one line said nineteen times.

Ideas it left:

1. **"Where was I?"** One line when a book is opened after a week away: the last sentence
   read, and who was in it ("You left Marta at the quay."), from the same tally.
2. **A family tree for long books:** who is named with whom is known already; a page that
   draws it (three rows of names with lines) would need a small layout of its own.
3. **Its questions for a whole finished book,** ten of them, with the note in its diary
   saying how it went.
4. **The words of one book as a list of their own** ("The words of Walden"), and a word's
   sentence from the book on its card in Flashcards.
5. **A place's map of mentions:** under "Places", how often by chapter, as a row of dots.
6. **Read to it:** with a Bluetooth speaker the Kindle has no voice of its own, so not this;
   but "read me the last page again" could show that page as a card, large, for a child.
7. **A reading goal the pet keeps,** pages a day chosen by the owner, shown only on
   "Reading together": never a reminder.
8. **The pet's shelf in its library room shows the finished books first,** with a ribbon.
9. **A word of the day from the owner's own words** on the lock screen's word card.
10. **Portuguese rules for "Who is who"** beyond the verbs it knows now: "o senhor", "a
    senhora" before a name, "D." as a title, names joined by "de" and "dos".

Not suggested: asking a model about the book (the owner's books go to no cloud), a streak
that sends a reminder, or a quiz that takes leaves away.

## From making it a search companion and a helper (27 December 2026, item 75)

Done without asking, each for a reason:

- **"Ask <name>" is Find's own page, not a second one.** One field for everything; the pet
  adds a line and questions about your own things. Find stays "Find" where there is no pet.
- **Questions are read by rules, never by a model.** Days, kinds and people are a closed
  set, a rule can be tested for every case, and it answers at once with Wi-Fi off.
- **The web and an assistant are rows to tap, at the very end, and nothing is sent by
  itself.** The assistant's chat opens with the question written in its field, unsent.
- **It answers to its own name,** whatever that is, at the start or the end of a sentence.
- **"focus 25" says first when it replaces a running session,** and "add milk" finds the
  list for shopping by itself (Shopping, Groceries, Errands…).
- **"Good night" never switches a lasting thing on by default.** An alarm that waits and
  quiet hours are offered switched off; its own bed, the light and the lock switched on.
  How the switches were left is remembered. It works without a pet.
- **The lock card's two ends of the day are called by the weekday,** because the card
  drawn at eight is still there after midnight; a day with nothing done is "a quiet day".
- **With the live clock off the card costs three wake-ups a day at most,** and Settings
  says so where the card is chosen (it said "never one more wake-up" before, which would
  no longer have been true).
- **Suggestions only on the empty Ask page:** no notice, no badge, nothing on the lock
  screen. One a day, each once, never the same kind two days running, and "Not this kind
  again" is a switch in Settings, so the way back is the same switch.
- **In the Kids profile "good night" is a greeting,** and no job is promised that a
  child's Kindle doesn't offer.
- **Long suggested words on the keyboard shrink together** instead of being cut.

Ideas for later, the best first:

1. **The day's suggestion in Today as well,** as a second row of the Companion's section:
   the same one, counted as shown once. Today is opened more often than an empty Ask page.
2. **"Remind me at 18:00 to call Ana"** as a real reminder with an hour: a task with a
   notice at that time (To-Do has days, not hours, today).
3. **"What did I read last week"** answered from "Reading together" with pages and days.
4. **A suggestion from the weather:** "Rain tomorrow morning, and the laundry is on your
   list" is too clever; "Frost tonight" beside a task that names the garden is not.
5. **"Good night" learns the hour:** when the sheet is used at about the same time for a
   week, the pet's own bedtime follows it.
6. **A "good morning" sheet** to match: the light up, quiet hours' end, today's first
   three things, the pet woken.
7. **Suggest a list for a task** by the words in it, once enough tasks are in each list.
8. **"Undo" in the toast** of a job done from the Ask page (add milk, focus 25).
9. **The evening look back as a page** in the pet's diary (part 8): the same sentence,
   kept by the day.
10. **A suggestion when the storage is nearly full,** opening Settings › Storage.

Not suggested: suggestions as notifications (they would nag), a suggestion made by a
model from the owner's notes (nothing of them goes anywhere, and a rule can be switched
off by its name), or jobs that run without the tap.

## From giving it games (27 December 2026, item 75)

Done without asking, each for a reason:

- **Eight games, and none with a clock.** E-Ink shows a turn well and a race badly, so
  every game is one of turns: a tap changes a square or a line, and what must be looked at
  stays until the next tap.
- **It plays as well as its age.** A baby by chance, a wise one never beaten at noughts
  and crosses. A child's first games are winnable, and there is something left to beat
  after four months.
- **It never gloats.** Its word about a game is the kernel's, the same few sentences in
  every game: "Pip wins this one, and is glad you played."
- **A game is worth one leaf, three a day at most:** enough to be glad of, too little to
  play for the leaves' sake.
- **Hide and seek is played across the whole OS.** It hides in one of your apps, leaves a
  clue that never names it, and the app you open says whether it was there. It is never
  in a locked app, and after half an hour it is simply back, with nothing counted.
- **While it hides, its room is empty and says so,** with "Call out" beside "Games":
  nobody has to find it to feed it.
- **The riddle is the same on every Kindle that day,** from a list of old ones that
  belong to nobody.
- **Guess the word uses the words its owner looked up** in their books, among its own.
- **In the Store's games it is asked through a small part of the SDK** (`KOS.pet`): Chess
  plays it as the first opponent, 2048 has a Hint key only with a pet, and in Sudoku the
  first tap on Hint only points and says why, the next fills. A game counts once,
  whatever is taken back.
- **Its remarks in 2048 come only for a new biggest tile, from 64 on:** six in a whole
  game, never one a move.
- **The audit finds a title's baseline in the picture** where the reckoned one falls into
  a letter's tail (a round capital is drawn shorter than it is measured), and a message's
  button is no longer "over" the page under it.

Ideas for later, the best first:

1. **Draughts and Four in a row** against it, on the same boards of keys.
2. **A game of the week:** one of the eight counts double leaves from Monday on, named in
   its room.
3. **Chess by post:** one move a day each, the board kept in its room, for owners who
   find a whole game too long.
4. **Its favourite game** from the scores (the one played most), said in About and
   offered first in the list.
5. **Hide and seek with a second clue** after three wrong looks, for a child.
6. **"Your move" in Today** when a game of pairs or chess with it was left open.
7. **A riddle book:** the riddles answered so far, with the day, in its book.
8. **Solitaire, Minesweeper, Nonograms and Word Search look on too:** a word at the end,
   and the game in its Scores.
9. **Two players on one Kindle** for noughts and crosses and pairs, the pet keeping
   score.
10. **A game against a friend's pet** over Beam's pairing (part 8): one move each when
    the two Kindles meet.

Not suggested: games against a clock (E-Ink, and a pet that hurries its owner), leaves
staked on a game, a pet that sulks after losing, or remarks on every move.

## From its diary, what it knows, its voice and its friends (27 December 2026, item 75)

Done without asking, each for a reason:

- **The diary costs nothing while the day goes on.** Nothing is noted when something
  happens: the kernel reads what a save changed, and writes the day down once, the next
  morning. A page never changes afterwards, so "a year ago" is what was written then.
- **A day nobody looked in has no page,** and the diary never says so: no "you were away".
- **Never the same sentence two days running,** and four to a day at the most, so that a
  day reads like a note and not like a log.
- **A Sunday's page ends with a letter** of five lines about the week.
- **A page can be torn out, and a torn day is not written again.** The diary is its
  owner's, not a record kept about them.
- **Everything it knows about its owner is one page,** each line with where it has it
  from, each can be struck out, and the question says what follows from striking it.
- **It can be told a sentence,** on its page or in Ask ("remember that …"), and finds it
  again by its words. It keeps the words and understands nothing of them: said so.
- **Its voice is a row to tap, never by itself,** and never a service on the internet.
  The answer comes whole sentences at a time, with who wrote it under it.
- **What its owner told it goes only to the Kindle's own model,** never to the computer;
  nothing of notes, books or the calendar goes to either.
- **The keys step aside when a model is asked,** so the answer has the page.
- **A visit sends a name and a look, nothing else,** and only to a Kindle paired by hand.
  What comes in is drawn only as far as this Kindle knows it.
- **Its needs wait while it is out,** it is back after an hour by the clock without a
  timer, and "Call home" brings it at once: nobody is kept from their pet.
- **A postcard on both Kindles,** and a line in both diaries. The host gets a
  notification, the leaves, and stays at home while it has a visitor.
- **A child's pet may visit too:** only its name and its look go, to a Kindle its
  parents paired.
- **A goodbye is no end for 30 days.** It moves to a friend's garden and can be called
  back with everything that was its own; it comes home well, whatever it was like when it
  left. "Let it stay" deletes what was kept at once, for whoever wants it gone.
- **A long Kindle name is never cut** on the Friends page, in Beam and in Settings ›
  Known Kindles (it was, with "…").
- **The pet that said goodbye stands in Settings › Recently deleted too,** as the plan's
  own line had it: under its own heading, with the day it left and the days that are
  left. Empty leaves it, and says so in its question: a pet is let go one at a time.
  Behind the App lock it is counted and not named.
- **What was just done is never drawn over by an older look.** The room asks again by
  itself each time a line has been said for six seconds; a tap at that moment could be
  answered first, and the older look after it put the room back as it had been. Found by
  reading, while looking for why a test of the room fell now and then; a test that holds
  a look back shows it. (The falls themselves had another cause, and it was the test's
  own: one of the pet's five games is its favourite by the millisecond its egg came, and
  in one run of five that was the game the test played and compared word for word.)
- **About fits its screen again:** the day it hatched stands under its age, since the
  row "What I know about you" made the sheet one row too tall.
- **The same fault, looked for in every page, and mended where it was** (rule 16: "then
  look for the whole class of it"). Wherever an answer could arrive after something newer:
  - *Chess:* a new game begun while the engine was thinking got the old game's moves put
    back on its board, and kept.
  - *The Wall:* a light switched while the wall's own five-minute look was on its way
    stood there as it had been before, until the next look.
  - *The chat with your computer (and Gemini's):* Stop before the question's first word,
    then Try again: the first question's late answer was taken for the second.
  - *Weather:* a home city chosen while a forecast was on its way was passed over, and the
    city of before was shown and kept.
  - *The pet's glance* (Home, Today, Focus): a new name stood there a minute late.
  Each has a test that holds an answer back, does the newer thing, and lets the old answer
  arrive.
- **What the sweeps of all 28 looks found, each with its test first** (28 Dec, after midnight):
  - *A long name in the field of Find:* "Ask Pip that goes on for muc, or search everything" was 2 px
    wider than its field at the usual text, where the hint was never measured. It is measured at every
    size now, against the field itself, with a third and shortest hint ("Ask, or search") for the
    widest name at the biggest text; and chosen again when the text size or the font changes.
  - *Larger tap targets cut what explains a switch:* "Hide the Kindle's own status bar while KindleOS
    is op…", "…the Kindle's own Home (b…", "From the left: ba…". A larger switch leaves less room, and
    only the big text let a row take a second line. With larger targets it does too. A new test opens
    every section of Settings that has a switch, in four looks (128 switches).
  - *"…and how far you / are."* Four explanations in the OS were written straight onto their page,
    past the rule that keeps a sentence's last two words together. All four go through `ui.line` now.
  - *"Your compu…" on Home:* the new app's name was wider than its tile at 105 to 119 % and in the
    serif font. Home sets all its names a little smaller where the longest does not fit (down to
    three quarters, the line keeping its height), so they are whole and of one size. A new test looks
    at every name in three fonts, four sizes, three and four in a row.
  - *The measuring tool was wrong four times,* and is mended: a letter that ends on the last column of
    a block was taken for a border; a line that ends in a comma counted as off-centre (centred words
    are judged line by line now, by the middle one); Mono's bold degree sign and the overshoot of a
    round letter put a label's baseline 2 to 4 rows low. Each measured on the picture by hand first.
- **What the Kindle's own long run found, each with its test first** (28 Dec, 00:40 to 02:00):
  - *News that nobody saw.* "Momo has gone home." was said for six seconds from the moment it
    happened, wherever its owner was; so were "Momo is here", "Back from Momo's!" and "I am back!".
    News waits for the next look into its room now (hours, if need be), a room that is being looked
    at is told at once (the kernel says "door"), and a guest that came and went unseen is one line:
    "Momo was here, and brought 5 leaves."
  - *A dialog's button 2 px too wide.* "Stop following" and "Start this one" at the biggest text on
    the Kindle, whose letters are wider than the simulator's. A long button gets what its words need
    as long as "Cancel" keeps its own; where both can't be had, the two stand one under the other.
  - *"Used in 24 h" cut under its figure* from 105 to 119 % (sans): three figures in a row had
    cards with sides for one. A test sets every size from the smallest to the biggest, in three fonts.
  - *A picture 2 px under the ticks' middle* (To-Do and Today, 90 %): mended in the style, and the
    test's measure follows the text size.
  - *A Kindle that slept exactly a day* drew yesterday's Weather and yesterday's Wall: both knew
    the hour by its number. They know it with its day now; a test sleeps 24 hours to the minute.
  - *The tests' page was 90 px taller than any Kindle.* The simulator's window has room for the
    Self-test's strip; the frame took all of it. "All on one screen" was proved on a screen nobody
    has: the pet's room at the biggest text and its larder passed there. The frame is a Kindle's
    screen now, exactly; both still fit, and the whole run was made again at that size.
  - *Seen for six seconds, looked for after seven.* Three steps lie between a tap and a test's next
    look, and before each the runner reads the whole screen: on the Kindle that is longer than a
    meal lasts. Such tests watch from before the tap now. (I first took it for a fault of the page,
    began to mend the page, and was wrong: the kernel's own test said so.)
  - *A tile's word a pixel beside its middle.* The mend of 27 Dec moved the word by the side room
    of its first and last letter, an estimate. On the Kindle's own page it was right for four
    words and a pixel out for "Wash" (54/52 with the move, 53/53 without). The word is drawn once
    on a hidden canvas now, its real ink measured, and it is moved by whole screen pixels until at
    most half a pixel is left (`ui.inkSpan`). The test demands half a pixel; it passed on the Kindle.
  - *What a test made itself was wrong on the Kindle:* a canvas of 1072 × 1338 comes out of the
    Kindle's browser as a picture of 1926 × 2404 (the lock picture's test made one so, and the
    cover rightly refused it); Focus's dots have no width before Focus was opened once; a test's
    typing leaves the caret before the first letter there. All three were the tests' own.
- **A file named with an accent of its own could not be deleted on the Kindle** (28 Dec, 02:45,
  found by the Kindle's run of the Library's tests: a book named "Robótica" stayed after its
  test had removed it, and spoilt the next test's order). The Kindle's browser rewrites what a
  page sends: "o" and the accent as a sign of its own leave as the one letter "ó", so the
  kernel was asked for a file that isn't there. I asked the Kindle: sent `6f 301`, got `f3`.
  It was true of every path and every kept text that went in a request's body: Delete,
  Rename and Beam in Files and the Library, and a book's place, kept under its path. Mended in
  the one place every request passes (`KOS.exact`, and the same in the SDK for Store apps):
  such signs go as `\uXXXX`. The test fails without it in the simulator too, and it deletes
  and renames such a file. (My first guess, that the Kindle's storage changes the name, was
  wrong: I asked the storage, and it keeps the name as written.)
- **A tile's word a pixel to the right on the Kindle, though the page's own check said "in the
  middle".** The Kindle's pictures of the pet's room after the mend of 28 Dec, 01:50: "Wash" 59 left
  and 57 right, "Heal" 65/63, four of five in the serif at 140 %. Two facts of its browser, each
  asked of it and compared with its picture: it says a centred word begins at the pixel under its
  true place and paints it at the next (whole-pixel layout), and its canvas is 1.8 times finer than
  its screen, so the letters measured there are not the screen's. `ui.inkSpan` reckons with both
  now, and so does the test's own measure. The pixel audit had put icon and word together and
  judges the word alone now (it says OFF for those pictures). The same two facts wait in
  `ui.inkShift`, `ui.inkAcross` and `ui.midInk` (buttons, chips, `ui.seg`, titles): next.
- **A tile's content two pixels nearer its top on the Kindle** (41 px above, 43 below on its real
  page). The Kindle drops every fraction of a pixel, the simulator keeps them, and the two paddings
  were 0.02rem off to begin with: 0.98 and 1.02rem now, 42 and 42 on the Kindle's picture. Where
  a gap is made of several lengths in rem, the Kindle's sum is up to a pixel a length smaller than
  the simulator's: `ui.wholeShapes` exists for that, and tiles could go there too.
- **The bottom bar was fitted anew for the battery's figure, not for the Wi-Fi sign** (the sweep of
  28 Dec, 140 %: "Notes" 69 px wide under an icon of 77 px, 14 px from one separator and 6 from the
  other, after Wi-Fi was switched off and on in Quick settings). The fit was asked where the battery
  had changed; the Wi-Fi sign coming or going changed the status's width too. `drawStatus` asks for
  whichever changes it now. The test switches Wi-Fi at 140 % with and without the dot and compares
  the bar with a fresh fit each time.
- **An open Quick settings sheet kept what it said when it opened** (the Kindle's night run, 28 Dec:
  on the charger the sheet said 99 % while the Kindle said 100; and the sweep's picture of a Wi-Fi
  tile, switched on, with the crossed-out sign). Its first line followed the clock already. The
  second line (battery, charging, the network) and the Wi-Fi tile's sign follow the Kindle's word now
  (`qsFollow` in `ui/js/shell.js`); the tile's black stays the finger's, it is the switch.
- **"acknowledg / ed" in a widget tile** (the Kindle's night run, the book font at 140 %; in the
  simulator already at 120 % with a capital). A tile's value takes smaller letters before a word is
  broken, down to 0.75rem whatever the text size: at 130 % that has room for ten letters. The floor
  is the normal size's smallest now (0.7rem divided by the text scale: 0.55rem at 140 %, as large on
  the screen as 0.77rem at 100 %). A word of sixteen letters is still broken: see idea 34.
- **Three tests did more than ten seconds of work in one turn on the Kindle** and were ended there
  (the bar's "rows a letter fills" twice, 126 measurings in one step; Weather's big number, seven
  signs measured for the first time at a second each). Each is a turn a font or a number now. And the
  runner names every step that came back late (over 6 s on the Kindle, over 400 ms on a computer) in
  the test's notes, so the next one is seen before a slower day ends it.
- **"KindleOS 0.3.0-" with "dev" under it** (the sweep of 28 Dec, Settings' card in Mono at 140 %
  with larger targets). A browser may part a line after a hyphen; the card's facts were plain words
  with a dot between them. They go through `ui.line` now, as a row's second line does: each fact
  stays whole and the line breaks between facts. The same could happen wherever a version, a date
  with hyphens or a file's name stands in a line that isn't `ui.line`'s: idea 39.
- **A line of facts began with its dot** ("… · FW 5.17.1.0.3" and under it "· KindleOS 0.3.0-dev":
  Settings' card at 140 % with larger targets, seen on the sweep's picture by eye; no check had
  said so). `ui.dots` keeps a dot with the fact before it; a line with a hyphen in it was built
  fact by fact from the plain words, past `ui.dots`, since the day "6-day streak" was kept whole.
  `ui.line` builds it from what `ui.dots` made now. The test puts three facts into a narrow place
  at every width, in every font, and looks where each dot stands.
- **The week's rain cloud was put on its row's middle by its ink** (the Kindle's whole run of
  28 Dec: the words of the two rainy days 1.9 px off their picture, and "day 3 should show rain").
  The Kindle's browser gives an svg's drawing where it is asked for the svg's box. The self-test
  knew (`ST.icBox`); Weather's `level()` did not, and moved the rain cloud and the storm, whose
  drawing is not on the middle of its square. Found by making up such a browser in the simulator
  (a test gives `SVGSVGElement` the Kindle's answer): the unmended page fails there with the
  Kindle's own words. `ui.boxOf(el)` is an element's box, an icon's too, and `level()` asks it.
  **Not yet seen on the Kindle.** Weather was the only page that measured an icon by its rect.
- **"No saved places" was never on the Kindle's screen** (the same run). The test let the kernel
  answer a second and a half late and looked for the empty page meanwhile; two hours into a whole
  run, with the swap full, opening the page of places took longer than that. The kernel of that
  test answers when the test says so now. That this was the cause is **not proved**: it is what
  fits, and the test no longer depends on how fast the Kindle is.
- **Found by the same sweeps and not mended** (all outside the session's three items; each is an
  OPEN line in `docs/SWEEP.md`): a row's title that gives way to its value ("Appeara… High
  contrast", Mono at 140 % with larger targets); the Clock's big time 3 px left of the middle at
  140 % with larger targets; words 2 px above or below their middle (Weather's last days of the
  week at 140 %, a dialog's title in one-hand mode, the Calendar's month in its box, the Wall's
  "Updated", the value at the end of a tall row in the Companion's "How it is", the keyboard's "?"
  at 140 %).
- **A test that fell once in eleven runs, and was wrong each of those times.** "It eats in the
  kitchen" expected "Pip eats the porridge"; a pet that loves porridge says so instead, and which
  pet does is decided by the moment its egg came. Found by running it alone a dozen times with a
  trail of what the page asked and what its picture was told (the page was right all along).
- **What is fitted a turn after it is drawn can be seen unfitted.** A Home tile measured its words
  one turn after Home was drawn (before that it is not on the page). "Drawn once" moved the kernel's
  answer into that turn, and the self-test's look at the whole screen found "Everythin / g" (the whole
  run in the simulator, 28 Dec 2026, 04:00). Home asks each tile to fit itself the moment it is on the
  page now (`box.kosFit`). The same kind, not yet looked at: `ui.midInk` and `ui.leftInk` centre a word
  a turn later when their element is not on the page yet (a pixel or two for one turn), and a pager's
  `update` waits a turn. On E-Ink a turn can be a drawn picture: fit in the turn of the drawing.
- **The Kindle's browser ends a script after about ten seconds, without a word** (28 Dec, 03:00 to
  03:30, found by the Kindle's run of the Storage suite, which had passed there a week before).
  Nothing after that point runs, no `catch` and no `finally`. I asked the Kindle: a loop of 8 s came
  back, one of 12 s never did. Three things followed from it:
  - *A look that changed five times in one turn was drawn five times:* four fonts and a text size
    took over nine seconds (2.6 s for a font the Kindle hadn't measured yet), the browser ended the
    script in the middle, the last change was never drawn and its callbacks never ran. The page's
    classes and letter size are set at once now; what is measured and written by them follows
    once, in the same moment's next turn (`lookSoon` in `ui/js/shell.js`). On the Kindle the five
    changes are set in under three seconds now (the test demands it) and drawn once; the whole
    test takes ten seconds there, where it never ended.
  - *The page went deaf.* The next question to the kernel was asked after an answer's events had
    been handled. One handler ended by the browser, and the page never heard the kernel again: no
    lock, no news; kosd took KindleOS for gone and, after a minute, started Amazon's programs. My
    own probe did exactly that to the owner's Kindle (its page was begun anew with `lab crash`,
    and Amazon's programs were stopped again when KindleOS started with the next build). The next question is on its way
    before anything is done with an answer now, and a line that is quiet for a minute and a half
    is taken up again (`KOS.events.watch`).
  - *The runner said "took longer than 120 s"* for a step the browser had ended, two minutes
    later and without a hint. It says so at once and by its name now.
- **No book of Amazon's library, and Amazon stays closed** (the owner's wish, 28 Dec, after showing
  the OS to someone: a tap on a library book started Amazon's reader, which started all of
  Amazon's programs; over a minute, and the Kindle slow from then on).
  - The Library lists what KindleOS reads itself. Locked books and Amazon's own kind are left out,
    and one quiet line under the list says how many there are and where they are. Find doesn't
    offer them, the pet doesn't suggest them, the lock screen's book and "Continue reading" are
    never one of them (one that was is forgotten when KindleOS starts).
  - Nothing in KindleOS starts Amazon's reader: the kernel's way to it is gone, and so are the
    three buttons that led there (Library, Files, a PDF page that can't be drawn).
  - "Stop Amazon's Home" is on from the start, without "beta". What is stopped stays stopped:
    once a minute KindleOS looks, and a program that Amazon's side started again is stopped once
    more. One that comes back three times in an hour is left alone (KindleOS doesn't wrestle
    with the Kindle), and its line in Settings › Memory says so.
  - They still start when KindleOS is left, when it stops, when another program is in front,
    and when KindleOS doesn't answer for a minute: the way back to a working Kindle stays.
- **Its question is whole at any size, and "model" never stands alone.** Mono at 140 %
  cut the OS's own row "What do you think, Pi…", and left the last word of "Written by
  your computer's own model" on a line by itself. Seen in the pictures of the voice's
  scenes; both mended, with a test that fails without either.
- **The pages of parts 3 to 8 can be held for the Kindle's own picture:** eleven more
  screens in the suite "On show" (its things, its places, the garden, its book, the
  collection, the diary, what it knows, its friends with postcards, Ask before a question,
  who waits in a friend's garden, Recently deleted), each in three looks; and the
  simulator can play such a watched run too (`SIM_TOUR=DIR`).
- **The Kindle's own log had no end.** Found while listing its folder for the
  cleanup: 17.5 MB after nine days, and nothing that ever made it shorter. It
  keeps its newest megabyte now (looked at when KindleOS starts and once an hour);
  on the Kindle it went from 17.5 MB to 1 MB at the next start.
- **A space where a line ends measures as "null" on the Kindle.** Its browser answers
  null where every other answers an empty box, and whatever asked for the width threw.
  That was every unexplained "'null' is not an object" of two days, in the test tool's
  own look at a screen, and it could be in any page that measures words. Asked of the
  Kindle itself, mended in one place for every page and for the Store's apps.
- **Every stroke counts on a slow Kindle.** There a stroke takes most of a second to come
  back, and the next one, tapped before that, did nothing at all: the Kindle found it
  (five leaves for six strokes). What is tapped meanwhile waits its turn now, up to six,
  and nothing is done after the room was left.

New ideas, for the user to cross out or keep:

1. **The visitor in the room's picture:** the two side by side on the rug for the hour,
   instead of a line and a card on the Friends page.
2. **A visit both ways at once:** two pets that visit each other on the same day meet
   "half way", in the garden.
3. **A game against a friend's pet** over the same door: one move each time the Kindles
   meet (from the games' list, still open).
4. **A present chosen by its owner:** a thing from its shelf instead of five leaves, and
   the other pet may wear it for a week.
5. **The postcard as a lock-screen picture** for the day after a visit.
6. **The diary as a book:** "Export" writes the year as an EPUB into the Library, on the
   Kindle only.
7. **A page of its own in "Week in review"** (Today): the letter of the last Sunday.
8. **"On this day" on the lock screen** once a week, one sentence, when there is one.
9. **"Send to KindleOS" for a library book that has no lock:** many books bought from Amazon
   carry none. A row in Files, "Read in KindleOS", for an AZW3 or KFX-free file that only has
   an odd name, would bring some of the left-out ones back without Amazon's reader.
10. **The left-out line as a page:** a tap on "12 more books here…" lists their titles, so
    that nobody wonders which ones. (Titles only: nothing opens.)
11. **Memory on Home:** a tiny widget, "258 MB free", that turns into a warning under 60 MB
    with the one thing to do about it.
12. **Leave KindleOS for one book:** "Read in the Kindle's Library" as a deliberate, slow way
    out, with the honest minute said before it, for the one who wants a locked book tonight.
    (Out for now: the owner asked for no way from here to Amazon's reader.)
13. **A page that went deaf is begun anew before Amazon is called:** when KindleOS's page stops
    asking the kernel, kosd waits a minute and starts Amazon's programs. It could first begin
    the page's browser anew (twenty seconds, as `lab crash` does), and only start Amazon's if
    that page stays quiet too: nearer to "Amazon stays closed".
14. **A guard for long turns:** the Kindle's browser ends a script at about ten seconds. `KOS.long(list, each)`
    would do a long job in slices of a quarter of a second, and a lint could name every loop
    over a whole list that measures or draws.
15. **The self-test's own stopwatch:** every step that takes over three seconds on the Kindle
    listed at the end of a run, with its test: the next script that nears the ten seconds is
    seen before it gets there.
9. **Told sentences with a day:** "remember that Ana's birthday is on 3 May" becomes a
   line it brings up on 2 May ("Tomorrow, you said…"), by rules.
10. **Its voice for the diary's letter:** with a model chosen, Sunday's five lines are
    written by it from the same facts, and the page says who wrote them.
11. **A voice that reads its line aloud** needs a speaker the Kindle hasn't got; with
    Bluetooth audio set up (not on this model) it could.
12. **ui.empty's sentences centred line by line on their ink:** a bold line that begins
    with "P" and ends with "f" reads 3 px off in High contrast (known, not mended).
13. **The garden as a place to look at:** those who were said goodbye to are seen there,
    small, behind the fence, for their 30 days.
14. **A second pet from level 20,** as its friend at home (the user's own idea, open):
    the garden's card would then say "Call back as a friend".
15. **One helper for every page that asks by itself:** the room's fault (an older look
    drawn over what was just done) was looked for everywhere and mended in five places,
    each in its own few lines. A small helper in `kos.js` ("the newest answer wins":
    `KOS.latest()` gives a ticket, an answer asks whether its ticket still holds) would
    say it once, and the self-test could hold back every GET of a page by itself, one
    after the other, instead of a test written by hand for each. Not looked at yet: Today,
    Focus, Journal, Translate, Timer, the bridge's window.
16. **A postcard from the garden:** a pet that waits there sends one line on its tenth and
    its last day, as a notification that can be switched off: never a reproach, only
    where it is and how long the door stays open.
17. **"Put back" for a whole day:** a diary page torn out by mistake waits in Recently
    deleted for 30 days too, as the pet does.
18. **"What KindleOS holds" in Settings › About:** its folders with their sizes (the
    packs, the model, backups, the log) and "Tidy up" for what can be made again. The
    list I drew up by hand for the cleanup of 27 December, as a page.
19. **The self-test's look says where it broke:** when its own look at a screen throws
    on the Kindle, the message names the check and the words it was looking at. The
    Kindle's errors carry no line and no stack: the "null" of a space at a line's end
    cost two evenings to find for want of this.
20. **A probe of the Kindle's browser, kept as a suite:** every way it measures
    otherwise than the simulator (a range with no box, an svg's box, a font's ascent
    over its line, a fraction of a pixel) asked of it in one suite "This browser",
    so that the next such difference is a failing line and not a riddle.
21. **Names on two lines:** an app's name that is too wide for its tile even at three
    quarters ("Your computer" with six in a row) takes a second line instead of "…", every
    tile of the row keeping the same height. Until then: a shorter name for that app.
22. **A lint for sentences written past `ui.line`:** `x.textContent = 'A sentence of the
    OS.'` in a page is how four explanations lost the rule of the last two words. A check
    that refuses it finds the fifth before a sweep at 140 % does.
23. **The look reads what explains a setting:** the sweep's rule "an explanation cut
    short" as part of the self-test's own look at every step, so that it also runs on the
    Kindle, where the letters are other ones than the simulator's.
24. **Remote testing that says when it ends:** the lab's command line says "the Kindle
    isn't asking" for hours after the four hours are up. It should say "Remote testing
    ended at 00:06" once, and the Kindle's own run should be fetched when it is on again
    (it was, by itself: 134 tests, run alone through the night).
25. **"This week" under last week's review:** on a Monday the week in review opens on
    the week just over, and its last section, "Next week", lists the week that begins
    today. Under "Last week" that section should be called "This week". (Seen while
    mending a test that fell every Monday; the words are as they were.)
26. **The day with the hour, everywhere:** Weather and the Wall knew the hour by its
    number, and a Kindle that slept exactly a day saw none pass. A `KOS.time.hourStamp()`
    for every page that draws by the hour, and a lint for `getHours() !==` beside it.
27. **"On show" for the real pages:** the tour pictures the Companion in the Self-test's
    frame, whose letters are 35 px; the owner's pages have 38, and a pixel falls
    otherwise there. A second tour in the shell itself (Home, Quick settings, Settings,
    the keyboard, a dialog, a menu), each pictured and measured, with a test pet in the
    sandbox for the Companion's pages. Quick settings alone was done so by hand tonight.
28. **Every word placed as the tile's is:** buttons, chips, tabs, keys and titles go by an
    estimate that knows neither of the Kindle's two facts (a finer canvas, a word painted
    a pixel right of where the page says). One `ui.inkSpan` for all of them, and the
    picture check's allowance for words down from 4 px to 2.
29. **Lengths in whole pixels for whatever is stacked:** the Kindle drops the fraction of
    every length, so a tile of five lengths is 2.5 px lower than the simulator's and its
    middle moves. `ui.wholeShapes` already writes whole pixels for switches and dots: a
    tile's paddings, its pictogram and its gap belong there, and then both browsers lay
    it out alike.
30. **A test run a dozen times, by one word:** `--times=12` for `tools/sim-parallel.js`,
    and "now and then" becomes a number in five minutes. Tonight's two (a tile fitted a
    turn late, a pet that loves porridge) were each found that way by hand.
31. **A trail for whatever a test watches:** the runner keeps, for the step that fails,
    what the page asked of the kernel and what it was answered, and which attributes
    changed meanwhile. The Kindle's errors carry no stack; a trail says in one line
    whether the page or the test was wrong.
32. **The egg's moment as a fixture:** a test names the pet's tastes ("loves porridge",
    "doesn't like soup") and the sandbox gives it an egg whose moment makes them so:
    both lines of a meal are then tested, each on purpose.
33. **kosd watches the minute:** a clock whose listener threw stood still until the page
    was opened again, and nobody was told. kosd knows the time: a page whose last
    "minute seen" is two minutes old could be told so, and begin its clocks anew.
34. **A word no tile has room for:** sixteen letters at 140 % are still broken where the line
    ends. Part it at a syllable with a hyphen (a small table of English and Portuguese
    endings is enough for "-tion", "-mente", "-ing"), or let such a tile take the next
    tile's room for that day.
35. **The sheet as a live page:** Quick settings follows the battery and the Wi-Fi sign now.
    The same for its other tiles: Wi-Fi saver switched off by Settings in another session,
    Stay on top ended by its hour, the light changed by the sunrise alarm under the sheet.
36. **A budget for a turn:** the runner names a step that ran long. The OS could do the same
    for itself on the Kindle: `KOS.events` and `ui.tap` time their listeners, and one over
    three seconds is written to the log with its name, long before the browser ends one.
37. **The whole run in parts by memory:** two hours into the night's run the Kindle's browser
    held 187 MB and 73 MB of swap (117 MB when it began). The Self-test app could begin its
    page anew between suites when the browser passes a size, as kosd does after a crash, so
    a run of six hours never meets the kernel's out-of-memory killer.
38. **A sweep that knows how busy the computer is:** four looks of the pet's sweep opened no
    page because other simulators ran beside it ("its settings never came back"). The sweep
    could wait and try again when the computer is free, and say so, not go on to the next.

39. **A lint for a hyphen in a line of facts:** every text a page writes with " · " between
    facts could be found by the self-test's lint and asked to go through `ui.line`, so a version
    or a date is never parted at its hyphen in a font nobody looked at.
41. **A made-up Kindle for the whole self-test:** one test now gives the simulator's browser the
    Kindle's answer for an svg's box. The same for the Kindle's other known ways, behind one
    switch (`SIM_KINDLE=1`): letters on whole pixels, a script ended after ten seconds, a body
    rewritten on its way out, a canvas 1.8 times finer than the screen. Then a whole run in the
    simulator says most of what the Kindle's five hours say.
42. **No page measures an svg by its rect:** a lint for `getBoundingClientRect` on an icon in
    `ui/js` (Weather's was the only one, found by hand); `ui.boxOf` is the way.
40. **A row that puts its value under its title when both don't fit:** "Appearance" and "High
    contrast" both whole at Mono 140 % with larger targets, the value on a second line as a
    row's facts are; no title cut to make room for a value.

From the afternoon of 28 December (Local AI's name and icon, the computer's real models, the
temporary folder):

43. **A tool's folder says whose it is:** each folder a tool makes in the temporary folder gets a
    small file with the tool's name, its process and the time. `tools/temp-clean.js` then tells a
    run that is going from one that was left behind by asking whether that process lives, not by
    three hours of quiet, and a left-behind folder goes at the next start, not hours later.
44. **A model's figures, measured on this computer:** kosbridge's "Try it" already knows the
    seconds to load, to the first words, the words a second and the memory. Its window could keep
    them beside each model, and Local AI's settings on the Kindle could say them ("Qwen3.5 2B ·
    first words after 0.6 s"), so the choice is made by what this computer does, not by a table.
45. **The model by the question:** with a small and a large model fetched, a sentence to
    translate goes to the small one and "think about this" to the large one; one is loaded at a
    time, and the chat says which answered.
46. **Every icon on one page:** a page of the Self-test app with all icons at Home's size and at
    a row's size, each with its drawing's size under it. One picture from the Kindle then shows
    the whole class of "this icon looks small", and a new icon is judged beside all the others.
47. **The Companion learns where it is not wanted:** it speaks everywhere as it comes now. A line
    of its own that is closed three times in one place could ask once, "Shall I keep quiet in the
    Journal?", and switch that place off on a yes.
48. **Its line read aloud:** this Kindle has no speaker, and Bluetooth is the owner's plan for
    the next session. With a Bluetooth speaker or headphones paired, the Companion's line (and a
    book's page) could be spoken; to look into first: what the Kindle's own Bluetooth and its
    VoiceView voice let a program of ours do, without touching a file of Amazon's.
49. **How fast is this Kindle, in the report:** a whole run begins with the same small piece of
    work (a list of forty rows drawn and measured) and writes down how long it took. A report then
    says "this Kindle did it in 610 ms, the simulator in 30", and a test that needed more than its
    time is read against that figure instead of against a guess (from the evening of 28 December,
    when 28 tests were ended in the middle of their work).
50. **The second tap, shown:** a tap that the double-tap guard drops is dropped without a sign.
    While Remote testing is on, the log could count them ("3 second taps dropped on Home today"),
    so a guard that drops too much, or too little, is seen on the real Kindle and not guessed.
51. **A run that goes on after the browser was ended knows what it lost:** the Kindle's browser was
    ended once in the night's run, and the coverage of the whole run was gone with it. The runner
    could write what was used so far into the kernel's store after every suite, as it does with the
    results, and put the pieces together at the end.
52. **The page says when it is at rest:** the double-tap guard now knows it (a look every 40 ms
    after a move; one that comes late found the page at work). The same could be offered as
    `ui.rested(fn)`: a test's step waits for the page's rest instead of a fixed wait that is too
    long in the simulator and too short on the Kindle, and a needed full refresh is done once the
    page rests, not in the middle of its drawing.
53. **The slowest ten, in every report:** the Self-test's report could end with its ten slowest
    tests and every test that needed more than its time. On the Kindle a test of 157 seconds is a
    page that takes long there, and the list says where to look first (from the evening of
    28 December: Home's "Every app has a tile" took 125 s, "Three figures in a row" 157 s).
54. **The keyboard remembers a field's cursor itself:** the Kindle's browser forgets the cursor
    of a field that loses the focus (a writing box says 0, a one-line field an old place). The
    keyboard draws its own caret and knows where it was: `KOSField` could keep that place at
    every key and at the blur, and `F.caret` could answer with it for a field without the focus.
    A note that gets the focus back by a program (after a dialog, after Paste) would go on where
    its owner was, and nothing would have to know which browser it runs in.
55. **How long a key takes:** 200 presses took the Kindle 13 seconds in the tests, 65 ms a key
    before anything is drawn. The keyboard could time each key's own work (the letter, the
    suggestions, the caret, the page's `input` listeners) and keep the slowest of the day for
    the Self-test's report: it would say whether typing in a long note is slower than in an
    empty one, and which part to make lighter first.
56. **Local AI changes and deletes what is there, after a yes:** it changes the event it added
    last in the chat (built on 28 Dec 2026: "You set the time wrong, it's from 9 to 17"). What is
    left: any other event, a task and a note, found by their words as a ticked task is, and
    deleting, behind the same dialog, which would show what goes away, with "Undo" in the toast
    as the apps have it.
57. **The Kindle's own questions in the asker's language:** "Which day is it, and at what time?"
    is English whatever was asked. The understanding says which language a request is in
    (`in: "pt"`), so its sentences could be Portuguese for a Portuguese request, and the
    title asked of the model stays in that language too (the 2B model gave "Dentist" for
    "dentista").
58. **A night of Remote testing asks for the charger:** eight or twelve hours awake empty a
    battery. Where more than four hours are chosen and the Kindle is not charging, the question could say so in
    one line, and the antenna's row could say how much charge there was when it began and now.
59. **"Every Monday" becomes its repeat:** an event's end, length, name and place are read from
    what was said since 28 Dec 2026. A repeat ("every Monday at 9: choir") is not: it is added
    once. `add_event` has `repeat` already, so only the reading is missing.
60. **The model is asked only when the Kindle is not sure, everywhere:** the route that chooses a
    tool now asks the model for words alone. Translate, Ask and the morning line could go the
    same way: what code can settle (a number, a date, a name that stands in the text) is
    settled in code and checked, and the model writes the sentence around it.
61. **The lint reads what a helper gives back in another file:** it finds a check that answers
    with a number or a list where it can see the kind, and says nothing where it can't
    (`unk`). Following `K.titles()` and its kin across the suites' shared files would close
    most of that; what is left, the runner's own rule catches at the first run.

Not suggested: a diary that counts the days its owner was away, a feed of other people's
pets, visits to Kindles nobody paired by hand, anything of the diary or of what it knows
leaving the Kindle, or a model that speaks for the pet without being asked.

## From the larder, the icons and the top bar (29 December 2026, items 78 to 96)

62. **The icon says how the pet is, where it stands large:** on Home's tile and the empty page the
    drawing is big enough for closed eyes at night or a hungry mouth. In a row it stays as it is:
    at 53 px closed eyes are one line.
63. **What waits, in the top bar:** Receive while a phone is sending ("2 of 5"), a chess move that is
    yours, a book being fetched. Each only while it is so, and each with its switch.
64. **A Store app may put one thing in the top bar:** a name, a few signs and where a tap leads, with
    the person's yes once, as it is with notifications.
65. **The larder remembers a favourite meal:** "Again: pancakes" as the first card for a pet that is not
    hungry for anything in particular.
66. **An answer that went on alone says so at the next look:** "Answered while you were away, 14:05"
    above the first line, so nobody wonders whether it is the old one.
67. **Old beside new, as a tool:** the sheet the pets' icons were chosen from (`_lab/work-1229/icons`)
    could take any icon by its name, in three sizes on Paper and Ink, for the next choice.

## From the computer's own place (29 December 2026, item 85)

68. **"Try again" wakes the computer:** kosbridge could say its network card's address in
    `/about`, and the Kindle send the wake-up signal of the local network (Wake-on-LAN) when
    it doesn't answer. Only for a computer whose owner has it switched on there; the page says when it was tried.
69. **What waits for the computer, on its page:** the questions kept while it sleeps (item 76
    keeps them already) as one row, "2 questions wait", with what they are and a way to drop them.
70. **Two computers, one at home and one at work:** the Kindle knows both and uses the one that
    answers. Today another one takes the place of the first, and coming home asks for a new code.
71. **The line's day:** the page could keep how fast the computer answered through the day in one small graph, so that
    "it is slow in the evening" is seen and not guessed.

## From the folder on the computer (30 December 2026, item 78)

72. **Write with the computer's keyboard:** a note of the Kindle's opens in kosbridge's window, and every line typed
    there stands on the Kindle a moment later. The line between the two is there already.
73. **KindleOS updated from the computer:** a zip dropped on kosbridge's window is checked and handed over, for a Kindle whose
    Wi-Fi has no internet.
74. **A Calibre library watched:** kosbridge reads its list (`metadata.db`, only read) and offers its books by shelf: title, author, series and cover
    are known there, so nothing has to be guessed.
75. **The morning paper:** at a set hour kosbridge makes one book of the news you follow, the day's events and the
    weather, and it lies on the Kindle before you wake.
76. **Links in the folder:** a text file with addresses in it, or a link dropped on the window, becomes articles.
77. **Dictionaries and Wikipedia packs made there:** the slow work of making a pack is the computer's, the Kindle only gets it.
78. **Each Kindle its own rules:** with two Kindles in one house: which kinds go to which, and a sub-folder for the child's.
79. **Pictures for the lock screen:** a sub-folder "Lock screen" whose pictures take turns there, already
    in the screen's size and grays.
80. **What was put right, on the Kindle too:** a book's page (About this book) says "38 page numbers taken out", with the
    way back to the untouched one.
81. **A stand-in that says nothing for a minute** (the folder's own does since 30 December; the others don't)**:** every fake service of the tests answers at once. The fault with the quiet folder would have been seen here with
    one switch that makes a stand-in keep still for as long as the real one may (rule 16: "almost impossible to happen").
82. **A whole sentence missing is worse than a page number left:** the count of words before and after, which the test with real books makes, could be made
    for every book, and one that loses more than the rules explain goes as it is.

## From Local AI, its drawings and Gemini's live models (30 December 2026, items 22, 23 and 20)

83. **Ask this page:** in the Browser, a question about the page that is open, answered by Local AI from that page alone. Nothing goes out for it: the page is
    there already.
84. **What's new about…:** a subject followed by Local AI: once a day the search runs with words you wrote yourself, and the answer waits with its pages. Off unless
    you make one, and the words are always the same.
85. **An answer kept with its pages:** Copy to Notes takes the numbered pages along as links.
86. **Check this:** a sentence marked in a book or a note is held against two or three pages: said by them, said otherwise, or not in them.
87. **Rates and news from the Kindle first:** "How many euros are 50 dollars?" from Currency's own rates, "What happened yesterday?" from the News app's list: no search at all.
88. **A drawing's parts by hand:** on the draft, a tap on "a cat" in the sentence above it: another one, larger, on the left, gone.
89. **A drawing for each season or hour:** the same words, drawn as morning, day, evening and night, and the lock screen takes the one of the hour. No model and no Wi-Fi are needed for it.
90. **Covers from words:** a book without a cover gets one drawn from its title and its subjects, in the size of the Library's covers.
91. **Talk practice:** a Live model plays the shopkeeper or the examiner in the language you learn, in writing here; what you got wrong stands at the end. (It speaks, but a Kindle has no speaker.)
92. **The two together:** the Kindle's own AI answers at once with a page's sentence, and the computer's, once awake, adds its fuller answer below it.
93. **A pack for the Kindle's own AI:** the thousand most asked facts (capitals, heights, dates, units) as a small list on the Kindle: no web and no model for those.
94. **A tap that waits:** a turn asked while a page is still being drawn is taken the moment it is there, instead of nowhere: on a slow page of a PDF two taps are two pages, and the foot of the page says "one more" meanwhile.
95. **What the Kindle drew last night:** the lock screen takes a new drawing each morning from words of yours ("a harbour, a different one every day"): the same shapes, another number.

## From the talk with the pet and its days beside you (30 December 2026, items 86 to 88)

96. **A word for tomorrow:** at the end of a talk in the evening the pet asks for one thing tomorrow should have in it, and says it
    back in the morning, beside the clock: yours, not a task.
97. **Its week with you, in four lines:** on a Sunday its letter takes a sentence from your talks that you let it keep, and one thing that
    went well.
98. **Two who know each other:** with a friend's Kindle, the pet comes home with one thing its host's owner allowed it to tell.
99. **It learns to listen better:** the sentences it got hold of badly stand in a list only you see, on the Kindle; one tap sends them, without
    names, as a report, if you want to.
100. **A story in parts:** a tale of its own that goes on each evening for a week: its people and places are chosen by you on the first
     evening, code keeps the thread, the small model only writes the sentences.
101. **Its opinion of a page:** hold a sentence in a book, "What does Pip say?": one line at the foot, by its rules.
102. **A quiet hour together:** it reads its own book beside the clock while you read yours, and both close at the same time.
103. **The lamp's friend:** at dusk its room on the clock's page gets darker with the front light, and brighter at your alarm.
104. **What it thinks, in a list:** every opinion it ever had (they are kept already), to read, to laugh at and to change.
105. **Its handwriting:** the notes in the Journal drawn in a hand of its own, another one for each animal.

## From Bluetooth (31 December 2026, item 79)

106. **Two sounds of your own:** the bell for an alarm and another for a timer, made by sums like the bell itself, chosen by
     ear on the page (needs headphones connected to choose).
107. **"Your headphones are here":** a held Bluetooth tile connects the ones used last in one go, without the page.
108. **A quiet metronome or rain for Focus:** made on the Kindle by sums, never a recording; only while headphones are connected, and
     off by itself with the session. (Not music: that is a session of its own.)
109. **A page turned by a small remote or a keyboard's arrow:** only if Amazon's service hands on its keys. To be learnt in step 5; if it
     doesn't, it stays out of the menus.
110. **"Left behind":** when the headphones go out of reach while something rings, a line says so on the screen.
111. **What it cost:** Settings › Battery shows the hours Bluetooth was on beside those of Wi-Fi, with the charge that went meanwhile.

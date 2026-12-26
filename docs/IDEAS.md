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

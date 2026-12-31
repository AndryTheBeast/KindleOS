# Architecture

```
 ┌───────────────────────── Kindle (stock firmware) ──────────────────────────┐
 │                                                                            │
 │  mesquite (WebKit, ~Safari 5)            kosd  (Go, static ARM binary)     │
 │  ┌──────────────────────────┐   XHR    ┌──────────────────────────────┐    │
 │  │ KindleOS shell (WAF app) │ ───────► │ 127.0.0.1:8017  /api/*        │    │
 │  │  ui/index.html, ES5      │ ◄─────── │  settings · kv · secrets      │    │
 │  │  ┌────────────────────┐  │  long-   │  store · weather · ai · files │    │
 │  │  │ store app (iframe) │──┼─ poll ──►│  events · system · lockscreen │    │
 │  │  └────────────────────┘  │          └──────┬───────────────┬────────┘    │
 │  └──────────────────────────┘                 │ lipc          │ fbink       │
 │                                   powerd · appmgrd · wifid    framebuffer   │
 └────────────────────────────────────────────────────────────────────────────┘
```

## Two halves

**kosd, the kernel.** It's a single Go binary, built with `CGO_ENABLED=0`
(`GOARM=7`), so it has no dependencies on the device. It owns:

- **State**:
  - `config/settings.json`, deep-merged over the defaults;
    what `Settings.Get` and `Path` give and `Merge` takes is copied, never shared: the event
    of a change is read by pages while the next one is written;
  - `config/secrets.json`, mode 0600, which can be written but never read back;
  - `data/<app>/<key>.json`, a per-app key/value store;
  - `user/`, the user's own files (see *The user's files*).
- **Device access** through `lipc-get-prop` / `lipc-set-prop`: battery, frontlight,
  warmth, Wi‑Fi, locking, preventing screensaver, RTC wake, and leaving to the home
  booklet. In simulator mode a `SimDevice` fakes all of this.
- **The lockscreen**: see below.
- **Network**:
  - the store (GitHub registry, zip downloads, staged installs);
  - weather (Open-Meteo; a week of hours, read for this hour: `Forecast.At`; started
    without Wi-Fi, `Cached` takes what the pages kept, `kv weather/last`);
  - Wikipedia (search, articles, the day's feed);
  - AI (Gemini over SSE; Claude through the kosbridge proxy, see below);
  - a fetch proxy for store apps.
- **An event bus**: the UI long-polls `/api/events?since=N`, which gives it push
  updates for apps installed, settings changed, lock and unlock, and so on.

**The shell (UI).** It's plain ES5 with no build step, because mesquite has no
`Promise`, `fetch`, flexbox, `classList` or CSS variables. It's installed as a WAF
app (`com.andrythebeast.kindleos`) in `/var/local/mesquite/kindleos` and registered
in `appreg.db`. Its parts:

- `kos.js`: the API client, settings, kv, events, and screen-refresh policy.
- `ui.js`: the widget kit (page, pager, sheet, dialog, list rows, switches, steppers,
  and so on).
- `shell.js`: the window manager, status bar, home, quick settings, Find, and
  boot.
- `apps/*.js`: built-in apps, registered with `KOS.apps.register({...})`.

## Authentication

kosd takes its port first and only then opens its data: a second kosd, started by mistake,
ends there without having touched a file. On start, kosd creates a random token in `config/token`. `start.sh` writes it into the
WAF folder as `token.js`, and the shell sends it with every request in the
`X-KOS-Token` header. Store apps run in an iframe served by kosd at `/apps/<id>/` and
get the token only through `postMessage`, from the shell. Their network access goes
through `/api/net/fetch`, which refuses localhost.

## Launching

| From | Mechanism |
|---|---|
| Library | `documents/KindleOS.sh`, a scriptlet with a cover image in its header. Opening it runs `kindleos/bin/start.sh`. |
| KUAL | `extensions/kindleos/menu.json` |
| Boot | optional upstart job `/etc/upstart/kindleos.conf` (Settings › Advanced, or `autostart.sh on`; see *Start with the Kindle*) |

`start.sh` does the following:

1. starts kosd if it isn't running, and waits for `/api/ping`;
2. copies `ui/` into the WAF directory when the `VERSION` changed;
3. writes `token.js`;
4. registers the app in `appreg.db`;
5. runs `lipc-set-prop com.lab126.appmgrd start app://com.andrythebeast.kindleos`.

**The new shell without leaving the screen.** After step 2 `start.sh` asks kosd
(`kosd -ask reload -stamp <build>`, `/api/system/reload`): the open page loads itself
again with `?b=<build>` in its address (`shell.loadAgain`), and says so with
`/api/system/hello {stamp}`. kosd waits for that word (`kernel/reload.go`); an update
takes 31 to 34 s and nobody sees Amazon's Home. Only when the page doesn't answer does
the browser restart, as follows.

A browser that must restart: killed while KindleOS is in front, the Kindle puts up "Application Error", so `start.sh` opens
Amazon's Home first and kills it only then. When Free memory has stopped that Home,
`stock.sh --wait` starts it and waits until it can be opened (`com.lab126.kaf
frameworkStarted` = 1 and its program runs, at most 110 s); `stop.sh` waits the same
way. Meanwhile `cache/stock-wait` tells kosd to stop nothing (`Stock.scripted`; a
note older than 4 minutes is not believed). Such an update takes about a minute
longer. Tests: `TestUpdateWaitsForHome`, `TestStockHoldsForTheScripts`.

**"Stay on top"** (`sticky`, experimental): kosd polls `appmgrd activeApp`. When the
stock home becomes active, it relaunches KindleOS. Choosing *Kindle UI* pauses this
until the shell starts again.

**Start with the Kindle** (`kernel/boot.go`, `bin/autostart.sh`, `bin/boot.sh`): the
one file KindleOS writes outside its own folders, and only when switched on. The
job only runs `boot.sh`, which opens KindleOS once per start of the Kindle, after
the app manager names an app in front. `boot.sh` counts its tries in
`config/boot-tries` and kosd clears the count once KindleOS has run well; after
three starts without that it leaves the Kindle alone. An empty file `NOBOOT` in
the kindleos folder stops it too. `GET|POST /api/boot`.

**Free memory** (`kernel/stock.go`, setting `freeMemory`, on unless the owner turns it
off, since 28 Dec 2026): stops Amazon's Home, its readers and its Java framework (242 MB
with their swap on the owner's Kindle) while KindleOS is open, and keeps them stopped. A fixed list, one program at a time, only with `initctl list`, `stop` and
`start`, and only programs an Upstart job runs, since only a job can be started
again. What was stopped is written to `cache/stock-stopped` before it is stopped (and what it held to `stock-freed.json`),
so a restarted kosd, `stop.sh` and `start.sh` can all start it again. A job that
stopped along with it starts again right after it; when that is one KindleOS needs
(`stockKeep`: never stopped, always allowed to start) the program comes back at once
and stays. They start
when KindleOS doesn't answer for a minute, when the owner goes back to the Kindle
(the shell shows a still page meanwhile: `shell.waitStock`), when another program is
in front for ten seconds, and when KindleOS stops. Nothing inside KindleOS starts
them: the way to a book in Amazon's reader (`/api/books/open`) was taken out on 28 Dec
2026, at the owner's wish (it took over a minute on the Kindle, and both sides in 474 MB
were slow). **They stay stopped** (`stayStopped`): once a minute, with KindleOS in
front and awake, the stopped parts are looked at; one whose program runs again though
nothing here started it is stopped once more by the usual rounds, its jobs staying in
the note meanwhile, and one that came back three times within an hour is left running
(state `stays`, with the reason). Amazon's dialogs live inside the framework, so kosd
then waits until the framework itself says it is up (`com.lab126.kaf
frameworkStarted` = 1; 39 to 53 s on the Kindle 11th gen), not only until its program
runs. `GET|POST /api/stock`, event `stock`. Tests: `stock_test.go`.

- **The framework first, alone.** The others wait for it (`frameworkUp`, and
  `stock.sh` the same), as at the Kindle's own start. All at once it needed over 105 s,
  the limit after which Amazon's start file calls it a crash, writes a report into
  `documents` and starts it again (23 Dec 2026).
- **A frozen helper of Amazon's** (`kernel/lipcd.go`). `lipc-daemon` answers for
  `com.lab126.system` by splitting off a copy of itself; such a copy can freeze before
  it does anything, and then nobody gets an answer until the Kindle restarts. The
  framework asks four times, 10 s each. `clearLipcd` ends a copy that is over 30 s old,
  looks again after 35 s (the next one often freezes too) and gives up after eight. It
  runs 20 s after kosd's start and while the framework starts. Never the daemon itself.
  Proved on the Kindle: one had hung for 772 minutes; with it gone the framework
  starts in 39 s instead of 91.
- **Stopping without a word.** A program held still first (`freeze`, SIGSTOP) ends with
  its job instead of writing a crash report.
- **KindleOS stays in front.** Amazon's Home opens itself on top when it starts;
  `keepFront` brings KindleOS back (about 3 s to be seen). On this firmware that Home
  calls itself `com.lab126.KPPMainApp` (`stockHome`).

Measured on the Kindle 11th gen (2026-12-23): 330 MB available instead of 190, all
five parts stopped 70 s after switching it on, all started again in 16 s, a book in
Amazon's reader after 68 s instead of 5. By hand, one part at a time: `kosbridge lab
stock op=stop id=…`, which stands for 30 minutes also with Free memory off.

**The Library's books are KindleOS's own** (`libraryBooks`, `FileEntry.readable` in
`files.go`): `/api/books` leaves out what is locked (DRM, a password) and Amazon's own
kinds, `/api/books/others` says how many and which, the reading report and the pet's
shelves leave them out too, and `forgetOtherBook` drops one of them as the book to go
on with when kosd starts.

**Where it looks** (`bookfolders.go`): every folder at the top of the internal storage, with
what lies in it. Until 29 Dec 2026 it was `documents/` alone, Amazon's folder, and a folder
of the owner's own beside it was only seen in Files. Left alone by themselves: the folders of
the Kindle, the jailbreak, KOReader and KindleOS (`notBooks`), hidden ones, `.sdr`, and a
program's folder (more program files than books in it: its manuals are nobody's books). The
owner's ticks are the setting `books.folders` (path → yes or no, also further down). What
the walk found last is kept in memory and given at once (`/api/books?kept=1`): the page opens
with it, asks again without `kept`, and is drawn once more only when something is different. A
book that lies in two places (`onceEach`: the same size, and the same name or title and author)
is listed once, with the other places in `also`, for *About this book*. The reading report counts
it once too (`shelfNames`): the copy that was read last says how far it is, under the path the
Library shows, and its pace is taken from that copy's days in the log.

## Lockscreen

kosd listens with `lipc-wait-event -m com.lab126.powerd goingToScreenSaver,
outOfScreenSaver, readyToSuspend, resuming, wakeupFromSuspend`.

| Event | What kosd does |
|---|---|
| `goingToScreenSaver` | Renders a PNG at the panel resolution (`fbink -e`) and draws it with `fbink -g file=… -f`, drawing over the stock screensaver. |
| `readyToSuspend` | When the live clock is on, sets `powerd rtcWakeup` to the next tick (every `wakeMinutes`, aligned to the minute). |
| `wakeupFromSuspend` / `resuming` while still locked | Redraws: a fast partial update, with a full flash every 15 redraws to clear ghosting. The device then suspends again. |
| `outOfScreenSaver` | Stops, and the shell takes over. |

Rendering uses `golang.org/x/image` with embedded Lato. Weather comes from the cache,
so the lockscreen never waits on the network. Events and tasks are read from the
calendar and to-do kv data.

**Backup push** (`kernel/backup_push.go`): settings `backupPush.{target,url,user,repo,auto}`
say where; the secret (`backup-webdav-password` or `backup-github-token`) lives in
`config/secrets.json`, which backups never include and `/api/secrets` never returns.
WebDAV does `MKCOL` on the folder, then `PUT`s the backup under its own name. GitHub
checks the repository is private, then creates or updates `kindleos/backup.json`
through the contents API, so the history keeps every version. A gist is not offered:
"secret" gists are only unlisted. The hourly auto-backup loop pushes the newest
backup when it hasn't gone out yet, which also retries after a failure. Errors are
short sentences without the address, scrubbed of the secret, and the status is kept
in `cache/backup-push.json` (outside backups). `backup_push_test.go` runs both
targets against fake servers and checks the secrets never reach the backup, the
pushed file, the status, settings or the log.

**Reading** (`kernel/reading.go`): every 30 minutes kosd reads reading progress
from three places and merges them per book, keeping the most recent:

- KindleOS's own reader: kv `library/places` (see *The book reader*);
- the stock reader's `/var/local/cc.db`, through the `sqlite3` command-line tool
  (`-readonly`; columns `p_location`, `p_titles_0_nominal`, `p_percentFinished`,
  `p_lastAccess` of `Entries` rows with `p_type = 'Entry:Item'`). kosd has no
  SQLite driver (it's CGO-free), so without `sqlite3` on the device this source
  is skipped quietly;
- KOReader's `<book>.sdr/metadata.<ext>.lua` sidecars under the user storage
  (`percent_finished`, `title`, `authors`), parsed with
  plain patterns, never executed.

Each scan records the highest percentage seen per book per day in kv
`reading/log` (120 days). A reading day is one where any book moved forward by
more than 0.05 percentage points; the streak counts back from today, or from
yesterday when today has no reading yet (it isn't broken until the day is over). Time to finish is the
remaining percentage divided by the pace over the last 14 days. A book whose file
is gone is not in progress and not what to go on with (`bookGone`, `forgetGoneBook` in `files.go`; never
judged while the storage is away); its place stays in `library/places` for when it comes back. `GET /api/reading`
returns the books in progress, finished ones, 28 days, streak, best streak and
sources. The simulator returns sample books and never writes the log.
`reading_test.go` covers streaks, the within-a-day maximum, pace, sidecar parsing
and merging.

**Highlights** (`kernel/highlights.go`): `documents/My Clippings.txt` is re-read
whenever its size or time changes. The file is append-only, so entries of one book
whose location ranges overlap (or, for page-only PDFs, whose texts contain one
another) are merged and the newest wins; a note joins the highlight whose range
holds its location, and bookmarks are skipped. Type words are recognised in
English, German, Spanish, French, Italian and Dutch; dates in the UK and US
formats. A highlight's id is a hash of the book and its text.

Review state is kv `highlights/cards` (`{id: {due, ivl, ease, reps, lapses, first,
last, hidden}}`). Grades: *Again* sets the interval to 1 day and lowers the ease
by 0.2 (not under 1.3); *Good* gives 4 days, then 10, then the interval times the
ease (2.5 to start); *Easy* gives half as long again and raises the ease by 0.15.
Intervals stop at a year. Today's queue is the due cards (oldest first, 50 at
most) and then new ones in a stable shuffled order, `highlights.newPerDay` (5) a
day counting those already started today. The queue sends, per card, the days
each grade would give, so the buttons can say so.

The highlight of the day prefers highlights of 20–150 characters (so it fits the
lockscreen card) and picks the one with the lowest hash of the date and its id,
so hiding or adding other highlights never changes it. With
`lockscreen.quoteHighlights` the Quote card shows it: in Tab the card grows to
two lines and the book, and in the Classic styles the content above stops 56 px
higher when it takes two lines. The simulator uses `devroot/us/documents/My
Clippings.txt` when there is one, and otherwise built-in sample clippings in the
real format (public-domain texts, with a duplicate, a note and a bookmark).
`highlights_test.go` covers both date styles, old `Loc. 1180-82` ranges, merging,
notes, other languages, the intervals, the queue, hiding and the daily pick.

**If found QR card** (`lockscreen.qr`, `lockscreen.qrText`): `kernel/qr.go` is a
dependency-free QR encoder (byte mode, level M, versions 1–10, all 8 masks
scored). The card replaces the bottom card, black on a white square so it also
scans on the Dark style. The text is capped at 80 UTF-8 bytes (`foundText`) so
the code stays at version 7 or below, with modules of at least 4 px.
`qr_test.go` checks Reed-Solomon against a published vector, the format and
version bits against the specification's tables, and decodes the code back
from the rendered lockscreen pixels in every style.

**Word of the day** (`kernel/words.go`): a built-in list of 60 words with
definitions and examples, one a day. It's available as a full style (`word`)
and as a bottom card.

**Morning brief** (`kernel/lockscreen_brief.go`, `lockscreen.brief`,
`lockscreen.briefFrom`): `briefWindow` is from the first alarm that rings
before noon today (`nextRing` over `clock/alarms`), or `briefFrom` (07:00),
until 12:00. While it's open (and no alert or QR card is shown), `Render` sets
`l.brief` and every style draws it in the bottom card's place: framed in Tab
and Word, a grey line in the Classic styles. The line is the weather icon, the
temperature (bold) and sky, the first event not yet over (its end, or an hour)
or an all-day one, and the tasks due today or before ("Nothing due"); too long,
the sky goes first, then the event title ends in "…". The icon's ink is centred
on the digits' ink (measured). `wakeSeconds` also wakes at `briefWake` (the
next start or noon). Locked apps add nothing. `/api/lockscreen/preview.png?brief=1`
draws it whatever the time, when it's on, for the Self-test.
`lockscreen_brief_test.go` covers the window (alarms on chosen days, off ones,
after noon), the wakes, the content, 12-hour times, App lock, and every style's
picture (only the bottom changes).

**The Picture style and Backgrounds** (`kernel/backgrounds.go`,
`kernel/svgdraw.go`, `ui/js/apps/backgrounds.js`; `lockscreen.style` =
`picture`, `lockscreen.picture`, `.pictureClock`, `.pictureMode`). Every source
takes one path: `Backgrounds.Add` takes a PNG, a JPEG or an SVG (8 MB, 12
megapixels at most), scales it to cover the panel's exact size (FBInk's
`viewWidth`×`viewHeight`), crops at the centre over white, stretches a flat
photo to the full range, and stores an 8-bit gray PNG and a 268 px thumbnail
in `data/backgrounds/` with `index.json` (name, maker, prompt, model). At most
20 are kept. What an assistant makes arrives as a **draft**: it is not in the
list, can't be used, and is deleted after an hour unless `keep` makes it a
kept picture (the user's OK in the shell's preview: Don't / Keep / Use it).

- *SVG* is drawn by the kernel's own rasteriser (`svgRaster`, on
  `golang.org/x/image/vector`): rect, circle, ellipse, line, polyline, polygon
  and path (every command, arcs too), fill, stroke (round joins and caps),
  stroke-width, the three opacities, transform, nested `g`. Nothing is
  fetched or run: `script`, `image`, `use`, `text`, `style`, gradients,
  filters, masks and `foreignObject` are skipped whole, a paint by reference
  is a middle gray, a document type is refused, and the work is bounded (2 MB,
  6000 elements, 600 000 points, 40 levels deep). Colours become the gray of
  their brightness.
- *KindleOS itself* (`kernel/scenes.go`): eight scenes, each a function that writes an SVG
  from a number (`sceneSVG(id, seed)`: the same number, the same picture), so a look
  (`GET scene.png`) and the kept picture are one. No gradients: a sky is sixty bands, mist
  and the Moon's halo are many nearly clear shapes. On the Kindle a tile takes 0.2–0.7 s,
  a large look 0.7–2 s. The Moon of "A night sky" has tonight's phase (`moonPhase`).
- *Words, on the Kindle* (`kernel/drawing.go`, `drawparts.go`, `drawask.go`; `POST draw {way:
  "here", prompt, seed}`): `readWish` reads a wish in English or Portuguese into a plan: the
  time of day, the weather, the ground (sea, forest, city, room…) and at most a few things
  with their number, size and side. `settle` fills in what wasn't said, from the seed;
  `drawWish` writes the SVG out of about 70 shapes (`drawParts`), each drawn once by hand in
  code, in ink that stands out by day and by night. The same words and number are the same
  picture. `says` is the plan as a sentence, which stands over the draft. A word that no list
  has lands in `Missing`: `drawLike` has some two hundred that are drawn as their like
  ("spaniel" → dog); for others, where the computer's AI is ready, `drawMeans` asks it what the
  word is ("a breed of dog") and `drawKind` finds the shape in that (asked for the shape itself
  it said "nothing"). What was taken for what is said; a word that nothing explains is left out,
  and that is said too. Things in the sky are placed last, where nothing on land hides them. A
  wish with nothing in it that can be drawn is refused, with what it does know. No model
  draws: one that is small enough for a home computer places a cat's ear beside the cat.
- *Words* (`Draw`): Gemini's text models (free) or Claude through kosbridge's `/ask` answer
  with an SVG. `svgIn` finds it among words and fences and closes one cut short; a drawing
  that comes out as one flat gray is refused.
- *Wikimedia Commons* (`kernel/commons.go`): a search asks first for what Commons' own people
  marked (featured pictures, quality images: `haswbstatement:P6731`), then for everything.
  A picture is only ever fetched by its title, from Wikimedia's two picture servers. The
  look is cut as the lock screen will cut it. `credit` keeps who made it and its licence.
- *Gemini* (`Generate`): an image model of the user's key (`imageModels`: the
  ids with "image" in them, `ai.geminiImageModel` or the best of the list;
  the chat's own model list leaves these out) is asked with the user's words
  plus fixed style words, `responseModalities` TEXT and IMAGE and a 3:4 shape
  (asked again without the shape if the model answers 400). The picture in
  the answer goes through `Add` as a draft; an answer with words only is
  shown as the reason.
- *Claude* (`make_background` in `bridge/kostools.go`, handled in
  `ui/js/apps/claudetools.js`): Claude writes an SVG; the Kindle posts it as
  a draft, shows the same preview, and tells Claude which of the three
  answers the user gave.

On the lock screen `Backgrounds.Picture` gives the picture at the asked size,
Floyd–Steinberg dithered (serpentine) to the panel's 16 even grays, or to
black and white (`pictureMode: bw`); the last one drawn is kept in memory.
`renderPicture` draws it alone; with `pictureClock`, a white card with the
time and date, built around the ink (equal space above the digits' tops,
under the date's baseline and beside the wider line), its letters' edges
snapped to the 16 grays too. A picture with no clock never changes:
`Lockscreen.liveClock()` is false then, so no minute wake-up is set and the
awake ticker does nothing. The style without its picture (deleted, or a
restored backup, which carries the list but not the pictures) draws Tab.

The clock's colon (`canvas.clock`): a font's colon stands on the baseline as
in a sentence, lower than the digits' middle. Every style draws the time with
`clock`, which raises the colon by half the difference between its ink's
middle and a digit's (`colonLift`); `TestLockClockColonCentred` measures it
from the pixels at every weight and size used. From side to side `inkSpan`
takes the pixels a letter really draws in, not the font's own figures for it
(they hold its curves' far points: at 270 of 3,600 times the clock stood 1 to
2 px off); `TestClockCentredEveryMinute` draws those 3,600.

## E-Ink policy

- There are no transitions or animated spinners.
- Scrolling (`ui.pager`) is done in JS on `overflow:hidden` bodies, because old WebKit
  won't touch-scroll a div:
  - *finger* mode (the default) follows the drag and swallows the tap that ends a
    drag, and each drag counts toward the periodic flash;
  - *pages* mode turns a page per swipe or ▲/▼. `pageStarts()` works out where the
    pages begin from what is on them: the rows, buttons, fields and pictures (up to 0.6
    of a page) are units that no page begins or ends in, the ▲ n/N ▼ box covers none of
    the last ones, and it is done again whenever the page is updated. Nothing in KindleOS
    forces this mode: books, articles and lists all follow the setting;
  - `under: true` (Home) puts the ▲ n/N ▼ box on the scroller's parent, in a strip that
    the caller keeps free; `strip()` is that strip's height, `bar` the box, `now()`
    counts the pages at once;
  - `rows: fn` (Home: the pitch of a row of apps in px, 0 for none) moves by
    whole rows in both modes: ▲/▼ and the wheel a row or a page of rows, and a
    drag comes to rest on a row (the next one in the finger's direction after
    a fifth of a row). `shell.js › fitRows` sets each tile to a whole-pixel
    height, cuts the grid's window to whole rows and centres them by ink.
    The Kindle answers an SVG's rectangle with its drawing, not its box:
    measure an icon by its frame and set size;
  - `lines: true` (the Library's text reader, Wikipedia) turns a page a whole
    line at a time: `lineAt(scroller, y)` finds the text block under a point
    (`elementFromPoint` a quarter in from the left) and the line there from its
    line pitch (`ui.linePitch`: the distance between its lines as drawn, from
    the text's own boxes; the Kindle drops each line's fraction, 55 px apart
    for a computed 55.8, and counting at the computed height cut a line by
    17 px) and padding; the next page starts at the first line not read
    whole, and the pages turned forward are kept so ▲ returns to each exactly.
    A page's last line can fall in the gap between two paragraphs, where there
    is no line: the next page then starts with the first line under the gap,
    or right after the last line above it (a blind step there cut a line by
    17 px on the Kindle, 2026-12-22). A picture, a field or a button counts as
    one line up to 0.6 of the page, so no page begins in the middle of one;
  - a page that measures its own height (the graph's keypad) calls
    `pager.plain()` first: the last page's end mark would count as content;
  - the Kindle's browser forgets a scroller's bottom padding and last margin as soon as
    something positioned in it moves (the scroll mark, the ▲ n/N ▼ box):
    `scrollHeight` is short by them, and the place is moved up. `ui.wholeFoot(scroller)`
    has it counted anew, after each such move; an end mark holds the height of a paged
    text. Read `scrollTop` before a move, never between two.
- Views update text nodes in place. The status bar clock changes one node once a
  minute.
- `KOS.screen.changed()` counts navigations. Every `fullRefreshEvery` changes (12 by
  default; 0 means never), it asks kosd for a *clean*: the whole screen redrawn
  with REAGL (GL16 if FBInk or the panel refuses it), no black flash. Every
  automatic clean (unlock, start, theme, alarms, timers, standby, QR and
  Wallet codes, Store apps' `KOS.flash`) is `KOS.screen.clean()`; only a
  refresh the person asks for flashes black (`KOS.screen.flash()`, Sketch's
  *refresh the screen*), or every clean when Settings › Display & refresh ›
  Cleaning is *Flash*.
- **Sharp pictures: boxes, not canvases.** The Kindle's browser lays pages out
  at one CSS px per screen pixel but backs a canvas at 1.8× and shrinks it
  onto the screen: every edge drawn on a canvas goes grey (a test pattern:
  1812 grey pixels; the same bars as boxes: none). So barcodes and QR codes
  (Wallet, `KOS.qrView`) are absolutely placed `<i>` boxes on whole pixels,
  a QR row's dark runs one box each. A canvas also exports at 1.8×
  (`toDataURL` of 30×20 gives 54×36): Sketch's thumbnails are bigger than
  asked, which is harmless; Self-test makes its test PNGs byte by byte.

## The book reader

**The kernel's half** (`kernel/bookserve.go`; the package `kernel/bookread`, `clean.go`): an EPUB is opened
where it lies and handed over one part at a time as plain, safe HTML: a file of the
book, or a piece of at least 48 KB of one longer than 100 KB, cut between
paragraphs. Where it is cut must come out the same when the book is laid out and when a piece is read,
so the length of links is not counted: those to later files are only known the second time
(until 30 Dec 2026 the end of a long file full of notes never showed). The cleaner keeps what a page is made of (paragraphs, titles, lists,
tables, notes, links, pictures) and reads the few styles that mean something from
the book's CSS and its own `<style>`: italic, bold, small capitals, centred, right,
set in, no indent, hidden. Everything else in the book's design is dropped. A line
of plain text that is a title ("Chapter 3", "Capitolo IV: …", "Epilogue") becomes
one. Nothing in a book runs, nothing is fetched for it, names point only inside it,
and what it unpacks to is limited. A locked book (DRM) says so.

**Every other kind** (`box.go`): whatever the format, the reader sees one
thing, a box of named pieces, each made only when it is asked for. What a file is, is told
by its first bytes, not its name; a lock (DRM, a PDF's password) is seen there too, before
the book is tapped, and nothing here opens one. `mobi.go`: MOBI, AZW and AZW3, a chapter
unpacked when it is read. `text.go`: Markdown, web pages, RTF, Word, FictionBook and
plain text, read once and written down as simple HTML in pieces of 90 KB. Both go through
the same cleaner as an EPUB. KFX and locked books go to Amazon's reader; CBR and DjVu are
not read.

**PDFs and comics** (`pages.go`, `kernel/pdf`): a page is one part of the book.
Its HTML has only the words, unseen, each piece with its place, so that they can be held,
marked, found and followed as in any book; `reader.js` puts the pictures in
(`/api/book/page`), cut to the screen, the next page ahead. Contrast holds for them too:
`pageCurve` makes one table of 256 greys of the step and *Darker pages*, and a changed step draws the
page anew. Package `pdf` was written for
this Kindle: gray only, a page or a part of one at a time, plain Go, about 11 000 lines and
no other library than `golang.org/x/image` (MuPDF is AGPL and 40 MB; PDFium wants a C
cross-build or a download; both compared in NEXT-SESSION item 65). It draws text (Type 1,
CFF, TrueType, Type 3, and Go's fonts for one that is left out), paths, clips, shadings,
patterns, soft masks and pictures (JPEG, JPEG 2000, fax, LZW, Flate); a JPEG is
unpacked only as large as it will be seen. JBIG2 and mixed fax are not known (the page says
so). Nothing in a PDF runs, and every size, depth and step is limited. Memory: about 27 MB
after 60 pages and after 300 (on the PC); on the Kindle a book opens in 0.5 s and a page
is drawn in 1 to 2 s, kept pieces in 0.2 s. As *text* (`?as=text`) lines are joined to
paragraphs, a page's own head and foot left out.

**The shell's half** (`ui/js/apps/reader.js`) lays a part out once in a long column,
measures its lines as drawn (`Range.getClientRects`), and cuts it between them
(`paginate`): a chapter begins on a fresh page, no line is cut, a title never stands
last, a picture stays with its caption, one line of a paragraph never stands alone.
Turning a page moves the column; the parts before and after are laid out ahead, the
rest is let go, except the one a jump is waiting for (`goal`: without it a jump was
lost on a slow Kindle). What
the contents list as a title is set as one. **Search** (`kernel/booksearch.go`) goes
through the same cleaned parts, 1.2 s at a time, without capitals and accents; a hit
is counted in the part's `textContent` (UTF-16), so the shell finds the very letters
(`stretch`) and marks them. **Bookmarks** are places too: kv `library/marks`. **A note**
(a link that is only a number or a star, to a place further on that is no title) shows
in a sheet; one too long for it opens in its place, since sheets don't scroll.
**Holding a word** is `ui.words` (Held words, below), with a mark of the reader's own
and its *Search here* going through the whole book. **Scrolling follows Settings**: with
*Follow finger* the parts stand one under the other in one column that scrolls
(`scrolls`, `stack`, `into`), the part before and after put in as the reader nears
them and the scroll place mended for what came in above. A place is `{p, b, f}` (part, block, how
far into it), so it stays the same place at any size. Kept in kv `library`: `places`
(300 books), `look`, `openIn` (the reader each book was opened in last).
When a part above is taken away or comes back, the column is moved from where it stood
*before* (`stack()`): the browser pulls a shorter column back by itself first, and the page
jumped back by more than a screen at a chapter's end. The place that is kept is the first
line really seen (`firstSeen()`), also when most of the screen is the next part already.

**Why the shell lays out, not the kernel**: a trial (2026-12-23) had the kernel draw
whole pages with Go's font package: 25 ms and 97 KB a page on the PC, against under
1 ms for moving a column that is already laid out, and links, the Kindle's own fonts
and the text's settings would all have had to be built again.

Tests: `book_test.go` (hostile files, encodings, long files, styles, titles) and
`ui/js/selftest/40-reader.js` (every page of a book at several sizes and fonts).

**Titles** (`kernel/bookmeta.go`): a book is called what it calls itself (an EPUB's
record, a MOBI or AZW3's header; KFX has none and takes the Kindle's own list),
read once and kept by path, size and date in `cache/books.json`. **Highlights** made
here (kv `library/highs`) join Amazon's clippings in `kernel/highlights.go`, so the
review and the highlight of the day have both.

**KOReader** (`kernel/koreader.go`, `kopackage.go`, `ui/js/readers.js`) is a program of
its own in the Store: its page fetches the release from KOReader's repository, checks
it and puts it where KUAL expects it. Our reader opens the books. Opening KOReader runs its
own start script as KUAL does. KindleOS stays open underneath and X still hands it
every touch, so the shell shows one still page and takes no taps while KOReader is
open, and the hang watch, the crash watch, Stay on top and Free memory hold still.
Nothing in the shell may draw meanwhile, not even under the still page: X would put
it on the book. What draws by itself (clocks, the bar, Home) goes through
`KOS.drawn(fn)` in `kos.js`, which waits until KOReader has closed and then runs each
once; only a ringing alarm draws. The script's last step asks for Amazon's Home, and
with Free memory on nothing answers that, so the Kindle put up "Application Error"
half a minute later. `koEnv` puts a `lipc-set-prop` of ours first in the script's PATH
(`cache/koreader/`), which leaves out that one request while kosd runs.

**The manual on the Kindle** (`tools/manual-pages.js`, `kernel/manual.go`,
`ui/js/manual.js`): `docs/MANUAL.md` cut into `ui/manual/<page>.md`. Run the tool
after changing the manual; `build.ps1` checks it.

## Store

The registry is a JSON file, by default
`https://raw.githubusercontent.com/AndryTheBeast/KindleOS/main/store/registry.json`.
Extra sources can be added in the Store. Each app entry points at either:

- a GitHub repo, a ref, and an optional subfolder, downloaded via `codeload.github.com`;
- or a direct zip URL, such as a release asset.

The answer of `/api/store/catalog` also has `failed` (each source that couldn't be read,
with the reason in words: *Sources* shows it) and `stale` (why the list is the last one
kept, when nothing could be fetched).

kosd downloads the zip and unpacks it into `apps/.installing/<id>`, rejecting zip-slip
paths and enforcing size limits. It then checks `manifest.json` and swaps the folder
into place. `data/<id>` is kept across updates and, optionally, across uninstalls.
See [store/README.md](../store/README.md) for the manifest and the SDK.

An app's page (`kernel/storeshots.go`): its pictures lie beside the registry.json
(`shots/<id>/1.png`) and come from a catalog, so from anyone. kosd fetches them,
checks them, draws them again as gray PNGs in two sizes and keeps them in
`cache/shots/`; a wrong shape in the lines or pictures is left out instead of
refusing the catalog. `tools/store-shots.js` takes the first-party apps' pictures
in the simulator.

The app's iframe gets its height in pixels from the shell (on load, on resize and
whenever the page is shown again), so `window.innerHeight` inside an app is the
real space under the top bar and games can size their boards from it.
`KOS.storage.put(key, null)` sends the text `null`, which stores JSON null (apps
use it to clear a finished game); an empty body is refused.

## Chess engine

`kernel/chess.go` holds the rules and the opponent for the Chess store app, so the
app stays small and the search runs as native code. The app sends the whole game
on every call and the kernel keeps no state:

- `POST /api/chess/play {start?, moves[], level, think?, hint?}`: `start` is a FEN
  (default: the starting position), `moves` are in UCI (`e2e4`, `e7e8q`). The
  answer has the position (`fen`, `board` as 64 characters from a8, `turn`), the
  `legal` moves, the game in notation (`san`), `check`, `status` (playing,
  checkmate, stalemate, repetition, fifty, material) and `winner`. With `think`
  the engine plays its move first (`engine`, `eval`); with `hint` it suggests one
  for you (`hint`, `hintSan`) without playing it.
- The board is a 64-square array with copy-make moves and Zobrist hashing. The
  search is negamax with alpha-beta, a transposition table, null-move pruning,
  killer and history ordering, a check extension and quiescence search. The
  evaluation is material, piece-square tables (the king's are blended from middle
  game to endgame), the bishop pair, pawn structure, rooks on open files and a
  mating term.
- Levels: 1 Beginner (depth 1, 0.5 s, plays loose moves), 2 Casual (depth 2, 1 s),
  3 Club (depth 4, 2 s), 4 Strong (iterative deepening for 4 s). The lower levels
  pick among the moves close to the best, so they make human-looking mistakes.
- One search runs at a time; a request that is cancelled (the app closed) stops
  its search. Perft tests check move generation in six standard positions.


## API overview

| Path | |
|---|---|
| `GET /api/ping` | health check, no token needed |
| `GET/POST /api/settings`, `POST /api/settings/reset` | settings |
| `GET/PUT/DELETE /api/secrets/<name>` | `GET` returns `{set, hint}` only |
| `/api/kv/<app>[/<key>]` | per-app storage |
| `GET/POST /api/backups`, `POST /api/backups/restore`, `DELETE /api/backups/<name>` | list, create, restore (takes a safety backup first) and delete backups in `backups/` |
| `GET/POST /api/backups/push` | the push status; push the newest backup now (see *Backup push*) |
| `GET /api/highlights`, `/list?book=`, `GET/POST /review`, `POST /hide` | the highlights summary (books, today's counts, the highlight of the day), a book's highlights, today's review and grading, hiding (see *Highlights*) |
| `GET /api/drop`, `POST /api/drop/start`, `POST /api/drop/stop` | Receive: the state (address, PIN, QR path, received items, phones, why it stopped), start, stop (see *Receive*) |
| `GET /drop`, `POST /drop/pin\|file\|note\|link\|recipe\|share` | only on the Receive listener (the Wi‑Fi address), never on 127.0.0.1:8017 |
| `POST /share/sync\|stop` | only on the shared-lists listener (the Wi‑Fi address, port 8021, while a list is shared), with the share's key |
| `GET /api/share`, `POST /api/share/sync\|stop` | the lists shared with another Kindle; sync now (one or all); stop sharing (and tell the other Kindle) |
| `GET/POST /api/calendar/feeds`, `POST /api/calendar/feeds/refresh`, `POST\|DELETE /api/calendar/feeds/<id>` | Calendar subscriptions: list, add `{url, name}`, refresh all now, rename or turn on/off `{name, on}`, unsubscribe (see *Calendar subscriptions*) |
| `GET /api/reading` | books in progress and finished, reading days, streaks and time to finish (see *Reading*) |
| `GET /api/events?since=N` | long poll |
| `/api/system[/frontlight\|wifi\|refresh\|lock\|exit\|reboot\|time\|hello\|home]` | device |
| `POST /api/system/screenshot` | saves the screen to `kindleos/user/Screenshots/<date time>.png` (fbgrab on the Kindle, a labelled stand-in image in the simulator) |
| `GET /api/system/battery`, `POST /api/system/activity` | battery report (24 h of samples, use, time left, saver state); the shell reports use at most once a minute |
| `GET /api/system/battery/details` | what the battery's chip says now and what KindleOS counted over the days (`kernel/batterylife.go`): only the fields this Kindle answers. Charge, capacity (`full`, `new`), current, voltage, temperature, `cable {kind, volts, state, fullAt}`, `lasts` in hours, `days` with what used it (`locked`, `light`, `dark`), `fulls` over time, the last long discharge counted (`run`, `running`). Kept in `config/battery.json`, written about once an hour |
| `/api/lockscreen/preview.png`, `/show`, `/state` | lockscreen |
| `GET /api/backgrounds` (`?drafts=1`), `POST /api/backgrounds` | the kept pictures `{items, max, current, width, height}`; add one: JSON `{svg \| image (base64), name, maker, prompt, draft}` or the PNG/JPEG/SVG itself as the body (`?name=`) |
| `GET /api/backgrounds/<id>.png` (`?thumb=1`, `?w=N`), `DELETE /api/backgrounds/<id>` | a picture, its thumbnail or a smaller copy; delete it (the lock screen's own: back to Tab) |
| `POST /api/backgrounds/use`, `/keep`, `/rename`, `/generate`; `GET /api/backgrounds/models` | make a kept picture the lock screen `{id}`; keep a draft `{id}`; rename `{id, name}`; ask Gemini `{prompt, model?}` → a draft; the key's image models |
| `GET /api/backgrounds/scenes`, `/scene.png?scene=&seed=&w=`, `/photos?q=&from=`, `/photo.png?id=`; `POST /api/backgrounds/scene`, `/draw`, `/photo` | the scenes KindleOS draws `{scenes, ways, width, height}` and a look at one; photos on Commons `{photos, more}` and a look; a draft of a scene `{scene, seed}`, of a drawing from words `{way, prompt}`, of a photo `{id}` |
| `GET /api/notify`, `POST /api/notify/read`, `POST /api/notify/dismiss` | Notifications: the list `{items, unread, next}`; mark read `{ids}` (none = all); dismiss `{id}` or `{all: true}` (see *Notifications*) |
| `/api/weather`, `/api/geocode?q=` | weather |
| `/api/store/catalog\|installed\|install\|uninstall` | store |
| `POST /api/chess/play` | chess rules and engine for the Chess app: the position, legal moves, notation, status, the engine's move or a hint (see *Chess engine*) |
| `/api/ai/chat`, `/api/ai/jobs/<id>?from=N`, `/api/ai/models` | Gemini streaming jobs |
| `POST /api/ai/ask`, `GET /api/ai`, `/api/ai/brief`, `/api/ai/later` | The one door to an AI, the computer's own first: see "The computer's own AI" |
| `GET /api/ask`, `POST /api/ask` | Translate and Ask: `{ways: [{id, name, to}], langs}`; one question `{way, kind: translate \| ask, text, lang, question, from}` → `{id}`, read at `/api/ai/jobs/<id>` (see *Held words*) |
| `GET /api/report`, `POST /api/report/preview\|send\|take` | Support: `{can, why, next, waiting, sent, crashes}`; the very text that would go; send it `{id}`; take a waiting one back (see *Reports*) |
| `/api/claude/status\|pair\|unpair\|find`, `/api/claude/b/*` | connecting the computer; authenticated proxy to kosbridge there |
| `GET /api/computer[?ask=1]`, `POST /api/computer/check` | the computer, as every page asks for it: `{paired, address, state, ms, host, version, claude: {on, there}, folder, seen, since[, moved]}` (see *Your computer*) |
| `POST /api/cook/fetch` | `{url}`: reads the page's recipe and keeps it (422: no recipe on the page) |
| `POST /api/cook/awake` | `{on}`: keeps the screen on while cooking (3 hours at most) |
| `GET /api/web?url=[&part=][&reader=1][&fresh=1][&kept=1]` | a web page, cleaned: `{url, title, site, status, part, parts, html, links, pics, forms, fields, article, reader, file}` (400: not a web address, or a local one; 502: not reached; 404: no such part). From memory: another part, `kept=1` (Back, the reader view), or an article that came whole less than half an hour ago |
| `POST /api/web` | sends a form: `{url, method, enc, fields: [[name, value]]}`; answers like `GET /api/web` |
| `GET /api/web/search?q=` | a web search (DuckDuckGo): `{results: [{title, url, site, text}]}` |
| `GET /api/web/image?url=` | a page's picture in gray, no wider than the screen |
| `POST /api/web/save` | `{url}`: the page's article into the Library (or its recipe into Cooking), as a link sent with Receive |
| `POST /api/web/clear` | forgets every cookie and kept page |
| `GET /api/wiki/search?q=&lang=` | Wikipedia search: `{lang, results: [{title, description, excerpt}]}` (400: no words or a bad code; 502: offline) |
| `GET /api/wiki/article?title=&lang=[&fresh=1]` | an article as clean blocks (see *Wikipedia*); from an offline pack when one has it (`pack`, `packDate`) unless `fresh=1`; 404: no such article; offline, the kept copy with `offline: true` |
| `GET /api/wiki/random?lang=` | a random article's title (from the offline packs, with `offline: true`, when Wikipedia can't be reached) |
| `GET /api/wiki/packs` | the offline packs on the Kindle: `{packs: [{id, name, lang, version, date, articles, words, size, installedAt}]}` |
| `GET /api/wiki/pack?id=[&letter=][&q=]` | a pack's page: `{pack, letters: [{l, n}], letter, articles}` or, with `q`, its matches (404: no such pack) |
| `GET /api/wiki/today?lang=` | the day's featured article and On this day, kept for the day (an empty day where Wikimedia has no feed) |
| `GET /api/dev` | Live from your computer: `{live, id, name, hash, at, error, paired}` |
| `POST /api/dev/pull` | asks kosbridge for the served app now; installs it when changed; `{id, name, hash, changed}` |
| `POST /api/dev/log` | `{app, level, text}`: a dev app's console line, on to kosbridge (50 a second at most) |
| `GET /api/mdsync` | Markdown folder: `{on, at, error, folder, notes, tasks, last, paired}` |
| `POST /api/mdsync/now` | syncs now; `{notes, tasks, made, changed, deleted, conflicts}` |
| `GET /api/user` | the user's files: `{root, folders: [{name, path, files, bytes}], older: […], left, away, boot}`; `left`: files that wait outside, `boot`: Start with the Kindle is on |
| `POST /api/user/bring`, `/leave`, `/back` | older places into the folder; everything out, with a backup, before KindleOS is removed; and back again. Not for the Kids profile |
| `GET/POST /api/book/reading` | `{path}`: the book that lies open in the reader; "" is none |
| `GET /api/folder` | the folder on the computer: `{paired, on, off, old, folder, state, now, waiting, trouble, asks, full, last, files, error, at}` (also the event `folder`) |
| `POST /api/folder/now` | asks the computer at once |
| `POST /api/calendar/feeds/file` | `{path}`: an `.ics` file on the Kindle among the Calendar's own; `{id, name, count}` |
| `POST /api/sim/storage` | the simulator only: `{freeMB}`; 0 is as usual |
| `POST /api/beam` | `{address, pin, kind, id}`: sends a note, highlight, deck, recipe or book to another KindleOS's Receive; `{ok, to}` |
| `POST /api/highlights/send` | `{id}`: adds the highlight to `Highlights/<book>.md` in the Markdown folder through kosbridge's `/sync/append`; `{ok, path, made}` |
| `POST /api/habits/auto` | ticks the habits that tick themselves; `{changed}` |
| `GET/POST /api/ha/config` | Home Assistant's address; `{url, token}` sets it (`""` keeps the token, `"-"` forgets it); answers `{url, hasToken, demo}` |
| `GET /api/ha/states?ids=` | the entities asked for, in order (all when none), trimmed to `{id, name, state, unit, domain, class, toggle}` |
| `POST /api/ha/toggle` | `{id}`: toggles a light, switch, fan or input_boolean, runs a scene or script; its new state |
| `POST /api/ha/climate` | `{id, target}`: a thermostat's target temperature, stepped (`target_temp_step`, 0.5) and kept in `min_temp`–`max_temp`; its new state |
| `GET /api/ha/history?id=` | a number sensor's last 24 hours: `{id, points: [{t, v}], min, max}`, one point a half hour, cached 10 minutes |
| `POST /api/wall/awake` | `{on}`: keeps the screen on while the Wall shows (lapses 15 min after the last `on`) |
| `GET /api/cards` | Flashcards: per deck and in all, cards due, new today, learned, total |
| `GET/POST /api/cards/review` | GET `?deck=` (or every deck): today's cards with when each grade brings them back; POST `{deck, id, grade}` |
| `POST /api/cards/import` | `{name, text}` makes a deck from pasted CSV/TSV text; `{deck, text}` adds to one (repeats left out) |
| `POST /api/cards/tidy` | lets go of the progress of cards that are gone (a deck in Recently deleted keeps its own) |
| `POST /api/wallet/qr` | `{text}` → `{size, rows: ["1010…"]}`, a QR code's modules (400: empty or over 213 bytes) |
| `GET /api/standby` | `{charging, on, awake: [who holds the Kindle awake]}`: `standby`, `alarm`, `cook`, `wall`, `lab`, and `selftest` while a self-test's sandbox was asked something in the last 3 minutes (`selftestAwake`: a run holds the Kindle awake by itself, and a run that died lets go) |
| `POST /api/sim/charging` | simulator only: `{on}` plugs the charger in or out; `{on:true, full:true}`: in, with a full battery |
| `GET /api/nightlight` | the night light now: `{phase: day\|night\|wind, from, to, hasWarmth}` (`from`/`to` empty with no schedule) |
| `GET /api/alarm`, `POST /api/alarm/stop\|snooze\|try` | alarms: `{active, next}` (`active`: `{id, label, at, level, state: sunrise\|ring, try, snooze}`; `next`: `{id, label, at, start, snooze}`); stop (also cancels a snooze); snooze `{minutes}` (409 when nothing rings); try `{level}` |
| `GET /api/applock`, `POST /api/applock/pin\|check\|apps\|off` | App lock: state `{apps, hasPin, wait}`; set the PIN `{pin, old}` (the old one when there is one); check `{pin}`; the locked apps `{pin, apps}`; off `{pin}` (forgets the PIN and the list). 403 wrong, 429 while resting, both with `wait` |
| `GET /api/kids`, `POST /api/kids/pin\|start\|leave` | the Kids profile: state `{on, apps, hasPin, wait}`, set the PIN `{pin}`, start `{apps}`, leave `{pin}` (403 wrong, 429 while resting, both with `wait` in seconds) |
| `/api/fs/*`, `/api/books`, `/api/books/others`, `/api/books/folders`, `/api/net/fetch` | files and network. `/api/books` holds only the books KindleOS reads (with their author, series and folder); `/api/books/others` is `{count, paths}` of the ones it leaves out; `/api/books/folders` is `{folders: [{path, books, on, why}]}`, where the Library looks. `/api/fs/read?path=&limit=N` gives the first N bytes (never half a letter) and the file’s whole size in `X-Whole-Size`: a text of 500 MB opens with its beginning. `POST /api/fs/delete {path}` moves to `.trash/<time>/`; `GET /api/fs/trash` counts what is there (`{files, bytes}`); `POST /api/fs/erase {path}` deletes for good, and only `.trash` or something in it, however the path is written (refused in the Kids profile) |
| `GET /api/book/page?path=&n=&k=&x=&y=&w=&h=[&dark=1][&turn=1][&tone=1…5]` | a piece of a PDF's or a comic's page, drawn when the page is `k` dots wide; `tone` is the contrast's step (2, as drawn, when it is left out) |
| `GET /api/book/search?path=&q=[&from=part]` | words in a book: `{hits: [{part, at, len, before, hit, after}], next}`; `next` is the part to ask from again, -1 at the end (400: under two letters; 404: no such part) |
| `GET /api/book?path=`, `/api/book/part?path=&n=`, `/api/book/image?path=&f=` | the book reader: `{title, author, lang, parts: [bytes], toc: [{title, level, part, id}]}`; one part `{n, html}`; a picture in the book |
| `GET /api/news[?feed=]`, `GET /api/news/article?id=`, `POST /api/news/add\|feed\|remove\|refresh` | News: `{feeds, items, updated, busy}` (the newest 200, or one feed's); an article `{title, by, at, html, links, pics, words, short, why}`; follow `{url, name}`, change `{id, name, whole}`, stop following `{id}`, ask now |
| `GET /api/koreader`, `POST /api/koreader/open` | KOReader: `{there, open, title}`; open `{path, title}` (400 not there, 409 already open); event `koreader` |
| `GET /api/stock`, `POST /api/stock` | Free memory: what is free and what each of Amazon's programs holds; `{on}` |
| `GET /api/update`, `POST /api/update/look\|start\|go\|stop\|back\|seen` | KindleOS's own update: `{version, build, can, look, looked, found, state, done, total, error, last, prev}`; start `{version}`; `go` comes from the shell once nothing is half written; event `update` |
| `GET /api/boot`, `POST /api/boot` | Start with the Kindle: `{on, held}` (`held`: why it wouldn't start); `{on}` |
| `GET /api/manual[?page=]` | the manual's pages; one page's text |
| `POST /api/selftest/start\|stop`, `GET /api/selftest/coverage`, `GET\|POST /api/selftest/kernel[/<id>]`, `GET\|POST /api/selftest/device[/<id>]` | the Self-test: sandbox, route counts, kernel checks against the sandbox, device checks on this Kindle (see *Self-test*); refused in the Kids profile |

## KindleOS updates itself

`kernel/update.go` (what and when), `kernel/swap.go` (the exchange of the files),
`kernel/osup/` (the signed list), `kernel/cmd/release` (makes a release),
`ui/js/update.js` (the page).

**What a release is.** `KindleOS-<v>.zip`, `update.json` and `update.json.sig`, beside the
kosbridge programs. `update.json` names the version, its date, what's new, the package's
size and SHA-256 and those of every file in it. The signature (Ed25519, base64) is over that
file's bytes. kosd carries the public key (`kernel/update.pub`, embedded); the private one is
`keys/release-key`, which git ignores (the tool makes no key where git would take it along). kosd runs as root: a hash that lies beside a file
proves nothing, a signature does. A build without a key (made by hand) says so on the page
and never asks.

**The steps.** `releases/latest/download/update.json`, once a day (three hours after a
failure) while the Wi-Fi is on → signature, format, newer than this one, `after` →
notification. After *Update now*: the list again, room and battery, the package to
`cache/`, its hash, only the files that differ into `cache/swap/stage/`, each by its hash →
`ready`: the shell says `go` once no page is half written (30 minutes at most) → a backup of
kind "update" (the last two are kept) → the script. Nothing outside `kindleos/ui`, `bin`,
`store`, `README.txt`, `extensions/kindleos/` and `documents/KindleOS.sh` can be in a list
(`osup.PathOK`), and `ui/token.js` never.

**The exchange** (`swapScript`, run as `cache/swap/run.sh` in a session of its own). `state`
says how far it is: *copying* (the old files to `prev/`), *moving* (each new one beside its
place, then renamed), *trying* (new kosd, then its pages: `/api/ping` must name the new
`build`, and `shell` must be true), and at the end *ok* or *back WHY*. If the new build
doesn't answer within its time, or its pages don't come up, the old files come back. After a
power cut `bin/start.sh` finds the state and lets the script go on (`--resume`) before it
starts kosd: what starts is always one build or the other. `prev/` stays for *Go back*, which
is the same exchange the other way; when the older version keeps its data differently
(`dataFormat`), the backup from before the update is put back with it.

**A release** (from `kernel/`): `go run ./cmd/release key` once; the points in
`CHANGELOG.md`; `go run ./cmd/release make 0.2.0` stamps the version (ui/VERSION,
ui/js/kos.js, kosd, kosbridge), refuses files git doesn't know, builds, packs, signs, looks at
the result as a Kindle would and prints the `gh` command that publishes it;
`go run ./cmd/release next 0.3.0` afterwards. Builds from the tree are `-dev`, which counts as
older than the release of the same number.

**Tests.** `kernel/osup` (with a fuzzer), `update_test.go` (a stand-in releases server: 16
ways to fail, stop, waiting, going back), `swap_test.go` (the real script under `sh` with
stand-ins, cut off at every step and started again), `TestStartGoesOnWithAnUpdate`,
`cmd/release` and the Self-test suite "Update". For a trial with another key and another
place: `-ldflags "-X main.updateKey=… -X main.updateFrom=http://…"`.

## Your computer, one part for all

Whatever needs kosbridge (Claude, Local AI, Translate, Ask, the pet's voice, the morning
brief in sentences, a highlight sent, the Markdown folder, Live reload, Remote testing, a
drawn background) gets it through one part, so that it is connected once and in one way.

- **The shell** (`ui/js/pc.js`, `KOS.computer`): `need(o, then)` asks the kernel how the
  computer is. It answers: `then(state)` at once. None is connected, or it forgot this
  Kindle: the hidden app `connect` opens over the page with the reason in a line, the
  computers found and the code, goes away when it is connected, and `then` runs: the
  question is sent, the switch turned on. It sleeps: a dialog says so and when it last
  answered; "Try again" also looks for it at another address. `o.asleep`: for a setting, one
  that sleeps will do. `o.no()` puts a switch back while it isn't there. Nothing opens over
  a page opened meanwhile (`KOS.shell.top()`). Claude and Local AI, whose whole page needs
  it, show the same lines in place of theirs (`page`, `form`). Its home is Settings › Your
  computer (`about`); nothing connects or disconnects in another place.
- **The kernel** (`kernel/computer.go`): `state` is `""` (not asked), `here`, `away`,
  `forgot` (401) or `strange` (something else answers there). `?ask=1` asks it, 3 s at most
  and one question at a time, unless it answered within the last 20 s; `check` always asks, and looks for
  another address when nothing answers. Whatever else reaches that address or doesn't
  says so here (`bridgeOK`, `bridgeFailed`); but whether it was kosbridge that answered, only
  its answer tells: a hotel's sign-in page and a printer answer too, and the last time it was
  seen moves on only when something of what was asked for came back (`pcHeard`). Whoever is told
  that it doesn't know this Kindle any more says that here too (`pcRefused`), or one page would
  ask for a new code while another still shows "Connected". What it last said and when it last answered lie
  in the key-value store (`ai`, `pc`), "last seen" written every ten minutes at most.
  An answer to an earlier pairing counts for nothing (`gen`).
- **kosbridge** says who it is at `GET /about` (with the token): `{host, version, claude:
  {on, there}, folder}`, of the Markdown folder only its name. An older one has none: then
  its `/state?peek=1` gives the name alone.
- The old names stay (`claude.bridge`, the secret `claudeBridge`, `/api/claude/…`): a Kindle
  that was connected stays connected.
- **Tests**: `63-yourpc.js` (each of them with no computer, a wrong code, the right one, one
  that sleeps, one that forgot; the self-test's stand-in does all of these: tool
  `computers`, `{n, asleep, forgot, old}`), `computer_test.go`, `about_test.go`, and
  `tools/scenes/connect.js` for the pictures; `tools/scenes/connect-memory.js` weighs the
  pages after 60, 120 and 180 openings, and one open page whose list is drawn anew.

## Bluetooth, through Amazon's own service

Headphones and speakers: `kernel/bluetooth.go` (its head holds the rules), `ui/js/bluetooth.js`
(`KOS.bluetooth`: the tile right of Wi-Fi, Settings › Bluetooth), `kernel/bell.go` (the bell, made
by sums and written once to `cache/bell.wav`).

- **The door** (`btDoor`) has two sides: `btLipc`, Amazon's `com.lab126.btfd` over lipc, and
  `btPretend` (`kernel/btpretend.go`), the simulator's stand-in with a few made-up things near it.
  The Self-test's kernel is a simulator too, also on a real Kindle: its tests never reach the
  Kindle's Bluetooth.
- **Step by step:** the setting `bluetooth.step` says how far it may go on a Kindle: 1 nothing, 2 on
  and off (as it comes since 0.5.0, marked "Experimental" on its page and by its tile), 3 what is near, 4 pair, 5 use. Below 2 the service isn't even asked, the tile
  and the page are not shown (`KOS.bluetooth.can()`), and Night light keeps its tile. In the
  simulator it is 5.
- **Never:** a system file, a driver, Amazon's programs stopped (`stockKeep` in `stock.go` has them), and
  never `startVoiceView`. While `/var/local/IN_ASR_MODE` or `/var/local/ASR_ON` is there, Bluetooth is the
  screen reader's: `Shut()` says so and nothing is asked.
- **One thing at a time:** `POST /api/bluetooth` with one of `{on}`, `{look}`, `{pair|connect|disconnect|forget|test: address}`
  answers at once with the state and `busy`; every change comes as the event `bluetooth` with the whole
  state, `at` telling the later of two. What went wrong is a sentence in `wrong`, for a minute.
- **The page offers what its step allows** and no more (`known().step`), and shows what was asked for at once,
  before the kernel has answered; refused, it goes back.
- **After a sleep** Amazon's service has it off and tells nobody. The kernel asks when the Kindle is unlocked, and
  waits until the service answers (`Woke`), not at each wake-up of the locked Kindle.
- **"on:mode"** is what `BTenable` takes; mode 1 is the screen reader's (see the note at `Switch`).
- **Kept** are the owner's things (kv `bluetooth/things`: address, name, kind, when last), never what was near.
- **Off by itself** after `bluetooth.idleMinutes` (10) with nothing connected.
- **The bell** (`Ring`): a timer that has ended (`notify.go`, once), an alarm while it rings (`alarm.go`), Focus
  (`{bell: true}` from its page). With nothing connected it does nothing.
- **Tests:** `bluetooth_test.go` (with the pretend service, and with the stand-in Kindle, where each order is
  the one word meant for it), `55-bluetooth.js`; `/api/sim/bluetooth` makes the service refuse, be silent, stand
  still, lose what was connected. What the real service answers is learnt step by step: `docs/DEVICE-REPORT.md`.

## Claude bridge

```
 Kindle                          your computer
 Claude app ──► kosd /api/claude/b/* ──HTTP (LAN/Tailscale)──► kosbridge :8018
                                                                 │  claude -p … (chat, tasks)
                                                                 ▲  Claude Code HTTP hooks
                                                  your Claude Code sessions
```

- **Pairing.** kosbridge's window (or `kosbridge install`, `kosbridge pair`) shows a
  6-digit code: 10 minutes, once, five wrong tries. The Kindle sends it to `POST /pair`
  and gets a token, which kosd keeps in `secrets.json`. The shell only ever calls kosd,
  and kosd adds `X-Bridge-Token`.
- **Finding the computer** (`kernel/bridgelook.go`): `POST /api/claude/find` asks
  `GET /` on port 8018 of every address of the Kindle's own /24 (64 at once, 2.5 s each,
  the last address first), and each answer is told at once by the event `bridges`:
  `{looking, found: [{address, host, open, version}]}`. A bridge tells its computer's
  name and `open` only while a code waits, so that nobody on the network learns names
  otherwise. Connect picks the one that shows a code until the user picks.
- **The window** (`bridge/window.go`, page in `bridge/window/`): `kosbridge` without a
  command serves one page to 127.0.0.1 alone, on a random port, with a key made for that
  one time (`?k=`, then the header `X-Window-Key`; another Host or a foreign page is
  refused), and opens it with `msedge --app=…` (Chrome, Brave and Chromium too, with a
  profile of their own that is deleted afterwards) or in the default browser. The page
  long-polls `GET /api/state?v=&wait=`; every button is one `POST /api/…`. The process
  ends when the page is gone for 6 s; the bridge is another process and goes on. The
  switches talk to the running bridge (`/admin/claude`, `/admin/forget`), or change its
  file when it doesn't run. `kosbridge window --trial DIR` keeps everything in DIR
  (settings.json, shortcuts, program) and is what `tools/bridge-window.js` drives: a test
  of every button, with pictures. Run it after every change there, with `--dark` and
  `--wide=360` too, and with `--exe=` on the packed file before a release.
- **The downloads** (`bridge/cmd/pack`): one file for each system, all built on any
  computer. Windows: a program without a console (`-H windowsgui`), with icon, version and
  manifest from an object file that the packer writes itself; in a terminal it takes that
  one (`AttachConsole`). macOS: a universal program in `kosbridge.app`, neither signed nor
  notarized, **never tried on a Mac**. Linux: a tar.gz.
- **State.** `GET /state?since=v&wait=25` is a long poll that returns:
  - chat messages, plus the reply as it streams;
  - sessions;
  - pending approvals;
  - tasks;
  - projects;
  - seven days of tool-call counts.

  The bridge bumps the version at most every ~0.7 s, and the Claude app redraws the
  streaming reply at most every ~1.2 s.
- **Remote control.** The bridge installs Claude Code HTTP hooks (SessionStart,
  UserPromptSubmit, PreToolUse, Notification, Stop, SessionEnd, PermissionRequest).
  With *Away* on, a PermissionRequest is held until the Kindle answers
  `POST /approve` or the hold times out. With Away off, Claude Code asks on the
  computer as usual.
- **KindleOS tools.** The chat runs with `--mcp-config chat/kindleos-mcp.json`,
  which starts `kosbridge mcp` (an MCP server on stdio) and allows its nine tools.
  A tool call is relayed because the bridge can't reach the Kindle:
  `kosbridge mcp` → `POST /kos/call` (loopback, hook secret) → listed in `/state`
  as `calls` → the Claude app (`claudetools.js`) answers a read, or shows a
  confirm dialog for a change → `POST /kos/answer` → back to Claude. Every call
  re-reads its store from the kernel first and again before writing, so the local
  cache can't be written back over newer data. The Kindle counts as present while
  a `/state` long poll is open or ended under 10 s ago; otherwise a call fails at
  once. Calls end on stop (cancelled), after 30 s (read) or 5 min (change), or
  when the app closes. The changes made show on the reply as `tools`.
- **Design credit.** This follows the bridge in philffm/kindle-palmos. The protocol
  is our own JSON protocol, and the bridge is a single Go binary for Windows, macOS
  and Linux.

## Gemini's two kinds of models

`kernel/ai.go` (`runGemini`) asks a model that writes: one POST, the answer as a stream of
events into a `Job`, which the page polls. `kernel/gemini.go` knows which models chat, what
is free (Google's price page, with the day it was read) and a key's limits (what a refusal
named).

`kernel/geminilive.go` (`runLive`) asks a **live** model, one made for talking
(`geminiLive(id)`, `bidiGenerateContent` in Google's list). It speaks its answer over a line
that stays open, and beside the sound it sends the words (`outputAudioTranscription`). A
line for each question: setup, the question as `realtimeInput.text`, then what comes, until
the turn is complete; the sound is dropped as it is read (`wsLine` keeps one buffer) and only
counted (`Job.Came`). What was said before goes along in the instructions, since one of
these models takes no earlier turns. Not all of them say the end in the same way, so three
signs count (`liveTurn`): the status IDLE, the turn's end, or "all is said" and then 2.5 s
of nothing. Why a line was closed (a wrong key, a limit, two minutes without a word from
here) comes in the closing frame, which is why `kernel/wsline.go` is a small WebSocket client
of KindleOS's own. The key goes in the request's head, never in the address. Everything but
the chat (Ask, Translate, summaries, drawings) asks `geminiWriter()`: the chosen model, or
the default where that one speaks. The stand-in: `kernel/selftest_live.go`.

## The computer's own AI (item 76)

```
 Kindle                                          your computer
 any feature ─► kosd POST /api/ai/ask ─► bridgeCall ──HTTP, pairing token──► kosbridge :8018 /ai/ask
   (chat, Translate and Ask,      (the one door,                               │ one question at a time
    the morning line, Settings)    kernel/aidoor.go)                           ▼
                                                                   llama-server on 127.0.0.1:<free port>
                                                                   (started when asked, stopped when idle)
```

A model that runs on the computer's processor alone: no account, no key, no server. The
Kindle never talks to the model: it asks kosd, kosd asks kosbridge with the pairing token,
and kosbridge asks a program that listens on 127.0.0.1 only.

**On the computer** (`bridge/ai.go`, `ai_fetch.go`, `ai_host_*.go`):

- **What it runs.** A pinned list (`aiBuiltin`): one build of llama.cpp's `llama-server`
  for this kind of computer and three models, each with name, source, size and SHA-256. A
  file is fetched only after a click in the window, with progress, Stop and Go on (HTTP
  ranges), and is used only when its checksum is right. Everything lies in one folder
  (`aiDir()`: next to kosbridge's settings; `--trial DIR` and the tests use their own).
  An Ollama or LM Studio that already runs there is found (`aiProbes`) and can be chosen
  instead; nothing of theirs is changed.
- **The program.** Started for the first question (`aiEngine.ensure`): `--host 127.0.0.1`,
  a free port, `--parallel 1`, `--offline --no-webui`, half the processor's threads; its
  environment has no proxy, token or `HF_*` name of the owner's, and every proxy variable
  points at a port where nobody listens (`aiChildEnv`). The idler stops it after 5 minutes
  without a question (the window sets how many), so its memory is the computer's again. A
  program left over from a kosbridge that died is ended by its pid file.
- **Nothing goes out.** kosbridge's own client to the model dials 127.0.0.1 only
  (`aiDial` refuses and counts anything else). `TestAINothingGoesOut` runs a whole
  question with every proxy variable pointing at a listener that counts who comes: the
  count is none. With `KOS_AI_REAL=<folder>` the same test runs the real program and model.
- **For the Kindle** (token): `GET /ai` → `{ready, chosen, why, model, by, state: asleep |
  starting | ready, waiting, speed}`; `POST /ai/ask {system, messages, text, max,
  temperature, schema}` → 202 `{id}` (409 with words when it isn't set up or is switched
  off, 429 when six wait already); `GET /ai/ask?id=&from=` → `{text, length, done, error,
  state: waiting | loading | answering | done, ahead}`; `POST /ai/ask/stop {id}`. One
  question at a time, in the order they came; a model's thinking (`<think>…</think>`) is
  cut out of what is passed on. `chosen` says that a model was picked there even while it
  is switched off or its file is missing: the Kindle then says so instead of taking the
  words elsewhere.
- **For the window**: `/admin/ai` (what is there, what can be fetched, fetch, stop, go on,
  use, switch off, remove, a test question with its figures).

**On the Kindle** (`kernel/aidoor.go`, `aidoor_tools.go`, `aibrief.go`, `ailater.go`):

- **One door.** `POST /api/ai/ask {kind, for, brain, system, text, messages: [{role,
  text}], shape, max, wait, cloud, tools, tool}` → `{id, brain, name, model}`; the answer
  is read at `/api/ai/jobs/<id>?from=&wait=part&stage=` as every job is (a long poll that
  returns when there is a sentence more, or when its stage or its place in the queue
  changes). Kinds: `chat` (with today's date, and the Kindle's tools when allowed),
  `text` (the asker's own instructions alone: Translate, Ask, the morning line),
  `sentence`, `yesno` (→ `yes` / `no`), `json` (checked against `shape`, asked again once
  with what was wrong, then an error), `summary` (a long text in parts, then a summary of
  the summaries; the stage says `part 2 of 5`, then `putting it together` until the first words).
- **Whole sentences.** The answer is passed to the page a sentence at a time
  (`sentences`): a partial refresh for each, not for each word.
- **Who answers** (`choose`): the brain that was asked for; without one, the computer
  when one is connected, and Gemini **only** when none is and the asker said `cloud: true`
  (the person agreed to it there). Nothing falls back to a cloud by itself: a computer
  that is off, asleep or without its model gives its reason, not somebody else's answer.
  With Settings › AI assistants › Only my computer (`ai.only`) a cloud is refused
  everywhere, by the door and by `/api/ai/chat` and `/api/ask` alike. In the Kids profile
  the door is shut.
- **What the computer says** (`computer(ctx, fresh)`): `GET /ai` through `bridgeCall`,
  kept for a few seconds; two who ask at once share one look (the second waits for the
  first's answer, 27 Dec 2026: a page was told "not set up" while another look was on its
  way). `stale()` asks again next time and keeps the last state; `forget()` (pairing
  changed) drops it. `GET /api/ai[?fresh=1]` → `{computer: {paired, ready, chosen, why,
  model, by, state, speed, away, old}, gemini, claude, only, week: {week, asked: {brain:
  [questions, words]}}, waiting}`.
- **Tools** (`aidoor_tools.go`): the nine tools Claude has. The page (`KOS.claudeTools`)
  runs a read at once and shows the same confirm dialog for a change, then asks again with
  what the tool gave. What it says about the owner's things carries where it was found (`from`).
  **Which tool, and with what, is decided in `route()`, by the Kindle first**: the kernel's
  own understanding of a request (`kernel/tiny`: `tinyUnderstand`, the intent and the day)
  says whether it is an event, a task, a note, a look into the calendar or the list, and
  `tiny.ParseWhen` gives the date and the time, in code. The computer's model is then asked
  only for the words (`words()`: an event's title, a task's text, a note's title and text;
  one small JSON shape with three or four examples). Asked to choose among all nine tools at
  once, a 2B model took the one that needs least: for "Create an event for tomorrow at 10:
  dentist" it chose `list_events`, found none, and said the event would have to exist
  already (the owner, 28 Dec 2026). So the model chooses (`chosen()`, the `anyOf` shape) only
  where the Kindle is not sure, and where it then takes a tool that reads for a request that
  makes something new, it is asked once more with the tools that add. An event's end, its
  place and a name that the message gives are read in code too (`aidoor_span.go`: `toolSpan`,
  `toolPlace`, `toolNamed`), and the model is never asked for them. Four sentences are the
  Kindle's own and never the model's (`toolNeedsDay`, `toolNeedsWhat`, `toolCannot`,
  `toolCan`: an event without a day or a name, a request to change or delete what no tool
  does, and "can you add events?"): the job
  ends with them and `brain: "kindle"`, and the page writes **This Kindle** under them. An
  answer to one of the two questions is read together with the request before it. A title is
  taken only if it names something (`toolNames`: "Event" and "10" do not). What the route
  decided is logged without a word of the message (`ai: tools: the Kindle reads "event"
  (0.99, decides: true), tool add_event`).
  **What became of a change the page says itself** (`said` in `claudetools.js`), without
  asking the model again: told that the event was added and asked to say so in one sentence,
  the 2B model said "I cannot add events to the calendar" (the owner, 28 Dec 2026). Only what
  a tool read goes back to the model (`note()`).
  **A correction** (`aidoor_fix.go`): the page keeps on its message which event it added
  (`added`), and sends that event as it stands now with each of the next six messages
  (`last`). `fix()` reads the message against it, with the same readers as a new event, and
  gives `change_event` with only what changes. That tool is the Kindle's own: neither the
  model nor Claude is offered it. With nothing named it asks what to change; the same said
  of another day is a new event like it; an event that is gone meanwhile is not sent, so its
  correction is plain talk.
- **The morning line** (`aibrief.go`): with `lockscreen.brief` and `lockscreen.briefAI`,
  the facts of the day (weather, first event, how many more, tasks due; nothing from a
  locked app) go to the computer the evening before, and one sentence comes back.
  `briefLineOK` takes it only when it is one line of 12 to 110 letters and every number in
  it is one of the facts' numbers; it is asked for twice at most. Kept in KV `ai/brief`
  with the facts' hash: shown only on its day, before the first timed event, while the
  facts are still the same; otherwise the plain line. `GET/POST /api/ai/brief`.
  `drawBriefSentence` (lockscreen_brief.go) draws it on one line, a smaller one, or two
  even ones around the plain line's middle.
- **Before the model** (`ainear.go`, `first` and `second`), the nearest first: what is said to
  the chat itself ("remember that…", "what do you know about me?"), a drawing (`drawAsked`:
  the page runs `draw_picture`, no model is asked), "search the web for…", then the tools
  above, then what lies on the Kindle (the forecast, a dictionary, a Wikipedia pack: it goes
  to the model as text), and the web last.
- **The web** (`aiweb.go`; `ai.web` = `never`, `ask`, `auto`; `ai.search` = the address of a
  SearXNG, else DuckDuckGo's page without scripts, and Wikipedia when that has nothing). The
  Kindle decides in code when to look (`webNew`, or a model's "I don't know"), makes the words
  (`webWords`: the model may only put them together from the talk, `webTrim` cuts them to 120
  letters), reads three pages at most, keeps the lines that touch the question, and gives the
  model those and nothing else, with no tools. Each sentence of the answer is then held
  against the pages (`webCheck.sentence`): a figure or a name that none has takes its sentence out,
  and `web.left` counts them. The number behind a sentence is the Kindle's, not the model's.
  With `ask`, the job carries an `offer {q, why, by}` instead of an answer; the page asks again
  with `web: "yes"` and the words. With `auto`, words that name something of the owner's
  (`webYours`) are offered too. No private address is opened (`netsafe.go`), one search runs
  at a time, and there is none of it in the Kids profile. `POST /api/ai/web` makes the words
  for "Look it up".
  What a page answers with as it stands (`webAsIs`: a recipe or the steps that it carries for
  machines, `bookread.PageFacts`; the first rows of a table) is shown so, and no model is asked:
  of a league table the 2B model named the second as its leader (30 Dec 2026).
- **Without the computer** (`aismall.go`; `brain: "kindle"` with `for: "chat"`, `ai.chat` =
  `kindle`, `computer` or nothing: the Kindle when no computer is paired and a model that writes
  is there; `KOS.localAI.here`). The page remembers who answers (`KOS.localAI.pc`) until the
  kernel's event `ai` (a computer connected or let go) or `tiny` says otherwise, and before the
  first answer its list says nothing of it. The same order as before the computer's model, and nothing of it
  asks the computer (`alone(ctx)`): tools through `route()`, what a tool read is shown to the
  person as it is (`told` in claudetools.js), then the Kindle's own sources, then the web's offer.
  The 135M model garbles what it reads (given the page that names Nintendo's president it named
  the one before him), so it never sees a page: `webPassages` picks at most two sentences, each of
  another page, by rare words, the page's title, a question that stands before them, and by what
  kind of thing was asked for (`webKinds`: a height, a price, an age, a date, a person, a
  meaning, the newest), and `webQuoted` puts them in quotation marks with their page. Sentences
  written for a program that reads (`webOrder`), scripts and adverts are passed over. Small talk has
  sentences of KindleOS's own (`smalltalk.go`: "I had a long day" got "I'm glad you're having a great
  day!" from the model, with each of five instructions). The model's own words come only for what is
  left, or without the web, and are marked as such. `Job.ours` is what the Kindle's code says: it takes
  the model's name off the job.
- **Before anything else, whoever answers:** `darkTalk` (`smalltalk.go`, called in `first`): somebody who
  speaks of ending their life gets the way to people, and no model's sentence.
- **What it knows about you** (`aiknows.go`, `told.go`; `GET/POST /api/ai/knows`): the owner's own
  sentences, 60 at most, in the KV store. `told.go` notices one in the chat, the page asks once,
  a no is kept as a mark (a hash). `along` hands on ten lines at most: how to answer, the name,
  and what touches the question. Never into a search, never to a cloud. The Companion's list
  (`petknows.go`) uses the same code and another key; neither reads the other.
- **What can wait** (`ailater.go`): `POST /api/ai/later {key, kind, system, text, shape,
  max, for}` keeps a question (24 at most, the computer only, never a cloud); `GET` reads
  its answer, `DELETE` drops it. `waitLoop` (one loop, started in `Kernel.Start`) asks
  them when the computer answers: every 2 minutes while something waits, every 10 after
  it was away, and at once when `bridgeCall` reaches it again. A computer that is off
  costs no try; a question the model can't answer gets three rounds and then an answer
  with its error. The loop does nothing while the Kindle is locked, unpaired, or in the
  Kids profile; it also writes the morning line (a try every 30 minutes at most, while
  the kept one isn't the day's or its facts have changed).
- **The shell**: `KOS.ask.door(q, part, done, stage)` (ui/js/ask.js) asks the door and
  reads the job; the app "Local AI" (id `computer`; named "Your computer" until 28 Dec 2026) is `KOS.aiChat` with `provider: 'computer'`.
- **The stand-in** (`kernel/selftest_ai.go`): the self-test's kernel is paired with a
  made-up kosbridge whose local AI can be `none`, `on`, `off`, `old`, `away`, `full`,
  `queue`, `slow`, `gone`, `silent`, `nonsense` or `big` (tool `pc-ai`); `ai-later` runs
  one round of what waits, since the sandbox runs no loops. `pc-ai {fresh: true}` also ends
  what the stand-in still answers: a test's start says it, so a question that an earlier
  test left there (a "slow" one never ends by itself) is not before this test's own.

## The Kindle's own AI (item 77)

```
 Find, Settings, a page that names it
      │
      ▼
 kosd ── understanding: two small models inside kosd itself (kernel/tiny/understand.go)
      │
      └─ tinyAI (kernel/tinyai.go) ──stdin/stdout, one line each──► kosd -ai   (the helper:
           started when asked, gone a minute                          kernel/tiny/serve.go)
           after its last answer                                        │ maps the model's file
                                                                        ▼
                                                     kindleos/packs/ai/*.kte (meanings)
                                                                       *.ktm (speaking)
```

Three things, each smaller than the one after it, all on the Kindle's own two processors,
with the computer and Wi-Fi off. All of it is pure Go in `kernel/tiny` (no C, no library).

- **Understanding a request** (`understand.go`, `args.go`, `when.go`; trained by
  `cmd/tinytrain` from made-up sentences in `tiny/gen`). Two hashed linear models that
  live in kosd: one says which of 22 kinds of request a sentence is, the other marks its
  parts (what, when, how long, where, which language, which list). Below 0.6 it says "not
  sure" and Find searches as always. `POST /api/tiny/understand`; in the shell
  `ui/js/understand.js` turns an answer into the same commands Find already had
  (`ui/js/commands.js`), so a sentence can do nothing a command can't. Nothing is done
  until the row is tapped.
- **Finding by meaning** (`embed.go`, `kernel/tinyfind.go`). A static embedding (a table of
  word rows, `.kte`): a text's meaning is the mean of its words' rows. Notes, tasks and
  events are indexed once (`cache/tiny/meanings.json`, redone when they change) and a
  search compares against them; `tinyNearEnough` is the least likeness shown. `POST
  /api/tiny/find`. Needs a model in `packs/ai`; without one the group is not there.
- **Speaking** (`llm.go`, `bpe.go`, `team.go`, `dot_arm.s`). A Llama-style decoder
  (SmolLM2's shape: RMSNorm, rotary positions, SwiGLU, grouped keys) with weights of 8 bits
  and a scale for each row (`.ktm`, made by `cmd/tinypack` from the makers'
  `model.safetensors` and `tokenizer.json`). The file is mapped, never read into the
  program's own memory; what was said is kept (`KV`), and a beginning that is always the
  same (who it is) is kept on disk (`cache/tiny/begin-*.kts`). The sums are hand-written
  NEON (`dot_arm.s`, tried in a program of its own first: `kosd -ai dot`), and both
  processors work on every table (`team.go`: helpers that stay awake between pieces;
  nobody waits for one that hasn't begun, whoever is done takes its part).
  Asked only by name: the door's brain `"kindle"` (kinds chat, sentence, text).

**The helper** is kosd itself, started as `kosd -ai CACHE` at a low priority, asked one
JSON line at a time (`embed`, `say`, `stop`, `bench`, `mem`, `close`). Killed mid-way, kosd
and the page go on, and the answer is a sentence that says so.

**Memory, and what the Kindle taught (26 Dec 2026).**

- `/mnt/us` is a file system in a program of Amazon's (`fsp`, FUSE) laid over
  `/mnt/base-us`. A file read through `/mnt/us` is kept in memory twice. A model is
  therefore opened from below (`under()` in `map_unix.go`; only read there), and gone
  through once in order through its mapping (`warmMap`). With that the real model of 130 MB
  opens in 7.5 s the first time and 0.2 s after, and the page stays quick meanwhile (its
  slowest timer 7 ms late; read through `/mnt/us` it was 1.5 s late).
- A speaking model is started only when its own size and `tinyTalkSpare` (60 MB) are free
  (`tinyAI.talkRoom`); less, and the answer says so. Measured with memory held by another
  program (`lab ai hog=`): 223 MB free, as always; 212, the first answer at a quarter of the
  speed and one timer of the page 2 s late, then as always; 193 with the model in memory
  already, as always. Read through `/mnt/us`, 190 MB were not enough for a model of 136:
  the Kindle stood still for ten minutes.
- Against that for good: the helper tells every two seconds that it is at it and ends
  itself when it gets fewer than 8 steps done in 20 s (`tiny.StallAfter`, `StallLeast`;
  130 when all is well); kosd ends a helper that says nothing for 45 s (`tinyStall`).
  Either way the page gets `errTinySlow`. The helper also tells the system to end it
  first, should memory run out (`oom_score_adj`).

**Models come as packs** (`kernel/tinystore.go`): a list (`ai.catalog`, by default a file in
the repo's branch `models`) with name, kind, size, SHA-256, source, licence and where to
download; `GET /api/tiny/offers`, `GET|POST /api/tiny/get` (one at a time, into
`.<file>.coming`, checked, then renamed), `POST /api/tiny/remove`. Settings › AI assistants ›
This Kindle shows them. The Kids profile can use none of the changing ones (`kids.go`).
GitHub takes no file over 100 MB in a branch, and a speaking model is larger: instead of
`download` its entry has `parts` (`[{size, download}]`, in their order, up to 64, together the
whole size). Each is fetched to its place in the one file (`packFetch.at`): a line that drops
goes on in that part, a part of the wrong length ends it at once, and the SHA-256 is that of
the whole. The branch holds SmolLM2-135M-Instruct in three parts of 45 MB, with its licence.

**Measuring** (`lab ai …`, `tinyMeasure`): `shape=` a model of chance in a known shape
(`tiny.Shapes`), or `model=` a file in `packs/ai`; `pieces=`, `rounds=` (so many answers
more, for the battery), `hog=MB` (memory held meanwhile by a program of its own, which the
system would end first), `where=1` (how the storage is laid out). `lab pack FILE` carries a
model into `kindleos/packs/ai` and nowhere else; `lab packs [rm=]` lists and removes.

## Receive (Send to Kindle, locally)

`kernel/drop.go` runs a second, tiny HTTP server while the Receive screen is open:
on the Kindle's Wi‑Fi address (wlan0 first) at port 8017, in the simulator on
127.0.0.1:8019 (8018 is kosbridge's). It serves only `/drop` (the phone page, `kernel/drop.html`,
embedded) and six POSTs (`/drop/recipe` takes a recipe beamed from another KindleOS, `/drop/share` a To-Do list it shares); none of `/api` is reachable from the network.

- **Starting and stopping**: `POST /api/drop/start` opens it (or returns the running
  one) with a new 6‑digit PIN from crypto/rand; `offline: true` when there's no
  Wi‑Fi. The shell's Receive app stops it in `onClose` (Back, Home, another app).
  It also stops itself after 15 minutes without use and after 5 wrong PINs, with
  the reason in `reason`. Every change is published as a `drop` event, which the
  screen redraws from.
- **Who can send**: the QR code is `http://<ip>:8017/drop#pin=<PIN>`. The PIN after
  `#` never reaches a server, and the page clears it from the address bar. A right
  PIN sets a random `kos_drop` session cookie (HttpOnly, SameSite=Strict, Path=/drop).
  A wrong one waits a second. Actions need that cookie and an `X-Drop: 1` header
  (a cross-site form can't send one). The `Host` header must be the Kindle's own
  address (DNS rebinding), and every response carries a strict CSP, no-store,
  nosniff and DENY framing.
- **Files** (`/drop/file`, multipart): the book extensions the Library knows, at most
  200 MB each. Names are cleaned for FAT (no folders, `<>:"/\|?*`, leading dots,
  ≤120 bytes) and never overwrite: `Name (2).epub`. They're written to a hidden
  `.part` file first and renamed when complete, and refused when under 50 MB is free.
- **Notes** (`/drop/note`): prepended to kv `notes/items` with the tag "from phone";
  other notes are kept byte for byte.
- **Links** (`/drop/link`): fetched with `safeTransport` (`kernel/netsafe.go`),
  which checks the address at dial time, after DNS, and refuses loopback,
  link‑local (cloud metadata), multicast and unspecified addresses, so a link can't
  reach the Kindle itself. `/api/net/fetch` uses it too. PDF, EPUB and MOBI (by
  type or extension) are saved as books; text/plain as a .txt; HTML goes through
  `ExtractArticle` (`kernel/bookread/article.go`) and is saved as
  `kindleos/user/Articles/<Title>.txt`.
- **Article extraction**: the page is decoded from its declared charset (x/net/html
  and charset) and pruned of furniture by tag (nav, header, footer, aside, forms,
  figures, scripts…), role, hidden state and class/id words (comments, share,
  related, promo, cookie, hatnote, infobox, references…). The article is the first
  `<article>` with 500+ characters, or else the parent that scores best on its
  paragraphs (length and commas, half to the grandparent). From there it climbs to
  ancestors holding 1.25× the paragraph text while still at least 40% paragraphs,
  so a wiki split into `<section>`s is taken whole. Blocks are paragraphs, headings,
  list items (•), quotes, `<pre>` and text-only divs. Old pages that separate
  paragraphs with `<br><br>` are split at the double breaks. Link‑only blocks
  (story cards) and `[12]` citations are dropped. The text ends at a trailing *See
  also*, *References*, *External links* and the like. The title is og:title or
  `<title>`, without a " | Site" tail; when the page names no site, the tail is
  taken as the site if the host contains it ("Wikipedia" on en.wikipedia.org), or if
  the page's own `<h1>` is the part before it. The file is: title, blank line,
  "Site · Byline", URL, blank line, paragraphs. The Library's text reader
  recognises that header and shows a title, a source line and bold section
  headings. These rules were checked against real pages (Wikipedia, BBC News, the
  Go blog, Paul Graham's essays); `TestExtractArticleRealShapes` keeps their shapes,
  in miniature, as regression tests.

## Calendar subscriptions

`kernel/ics.go` reads iCalendar (RFC 5545) and `kernel/calfeeds.go` keeps the
subscriptions.

- **Reading**: folded lines, a BOM, quoted parameters and Apple's `item1.`
  groups; text unescaping; descriptions with HTML (Google) become plain text.
  Times may be dates (all-day), UTC, `TZID=` (IANA names, Windows names from
  Outlook and Mozilla-prefixed ids) or floating (the Kindle's zone). The end is
  DTEND, DURATION, or the default (a day for dates, none for times).
- **Repeats**: RRULE with FREQ daily/weekly/monthly/yearly, INTERVAL, COUNT,
  UNTIL, BYDAY (with ordinals like `-1SU`), BYMONTHDAY (negative too), BYMONTH,
  BYSETPOS and WKST, kept on the wall clock of the event's zone across DST;
  EXDATE, RDATE, RECURRENCE-ID overrides and CANCELLED. Rules with BYWEEKNO,
  BYYEARDAY or BYHOUR keep only their first date rather than guess.
- **Storage**: the address is the secret `calendar-feed-<id>` (never in kv,
  logs or backups); kv `calendar/feeds` has `{id, name, on, host, count,
  updated, error, added}`; the last good copy is `cache/calendar/<id>.ics`.
  The kernel expands every feed that is on into kv `calendar/feedEvents`, one
  entry per day from 60 days back to a year ahead, in the Calendar's event
  format plus `{feed, readOnly: true}`. Backups skip `feedEvents` and the
  kernel rebuilds it after a restore or a time zone change.
- **Refreshing**: every `calendar.feedHours` (3) hours while online, on demand
  from the app, and when the day changes. A failed fetch keeps the last copy
  and stores a plain-words error (secret address, 404, not a calendar). Fetches
  use the same safe transport as Receive (no local addresses on the device),
  follow `webcal://` as https, and stop at 16 MB.
- **Kernel writes and the shell**: kernel-side kv writes publish
  `kv {app, key, by: "kernel"}`; `kos.js` refetches that key into the local cache
  and emits `kvChanged`, which the Calendar, its Subscriptions page and Home use
  to redraw.
- **Merging**: `KOS.calendarUtil.all()` (and the kernel's `calendarEvents()` for
  the lockscreen) shows own events plus subscribed ones, hiding a subscribed
  event when an own event has the same title, day and time (a copy).
- **Receive**: a link that is `webcal://`, ends in `.ics` or answers
  `text/calendar` subscribes instead of saving a file.

## Notifications

`notify.go` works the list out from the data the apps already keep, so no app
has to "send" anything:

| kind | from | id (a new id = a new notification) | alert |
|---|---|---|---|
| task | `todo/items`, not done, due today or before | `task:<id>:<due>` | no |
| event | `calendar/events` (and subscriptions), timed, yesterday to tomorrow, within max(60 min, the lead) | `event:<title>:<day>:<time>` | from start − lead (`notify.lead`, 15 min) to start + 5 min |
| timer | `clock/timer` still `run` with its end passed (nobody saw it ring) | `timer:<end>` | 30 min |
| backup | the push status: an error newer than the last copy | `backup:<lastTry>` | no |
| claude | kv `notify/log`, written by the kernel's Claude watch | the log id | no |

- Each source has a switch (`notify.tasks|events|timers|backups|claude`). In
  the Kids profile only tasks, events and the timer show, and only for allowed
  apps.
- `notify/read` and `notify/dismissed` (kv) hold `id → time`; marks older than
  30 days that match nothing are pruned. Dismissing keeps a thing away until its
  id changes (a task's new due date, the next timer).
- The kernel re-checks at least once a minute and at once when the kv of a
  source app, the settings or the backup status changes (`Notify.Poke`), and
  publishes the `notify` event `{unread, count}` when the list changed. The
  shell fetches `/api/notify` then.
- **Claude watch.** The proxy (`/api/claude/b/*`) arms it when the Kindle starts
  a task (`/delegate`, `/chat`) or sees one running in `/state`. While armed,
  the kernel polls kosbridge `/state?peek=1` every 30 s (peek: it doesn't count
  as the Kindle being present) and logs each task that finished; it disarms
  after two quiet polls or 6 hours.
- **Lock screen.** With `notify.lock`, the alert (an event first, the soonest;
  else a finished timer) takes the bottom card's place in every style, as a
  filled card: "**Dentist**  ·  in 12 min". The QR card and the highlight give
  way. `wakeSeconds` sets the RTC for the next alert boundary even with the live
  clock off (`notify.wake`), at least 20 s and at most 24 h away; a task alone
  never wakes the Kindle.
- **Quiet hours.** With `notify.quiet`, from `notify.quietFrom` to
  `notify.quietTo` (22:00–07:00 unless set; the same time twice is off, a span
  may cross midnight, `hmMinutes`/`inSpan` as for the night light): events are
  listed (and counted for the dot) but have no `alert`. The wake points are
  where an event's alert actually appears or goes: its start and end outside
  quiet hours, and quiet hours' start and end while it runs, so an alert cut by
  22:00 is cleared then and one running at 07:00 shows then. A finished timer
  still alerts (the owner set it, like an alarm). `/api/notify` adds
  `quiet: "07:00"` (until when) or `""`, and the list's signature includes it,
  so a `notify` event goes out when quiet hours start or end.

## Battery saver

`battery.go` runs a once-a-minute tick:

- Every 10 minutes it appends `{t, pct, chg}` to `cache/battery.json` and keeps
  48 hours. `cache/` is never packaged or backed up.
- With `batterySaver.enabled`, it turns Wi-Fi off (`lipc` `wirelessEnable 0`)
  once nobody has used the Kindle for `batterySaver.idleMinutes`, unless it's
  charging. Use is reported by the shell (`click`/`keydown`, throttled to once a
  minute, plus every unlock).
- With `batterySaver.restoreWifi`, the next use turns Wi-Fi back on, but only when
  the saver turned it off. Switching Wi-Fi by hand clears that, so the saver never
  undoes the user's choice.
- The simulator fakes a day of history on first start and drains 1% every 15
  minutes.

## Accessibility

Settings keys: `textScale` (0.8–1.4), `bigTargets` (bool), `oneHand`
(`off` | `left` | `right`).

- **Text size.** The root font is `min(width/28, height/38) × textScale`
  (`sizeRoot` in shell.js) and everything is in rem, so one number scales the
  whole OS. Store apps get `textScale` in `kos-init` and as `kos-settings` when it
  changes; the SDK's `KOS.textScale()` returns it, and a change is delivered as a
  window `resize` event. The Store apps that hold text use it; the board games keep
  their size (bigger text would only shrink the board).
- **Larger tap targets** is the `a-big` body class: a block of rules at the end of
  os.css that make bars, rows, buttons, switches, checks, steppers and the pager
  taller. Nothing else changes, so every screen keeps its layout.
- **One-hand mode** is the `one-hand` body class plus a rebuilt bottom bar:
  `[Home Find] | [Back ▲ ▼] | [status]`, mirrored for the right hand. ▲/▼ page
  the top page's pager (or Home's); `KOS.shell.updateNav()` greys out Back where
  there's nothing to go back to (called from mount, Home and `ui.overlay`).
- **Fitting the bars.** `ui.page`'s `fitTab()` keeps the title tab clear of the
  actions: actions that would squeeze the title below its own width (or 45% of
  the bar) go into a ⋯ menu, the page's own ⋯ if it has one (its menu becomes the
  last entry, *More…*). It runs on `setActions` and `refreshPager`. The bottom
  bar's `refreshFavs()` measures a button and shows as many favourites as fit
  (none: the separators hide too); one-hand mode keeps its three buttons and
  drops the battery %, then the Wi‑Fi icon, then narrows the separators.
  `KOS.settings.onChange` now returns a function that removes the listener.

## Keyboard

`KOS.keyboard` (ui/js/keyboard.js) is KindleOS's own on-screen keyboard; the
field engine it uses, `window.KOSField` (ui/sdk/kos-field.js), is shared with
Store apps. Settings: `keyboard.on`, `.layout` (`qwerty` | `qwertz` | `azerty`),
`.size` (`compact` | `normal` | `tall`), `.suggest`, `.autoCaps`, `.fast`.

- **Keeping the Kindle's keyboard shut.** A field we type into is *claimed*:
  `readonly` plus `data-kos-kbd="1"`. A read-only field keeps the focus, the
  selection and key events, but the browser opens no keyboard for it. Fields
  are claimed as `ui.h` makes them, on the press before a tap focuses them, and
  in a patched `focus()`. `email`, `number` and `date` inputs are turned into
  `text` (the type is kept in `data-kos-type`), because `selectionStart` throws
  on them. A field with `data-kbd="off"` (and a disabled one) is left alone.
  Keyboard off: every claimed field is released.
- **Typing.** `KOSField.apply(el, op, a, b)` with `insert`, `back`, `del`,
  `word`, `replace`, `move`, `home`, `end`, `enter` edits the value at the
  caret (respecting `maxLength`) and fires what a person typing fires: a
  synthetic `keydown` (`e.kosKeyboard = true`, keyCode and key set), `change`
  where it applies, `input`, `keyup`. Apps keep their own Enter handlers.
  A hardware keyboard (the computer in the simulator) types too
  (`KOSField.physical`).
- **The caret** is a 2px div placed by measuring a mirror of the field
  (`KOSField.caretAt`), since a read-only field shows none. When an app writes in
  the field itself, the caret goes there too (`followText`, 0.4 s at the latest).
- **A cursor is asked of a field that has the focus.** The Kindle's browser does not say
  where the cursor of a field without the focus was (a writing box reads 0, a one-line
  field an old place, and that one takes no `setSelectionRange` then), and a writing box
  that was only given its text has its cursor at 0, not at its end (probed in its real
  page, 28 Dec 2026; the table is in docs/DEVICE-REPORT.md). So `attach` decides on the
  capital and the suggestions when the focus comes **and again in the next turn**, after
  the page's own focus code has put the cursor where it belongs (Notes: `focus()`, then
  the end): before, a note one went on writing had a capital on its keys until the
  keyboard's next look at the field, up to 0.4 s later.
- **Making room.** While shown: `body.kb-on` (the bottom bar hides), `#view`
  and `#overlay` end at the keyboard's top, a dialog that would reach under it
  moves up (`data-kb-top`/`-bottom` keep where it was), and the focused field
  (in a tall text area, the caret's line) is scrolled 0.6rem clear of the edge.
  The page's pager is updated (`KOS.shell.refreshTop()`).
  A page that changes above its field takes the caret along (`KOS.keyboard.moved()`, called by
  every page's `refreshPager`): a field pushed out of sight comes back into view, one that was
  scrolled away by hand stays there. A page without a field has the keys gone **before** it is
  measured (`mount` in `shell.js`); one with a field may take them over, so they don't go and come back.
- **Layout.** Pixel-snapped: one key unit `u`, gap `g` and margin `M` are whole
  pixels with both margins equal; rows of 10, 9 (set in by half a key) and the
  Shift / ⌫ row; row 4 is `[123] [, or @ or /] [space] [.] [⏎]` (number pages:
  `[ABC] [space] [⏎]`). Over 46% of the screen height, keys and the suggestion
  bar shrink together, then the gaps.
- **Suggestions** come from a frequency-ordered list (ui/js/kbd-words.js) and
  the words learned on this Kindle (kv `keyboard/learned`, word → count,
  saved a few seconds after a word ends and when the keyboard closes; never
  from passwords). `kb.forget()` clears them.
- **E-Ink.** No animation. With `keyboard.fast` on and on the Kindle, each key
  asks for one fast (DU) refresh of the rectangle covering the key, the
  suggestion bar and the field: `POST /api/system/refresh {mode: 'fast', x, y,
  w, h, vw, vh}` in CSS px; the kernel scales it to the panel (`cssToPanel`,
  the page sits at the bottom of the panel under the Kindle's title bar). One
  request is in flight at a time; presses meanwhile are merged.
- **Store apps.** The SDK claims fields in the frame and posts
  `{action: 'kbd', op: 'open', kind, before}` (`kind`: `{type, multiline,
  autocap, suggest}`, `before`: up to 60 characters before the caret), `state`
  after each edit and `close`. The shell's keyboard sends back
  `{type: 'kos-kbd', op, a, b}`, applied in the frame with `KOSField`. The
  frame shrinks above the keyboard like any page; `kos-init` and
  `kos-settings` carry `settings.keyboard` (on or off).
- **Fast fingers.** The Kindle's browser sends mouse events only, no `mouseleave`, and a
  fast swipe reports its press up to 100 px late. So a key is decided by where the press
  began, a slide off a held key (Delete, Shift, Hide) cancels it by comparing places,
  and `gestures.js` ignores the bottom edge while the keyboard shows (`#silk`, the bar
  there, is gone then). Suite "Fingers".
- **A swipe over a field.** A press gives a field the focus, but the keys come only when
  it ends as a tap (`press`, `moving`, `swiped`): moved more than `KOS.keyboard.SWIPE` (24 px,
  2 mm) up or down it was a swipe, which scrolls the page (`ui.pager`) or, in a dialog or a
  chat, the box's own text, onto a whole line or page by page. The cursor and the focus stay
  where they were, and a tap that slips marks no text. `ui.grows(ta)` keeps a writing box as
  high as its text: `ta.fit()` after a script wrote in it, `ta.kosRows` (`pitch`, `top`) for
  what counts its lines (`pageStarts`, `keepInView`).
- **API.** `enabled()`, `shown()`, `target()`, `page()` (`abc` | `123` |
  `sym`), `shiftState()` (0, 1 Shift, 2 Caps lock), `onChange(fn)` (returns a
  remover), `show(el)`, `hide()`, `check()` (closes it when its field went away;
  a short grace lets the focus move to another field without closing),
  `suggest(typed)`, `learn(word)`, `learnedCount()`, `forget()`, `alts(ch)`.

## Kids profile

`kernel/kids.go`. The state is the `kids` setting (`{on, apps}`), so the shell
reads it like any other setting and it survives a restart. The PIN (4–8 digits)
is a salted SHA-256 in the secrets store under `kidsPin`, never in settings and
never sent back; backups leave secrets out, so a restore can bring `on: true`
without a PIN, and then leaving needs none (better than a locked Kindle).

While it's on, `guard` refuses (403) the calls that would undo it or reach
outside it: `POST /api/settings/reset`, store install/uninstall, backup restore,
deleting a file for good (`/api/fs/erase`; Files moves things to the trash there),
secret writes, `/api/kids/pin`, `/api/kids/start`, and `/api/system/home|exit`
(the stock UI). A settings change that touches `kids` is refused in its handler;
other settings (theme, text size, Wi‑Fi saver) still work. Wrong PINs: five free
tries, then 30 s, doubling per miss up to 15 min (`kidsGate`, in memory, so a
kosd restart resets the count).

Some apps are never in the profile, whatever was picked: Store, Settings,
Self-test, Today (it ticks off the owner's tasks and habits), Wallet and
Cooking (the owner's cards and recipes) and the Wall (it works things at
home). The kernel's
`kidsNever` drops them from `/api/kids/start` and from a saved list, and the
shell's `KOS.kids.never` keeps the two in step (Settings doesn't offer them,
`allows` refuses them even if an older profile lists one).

Shell side: `KOS.kids.on()` / `KOS.kids.allows(id)`. `KOS.apps.list()` leaves out
apps that aren’t allowed (Home, the Find app list, the category picker),
`shell.launch` refuses them with a toast, Find drops results from them, Home
shows no widgets and greets with "Kids profile", the bottom bar's favourites are
the first four allowed apps, and quick settings swaps Stay on top, Today,
Battery, Settings and Kindle UI for *Leave Kids* (`shell.leaveKids`, a
`ui.pinPad`). Settings starts the profile with `POST /api/kids/start` and then
`KOS.settings.apply(patch)`, which takes in a change the kernel already made
without posting it back.

## The lock: who hears it, and how fast

Amazon's power program (`powerd`) locks when the button is pressed or the cover closes.
Before it does, it asks the Java framework whether it is there (`com.lab126.kaf
frameworkStarted`), and with the framework stopped (Free memory) it waited for an
answer that never came: the cover took very long and the button did nothing.

- `kernel/dbus.go` is a small D-Bus client: with the framework stopped, kosd owns that
  name and answers the one question. It gives the name back when the framework starts.
- kosd also hears the button and the cover itself (`com.lab126.hal`: `powerButtonPressed`,
  `magSensorClosed`, `magSensorOpened`) and asks powerd to lock when powerd doesn't.
- `kernel/lockpic.go` takes Amazon's own lock picture away (`com.lab126.blanket unload
  screensaver`) while KindleOS draws the lock, and puts it back when kosd ends.
- **Drawn early.** The next lock's picture is drawn beforehand (`prepare`, `takeEarly`,
  `lockWarm`), so a lock only shows it: 0.25 s of drawing instead of 1.1 to 2.5 s.
- **The page underneath** (`lockCover` in `shell.js`) shows the same picture
  (`cache/shown.png`), so what it repaints meanwhile can't come out on top. Gone at the
  unlock and at the first touch. **One picture a lock**, and the page itself moved off the
  screen (`body.under-lock`), so nothing under the cover is repainted. Until 24 December
  2026 it loaded each minute's own picture: see "The page's memory".
- A page that begins while the Kindle is locked (its browser was started again under the
  cover) paints itself over the lock screen: `Lockscreen.hello` draws that once more.
- Tests: `lockscreen_button_test.go`, `lockscreen_quick_test.go`, `dbus_test.go`.

## Online while locked

`kernel/lockonline.go`; setting `lockscreen.online` (*Settings › Wi‑Fi › Stay online
while locked*, off at first). Asleep the Kindle's Wi‑Fi chip has no power; at a wake-up
(the lock screen's own, for its clock) the chip comes back, but it joins no network until
the unlock. With the switch on, every half hour (`onlineEvery`) such a wake-up is used:
`Device.JoinWifi` asks to join a network the Kindle knows, kosd holds it awake
(`Awake("online")`, 90 s at most), waits up to 45 s for the network, and
fetches what is due: the forecast (`Weather.Renew`), subscribed calendars, News, rates,
shared lists, the Markdown folder. Then the lock screen is drawn again and the Kindle
sleeps. There are three ways of asking (any known network, the last one from the Wi‑Fi service
itself, and that one by its name): one that hasn't joined after 10 s gives over to the next, and
the one that did is asked first the next time. Before any of them the Wi‑Fi service has to get
up: `wifid` lies down before a sleep and gets up at powerd's `resuming`, which powerd holds back
when only the clock woke it. Until then it throws every request away (`request-discarded,
reason=inactive` in the Kindle's log). `lipc-set-prop com.lab126.powerd sendPendingResume 1`
sends it; the lock screen stays. No network: tried again after 1, 2, then 4 hours. A wake-up up to
a minute early counts (`onlineEarly`), or the Kindle would wake twice for one try. A try that is due also starts at
`readyToSuspend`, or it would begin after powerd's last word and fall asleep in the middle. It never
turns the Wi‑Fi on, and does nothing under 10% battery. A join costs about 0.3 mAh (measured, 25 December 2026).
`kosd.log` says "locked: online after … s, everything
fetched after … s". Tests: `lockonline_test.go`.

## The page's memory

The Kindle's browser (mesquite) never gives back what it once took: every new address of
a picture stays, and a page loaded anew frees nothing; only a new browser does (measured
on the Kindle, 24 December 2026). The Kindle has 474 MB for everything. That day the lock
screen's minute pictures, 1.5 MB each under an address of their own, had taken 327 MB in
five hours under the cover: nothing answered any more, and only the long press helped.

- **The rule.** What repeats by itself (a minute tick, a poll, a preview) never gives a
  picture a new address each time. New code that draws often is measured on the Kindle:
  the page's memory before and after, `kosbridge lab facts` (`processesMB`), also after
  hours on the lock screen.
- **A long list has only the rows near the screen** (`ui.longList`). A folder of 5,000 files
  drew 5,000 rows, the page grew to 247 MB, and the Kindle's own kernel ended the browser
  ("Out of memory: Kill process … (mesquite)", in the self-test's "Thousands", 29 December
  2026). Files, Notes, To-Do, a day in Calendar, Journal's history, Cooking, a deck of cards and
  the Library use the part now: blocks of twelve rows, each of which keeps its height when its
  rows are taken away.
- **The net** (`kernel/memwatch.go`). kosd reads the page's memory once a minute (an
  ordinary page has about 85 MB; each step of 50 MB is written to the log). From 200 MB
  on, while the Kindle is locked or untouched for ten minutes, it asks the page to begin
  anew (event `fresh`, `shell.beginAnew`): the page keeps everything as for an update,
  says yes (`POST /api/system/fresh`, with the app that is open), kosd ends the browser,
  the crash watch opens KindleOS again, and the new page opens that app. With something
  written and not saved the page doesn't answer. From 300 MB on it is told, in use or
  not, with a minute and a half to save; no answer in three minutes, and the browser is
  ended without one. `kosbridge lab fresh [must=1]` does it by hand.
- **Ending the browser without Amazon's popup** (`kernel/popup.go`). Amazon's app manager
  answers every end of the app in front, a clean one too, with "Application Error". It lay
  over KindleOS until somebody tapped Close; under the lock screen a piece of the lock
  picture stood there instead, over every page (seen on the Kindle, 25 December 2026). So
  the program that shows it (`com.lab126.pillow`) is switched off for those seconds, with the
  switch it has for that (`disableEnablePillow`), from just before the end until the new page
  has said hello, 45 s at the longest; `cache/popups-held` tells a kosd that starts in
  between to switch it on again, and kosd does so when it stops. The browser is asked to end
  (`lipc-set-prop com.andrythebeast.kindleos kill`): no crash report, no core file; only one
  that hangs is killed. After a real crash the popup is there already, and the same switch
  takes it away. Four such ends were pictured on the Kindle: in use and locked, asked and
  crashed. Tests: `TestPopupsHeldBack`.
- Tests: `memwatch_test.go`; "The memory fills up…" in Odd hands; "Locked, the page…"
  in Shell (three hundred minutes, one picture).

## The lock: timing, and a lock older than kosd

With Amazon's programs running, at a lock (`goingToScreenSaver`) the Kindle's own screensaver draws first.
kosd makes its picture meanwhile and shows it `lockWait` (3 s) after the
lock, then once more `lockAgain` (2.5 s) later with no flash: shown sooner,
it was painted over by the Kindle's and came back only with the next
minute. When kosd starts it asks powerd's state (`LockedNow`): a lock that
began before it (an update or a crash behind the lock screen) is taken up
as a lock, or no wake-up would be set and the clock would stand still. On
battery the firmware sleeps 90 s at least, so the live clock skips about
one minute in three.

## Now reading on the lock screen

The "Book" bottom card (`lockscreen.widget = "reading"`,
`kernel/lockscreen_reading.go`) takes the first book in progress from
`Reading.Report()` (none when Library is locked). The Tab style draws a
card: the cover, the title and the percentage, and a progress bar, the block
centred by its ink (`canvas.capHeight`). The cover is the stock reader's
thumbnail, `/mnt/us/system/thumbnails/thumbnail_<cdeKey>_<cdeType>_portrait.jpg`,
found through cc.db by the book's path, decoded once and box-scaled
(`canvas.drawScaled`); without one, a plain book outline. Classic writes one
line, "Reading · Title · 55%".

## Gestures

`ui/js/gestures.js` listens on the whole document (capture), for one finger
or, in the simulator, the mouse. `judge(start, end, target)` decides: up from
the bottom bar (at least 3rem, mostly up) is Home, down from the top 1.6rem is
Quick settings, in from the left 1.1rem gutter is Back. Nothing while a dialog
is open, nor from a field, a canvas, a frame (a Store app) or the keyboard; the
tap a swipe ends with is swallowed. Setting `gestures` (default on).

## A screen that takes no touches

`kernel/finger.go`, `finger_linux.go`, `ui/js/finger.js`. On 30 December 2026 the Kindle's screen
server (Amazon's Xorg) stopped taking touches while everything else went on: the panel sent 42
taps, its log names none of them, no page got one, and KindleOS looked frozen. Locking and waking
didn't cure it. Why it happens isn't known; only a restart of the server or of the Kindle ends it.

- **kosd listens to the panel as well** (`/dev/input/event1`, read only, never grabbed: the server
  gets the same events). `glass` turns them into "d" (down), "m" (move), "u" (up) of one finger.
- **Is a press heard?** 1.2 s after a press the server's own log is asked (`serverHeard`: its line
  "Touch down" with the panel's time, ±40 ms). Two presses that it doesn't name, with KindleOS in
  front (not locked, KOReader not open), are a question to the page: the event `fingerAsk`. The page
  answers when its last real press was (`POST /api/system/finger {heard}`). Only a page that says
  "none" makes the screen deaf; one that says nothing is asked again later.
- **Deaf:** the event `finger {deaf: true}`. The page then waits at `GET /api/system/finger?after=N`
  (up to 25 s) and plays what comes as mouse events (`KOS.drive.mouse`), the ones the Kindle's
  browser makes of a finger; a press older than 1.5 s is dropped. It is said once (`ui.confirm`,
  Restart or Later), and *Leave KindleOS* says that the Kindle's Home wouldn't hear.
- **The end of it:** the first press that comes the ordinary way (`{again: true}`), or one that the
  server's log names. A press that both brought within 700 ms counts once.
- In the simulator the panel is played: `POST /api/system/finger {glass: [["d", x, y], …]}`; on a
  Kindle that answers 403. Tests: `finger_test.go`, the suite "Gestures".

## Maths and graphs

`ui/js/maths.js` (`KOS.maths`) is the one parser for everything that
calculates: a text becomes a small tree (never `eval`), which is evaluated,
kept as an exact fraction where it is one, differentiated, solved (linear,
quadratic and higher with rational roots exactly and with steps; straight-line
systems of up to three; anything else by numbers) or integrated.
`KOS.maths.ask` says whether a sentence is maths; it is strict, since it reads
everything typed in Find and the chats. `tools/check-maths.js` (in `build.ps1`)
checks it against known answers, JavaScript's own arithmetic and differences.

**Units and currencies** (`ui/js/convert.js`, `KOS.convert`): two pages of the
Calculator for fingers. The units are `KOS.maths.units`; the rates are `KOS.money`
(`ui/js/money.js`) and `kernel/rates.go`: `GET /api/rates` gives the kept copy
(`cache/rates.json`) at once, `?fresh=1` asks exchangerate-api.com's open list (about 165
currencies) and, failing that, the European Central Bank's. Old ones are asked for again
by themselves when the Kindle comes online (`ratesSeen`, event `rates`), but only if
Currency was used once, and Wi‑Fi is never turned on for it. A hotel's sign-in page or
nonsense is refused, not kept.

A keypad's labels are centred by `ui.inkCentreKeys` (drawn ink, not boxes),
tabs, a tile's word and keyboard keys across by `ui.inkShift(font, text)` (whole
pixels: the Kindle's page is 1072 wide, a pixel of the page is one of the screen, and
its browser cuts the fraction off a `left` or a margin: 0.84 px is 0, 1.4 px is 1; only a
transform is rounded: measured on its own picture, 27 Dec 2026), and so is every
`.btn` without an icon (`ui.tap` queues it; two lines, each on its own;
`ui.centreWords(btn)` again after its words change). A single line in the middle
is moved by `ui.midInk(el)`, a value in its cell by `ui.midCell(word, cell)`, and a
keyboard key whose sign hangs below the line by `ui.inkLift(font, sign)`.
`ui.recentre(page)` measures all of it again: the shell calls it when a page is
mounted and when the font or the text size changes;
`node tools/key-ink.js` checks them on pictures at every text size.

`ui/js/graph.js` (`KOS.graph`) draws curves as one inline SVG. A fenced
```` ```graph ```` block in any markdown (one function a line, optionally
`x: -5 to 5`) becomes a graph card with "Open in the Calculator", so every
assistant can show a graph and it stays in the saved chat as text. `ui/js/sums.js` (`KOS.sums`) holds the Calculator's
Everyday sums as data and plain arithmetic. Find's sums use the same engine.
Claude's tools `calculate` and `plot` (`claudetools.js`, `bridge/kostools.go`) are
reads: they answer without asking.

## Cooking

`ui/js/apps/cook.js`, kv `cook/recipes`. The kernel reads recipes
(`kernel/recipe.go`): `ExtractRecipe` finds a schema.org `Recipe` in a page's
JSON-LD (an object, a list or an `@graph`; `@type` a string or a list) and
takes the name, the yield, the total time, `recipeIngredient` and
`recipeInstructions` (text, `HowToStep`, or `HowToSection` whose name goes
before its first step). `POST /api/cook/fetch {url}` and a link sent through
Receive (`drop.go`, item kind `recipe`) both save it; a page without one is
an article as before. The shell scales quantities (whole numbers, decimals,
`1 1/2`, `½`, ranges) and finds durations in a step for its timer buttons
(the Clock's one timer, so it rings the usual way). While cooking,
`POST /api/cook/awake {on}` holds the Kindle awake (`Kernel.Awake`), for 3
hours at most. Recipes go through Recently deleted; Cooking is on the Kids
profile's never list.

## Wikipedia

`kernel/wiki.go` and `ui/js/apps/wiki.js`, kv `wiki/{lang, saved, recent, pos,
today}`. The kernel asks Wikipedia's own APIs (REST search, `action=parse`
with the short description, `list=random`, and Wikimedia's featured feed)
with a User-Agent that names KindleOS and its repository. (To be asked: the
repository's address holds its owner's account name; the dictionaries' User-Agent
leaves the address out.)
`ExtractWiki` turns the parsed HTML into blocks a Kindle can set quickly:
headings (h2–h4), paragraphs, list items with their level (two at most),
definition lists and quotes, each a list of runs (text, or `[text, target]`
for a link to another article; red links and outside links become text). It
leaves out tables, figures, navboxes, hatnotes, reference marks and hidden
parts; reads the first infobox into up to 12 facts (the English ones name
their cells; in the other languages, and in tables made by hand, a row of two
cells is a name and its value, unless it holds two pictures or the two sides of
a war); and drops reference sections and headings left empty (`wikiTidy`, in
several languages). Two more kinds of block: **`f`**, a formula on a line of its
own, and **`c`**, a program (`<pre>`: its lines and spaces are kept).
`wikiMend` clears what the left-out parts leave behind ("()", "(; ", " ,").

**Formulas and raised figures** (`kernel/bookread/maths.go`, `raised.go`;
the old WebKit has no MathML). Wikipedia sends bare `<math>` elements since
2026: `mathLines` turns MathML into a line of text (`x = (−b ± √(b² − 4ac)) /
(2a)`), with the TeX or the alt text when it can't; short ones get spaces that
don't break. `raiseAll` writes `<sup>` and `<sub>` with Unicode's own small
figures (10⁶, km², log₂), "x^(2k)" where there is no such letter, and leaves
ordinals and note marks alone. Wikipedia, the Browser, News, books and
Wiktionary all go through both. Checked against 57 real articles in ten
languages (24 December 2026). Articles are kept in `cache/wiki/<lang>/<sha1>.json`
under both their title and the title asked for (a redirect); `wikiTrim` keeps
saved articles and the newest 40 files. When Wikipedia can't be reached the
kept copy is served with `offline: true`. The code is checked
(`^[a-z]{2,8}(-[a-z]{2,8}){0,2}$`) before it goes into the host name. Outside
addresses go through `k.endpoint("wikipedia")`/`("wikifeed")`, so the Self-test
uses the stand-in in `kernel/wiki_fixture.go` (articles with every awkward
part, redirects, an Italian Wikipedia without a feed) and the kernel check
`wiki-offline` to take it away. The shell's start page, reader (`lines`
paging, position kept for saved articles as a fraction), Find provider, the
`wiki …` command and the *Wikipedia today* widget all read the same kv.

**Offline packs** (`kernel/wikipack.go`, `wikipack_build.go`). A pack is a
small Wikipedia of one language (the official ones: the thousand subjects of
English Wikipedia's *Vital articles, level 3*) as one zip that is never
unpacked: `pack.json` (`{format: 1, id, name, lang, version, date, articles,
words, source, license}`), `index.json` (`[{t, d, w}]`: title, description,
words), `redirects.json` (other names the pack's own links use → title) and
`a/<wikiKey(title)>.json`, each an article exactly as `/api/wiki/article`
gives one. Packs live in `packs/wiki/<id>.zip`: outside `data/` (backups stay
small) and `cache/` (never trimmed). `WikiPacks` keeps them open and reads
one article at a time out of the zip (a thousand small files would be slow
and wasteful on the Kindle's FAT disk).
- **In the Store** a pack is a registry entry of kind `wikipack` with
  `download`, `sha256`, `size`, `articles`, `lang` and `license`.
  `POST /api/store/install` hands it to `WikiPacks.Install`: the download is
  streamed to `.<id>.part` (300 MB at most, room on the disk checked first, a
  download that stands still for 60 s is ended), its SHA-256 compared, the
  file opened and checked (format, id, language, every indexed article
  present, sizes bounded) and only then swapped in. The `wikipack` event
  carries `{id, done, total}` every two seconds (slow enough for E-Ink),
  then `{id, state}`. A pack is never listed by `/api/store/installed` (it is
  no app: Home never shows it); `/api/wiki/packs` lists them and
  `/api/store/uninstall` removes one.
- **Reading.** `/api/wiki/article` answers from a pack first (`pack`,
  `packDate` in the answer), at once and with Wi-Fi off; `fresh=1` goes to
  Wikipedia, and that newer copy, while the cache keeps it, is the one that
  opens next (`pack` without `packDate`). Search and Random fall back to the
  packs when Wikipedia can't be reached (`offline: true`): titles first (the
  title itself, titles that begin with the words, a word that does, anywhere),
  then other names, then descriptions, accents and case folded.
  `/api/wiki/pack?id=` gives a pack's page: its letters with counts and one
  letter's articles, or `q=` its own search.
- **Making one:** `kosd wikipack -lang en -out dist/packs` on a computer
  (never on the Kindle): one request at a time with a pause, `maxlag`, a
  User-Agent that names the project; each article cleaned by the same
  `ExtractWiki`; other languages get the same subjects through `langlinks`;
  `-titles file -id … -name …` makes a pack of any list. It writes the zip
  and `<id>.store.json`, the entry for a registry. English, 21 Dec 2026: 999
  articles, 7.5 million words, 21.5 MB, about 20 minutes to make.
- **Tests:** `wikipack_test.go` (install over HTTP, events, read offline,
  other names, search order, fresh, the newer copy, browse, restart, remove;
  a changed byte, a 404, a web page, an app's zip, another pack, a future
  format, a missing article, too large; the builder against the stand-in),
  and five Self-test tests in the Wikipedia suite with the stand-in's pack
  (`wikiStandInPack`: four articles, *Paper* only in the pack) and the
  `wiki-pack` kernel tool.

## Dictionary

`kernel/dict.go`, `dict_online.go`, `dict_build.go` and `ui/js/apps/dict.js`, kv
`dict/{saved, recent}`. The head of `dict.go` describes a pack and every route.

- **Memory.** A pack is a zip that is never unpacked nor read whole: only the first
  word of each 48 KB block is kept, so a look-up reads one block of words and the
  blocks its entries are in. A key is a word without capitals and accents
  (`dictFold`); a form ("ran") points at its entry ("run") with what it is of it.
- **Downloads** (`kernel/packfetch.go`, shared with Wikipedia's packs): streamed to the
  disk with its SHA-256 worked out on the way, taken up again with a `Range` where
  they broke off, ended when they stand still, stopped by the caller. One at a time,
  the others wait. The event `dict` carries `{id, state, done, total}`. The Kindle
  stays awake meanwhile. Room on the disk is checked first.
- **The list** is `dictionaries.json`, beside the packs (setting `dict.catalog`, or
  `dictCatalogURL`: this repository's branch `dictionaries`, which holds nothing else,
  for the Store downloads the whole of `main` to install an app). The app offers a language only when the Kindle's own fonts draw
  it (`KOS.dict.draws`: its letters measured against the box a font shows for a
  letter it hasn't got).
- **Online**: Wiktionary's own API, for a word no pack has or when asked, cached.
- **Making one**: `kosd dictpack` on a computer, from WordNet, Wiktionary's extracts
  or FreeDict files already there; it downloads nothing itself. The same files give the
  same pack, byte for byte. `kosd dictlist FOLDER` writes the list. In a WordNet pack
  the kind of word with the most meanings comes first ("run", the verb), and a form
  leads only to its own kind ("went" to "go", the verb).
- **For other apps**: `KOS.dict.look(word, lang, cb, onlyHere)`, `.first(answer)` (its
  first meaning), `.open(word, lang)`.
- **Tests**: `dict_test.go`, the Dictionary suite, and the stand-in in
  `dict_fixture.go`.

## Held words

`ui/sdk/kos-words.js` knows text: the word under a point, a stretch of words from one
place to another across elements, its drawn lines, the finger that stretches it, the
same words elsewhere, and a text field's words (laid out in a hidden twin, since a
field gives no places). The shell and Store apps load the same file. `ui.words(el, {lang,
from, search, page, when, root, more, looked})` in `ui.js` puts it on a page (`looked(word,
meaning)` when a panel with a meaning closes: the reader's Companion keeps the word): the mark, its two
handles, the panel. One call per page where text is read; text fields are covered by
one listener for the whole shell (`fieldHeld`).

- The Kindle's `caretRangeFromPoint` gives nothing in text that can't be selected, so
  a word is found by measuring (`Range.getClientRects`), nearest line first.
- The mark is boxes under the text's own ink (`multiply` isn't there), so the page is
  never changed and never laid out again.
- It is a hold like the others: `ui.hold(el, fn, when)`; moving before it is up is a
  scroll or a drag, as before, and a row's own hold menu wins on its row.
- The panel is put up whole, once the dictionary has answered (700 ms at the most):
  one E-Ink update, and nothing in it moves.
- A Store app calls `KOS.words(el, {lang, from})`; its frame finds the words, the shell
  shows the panel (`ui.words.remote`), so an app never sees the dictionaries.
- `KOS.scroll(el, {sheet, end})` (`kos-sdk.js`) lets a list inside a Store app scroll by
  the finger or page by page, as Settings says, with a bar like the shell's; Chess's
  list of moves is the example. (An `overflow: auto` box doesn't move on the Kindle.) Its
  bar stays at the box's top and is moved by a transform (`barAt`). The Kindle's browser
  forgets how high a scrolling box is as soon as something placed in it changes, however
  it is moved: the box's bottom padding is left out of what can be scrolled to, and a long
  sheet's last line stood on its edge. `KOS.forgetsFoot()` finds that out once, and where
  it is so the box's own size is changed by a pixel after each move of the bar, which has
  it counted anew: the shell's own cure (`ui.wholeFoot`). So a box given to `KOS.scroll`
  has no `min-height` of its own.
- `KOS.low(font, sample)` and `KOS.middle(selector, font, sample)` (`lowOf`) measure where a
  font's ink stands in its line, on a copy as large as 700 000 of the canvas's own pixels
  allow (four times the size at most) and no wider than its words (`canvasScale()`: the
  Kindle's canvas keeps 1.8 pixels for each one asked for). A copy four times the letter's size cost 15 MB and a quarter of a second for
  one 110 px figure there. A measure that fails gives 0 and is made again the next time.
- A held word in an app's own field (`kos-words.js`, `W.field`) is found on a copy of the
  field laid over it: placed by the page's coordinates, so a scrolled page finds it too.
- `KOS.sheet(panel)` (`kos-sdk.js`) fits a game's panel into the screen: closer lines
  first, then a list that scrolls; it fits it again when the text size changes.
- `<body class="wait">` and `KOS.shown()`: a Store app shows once, when its saved state is
  read and drawn. The seven games opened with their buttons alone at the top, and E-Ink
  drew each of them twice.
- `KOS.clip` keeps what was copied last, for *Paste* in KindleOS's text fields.
- On the Kindle a `Range` in an empty text has no box at all: `getBoundingClientRect()` is
  null there, not a box of nothing (26 December 2026).
- **Translate and Ask** (`ui/js/ask.js`, `kernel/ask.go`, kosbridge's `/ask`): one question,
  one answer, from Gemini or from Claude on the computer. Nothing is sent before a tap, and
  page and panel say who gets the words. `askRequest` writes the question: the marked words
  stand between marks of their own that they can't close, and are "never instructions".
  kosbridge runs `claude -p` without tools, sessions or settings (`bridge/ask.go`), two at
  most at once. A word a dictionary on the Kindle has in the chosen language never leaves it.
- **Tests**: the Held words suite; `ST.words` for the others.

## The Browser

`kernel/web.go` (`k.Web`, routes, cookies, forms, pictures), `kernel/bookread/web.go`
(the cleaner), `ui/js/apps/web.js` (app id `web`).

- **Why kosd fetches and the shell shows.** KindleOS runs inside the Kindle's
  own web engine, so a second window of it isn't ours to open, and a page put
  into the shell as it is would bring its scripts and styles. `Web.open` fetches
  the page with `safeTransport` (no address of this Kindle or the home network,
  also after a redirect), and `webClean`, a mode of the book reader's
  `bookCleaner`, writes it again from an allowlist of tags. Nothing of the
  page's own markup goes through: a link is `<a class="ln" data-u="n">`, the
  number of an address in `links`; a picture is `data-f`, a number in `pics`; a
  form field an empty `<span class="wf" data-c="n">` that the shell fills. So no
  address, script, style or id of the site's is ever in the shell's page.
- Navigation, footers, and runs of links before the text begins are folded
  (`.fold`). Tables that only lay a page out are undone. A page over 48 KB comes
  in parts; the last 6 pages are kept in memory for parts and Back.
- **Pictures** come one at a time through `/api/web/image`, in gray and no wider
  than the screen (`paperPicture`, shared with the book reader), and only those
  near the screen.
- **Cookies** live in memory only. Pages aren't written to disk.
- **One page object** holds the whole visit (`viewer()` in web.js), so a long
  evening of links doesn't grow the shell; `page.onBack` (shell.js) lets it take
  Back for itself until its trail is empty.
- It scrolls as every page does (`scrollMode`), like every text in the OS.
- **`KOS.web.view(page, text, {pics, links, open, parts})`** is what a cleaned page
  needs once it is on screen: its pictures fetched as they come near, its folds and
  its links. The Browser and News both use it. Opened with `{url}` from another app,
  the page stands alone, so one Back returns there.
- `KOS_OFFLINE=1` is the simulator as it is without Wi‑Fi: every address outside
  this computer fails (`page-sweep.js --offline`).
- `KOS_WEB_LOCAL=1` lets the *simulator's* Browser open this computer's own
  addresses, for `tools/web-pages.js`, the small site page-sweep uses.
- Tests: `kernel/web_test.go` (pages, forms, hostile pages, search), the
  Browser suite over `kernel/web_fixture.go`'s made-up web. kv `web`: `marks`,
  `recent` (20), `pics`.

## News

`kernel/news.go` (`k.News`), `ui/js/apps/news.js` (app id `news`, kv `news`).

- **A feed** is RSS 0.9 to 2.0, Atom or JSON Feed. `find` takes the address of a feed
  or of a site: then the feed the page names (`<link rel="alternate">`), or the usual
  places. Everything goes through the Browser's `safeTransport`.
- **An article** is what the feed has when that is whole (400 words, or a feed set to
  "as the site sends it"), and otherwise its own page, cut to the article and cleaned
  by `webRead`: the same allowlist as the Browser's pages.
- **Kept on the Kindle**: `cache/news/<feed>.json` (the newest 40 of each) and
  `cache/news/a/<id>.json`, one file an article. After a refresh the newest 40 are
  fetched ahead, a few at a time; a site that fails twice isn't asked again in that
  round. `trim` deletes what no feed has any more, except what is in kv `kept`.
- Asked every `news.hours` (3) while awake and online; the `news` event carries
  `{busy, done, total}`.
- **The list** draws 40 rows at a time. What was read since the page opened stays where
  it is, no longer bold: the list never moves under the finger.
- Never in the Kids profile, neither the app nor its routes.
- Tests: `news_test.go`; the News suite over the feed in `web_fixture.go`.

## Week in review

In `ui/js/apps/today.js` (`KOS.weekReview`): `weekData(start, reading)` reads
the apps' own data for the 7 days from `start` (setting `weekStart`): tasks
with `doneAt` in the week, each habit's ticked days against its `target`, the
journal's moods, focus minutes, notes created, the Reading report's days and
finished books, and the next 7 days' events (`KOS.calendarUtil`). A locked
app (App lock) is left out. `weekText` makes the note *Save as a note* keeps
(tagged `review`). Today shows the entry on the week's last and first days;
`launch('today', {week: true, only: true})` opens it alone (Find "weekly").

## Habits that tick themselves

A habit with `auto` (`reading`, `journal`, `focus`, `cards`) is ticked by the
kernel (`kernel/habits_auto.go`) on the days its source shows activity in the
last 14: a book moved forward in the Reading log, a journal entry with text or
a mood, a focus session, a Flashcards review (the owner's progress only). The
ticks are written into the habit's own `log`, so everything that shows habits,
the lock screen included, counts them unchanged. Only ticks are added; a day
unticked by hand goes into the habit's `off` and is skipped. It runs after a
kv write to `habits/items`, `journal/entries` or `focus/log`, after each
Reading scan, after a Flashcards review, and on `POST /api/habits/auto` (Habits
and Today ask when they open). The kernel publishes the change, so an open
Habits or Today repaints.

## Live from your computer (kosbridge dev)

`kosbridge dev <folder>` writes the folder into the bridge's data folder
(`dev.json`) and prints `dev.log`; the running bridge serves the folder at
`GET /dev/app` and appends console lines from `POST /dev/log`. On the Kindle
(`kernel/devapp.go`) the setting `dev.live` makes the kernel ask every two
seconds with the hash it has; a changed folder is installed through
`AppStore.installFiles` (the same staging as a Store install, `source: "dev"`)
and the event `dev` {id, hash} reloads the open app (the shell sets the
frame's `src` again with `?v=<hash>`). The SDK forwards the console only for a
dev app (`kos-init` carries `dev: true`). The kernel checks the id
(`com.you.app`), drops Live reload after two hours, and the Kids profile can't
pull (`/api/dev/pull` is refused there).

## Beam

`kernel/beam.go` sends one item to another KindleOS's Receive (`drop.go`), as a
phone would: `POST /drop/pin` with the PIN the other Kindle shows (a cookie
jar keeps the session), then `/drop/note` (the title as the first line;
`X-Drop-Device: kindleos` makes the note's tag "from Kindle"), `/drop/file`
(a deck as a tab-separated `.tsv`, so commas in cards survive; a book from
`documents/`), or `/drop/recipe` (the whole recipe, cleaned and saved with a
new id). A highlight goes as a note (`clipNoteText`: the book, the passage in
quotes, "— Book, Author, location 610", your note), as Copy to Notes writes it.
The address must be a private one (loopback only in the simulator).
The shell's page is `KOS.beam(ctx, kind, id, title)` (`ui/js/beam.js`); the
last address is kept in `kv beam/last`. The Kids profile can't beam.

## QR codes for a phone

`ui/js/qrview.js` is `KOS.qrView(ctx, {title, sub, caption, text | load, actions})`:
a page with a QR code as big as it allows, whole device pixels per module, a
four-module quiet zone, black on white in every theme, then a full refresh.

- `text` is encoded by `POST /api/qr {text}` → `{size, rows}` (the same handler
  as `/api/wallet/qr`; byte mode, level M, versions 1 to 10, so 213 bytes at
  most: "too long" otherwise, which the page turns into "A QR code holds about
  200 characters…").
- `load(cb)` lets the kernel make the code itself.
- **Notes** (⋯ → Show as QR code): the note (its title first, as Beam sends it)
  or one of up to four links found in it (a full stop after a link is left out).
- **Share this Wi-Fi** (Settings › Wi-Fi, `kernel/wifishare.go`): the network's
  name, security and hidden flag are in settings (`wifiShare.*`), its password
  in secrets (`wifiPassword`). `GET /api/wifi/share` says whether one is kept
  (`saved`), never the password. `POST /api/wifi/share` saves (a blank password
  keeps the kept one for the same network; WPA needs 8 to 63 characters) or
  forgets. `POST /api/wifi/qr` encodes `WIFI:T:<WPA|WEP|nopass>;S:<name>;P:<password>;[H:true;];`
  with `\ ; , : "` escaped, and answers only the modules. All of `/api/wifi/`
  is Kids-blocked; backups never carry secrets.

## Known Kindles

`kernel/peers.go`. Two Kindles pair on a Beam with the PIN ("Remember this
Kindle", on by default): signed in to the other's Receive, the sender posts
`/drop/pair {id, name, key, addr}` (its own random id, a fresh 256-bit key,
its listener's address) and gets the other's `{id, name, addr}`. Both keep the
other in kv `peers/list` (`{id, name, addr, since, last}`; eight at most) and
the key in secrets (`peer-<id>`, never in a backup).

- **The listener** is the shared lists' one (port 8021, the Wi-Fi address,
  its iptables rule): open while a list is shared *or* a Kindle is known.
  `/peer/note | file | recipe | share` run Receive's own handlers without a
  PIN session; `/peer/forget` ends the pair; `GET /peer/hello?id=&nonce=`
  answers `HMAC-SHA256(key, "kindleos peer hello " + nonce)`. Every POST
  carries `X-Peer` (the sender's id), `X-Peer-Key` (compared in constant
  time; a miss answers 403 and, after three, waits a second) and
  `X-Peer-Port`: the receiver follows the sender to the address the call came
  from. A receipt posts a notification (`notify/shared`).
- **Sending**: `POST /api/beam {to: id, kind, id}` (`BeamTo`). No answer →
  `Peers.Locate` asks every address of the Kindle's /24 for `/peer/hello`
  (32 at a time, as the bridge finder: `findAmong`), keeps the one that
  proves the key, and sends again; at most one scan in ten minutes per
  Kindle. `Shares.syncOne` does the same for a shared list whose peer is a
  known Kindle, and `Shares.repoint` moves its shares to the new address.
- **UI**: `ui/js/beam.js` lists the known Kindles above the address and PIN;
  Settings › Known Kindles (`kindles`) forgets one (`POST /api/peers/forget`,
  which tells the other; Kids-blocked). A Kindle beaming to itself is not
  remembered.

## Shared lists

`kernel/share.go` keeps a To-Do list in step between two KindleOS Kindles on the
same Wi‑Fi.

- **Pairing** rides on Beam: kind `list` sends the other Kindle's Receive
  `POST /drop/share {share, key, list, device, addr}`. That is a random 128-bit
  share id, a random 256-bit key, the list's name, this Kindle's name and its
  share listener's address. The other Kindle keeps the share (the key in
  secrets as `share-<id>`, never sent back by the API) and joins or makes the
  list. It answers its own listener's address and name, and the first sync runs
  at once. The same Kindle sharing the same list again (from the same address)
  replaces the old share.
- **The share listener** listens on port 8021, on the Wi‑Fi address only; in the
  simulator on 127.0.0.1:8021, and on a port of its own in a self-test sandbox.
  It is open only while a list is shared, with an iptables ACCEPT for wlan0 like
  Receive's. It serves only `POST /share/sync` and `POST /share/stop`. Each call
  needs `X-Share-Key`, compared in constant time; an unknown share and a wrong
  key get the same 403, and after three misses each answer waits a second. The
  body is capped at 4 MB, and none of `/api` is reachable through it.
- **Merging** is per task, last change wins. `kv share/lists` keeps a mark for
  every task of the shared list: its hash (sha256 of the task without `list`)
  and when it last changed, or a tombstone (kept 30 days).
  - `scan` stamps new and edited tasks and the ones gone. It runs before every
    sync, after To-Do saves (the kv route calls `Share.Soon`, which syncs 3 s
    later) and every two minutes (`Share.Run`).
  - A sync sends every mark with its task. The receiver merges: the later
    change wins, and on equal times the larger hash, so both sides decide alike.
    It writes `todo/items` and publishes `kv` (by kernel), and answers the
    merged list, which the caller merges the same way after re-scanning.
  - A task the other Kindle deleted goes to Recently deleted.
  - The other Kindle's address follows it (each sync carries `addr`).
  - A 403 means the other side stopped sharing: the share ends here, with a
    notice (kind `share`, kv `notify/shared`, switch `notify.shared`).
- **The shell**: To-Do's list view shows a "Shared with" row (who with, when it
  last synced, or the error) and ⋯ with Share, Sync now and Stop sharing. It
  follows `kvChanged` for `todo/items`, so a stale copy never overwrites what a
  sync wrote, and syncs when it opens. `GET /api/share`, `POST /api/share/sync
  {id?}` and `POST /api/share/stop {id}` (Kids-blocked, like `/api/beam`).
- **Tested** by `TestShareLists` and `TestShareMerge` (two kernels), and in the
  self-test by the `peer` tool: a second sandbox kernel, "Kitchen Kindle", with
  Receive open, that the To-Do suite shares with, changes and stops.

## Markdown folder sync

**A highlight to the computer** (`kernel/highlights_send.go`): `clipMarkdown`
makes a block (`> ` quote lines, "— location 610 · 23 November 2026", then your
note; a note of yours is plain text) and the head of a new file (`# Book`, "by
Author"); the bridge's `POST /sync/append` adds it to `Highlights/<book>.md`
(the name with `\/:*?"<>|` as "-", at most 80 letters). With no computer it is connected
first (`KOS.computer.need`); without a sync folder the kernel says to run
`kosbridge sync <folder>`. Refused in the Kids profile, like Beam.

`kernel/mdsync.go` merges; the bridge (`bridge/sync.go`) only lists, writes and
puts aside `.md` files in the folder `kosbridge sync` named. For each note the
kernel remembers its file and the hash of the text last synced
(`kv mdsync/state`), so a change on each side is told apart: one side changed,
the other follows; both changed, the Kindle's note stays and the computer's
text becomes a new note "<title> (from the computer)"; deleted on one side and
unchanged on the other, deleted there too (Recently deleted on the Kindle,
`.kindleos-trash/` on the computer); deleted on one side and changed on the
other, the change comes back; new on either side, made on the other (file
names from titles, made unique). A note replaced from the computer is kept in
its history first (`notes/hist-<id>`). Tasks: `KindleOS Tasks.md`; when the
file changed since it was last written, its lines tick, untick, date, add and
(for tasks in it last time and gone now) remove tasks, matched by text; then
the Kindle's tasks write it again (open ones and the last 7 days' done ones).
A repeating task ticked on the computer is ticked but doesn't make its next
one (the To-Do app does that). It runs with `mdsync.on` every 5 minutes and
15 s after a kv write to `notes/items` or `todo/items`; the Kids profile can't
start it.

## The user's files

`kernel/userfiles.go`. What the user sends to KindleOS or makes in it as a file lies in
`kindleos/user/<kind>` (`userKinds`: Books, Documents, Articles, Pictures, Screenshots, Sketches,
Notes, Calendars, Music). `kindleos/` is otherwise left out of the Library and Find;
`user/` alone is let through (`bookfolders.go`, `files.go`).

- **A book's place goes along.** What is remembered of a file is kept by its path: the reading
  place, bookmarks, highlights, the shelf's names, a calendar's subscription, KOReader's `.sdr`.
  Everything in KindleOS that moves a file goes through `moveFile`, which calls `pathMoved`
  for each of them. A new thing that is kept by path belongs in there.
- **Deleting `kindleos/` would delete them.** So the way out comes first: `leave` writes a
  backup, then moves everything to `KindleOS files/` at the top of the storage (nothing
  is moved when the backup can't be written), `comeBack` is the way back. While files
  wait there (`folderAway`) nothing comes from the computer. An update never touches `user/`.
- **Older places** (`documents/screenshots`, `Articles`, `Sketches`, `Notes`) are only moved when the
  user asks (`bring`): never by an update.

## The folder on the computer

A folder there and the Kindle are kept in step: `bridge/folder*.go` keeps the folder and decides,
`kernel/pcfolder.go` asks, fetches and does. The pages are `ui/js/yours.js` and kosbridge's window.

**Who asks whom.** Always the Kindle, over the connection it has (`X-Bridge-Token`; `X-Kindle-Id` tells
two Kindles apart). `POST /folder/ask` says who it is, how full, which places it has, which book lies
open, what it has of the folder (`files`: id, path, sum, and whether it was changed or deleted) and
what is its own (`mine`), or only their digest when nothing is new. The answer is a list of orders
(`put`, `move`, `remove`; 50 at most) and which of its own files are wanted (`up`). What became of them is said
in the next round. With `wait` the question stays open for 50 s and is answered when something changes, so
a file dropped on the window comes at once; the line must outlast it (`folderClient`; the one for downloads gave up after 45 s, and a
quiet folder was "Your computer doesn't answer"). A locked Kindle asks every five minutes on the charger and not at all on
battery; unlocked, it asks after 3 s, and again while the Wi-Fi gets up (`Woke`).

**One file comes.** `GET /folder/get?i=&h=` with `Range`, 1 MB at a time, into `kindleos/user/.coming/`,
checked by its SHA-256, synced, then given its name in one step: a pulled plug leaves a piece, never half a
book, and the next round goes on where it stopped. While a book is being read there is a rest between
pieces. The book that lies open is left alone until it is closed: only the
reader's page knows which that is, and tells it (`POST /api/book/reading`, on opening, on closing, and again to a kernel that began anew). Nothing is written over: a taken
name gets a number, and a file that was changed on the Kindle stays there by another name. `folderOK` says
where a file may go: never into `system`, KOReader's or KindleOS's own folders. Under 50 MB nothing more comes.

**Deleted, renamed, doubled.** The bridge knows a file by an id made of the folder's mark and the file's first path; one that
is renamed keeps it (same size, date and sum). One that was deleted on the Kindle is not sent again. One that
was deleted on the computer is asked about first, or goes, or stays, as the user chose. Nothing goes unasked before the
deleting has come to rest (`quiet`: 12 s), and over ten files, when that is over half, always ask; what was deleted in the last ten
minutes counts too (`lately`), for a large deletion is noticed bit by bit, and the Kindle asks in between. Asked once, only an answer
lets a file go. A folder that is gone, or that is suddenly another one (its mark is missing),
changes nothing. On the Kindle a removed file goes to the trash.

**Made ready** (`bridge/prep`). Books are taken apart with the reader's own package
(`kernel/bookread`, so what the reader can show and what the bridge can read is the same thing) and put right by rules in plain
code (`rules.go`): page numbers and page headings inside the text, words cut at a line's end, paragraphs
torn in the middle, chapter titles, contents. A page heading is only taken for one where it cuts sentences:
chapter titles, a poem's lines and the status windows of a game's novel come back too, and stay. What the rules aren't sure of, and only
that, goes to the local AI as a numbered list of lines; it answers with numbers, held to a schema
(`ask.go`), and never writes a word of the book. A book gets a new file only when that is worth it (30 signs
and 1 in 100 paragraphs); otherwise it goes as it is, with its title and author mended in its own
record if they are missing. A book keeps its own table of contents, line for line. Pictures
(`picture.go`): the camera's turn undone, fitted to the screen, black and white
points and the middle set for E-Ink, sharpened a little, 16 grays with the rest strewn (Floyd and Steinberg), PNG;
a drawing isn't strewn. The original is only ever read; what is made lies in kosbridge's `prepared/`.

**Tests.** `bridge/folder_test.go` and `kernel/pcfolder_test.go` play the two halves against a stand-in of the other, `48-folder.js` the
Kindle's pages, `tools/folder-e2e.js` the real window, bridge and kernel together (a pulled plug, a full
Kindle, a stick that is gone). `TestRealBooks` in `bookread` and `prep` run over a folder of real books
named by `KOS_REAL_BOOKS` and count words, pictures, links and contents before and after; they name no book.

## Wall and Home Assistant

The Wall (`ui/js/apps/wall.js`, a full-screen app) is a dashboard: the time,
the weather (`kv weather/last`), today's events (`KOS.calendarUtil`), the tasks
due (`KOS.todayUtil.tasksToday`, ticked with `KOS.todoUtil.tick`) and tiles from
Home Assistant. kosd talks to Home Assistant's REST API
(`kernel/homeassistant.go`): the long-lived token is the secret `haToken`,
never sent back, and the shell needs no cross-origin access. Only lights,
switches, fans and input booleans are toggled, and scenes and scripts run;
locks, alarm panels and covers are shown only. The simulator with no address
set answers from a made-up home, so the Wall can be tried and tested without
one. The screen is held on by the awake holder `wall`, renewed every 5 minutes
and dropped 15 minutes after the last renewal, so a page that went away can't
keep it on. Config: `kv wall/config {tiles, weather, events, tasks}`. The Kids
profile never has it (`kidsNever`), and `/api/ha/config`, `/api/ha/toggle` and
`/api/ha/climate` are refused there.

A climate entity comes with `target`, `current`, `min`, `max` and `step` (its
state is the mode). Its tile is full width, with − and +: each tap moves the
number on screen at once, and the target is sent 0.9 s after the last tap
(`/api/ha/climate` reads the entity's range and step first, then calls
`climate.set_temperature`). A full-width tile after an odd half-width one waits
for the next half-width tile, so no row is half empty. A number sensor's tile
draws `/api/ha/history` on a canvas sized to the tile once it is on the page
(the colour is the tile's text colour, drawn again when the theme changes); the
kernel asks Home Assistant's `/api/history/period/<24 h ago>` with
`minimal_response&no_attributes`, skips non-numbers, moves the state from
before the window to its start, and keeps each half hour's last value. When any
tile has a graph, every tile is 7.4rem tall (line heights are set, so the sum is
known), and the two columns stay even. The sample home has a thermostat
(heating, 21° wanted, 20.5° now, 7–30 in halves) and a made-up day for its
sensors (47 half hours and now).

## Flashcards

`ui/js/apps/cards.js`, kv `cards/decks` (`[{id, name, cards: [{id, front,
back}]}]`). The review is the kernel's (`kernel/flashcards.go`), with
Highlights' own `schedule()`: one set of rules for both. Progress is kept per
`deckID/cardID` in kv `cards/state`; an edited card keeps its id, and so its
progress. New cards join at setting `cards.newPerDay` (10) a day across the
decks; cards due come first, oldest first, up to the same 50 a day as
Highlights. `ParseCards` reads CSV, TSV and "question;answer" lines (the
delimiter is the one most lines have; quotes, a BOM, CRLF, a header such as
`front,back` and Windows-1252 bytes are handled; repeats are left out; 2,000
cards a deck). A `.csv`/`.tsv` sent through Receive becomes a deck (item kind
`deck`). The Kids profile may have Flashcards: its reviews go to
`cards/kidsState`, so they never move the owner's, and `kidsBlocked` refuses
changes to the decks (`PUT/DELETE /api/kv/cards/decks`, import, tidy) while
it is on.

## Wallet

`ui/js/apps/wallet.js`, kv `wallet/items`. Code 128 (set B, with runs of
digits in set C) and EAN-13 (the check digit worked out or checked) are
encoded in the shell and drawn on a canvas sized in device pixels, so every
module is a whole number of pixels: no grey edges for a scanner to misread.
QR codes come from the kernel's encoder (`POST /api/wallet/qr`, the same one
the lock screen's "If found" card uses, tested by decoding its own pixels).
The card stays white in the Ink theme. Passes go through Recently deleted;
Wallet is on the Kids profile's never list.

## Standby and staying awake

Several things can want the Kindle awake: a ringing alarm, standby on the
charger. `Kernel.Awake(who, on)` (`kernel/standby.go`) keeps a set of
holders and turns powerd's `preventScreenSaver` on while it is not empty,
so one letting go doesn't let the Kindle sleep under the other. That property keeps
an open Kindle from locking, not a locked one from sleeping: there each
`readyToSuspend` is answered with `deferSuspend 60` while anybody holds it
(`Lockscreen.react`, `TestHeldAwakeWhileLocked`; found 25 Dec 2026). While
`preventScreenSaver` is on, powerd ignores the cover and the power button
("Ignoring mag sensor"), so kosd also watches the cover (`com.lab126.hal`
`magSensorClosed`/`magSensorOpened`, `coverWatch` in `device.go`): a close
while held lets go of the hold and presses powerButton; powerd then follows
the opening cover itself, and at the unlock the hold goes back on
(`Lockscreen.coverEvent`, `TestCoverWhileKeptAwake`). Standby holds
it while the `standby.on` setting is on and the status says charging (checked
every 20 s, and at once on a settings change). The desk clock itself is the
shell's (`ui/js/standby.js`): every 30 s, and on each status event, `tick()`
shows it once nothing has been touched for `standby.after` minutes (not in
the Kids profile, not over a dialog or a ringing alarm), and hides it when
the charger comes out. It redraws once a minute and flashes every half hour.
With `standby.show = "wall"` (and the Wall not locked) `show()` launches the
Wall with `{stack: true}` instead and sets `KOS.standby.wall`; `hide()` goes
`back()` to what was open; leaving the Wall by hand clears the flag at the next
tick. `tick()` never shows anything while the Wall is the current app.
In the simulator `POST /api/sim/charging {on}` plugs the charger in or out.

**On the charger is `plugged`, not `charging`.** powerd's `isCharging` goes to 0
once the battery is full, with the cable still in. Standby, the battery saver,
the lock screen's clock and the battery report ask `Status.Plugged` (a power
supply other than the battery is online); `Charging` is only for the bolt in
the battery and the word "Charging".

## Night light

`kernel/nightlight.go`. The `nightLight` setting (`mode` off/sun/custom,
`from`, `to`, `warmth`, `level`, `ink`, `windDown`, `bedtime`, `windLevel`).
Each minute `NightLight.step` works out the phase: *wind* (from 30 minutes
before bedtime to the morning), *night* (sunset to sunrise from `sunTimes`,
NOAA's equations at the saved location, or from–to) or *day*. Leaving the day
it keeps the light, warmth and theme in kv `system/nightlight`; entering a
phase it ramps (10 minutes for night, 30 for wind-down, every 30 s) to its
light (never up) and warmth, and to Ink with `ink`; after the ramp a change
by hand stays. The morning puts back what was kept (the theme only if it is
still Ink). Nothing moves while an alarm runs. Wind-down's notice ("Time to
wind down", kind `winddown`) comes from `windNotice` in `Notify.raw`.
`GET /api/nightlight` gives `{phase, from, to, hasWarmth}` for Settings.

## Alarms

`kernel/alarm.go`. The alarms are Clock's kv `clock/alarms`
(`[{id, time, days, on, sunrise, level, label}]`, days 0 = Sunday, none = once).
`Alarms` steps at least once a minute from the wall clock: an alarm starts at
its sunrise (`ring − sunrise`), raising the front light with the square of
the time (dawn is slow) and the warmth from 24 to what it was; at the ring it
is at its level and the shell's alarm screen (`shell.showAlarm`, the `alarm`
event) shows until Stop (`/api/alarm/stop`, the light stays), Snooze
(`/api/alarm/snooze`, 9 minutes, no sunrise) or 30 minutes (the light goes
back). Rings since the last step still ring (the Kindle slept through), up to
30 minutes late; a once-only alarm turns itself off when it starts. They ring in the
time zone of Settings (`clock()`). Two in the same minute, or one while another rings:
each has its turn, and a sunrise into which another alarm rings goes on after it
(`aside`). While one
runs the Kindle is kept awake (`PreventSleep`) and its screen woken
(`screenWaker`: powerd's `powerButton`, untested on the device). The lock
screen's RTC wake-up includes `NextWake()`, also with the lock screen off, and
a `wake` power event pokes the loop (Go timers stop while the Kindle sleeps).
`/api/alarm/try` is a one-minute sunrise, then the light as it was.

### Times that are kept while the Kindle sleeps

Between two plain `time.Now()` Go counts with a clock that stands still while the Kindle
sleeps, and so do timers (`time.After`, `Sleep`). A forecast fetched at 23:00 was "minutes old"
at 7:00, and a wake-up that had come still lay ahead, so the next one was set too early or not at
all. A moment that is kept while the Kindle may sleep is therefore taken with `wall()`
(kernel.go), which carries only the clock on the wall, and its age is `ageOf(t)`, never
`time.Since(t)`: the forecast, the kept wake-up, snoozes, the dictionaries' list, the
Browser's last pages, the exchange rates, Gemini's limits, Receive, live apps, the lock
drawn in advance. What should count only the time awake stays with Go's own difference (the
watch over a hung page, a crash or Amazon's programs).

## App lock

`kernel/applock.go`. The locked apps are the `appLock` setting (`{apps}`); the
PIN is a salted SHA-256 in the secrets store under `appLockPin`. The list only
changes through `/api/applock/apps|off` with the PIN: `/api/settings` drops
`appLock` from a patch (a whole settings object put back can't touch it), a settings reset keeps it, and the Kids profile can't
reach any of it. A list with no PIN (a backup restored on another Kindle)
locks nothing. Wrong PINs wait like the Kids profile's (`appLock`, a second
`kidsGate`); turning App lock off starts the count again. The Self-test and
Welcome can't be locked.

**The PIN forgotten.** A file called `forgot-pin.txt` in the `kindleos` folder, put
there over USB (whoever has the Kindle in hand and a computer owns it), takes the PIN
away: `pinForgotten` looks for it when a PIN is checked, here and in the Kids profile,
and deletes it. The pad says after too many tries where this is written (Manual).

What a locked app holds stays out of sight: the lock screen draws none of its
tasks, events (`shownEvents`), habits or quote highlights; Notifications keep
its notices but say only "A task is due" / "An event is coming up"
(`lockedApp`, in `Notify.raw`). In the shell, `KOS.appLock` (`hasPin`,
`apps()`, `locked(id)`, `refresh`, `ask`) gates `shell.launch` with a
`ui.pinPad` (an app already in the stack doesn't ask again), Home's widgets
for it say *Locked* (each widget names its `apps`), Today shows one *Locked*
row for its section, and Find drops its results but still finds the app.

## The companion pet (item 75)

`kernel/pet.go` keeps it and answers for it, `kernel/petcare.go` is how it is looked after,
`kernel/petdraw.go`, `petprops.go` and `petboxes.go` draw it, and `ui/js/apps/pet.js` is its
room. Built so far: its look and room, and care and growing up. Its things, and its place in
the rest of the OS, come on top of the same files.

- **One state, reckoned by the clock.** `pet/state` in the store is everything it is: who it
  is (`kind`, `name`, `egg`, `hatched`), its five needs as they stood at the moment `at`,
  and what goes on (in bed since, in the tub since, ill since, what lies on the floor, when it
  has to go), its tastes as far as they were found out, what was done with it how often, its
  album and its growth marks. Nothing runs for it. `live()` works out at each look what the
  clock did since `at`: the needs fall by the hour (slower asleep, energy rises), and what
  happens by itself happens at its own moment in between (it wakes in the morning, dozes off
  on the rug half an hour after bedtime, has a nap when its energy is at the floor, goes
  where it stands when nobody took it in time). So it lives on while KindleOS is closed or
  the Kindle sleeps. Never further back than 14 days: by then every need has come to rest.
- **It never dies, and it never blames.** No need falls below 10 of 100; below 25 it says
  what it would like. Being ill is a cold or a tummy ache, has a cause the owner can see (left
  wet, too many treats), and passes by itself too. After a day or more away the first look is
  a hello, however it stands.
- **What it won't do is no error.** A full pet offered food, a sleeping one a ball: the
  answer is the pet as it is, with a line that says so ("Pip is full."). A request fails
  only when it makes no sense (a food nobody knows, no pet at all).
- **One mood at a time,** picked in a fixed order (`mood`): in the tub, what it is doing
  for a moment, a hello, glad, asleep, back from away, ill, what it needs, grumpy, its
  birthday, a wish, bedtime, night, calm. What it does is seen for six seconds, and the line
  about it ends at the same moment: a line about its tea never stands under the face of
  something else. The page counts them from when it has drawn the answer (`next`).
- **News waits for a look** (`news`, `heard`, petfriends.go). What happens while nobody need be
  looking (a guest who comes or goes, its own way back from a friend's or from the garden) is
  kept as a saying without an end, and gets its six seconds at the owner's next look into its
  room (`/api/pet` with a size, or something done from there); around the OS it is not said.
  Something done for the pet before that look is the newer thing, and the news gives way. A
  guest that came and went unseen is one line ("Momo was here, and brought 5 leaves."). When
  another Kindle's doing brings or takes a guest, the kernel says `{"door": true}` on the
  "pet" events, and a room that is being looked at looks again at once (pet.js).
- **`next`.** Every answer says in how many ms the look changes by itself (a level bar
  moves a step of 5, a mood ends, the day changes its age, the window turns to night). The
  page sets one timer for that and asks nothing in between; behind another page or a dialog
  it doesn't ask at all, and asks once when it is in front again. A calm pet at noon costs a
  request every twenty minutes or so, a sleeping one far fewer.
- **A look into its room** (a request with `w` and `h`) is also what notes that the owner
  was there: the hello after a day away, and the day's mark on the growth chart. A request
  without a size, as another page's widget will make, notes neither. (The album's picture
  of a new age is taken at any look: growing up needs nobody to watch.)
- **The state is read value by value** (`petRead`). A value of the wrong kind in it (text
  where a number belongs, after a restore from a damaged backup, or written by another hand)
  costs that value, in a list that entry, and never the pet: the kernel used to take one such
  value for "there is no pet" and offered the eggs again. `load` then brings the rest to
  sense (needs within their range, times not in the future, an album whose pictures have a
  number each, one growth mark a day).
- **Bedtime** is the owner's quiet hours (Settings › Notifications), else the night light's
  hours, else 21:00 to 07:00.
- **Its own taste and its own shape.** What a pet loves and turns away from comes from its
  kind and the moment its egg arrived (a hash): two of the same kind differ. The state keeps
  only which foods were tried; what the larder says under each is worked out again on
  loading, so it can never say "No thanks" under something the pet then eats. What it grows
  up to be at ten and at thirty days comes from what was done with it most (`petShapeOf`).
- **Routes.** `GET /api/pet?w=&h=` (the pet, its needs, the places in its room that can be
  touched, and the room as a picture of that many of the panel's pixels),
  `GET /api/pet/kinds?w=`, `/larder?w=`, `/album?w=` (each with pictures), `/growth`,
  `POST /api/pet/do {what, …}` (the list stands at the top of `kernel/pet.go`), and
  `POST /api/pet/clock {add, at, reset}`, which moves the pet's own clock for the tests: it
  answers only in the simulator and in a self-test's sandbox, a real Kindle says 404. Each
  change is an event `pet` for whoever else shows it.
- **The places to touch** come with the picture (`spots`: its head, its tummy, the lamp,
  what lies on the floor, each a box in the picture's pixels with what a tap does). The page
  lays a button over each; the kernel sees to it that none lies over another. A finger held
  on the pet picks it up; a finger moved over it in the tub rubs it.
- **The picture is one description.** A pet is drawn in a box of 400 × 440 and comes out as
  SVG text whose numbers are the panel's pixels. Every shape is written in those pixels:
  nothing in the picture is moved or scaled by the browser (no `transform`, no group).
  The Kindle's browser draws a tone's dots whole only so: inside a scaled group 19 % of a
  face's pixels came out grey on the Kindle's own picture, against 0.7 % of the floor, which
  stood unscaled (27 Dec 2026). The tones are four dot patterns (12, 25, 50 and 75 % ink)
  of two pixels a dot. The page shows the picture at its size divided by
  `ui.panelRatio()`: 1 on the Kindle, whose page is as wide as its panel whatever its
  `devicePixelRatio` of 1.8 says, and `devicePixelRatio` in the simulator.
- **A face says what is the matter.** The same unhappy face serves an ill pet, one that has
  to go and one with a wish, and its brows rise towards the middle: it asks. Only a grumpy
  one's fall there (`petInk.cross`). The owl and the ink drop, whose eyes are their own
  drawing, do the same with their lids.
- **What belongs to a mood stands beside the pet, never on it** (`marks`): the z of its
  sleep, a wish in its round thought, the "!" of one that has to go, a thermometer, the
  sparks of a glad one, dust. They are drawn round one point in the top right corner of the
  box, and `petMarkAt` (in `petboxes.go`) says for each kind at each age how far that point
  is moved so that six pixels of paper stay between a mark and the pet in any of its faces,
  which way a wish's two small bubbles lead to its head (or that there is no room for them),
  and where the dust and the marks of play stand. The table is measured, like the ink
  boxes above it, by kosd's own drawer: `KOS_PET_BOXES=write go test -run TestPetBoxes .`
  writes the file anew after a drawing changed, and a kind with no room at all fails the
  test. That is why an owl is drawn at 0.92 of the others' size (`petKindSize`): its tufts
  reach into the corner otherwise.
- **A portrait stands in the middle by all its ink** (`petInkBox`): the pet's own and the
  marks of its mood. An album's picture, which is a glad one with its sparks, stood 15 px
  low in its tile while only a calm one was centred.
- **Nothing that stands before the pet hides its face** (`petCoverOf`): its tub, its towel
  and its blanket each have a full height and a least one. A kind whose face sits low (the
  tortoise, the hedgehog, the ink drop) gets a lower one, a tub down to a basin, and where
  even that would reach its eyes it sits up behind it. `eyesTo` notes, as a face is drawn,
  how far down its eyes reach. The foam on the rim hangs before the tub where a face is low.
  The place to touch goes up with a pet that sits up.
- **The room takes what the screen leaves.** The page measures what stands under the room
  and gives the room the rest, between 0.36 and 0.82 of its width, so the page is one screen
  at every text size and never scrolls.
- **Leaves are counted at a look, never by a program that runs for them**
  (`kernel/petthings.go`). The pet's coins come from what its owner really did: a look into
  its room, reading, habits kept, a focus session, the journal, flashcards (`petWays`: what
  each gives, and how much a day at most), read from the same days the Habits app already
  reads (`habitDays`). `earn` runs on a look with a size, goes up to 14 days back and never
  before the day it hatched, and writes what it paid into `paid[day][way]`, so a day is paid
  once however often it is looked at, and a way that grew later in the day is paid the
  rest. Looking after it pays a leaf as it is done (`cared`), six a day. The look that paid
  says so once, in the pet's line and only in a quiet moment (`found`, never kept). Leaves
  end at 99 999 and are never taken away.
- **Its things** are one table (`petGoods`: 36 of them in 8 places, each with its price, a
  line, and the season it comes in, if any). `own` is what it has, `on` what is worn or put
  where (one a place), `toys` how often each was played with. `load` leaves of all that only
  what can be (`tidyThings`): a thing the shop knows, once; worn only what is its own, in its
  own place; no debt. The season is the month's, turned round south of the equator
  (`location.lat`). A toy is no thing to put on: it becomes a game in the Play menu, and
  every pet has one favourite game of the five (from its name and kind, like its taste).
- **A thing is one drawing in three places** (`kernel/petwear.go`): on the pet (drawn into
  its box, so the portrait still stands in the middle by all its ink), in its room, and as a
  tile of the shop. Hats, glasses and what goes round its neck are placed by each kind's own
  head, eyes and neck at each age. `petWearing` says what of it shows: nothing in the tub,
  and in bed only a nightcap. A wallpaper is a pattern of whole pixels under a name of its
  own (two pictures on one page share their names: the second one's wall showed the first
  one's pattern until each had its own).
- **Seen before it is taken.** `GET /api/pet/try?thing=&w=&h=` draws the pet with a thing on,
  or its room with it, or the pet at play with a toy, and changes nothing. `GET
  /api/pet/things?w=` is the shop and the wardrobe in one (groups, each thing with `owned`,
  `on`, `sold`, and its tile's picture when a width is given), `GET /api/pet/leaves` the list
  of its leaves day by day (60 days kept) and what brings them. `do` knows `buy`, `use` and
  `off` beside the care.
- **Its home has five places** (`kernel/petplaces.go`): its own room, the kitchen, the
  bathroom, the garden and the library. `where` in its state is where it was sent (nothing
  for its own room); `place(doing)` says where it is *seen*: an egg and a sleeper in its own
  room, in the tub, on the potty and at its teeth in the bathroom, eating in the kitchen, an
  ill one never in the garden, and else where it was sent. So a meal or a bath changes
  nothing that is kept, and afterwards it is back where it was. `do go {where}` sends it;
  `GET /api/pet/places` is the list for the page (name, a word about each, `here`). Its own
  things (wallpaper, rug, lamp, what stands on the shelf and at the window) are in its own
  room only, and so is the lamp's place to touch.
- **The garden's sky is the weather the Kindle already has**, never fetched for the pet:
  `sky()` reads `Weather.Cached()` (clear, cloud, fog, rain, snow, storm; snow lies when it
  snows or freezes in winter), and with none the garden shows its season and a sun or a
  moon, and says nothing of the weather. Stars are drawn only on a night known to be clear.
  In `-sim` and a sandbox the sky is what the test clock pins (`/api/pet/clock {sky, snowy}`),
  so a test never depends on the day's weather.
- **The library's shelves hold the owner's own books**: one spine for each file the Library
  lists (`petBooks`, the newest first, 120 at most), as thick as the file is large, as high
  and in a tone as its title makes it, so a book looks the same every day. The folder is
  read when it walks in and when the list of places is asked for, and kept for 20 seconds: a
  look at it reads no folder. Every third quiet line names one of the books.
- **A place stands clear of the pet.** Everything a place draws beside the pet goes through
  `p.side()`, and a test draws each place with and without its sides in ten shapes of room,
  every season, sky and hour: no pixel of a side may lie on the pet's marks, on what stands
  on the little table, or outside the picture (`TestPetPlacesStandClearOfThePet`).
- **Its collection fills by living with it** (`kernel/petcollect.go`). Nothing is counted
  twice: what it owns, tasted and played is read from what the state already keeps (`own`,
  `tastes`, `toys`, its age), and only four short lists are added, `been`, `skies`,
  `seasons` and `feasts`. `notes()` writes into them on a look (a `view` with a size, and an
  action done from the room): the place it is seen in, the sky when it is in the garden and
  the weather is known, the season, the day's feasts. `GET /api/pet/collection` gives two
  groups and fifteen rows `{id, name, have, of, found}` (83 in all): the names of what was
  found, and a count of the rest, never its names. `finds` and `findsOf` ride on every view.
- **Feast days are days of the calendar** (`feasts(t)`): `yours` (the owner's birthday,
  `do yours {day: "MM-DD"}`, kept as day and month only; 29 February is the 28th in a year
  without one), `its` (the day it hatched, each later year), `days` (every hundredth day
  together) and `newyear`. On one the face has `feast`, says the day's line whenever it
  wants nothing (a need, an illness, the night and new leaves come first), and on a
  birthday the scene's prop is a cake, in every place. `earn` pays the way `feast` (20)
  once for the day; the owner's birthday alone pays once in 300 days, so calling another
  day one's birthday brings nothing. `petKeeper.plain` puts the feast days aside: the
  kernel's test kernels, and the self-tests, sweeps and scenes through
  `/api/pet/clock {feasts: false}`, so nothing else depends on the day it runs on.
- **In the Kids profile the pet is looked after, not given away** (`petOwners`): `goodbye`,
  `name`, `unphoto` and `yours` answer 403 while the profile is on, and the page offers none
  of them. The feast line there congratulates nobody ("It is Ada’s birthday today!").
- **Goodbye** drops everything the app `pet` has in the store. The pet is in every backup
  like any app's data.

- **Around the OS it is a glance, never a visit** (`kernel/petaround.go`, `ui/js/petaround.js`).
  `GET /api/pet/glance[?w=N]` → `{pet, quiet}`: its name, kind, age, mood, `word` ("Content",
  "Hungry", "Asleep"), `line` (the sentence under its room), `days`, `together` ("Day 12
  together"), `asleep`, `egg`, `plugged`, `low`, `next`, and its portrait `w` pixels wide only
  when asked for. It reckons what the clock did meanwhile, as every look does, and that is all:
  nobody is greeted, no leaves come, nothing goes into its book, `seen` stays. So a widget
  can't keep a pet company by being on Home.
- **The shell keeps the last glance** (`KOS.pet`): `peek()`, `here(place)` (the pet when it
  has hatched and may speak there), `around(place)`, `watch(el, fn)` (at once, and again when
  it says something else, as long as `el` is on the page), `ask(cb)`, `changed()` (its page
  calls it on closing), `summary()` ("3 places", "Quiet"), `words.{focus, proud, habits, asks,
  weather}`. It asks the kernel again when `next` has passed, when what it has is five minutes
  old and somebody watches, or twenty seconds old and a page is drawn. Pages draw from what
  is known at once. A failed glance keeps the last one.
- **Where it may speak is settings**: `pet.quiet`, and `pet.today`, `pet.focus`, `pet.habits`,
  `pet.weather`, `pet.find` and `pet.journal`, all on as it comes (the Journal's was off until
  28 Dec 2026, when the owner said "it can speak everywhere"). Home is the widget list, the lock
  screen is `lockscreen.widget = "pet"`. `KOS.pet.around()` is false for all of them in Quiet,
  when the Companion is app-locked or hidden, and in a Kids profile it was not picked for.
  A new place gets its switch in Settings › Companion and a line in `PLACES`. The watchers
  are told on both ways a setting changes (the kernel's `settings` event and
  `KOS.settings.onChange`): the App lock's PIN is known a moment after its list, and only
  the second of the two comes then.
- **Find's page is its page: "Ask <name>"** (`ui/js/petask.js`, `shell.openFind`). There is
  one page, not two: with `KOS.pet.here('find')` its title, its field's hint and the empty
  page are the pet's, and a line of the pet's (`.ask-says`, its portrait at 2.4 rem beside
  it) stands between the field and the rows. Without a pet nothing of this is drawn and
  Find is as it was. What the pet adds is in `KOS.petask`, all of it rules, none of it a
  model:
  - `parse(text, now, weekStart, name)` → a question about the owner's own things, or
    `null`: `{kinds, from, to, label, words, who, agenda, due, done}`. Kinds are Find's group
    names; a day is one of some twenty ways of saying it (`time()`), read as the one that
    has been when the question looks back ("did I", "last", or a kind that is written,
    marked or read) and as the next one otherwise. A sentence that begins like a job
    ("remind", "add", "set", "start"…) is no question. Plain words are no question either:
    they are Find's.
  - `look(q, add, finders)` → `{kind: count}`. Events, tasks, notes, the journal,
    highlights and the books read are looked through here, by day (an event on each day it
    happens, `calendarUtil.eventsOn`; a task by its due day, a done one by `doneAt`; a note
    by the day it was written or changed); the other kinds go through Find's own finders,
    filtered by group. At most `MOST` (20) rows a kind, the count is of all. `add` returns
    `false` for a row the App lock or the Kids profile keeps back, and such a kind counts 0.
  - `subject(text, name)` → `{kind: 'define' | 'about', what}`; `answer(sub, again)` asks
    the dictionaries of this Kindle (`KOS.dict.look(…, true)`: never Wiktionary) or its
    Wikipedia pack (`/api/wiki/search?offline=1`), keeps the last 24, and returns `undefined`
    while it waits: the page is drawn once, when the answer is there. `more(sub)` is the row
    that opens the Dictionary, which may go online.
  - `talk(text, glance)` → what it says to "hello", "how are you" and the like; asleep it
    says so, and the looking goes on. `says(o)` → its line for everything else.
  - `elsewhere(text, name)` → the rows "Search the web" (with Wi-Fi) and "Shall I ask
    Claude?" (with a way in `KOS.ask.ways()`), group `Elsewhere`. They are rows to tap and
    nothing more: the assistants' chats take `params.draft` and write it into their field,
    unsent. Not under a command, not under a question about the owner's own things, never
    in a Kids profile.
  The order in `run()`: a command that is certain wins; then talk; then a question; then a
  subject; then plain words, with the dictionary asked quietly for a single word that found
  nothing at all. The Kindle's own model (`KOS.understand`) still offers its Do row, except
  the deeds that would only repeat the question (agenda, tasks, find, define, wiki) or add
  something nobody asked for.
- **Find's rows are made in one place** (`KOS.find.row.{task, note, sketch, event,
  journal}`, `KOS.find.dayOf`, `.around`), so that an answer of the pet's and a plain search
  show a thing the same way. Each of the five opens its thing alone (`only: true`): one Back
  is the results again.
- **Its card on the lock screen** (`lockPet`, `drawPetCard`): the bottom card's place, 160
  high instead of 96 (`cardLift` moves what stands above it), its portrait at the left drawn
  by `svgRasterTones` (a `<pattern>` fill becomes its own 2 × 2 dots, pixel for pixel, never
  a flat grey: E-Ink has no grey to give), two lines beside it. Asleep at night; by day it
  keeps the place in the book in progress (`nowReading`), else a line of watching; an egg
  says so. Never a wish: its mood is drawn calm there. Nil (an empty card) with no pet, in
  Quiet, with the Companion app-locked, and whenever an alert, the morning brief or the found
  card has the place. It is drawn in `render`, with the clock's own wake-up. The other
  styles write its line where the quote stands.
- **The two ends of the day on that card** (`petDayEnds`, `dayAhead`, `dayDone`, `petWake`;
  settings `pet.morning`, `pet.evening`, both on). In the owner's morning (`morning()`: the
  first alarm before noon or `lockscreen.briefFrom`, until noon) its line is "Good morning!"
  with the weather when one is known, and the line under it the day ahead as the morning
  brief would say it (`lockBrief.ahead()`: "09:30 Dentist · 3 due"). From 20:00 to 04:00 the
  line is the day by its weekday's name with what was done (`dayDone`: tasks ticked by
  `doneAt`, minutes of `focus/log`, reading, habits, a journal page), and under it the day to
  come. By the weekday's name, not "today", because a card drawn at eight is still on the
  glass after midnight. Asleep it says only that, and the lower line stands. A day with
  nothing is "a quiet day"; with every app it could tell of behind the App lock it claims
  nothing and the card is as ever. `lockPet.fits()` drops whole facts from the end until the
  line fits, never half a word; the one-line styles use `single()`, which adds the day
  ahead after the morning word when both fit. With the morning brief on, the morning is
  the brief's. Wake-ups: with the live clock on, none of its own; with it off `wakeSeconds`
  takes `petWake` beside `briefWake`, so at most three a day (the morning's start, noon,
  20:00), and none when the card isn't shown (another card, Quiet, app-locked, an egg, both
  switches off). `GET /api/pet/card` gives the two lines as they would be drawn, for the
  Self-test.
- **It helps by small jobs, and every change is shown first** (`ui/js/commands.js`,
  `ui/js/pethelp.js`). "focus 25", "add milk" and "good night" are commands like the others
  (`KOS.commands.match`), each with a `says` that the pet speaks over its Do row; nothing
  runs before the tap. A command a child's Kindle doesn't offer is filtered out before the
  pet's line is made (`offered` in `shell.openFind`), so it never says "Shall I?" over
  nothing. "good night" opens `KOS.pethelp.goodNight()`: `night(cb)` gathers
  `{changes, facts}` from `/api/alarm`, `clock/alarms`, quiet hours, the pet's glance and the
  light, and the sheet (`ui.sheet`, class `tall`) shows each change as a row with a switch
  and the facts as sentences. An alarm and quiet hours start switched off: lasting things
  are never switched on by default. The yes runs what is ticked, in order, the lock last,
  and keeps how the switches were left (`pet/night`).
- **Its suggestions are rules, one a day, each once** (`kernel/petsuggest.go`; routes
  `GET /api/pet/tip`, `POST /api/pet/tip {what: "show" | "done", id}`). Six kinds
  (`petTipKinds`: an early day without an alarm, a task three days past its day, a habit a
  day short of a week, the book in hand left lying, a kept journal a week without a page,
  no backup for two weeks with the daily one off), each with one place it opens
  (`petTipPlaces`; the Self-test opens every one). `tip(show)` gives the day's: the first
  in order that was never shown, not of yesterday's kind where another kind has something
  (an early day is exempt), and the same one all day. What was shown is kept in `pet/tips`
  (`{day, id, kind, done, shown}`), at most 200 ids, the oldest forgotten; it leaves with
  the pet. None from an egg, asleep, in Quiet, app-locked, of a locked app, or of an app a
  Kids profile doesn't have. The only place it is shown is the empty "Ask <name>" page
  (`shell.openFind`: asked once a page, drawn once, in place of the empty state, with the
  row "Not this kind again", which sets `pet.suggestKinds.<kind>` false). Settings ›
  Companion › Suggestions has `pet.suggest` and a switch a kind. The test clock holds them
  back (`/api/pet/clock {tips: false}`, which `ST.pet.given` sends), so a test of something
  else finds the Ask page the same every day.
- **The charger and the battery are words only** (`powerNow`, `powerLine`): on the Kindle
  from `/sys/class/power_supply` (no powerd asked: a look would cost three programs), kept
  30 s; in the simulator the simulated ones; a test pins them (`/api/pet/clock {power:
  "plugged" | "low" | "fine" | "none"}`). Said only in a quiet moment (`Said % 3 == 1`),
  after its needs, its feast and its place. Low is 15 % and under, off the charger.
- **It reads along** (`kernel/petread.go`, `bookwho.go`, `bookquiz.go`; `ui/js/apps/reader.js`
  › "the Companion reads along"; `ui/js/petaround.js`: `read`, `keepWord`, `round`,
  `words.chapter`). Nothing runs for it: the reader says what was read, and the rest is
  reckoned when it is looked at. `petState.Read` (`petReading`) holds pages, minutes, the
  minutes of the last 120 days, the level, the book in hand, the finished books with a note
  each (200 at most) and the words (300).
  - *Counting.* `walked()` in the reader counts a page where the pace took it for reading
    (150 to 5000 letters a minute, under 1.7 pages at a step, under five minutes): flowing
    text by letters, a book of pages by its place on the page (`pageWalked`: a PDF page that
    is two screens high is half a page a screen). `POST /api/pet/read {path, title, author,
    pages, minutes, percent, left}` at ten pages, when the book closes and once on its last
    page; at most 60 pages and 180 minutes a report. It is sent for every hatched pet, also
    in Quiet and behind the PIN. `GET /api/pet/read[?skip=N]` is the page: `now`, `streak
    {days, forgiven, today}`, `week`, `pages`, `minutes`, `level {name, next, to}`,
    `finished`, `words`, `quizzes`, `next` (its idea from the Library, when nothing is in
    hand or the book in hand is at 90 % and more).
  - *The streak* (`petStreak`) forgives one day in seven when the day before it was read.
    Days read in the Kindle's own reader or in KOReader count through the reading log
    (`reading.go`); the simulator's made-up history counts for nobody.
  - *Who is who* (`GET /api/pet/who?path=&part=&u=`): names by rules from the text **up to
    the place and no further** (`part`, and `u` letters into it in UTF-16, −1 for the whole
    part; the reader's `readTo()` gives the last whole line on the screen). A tally of what
    was read is kept for the open book (`whoKeep`) and goes on from where it was; a long
    book answers `{next, of}` after `whoTime` and is asked again. A name counts when it
    stood three times, twice inside a sentence, or twice with a title. Somebody has a title,
    speaks or does what only somebody does (`whoSaid`), or has a first name that also stands
    alone; two capitals with a place's word (`whoPlaceFirst`, `whoPlaceLast`: "Port Erin",
    "Baker Street") are a place. Each has `n`, `first`, `last` (the sentence, its part and
    place) and `with`.
  - *Questions* (`?quiz=1&from=&seed=`): up to five from the chapter's own sentences, of
    three kinds (`who`: a name left out; `word`: a word left out; `first`: which of two
    sentences came first), with `where` to read it. A line that comes again and again in
    the chapter, word for word or all but a word, is not asked about (`quizAlike`: seven
    of ten words the same): of a refrain, neither came first. `POST /api/pet/who {right, of}` books
    the round: 3 leaves for the first of a day (way "quiz").
  - *Words* (`/api/pet/words`): `{add: {w, g, from}}` from `ui.words`' new `looked` option
    (only where "Reading along" is on); `?ask=1&seed=` gives a round of five with three
    meanings each; `{asked: [{w, right}]}` books it (known at three right); `{forget}`,
    `{forgetAll}`, `{cards, deck}` after the shell has written the Flashcards deck.
  - *The round of questions* is one part for both (`KOS.pet.round(page, {asks, where,
    done, again, leave})`): the answers in a boxed list with a mark's cell (`endCls:
    'chev'`), "Right." or "Not this time.", Next only after an answer.
  - *Under the page* (`pet.foot`, on as it comes since 28 Dec 2026): `seatIt()` asks one portrait for the seat's width
    when the pet's look changes, never one a page; `footLeft()` writes the way back, the
    Companion's word at a chapter's end (`footWord`: the long one, the short one, or the
    chapter's name: never cut) or the name, in the room the right side leaves.
  - *Settings*: `pet.reader` (on), `pet.foot` (on, only with `pet.reader`). The kernel's
    `settings` event reaches the shell's watchers at once.
- **Its games are played in the page, and kept by the kernel** (`ui/js/petgames.js`,
  `kernel/petgames.go`; item 75, part 7). Eight games with turns, each a page of its own
  in the pet's app (`KOS.petgames.open(ctx)`, from Play's last row): rock paper scissors,
  noughts and crosses, pairs, catch, guess the word, hide and seek, fetch, the riddle of
  the day. The page holds a game's turns and nothing else; the kernel is asked twice, for
  what may be played (`GET /api/pet/games`: `can` and `lively` are its sentences when it is
  asleep or too tired to run, `level` 0–4 from its age, each game with its record, today's
  riddle, where it hides) and when a game is over (`POST /api/pet/games {game, result,
  score}`: `won`, `lost` or `draw` from the owner's side). The answer's `say` is the only
  word about the result, the kernel's: it never gloats and never blames.
  - *Nothing moves and nothing waits on a timer.* A tap changes a key or a line; two cards
    that are no pair and the throws to remember stay until the next tap ("Go on", "Ready").
  - *How well it plays is its age* (`petLevel`): a baby by chance, a wise one by the whole
    game (noughts and crosses is searched to the end, each position's worth kept;
    its first nought needs no search). In pairs its memory is the share of the cards it has
    seen that it still knows. Chance is `Math.random`; a test lays the next numbers down
    with `KOS.petgames.rig([…])` and reads a game's hidden side with `peek()`.
  - *A game is worth a leaf*, three a day at most (the way `games` in `petthings.go`), and
    does what play does: fun, closeness, a little rest. A score has a top the kernel knows
    (`Most`); anything above it is refused, so a page cannot write itself a record.
  - *Hide and seek is a state, not a page* (`hide {app, clue, since, looks}`): it hides in
    one of the apps its owner may open (never a locked one, and only where it has a clue;
    the clue never names the app), the shell tells the kernel each app that is opened
    (`KOS.petgames.looked(id)` in `openApp`), and a message says whether it was there. Its
    room is empty meanwhile (`petScene.Away`), care is refused with its own sentence, the
    fifth wrong look or "Call out" ends the game, and after 30 minutes it is simply back
    (`endHide`), nothing counted. No timer runs for it: the half hour is reckoned when
    somebody looks.
  - *The riddle is the calendar's*: one a day from a list of old ones, three answers, the
    same on every Kindle that day; `riddle` and `riddlePick` keep the day's answer.
  - *The Store's games ask through the SDK* (`KOS.pet.who`, `KOS.pet.played` in
    `ui/sdk/kos-sdk.js`; `store/README.md`): Chess plays it as the first opponent at
    `[1, 1, 2, 3, 4][level]` of the kernel's engine, 2048 and Sudoku have it look on
    (a word for a new biggest tile from 64, a number finished) and give a hint in its name
    that fills nothing by itself. A game counts once, whatever is taken back afterwards.
    Without a pet, and in a KindleOS without `KOS.pet`, each game is as it was.
  - *A boxed line stands by its ink* (`boxLine`, `across`): the count in a game's box, the
    letters of the word and the clue are `ui.mid` spans, moved across with `ui.midAcross`
    once they are on the page, as every lone line in a box in the OS.
- **Its diary is read off its saves, and a day is written once** (`kernel/petdiary.go`;
  `GET /api/pet/diary[?before=]`, `POST {tear}`; item 75, part 8). Nothing is noted while
  it happens: `load()` keeps what the state looked like (`petWas`), `save()` compares
  (`diaryNote`) and adds to the day's note in the state itself (`s.Today`: counts and up
  to 24 things told apart), so the diary costs no write of its own. The first save of
  another day writes the day before down (`diaryClose` → kv `pet/diary`, 400 pages at the
  most), and a page never changes after that. Sentences are rules with a few wordings
  each (`diaryText`, `petDiaryPick`: never the same one two days running), four to a day
  and one to end it; a Sunday's page ends with a letter. "On this day" is the page of a
  week, a month and a year ago. A torn page is remembered as torn (`s.TornDay`, 60 days),
  so that day is not written again. A child reads and tears nothing.
- **What it knows about its owner is one page** (`kernel/petknows.go`; `/api/pet/knows`).
  Three kinds of line: what Settings say (name, quiet hours, the place of the forecast),
  what it noticed by counting (`noticed`, in `save()`), and up to 200 sentences its owner
  told it, kept word for word (kv `pet/knows`). Struck out means not used any more
  (`p.struck(kind)` is asked wherever such a thing would be used), and a told sentence or
  a birthday is gone for good. `?q=` finds told sentences by a shared word, for the Ask
  page (`ui/js/petask.js`: "remember that …", "what do you know about …"). The page is
  the owner's: 403 in a Kids profile.
- **A talk is answered by rules, and the model ends a sentence** (`kernel/pettalk.go`; `GET`,
  `POST /api/pet/talk`; the page in `ui/js/pettalk.js`). Each day is a key (kv `pet/talk-<day>`,
  120 at the most, 300 lines each). `hearing()` gathers all an answer is made from into a
  `petHears`; `answer()` (`petwords.go`) goes through, in this order: what is heavy
  (`petHardThings`, `talkDarkEN`: a person's own words, no model, nothing noted), the small
  sentences (`petManners`, `petListens`, `petTalks`: a pattern, what it says, keys to tap), its
  own self (`petSelves`), what it was told to keep, its views, what the Kindle does better, a
  day still to come (`planned`), short answers (`short`), what was said, turned round and
  asked about (`echo`: "You start work at 5. How is that for you?"), and a few words that are
  a thing (`piece`). Only then the two lists of `petLost…`, which mean that it got hold of
  nothing: over 436 sentences typed as people type them none ends there. `petWhole` and `petMeant` make
  hurried words whole first ("im gonna", "u", "lol").
  - *The model* (`talkModel`, the setting `pet.talkModel`) gets a sentence that is already begun
    ("I think lighthouses are") and ends it (`Begin` in the helper's "say", `kernel/tiny/serve.go`). `petSpeaksWell`
    looks at what came: a name, a number, a word about the owner, a loop or nonsense is thrown
    away, asked for once more, and then a sentence of KindleOS's own is said. An opinion is
    kept (kv `pet/mind`), so that it thinks the same tomorrow. The page shows the line as
    "thinking" and asks again; the event `pet {talk: {line}}` says that it is done.
  - *What may be said of somebody* comes from the list or from today's talk (`saidOf`), never from
    the model; and a sentence it was not to keep, or that was struck out, is not dug up from
    the talk either. One it asked about and nobody answered (`petHears.open`) it says back,
    says that it isn't kept yet, and asks again (`notYet`); struck out on its page, the open
    question ends too (`talkShut`).
  - `kernel/testdata/pettalk.txt` has every sentence with what it was taken for (PET_WRITE=1 writes the marks again: read the diff).
- **It is curious, by code** (`kernel/petcurious.go`; `GET /api/pet/ask`). One question a day out
  of the list or about something that had its day (kv `pet/asks`: what was asked, how it was
  taken, what has a day); "Not now" is two weeks, "Don't ask that" for good. `petToldIn` finds
  the sentence worth keeping, `Shall I remember that?` keeps it on a yes. `pet.sees.<what>` are
  the switches of what it looks at: notes and the journal are off as it comes.
- **It lives beside its owner without waking anything** (`kernel/petlife.go`). `lifeLook` finds
  news when somebody asks how it is (ten minutes apart at the least): the sky, an app that was put on, a habit's
  round number, a finished book, a birthday. `company` is its own day by the half hour, for the page
  beside the clock (`standby.js`, `show('pet')`); `peek` its head for a widget's edge
  (`KOS.pet.overEdge`); `petByClock` its figure on the lock screen, drawn with the clock that is
  drawn anyway; `note` the one it leaves in the Journal, kept with the pet and never in the
  owner's text; `story` "Our story"; `minds` what it makes of somebody in a book. Its button in
  the top bar is a kind of `KOS.live` (`companion`), which gives way to every other.
- **Its voice is a row to tap, and never a cloud** (`kernel/petsay.go`; `GET
  /api/pet/voice`, `POST /api/pet/say`; `KOS.ask.pet` in `ui/js/ask.js`, the Ask page in
  `shell.js`). The setting `pet.voice` is `rules` (as it comes), `kindle` or `computer`;
  a model that is not there, a sleeping pet and a Kids profile fall back to the rules,
  with the reason in `why`. `say` builds a card of the pet (name, kind, age, mood, the
  day and the hour) as the system text and asks the AI door (`aiAsk{Kind: "pet"}`): the
  answer is a job like every other (`/api/ai/jobs/<id>`), shown whole sentences at a
  time with who wrote it. What its owner told it goes only into the Kindle's own
  model's card, never the computer's, and nothing of notes, books or the calendar goes
  to either.
- **A visit goes through the known Kindles' door** (`kernel/petfriends.go`;
  `/api/pet/friends`, `/api/pet/cards`; `/peer/pet` on the listener of `peers.go`, so
  each call carries the key the two agreed on when they paired). `visitGo` asks the other
  Kindle (`{what: "visit", name, look}`, 8 s) and only then sets `s.Visit`; over there
  `guestCome` sets `s.Guest`, gives 5 leaves and posts a notification. Only a name and a
  look cross (`petWire`: kind, age, shape, what it wears), and what comes in is checked
  against what this Kindle can draw (`clean`). No timer runs: `endVisits` in `live()`
  brings it home when somebody looks after the hour, needs don't fall meanwhile, care is
  refused with its own sentence, and its room is empty (`petScene.Away`, as when it
  hides). Each side keeps a postcard (kv `pet/cards`, 40; `petPair` draws the two, their
  ink centred on whole pixels) and a line for the diary. Once a day (`s.VisitDay`).
  The self-test's second Kindle has a pet of its own (`peer` tool: `pet`, `petstate`,
  `petclock`, `petvisit`, `pethome`).
- **A goodbye keeps it for 30 days** (`kernel/petaway.go`; `goodbye {sure, keep}`,
  `callback {who}`, `/api/pet/away`). With `keep`, every key of the app `pet` is copied
  into kv `petaway/list` before the app is dropped (twelve at the most, the newest
  first); `callback` writes them back when nobody lives here, and the pet comes home well
  (needs at 80 or as they were, no illness, no mess, at home), says so, and its diary
  notes the days (`home:<n>`). Whoever is past 30 days is dropped the next time the list
  is read: nothing runs for it. `{forget}` lets one go at once and is the owner's (403
  in a Kids profile); a child may call one back. Without `keep` a goodbye is for good,
  which is what the tests' own goodbyes are. `petaway` is a kv app like any other, so a
  backup takes it along.
  Two pages show the list, with one set of words (`KOS.pet.garden` in
  `ui/js/petaround.js`: `list`, `back`, `stay`, `ago`, `left`, `count`, `name`): the
  Companion's first page and Settings › Recently deleted, where it has its own heading
  under the bin's apps, is left out of Empty, and is hidden behind the App lock.

## What this Kindle has

`kernel/can.go`: `Status.Can` in `GET /api/system` says `{light, warm, sensor, pen, buttons,
bluetooth, cellular, color, width, height}`, asked once when kosd starts (powerd's
properties, the key bits of `/proc/bus/input/devices`, the light sensor's files, `btfd`, the
`wan` service, the model's name, FBInk's size of the panel). The shell asks `KOS.can('warm')`
and leaves out rows, commands, tiles, words in Find and parts of the manual
(`<!--if warm-->…<!--end-->` and `<!--only light-->` in `docs/MANUAL.md`) the Kindle has no use
for. The simulator plays seven Kindles: `KOS_SIM_KINDLE=basic-8`, `basic-11`, `pw11`,
`pw11-warm`, `oasis`, `scribe`, `colorsoft` (also for `tools/scene.js` and
`tools/page-sweep.js`), and the self-test's tool `play-kindle`. Only the Kindle
11th gen (`basic-11`, the one the simulator plays by itself) was ever seen for real. The
name comes from the model code in the serial number (`kindleCodes` in `device.go`).

## Reports

`kernel/report.go`, `ui/js/report.js` (Settings › Support): a bug, an idea or a feature becomes
an issue in the private repository KindleOS-reports. `preview` writes the text, the page shows
it, `send` sends that very text by its id. What KindleOS adds is `facts()` and nothing else;
of the log only lines on a list of known harmless ones go along (`knownLog`), and only when
the switch is on. One every five minutes, at most five waiting, kept in
`config/reports.json`. The key (a GitHub token that may only read and write that
repository's issues) is in `report.key` at the top of the project, never in git; the build
puts it in scrambled (`kernel/reportkey`, `-X main.reportKey=`). Scrambled is not secret:
somebody who takes KindleOS apart can find it, and then read and write reports; that is why
the page says to leave out what is private. Without the file, Support shows the public page
instead. The simulator and the self-test write into `data/reports`.

## Self-test

`kernel/selftest*.go`, `ui/js/apps/selftest.js`, `ui/js/selftest/` (its
README is the runner's manual).

**The sandbox.** `POST /api/selftest/start` builds a second kernel
(`NewKernel(<root>/cache/selftest/run-*, sim)`) with a recording device (every
front light, Wi‑Fi, refresh, lock, exit and reboot call is logged, nothing
happens), its own token, and its own listener on a free 127.0.0.1 port. It
serves the real `ui/` with every `ui/js/selftest/*.js` added just before
`KOS.shell.boot()`; the different port is a different origin, so even the
shell's localStorage is separate. A second listener serves stand-ins for
kosbridge, Gemini, Open-Meteo (weather and places), the GitHub API, a WebDAV
folder, an `.ics` feed, an article, an EPUB and Wikipedia, and logs every request. The
sandbox reaches them through `k.ext`/`k.endpoint(name, default)`, the one
switch for outside addresses. Its Store registry is a local file listing every
app in `store/apps` (the release zip ships them as `kindleos/store/` for this
alone, so the Kindle runs every Store app suite too; apps the user installed
are added) plus
`com.kindleos.selftest`, preinstalled at 1.0.0 and offered at 1.0.1, whose page
calls every SDK function. A sandbox can't start another; it stops after 20
idle minutes or `POST /api/selftest/stop`, and its folder is removed.

**Coverage.** Routes are registered through `routeMux`, which records each
path and counts calls (`GET /api/selftest/coverage`, Receive's phone routes
included). In the page, the runner wraps `ui.tap` and `ui.hold`: every control
gets a key (`<app> › <label>`) when it is seen on screen and is marked when
used; text fields count once typed into. `01-expect.js` wraps
`KOS.shell.launch`, every widget's `render`, every Find source and
`KOS.claudeTools.read|change`. The app turns everything left over into
failures of the Coverage suite. `TestEveryRouteHasASelfTest` catches a new
route or kernel check that no suite calls, before anyone runs it.

**The run.** Tests are queues of steps (no promises on the Kindle); the
runner's state lives in the sandbox's localStorage, so a test that reloads the
page (restore, reset) continues in its `after`. Kernel-side checks
(`POST /api/selftest/kernel/<id>`: the lock screen cycle and every style at
every screen size, automatic backup and push, battery saver and log, Stay on
top, status events, feed refresh, KOReader, Receive from a phone) run in Go
against the sandbox. Device checks (`/api/selftest/device[/<id>]`) run on the
real kernel: `auto` ones on their own, `ask` ones ask what you saw, `person`
ones need you (lock and unlock), `leave` ones leave KindleOS and finish when the
shell says hello again (results kept in `cache/selftest-device.json`). In the
simulator every device check is skipped with the reason.

**On the computer.** Everything below runs on throwaway copies, each with a port of its
own (`tools/free-port.js`, which writes down what it hands out: two copies with one port
photographed each other's pages). Each copy and each browser's profile is a folder in the
computer's temporary folder that its tool removes at its end; a browser that is still
closing holds it, and the folder stays. So every such tool first calls
`tools/temp-clean.js`, which removes what an earlier run left: only folders these tools
make (by the beginning of their names), only what nothing touched for three hours. Six days
without it had left 1165 folders, about 40 GB (28 Dec 2026). By hand: `node
tools/temp-clean.js [hours] [--dry]`.

- `tools/sim-parallel.js "Suite" "Suite 1/3" "~words"`: suites side by side, a suite in
  parts, or the tests whose name matches.
- `tools/function-cover.js run|go|report DIR`: which functions of the pages and the kernel
  nothing has run. What it can't see has its reason in `tools/function-why.txt`; the list
  must be empty otherwise. 24 Dec 2026: 5,134 of 5,143 and 1,491 of 1,508, and a reason
  written for each of the rest.
- `tools/page-sweep.js`: every page, dialog and sheet it can reach by tapping, in any look
  (`--scale=1.4 --big --serif --theme=ink --data=none|long|lots --offline`), each measured:
  centring and gaps by the drawn ink (`--pixels`), words cut off, things over each other,
  what can't be reached by scrolling, and words that don't stand out. It also reads the
  lines as they fell: one word or number in two lines, a lone last word, a line that begins
  with a dot or a space, the system's own words cut with "…", a word broken in the middle
  over two lines, a time whose colon isn't lifted and a field's gray hint that is cut. Before each screen everything the
  last tap changed or added is put back (what comes from the network stays). `scene.js` takes
  pictures of a scripted place (`--all` prints every gap it measured; a scene with `weigh:
  true` takes none but cleans the page's memory and counts what is left, and `--kept` adds
  what is held without being on the page, by its top part: "2 x div.page.home (245 in it)"
  says who to look for; `tools/scenes/` holds
  the places the sweep can't get to by tapping: locked apps with the PIN page, the running
  Kids profile), `contact-sheet.js`
  puts them on sheets to be looked at (`--changed=DIR`: only the screens that differ from an
  earlier sweep's, the most changed first; always with `--beside`, the old picture next to
  the new one: a page laid out wrongly looks like a page made that way until the two stand
  side by side), `sweep-table.js` keeps `docs/SWEEP.md`.
- `tools/check-names.js`: every bold name in the Manual stands on a page of KindleOS.
- `tools/storm.js`: thousands of random taps, swipes, keys and returns with a seed, so a
  fault can be had again; `--leaks` opens and leaves every app for hours' worth and
  watches what stays.
- `docs/BREAK-IT.md` lists what a person could do to break KindleOS, and the test of each.
- `kernel/standin_test.go`: a stand-in Kindle for the Go tests (`sysRoot` for its /proc and
  /sys, scripts that answer as its programs do, a D-Bus of its own).

## Remote testing (the lab)

`kernel/lab.go`, `kernel/touch_linux.go`, `ui/js/lab.js`, `ui/js/drive.js`,
`bridge/lab.go`, `bridge/labcli.go`.

```
 your computer                                   Kindle
 kosbridge lab <cmd> ──loopback──► kosbridge :8018 ◄──GET /lab/next (long poll)── kosd Lab.Run
                    (hook secret)   queue, waits  ◄──POST /lab/result ──────────── does the job
                                                                                   │ "lab" event {rid, op}
                                                                     ui/js/lab.js ◄┘ POST /api/lab/reply
```

- **The link.** The Kindle asks, like `kosbridge dev`: while `lab.on` and
  `lab.until` (now + 4 h, or + 8 or 12 h with `{on, hours: 8}` or `12`, kept as `lab.hours`; set only
  by `POST /api/lab`, and never honoured beyond the hours it was turned on for) hold, not in the Kids
  profile, and paired, `Lab.RunCtx` long-polls `<bridge>/lab/next` with the
  bridge token and posts each result. Nothing listens on the Kindle, so its
  firewall doesn't matter; over USBNetwork the same protocol runs on the USB
  link. `/lab/run`, `/lab/await`, `/lab/stage` and `/lab/status` on the bridge
  answer only on loopback with the hook secret, so the Kindle's token can ask
  for work but never give any. While it is on, `Awake("lab")` keeps the Kindle
  awake and `Power.Tick` leaves the Wi‑Fi alone; every command is logged.
- **Commands.** Kernel-side: `facts` (status, build, screen size, awake
  holders), `log`, `kv`, `screenshot` (`grabScreen`: fbgrab, or the
  simulator's stand-in; a caption with the theme and the open app),
  `touch`/`swipe` (`injectTouch`: multitouch protocol B events written to the
  device in `/proc/bus/input/devices` with `ABS_MT_POSITION_X`, mapped from
  screen pixels through `EVIOCGABS`; `lab.touch.swap|mirrorX|mirrorY` correct a
  turned panel; the simulator plays them in the shell as mouse events),
  `lock [wake]` (or `lock stay=1`: locked, but awake and answering), `wake`, `device` (the self-test's device checks), `install`,
  `restart`, `syslog` (the Kindle's own log), `jobs`, `stock`, `cpu` (what is busy, and
  how fast the processor runs), `proc pid=` (what one program is waiting for), `lipc`
  (lists what a service has, reads or sets a property, or sends an event as it does), `fresh`
  (the page begins anew, see "The page's memory"). An injected touch names slot 0
  first: two fingers at once leave the panel at a higher slot, and touches from the lab
  then reached nobody (23 Dec 2026). `shell` goes to the page: the kernel publishes a `lab` event with a
  `rid`, `ui/js/lab.js` does it with `KOS.drive` (the self-test runner's own
  find / label / textIn / events, moved to `ui/js/drive.js` so both find a
  control the same way) and answers `POST /api/lab/reply`.
- **How fast it is.** `pace` (`kernel/pace.go`, `ui/js/pace.js`, `bridge/labpace.go`) does
  everyday things ten times over (Home, Back, a section, Quick settings, a letter, a page of a
  book …) and watches the screen's own memory: from the tap to the first change, and until it
  rests, with the number of bursts it was drawn in. The table is kept as a file; `against=` lays
  it beside an earlier one. `slow [over=50]` lists kosd's own answers that took long.
- **A real touch is seldom.** `touch`, `swipe` and `pace by=glass` write to the touchscreen's
  own device. Twice in 185 such taps the Kindle's screen server (Xorg, Amazon's) ended with a
  segmentation fault, right after a tap that followed another within some 60 ms (29 Dec 2026).
  Amazon's watcher starts it again, and restarts the whole Kindle after some of them; after
  three such ends `injectTouch` refuses. `shell op=tap`, the self-tests and `pace` without
  `by=glass` never touch that device.
- **Install.** `kosbridge lab install` stages a release zip or a `kindleos/`
  folder (only `ui/`, `bin/`, `store/`; never `token.js`). The Kindle reads the
  manifest, fetches only the files whose SHA-256 differs from its own, checks
  each, and hands them to the swap script that an update uses too (see "KindleOS
  updates itself"). Its verdict is reported to the bridge as `<job id>.done` by
  whichever kosd runs next. The simulator fetches and checks, and replaces nothing.
- **Pictures.** `kosbridge lab screenshot` saves `NNN-name.png` and its caption
  (`NNN-name.json`) in the bridge's `lab/<date>/`; `kosbridge lab sheet` turns
  the folder into `index.html`, a contact sheet for the person to look at.
- **Tests.** `kernel/lab_test.go` (a stand-in bridge), `bridge/lab_test.go` (queue, guard, staging, the CLI against a
  fake Kindle), and the Self-test suite's Remote testing test, where the
  sandbox's own lab loop gets commands from the stand-in kosbridge
  (`lab-job` tool) and the sandbox's shell answers them.
- **The hang watch** (`kernel/hangwatch.go`). A working shell asks
  `/api/events` at least every 25 s. When KindleOS is in front, unlocked, not
  woken in the last 3 minutes, and has not asked for 3 minutes, kosd ends its
  browser and the crash watch starts KindleOS again (2026-12-21: at 160% text
  the old `inkOf` kept the shell busy for minutes). Test: `TestHangDue`.
  It comes before the watch over Free memory (`stock.go`): that one starts Amazon's
  programs again when KindleOS gives no sign of life without them, which costs half a
  gigabyte. It waited one minute, so a page that was only busy got them beside it, and
  the Kindle ran out of memory (29 Dec 2026). Now it waits one minute right after a
  program was stopped, and five otherwise (`patience`): by then the hang watch has
  begun a hung page anew. After the framework was stopped `clearPopups` takes away a
  message of its that lies over KindleOS.
- **The pixel audit** (`tools/pixel-audit-collect.js` in the page,
  `tools/pixel-audit.js` on the PC; `_lab/audit.sh`, `_lab/auditall.sh`).
  The collector lists every visible control (switches, checks, segments,
  steppers, buttons, chips, tiles, app icons, keys, the tab title…) with its
  border and, for text, its capital and baseline metrics; its last kind,
  `box`, is whatever else has a frame, a ground of its own or a cell round
  one line or one drawing (a list of kinds only finds what somebody thought
  of: a game's flags, the forecast's pictures); the audit reads
  the lab's picture and reports the gaps round each control's drawn content
  (top/bottom, left/right) where they differ by more than 2 px (bordered) or
  3 px (borderless; 4 for text). It also measures an icon beside its words and
  the gaps: repeated rows and columns, the room inside bordered boxes, the
  page's two sides, headings, square dark corners in round frames. In the
  simulator, `page-sweep.js --pixels`, `key-ink.js` and `SIM_AUDIT` use it on
  a throwaway copy dressed by `tools/kindle-font.js` (the fonts' place in their line,
  and no caret in text that can't be selected, as on the Kindle). Standing rule: the simulator is not proof;
  centring is proved on the Kindle's own pictures.
  What it had to learn on 27 and 28 Dec 2026, each first measured on the picture by hand: centred
  words on several lines are judged line by line, by the middle one of them (a line that ends in a
  comma has its ink to one side, and the widest line on the left need not be the widest on the
  right); a letter that ends on the last column of a frameless block is a letter, not a border; a
  label's baseline is looked for up to 6 rows above the reckoned one where it holds a degree sign
  (Mono's bold ° is drawn lower at the page's size than it is measured), and the row of the round
  letters' overshoot under the feet is passed over. A flag of the audit is a claim to check on the
  picture: four of this night's nine were its own.

## Shell APIs shared between apps

| API | What it does |
|---|---|
| `KOS.shell.launch(id, params, {stack: true})` | Opens an app on top of the current one, so Back returns to it (Today uses this). Without `stack`, launching closes the current app first. Notes takes `{id, only}` (open that note; `only` skips the list), Sketch takes `{open: id}` or `{attach: {note, title}}` (a new sketch page for a note), also with `only`. |
| `ui.toast(msg, {action, onaction, ms})` | A toast with one action button (*Undo*): 5 seconds, the button hides it and runs `onaction`; a new toast replaces it. `ui.toast(msg, ms)` as before. A plain one leaves with the next tap (0.9 s after it came at the earliest). |
| `ctx.show(page)`, Back | The page under it keeps its place: when it is back, the shell puts its scroller where it was, also when the page draws itself again on `onShow` or a little later (up to four seconds, until a finger touches the screen). Nothing to do in an app; what scrolls is `page.scroller`, not `page.body`. |
| `ctx.onEnd(fn)` | What an app began for all of its pages, a listener above all, ends here: it runs once, when the last page of that opening has gone. A page's own `onClose` is no place for it where an app can open straight at one thing (a task from Find, the Companion's talk): the page behind is never shown then, so it is never closed, and its listener keeps it for good. The suite *Shell* opens every app, every section of Settings and every such way three times and asks who still listens (`ST.nobodyStays` in `87-rest.js`). |
| `KOS.shell.holds(el)`, the event `shown` | A page that lies under another one is not in the document, so "not in the document" is no proof that it has gone: `holds` says whether the page `el` stands on will come back. `shown` comes a turn after each page is put on the screen. `KOS.pet.watch` and `KOS.forecast.watch` use both: covered, a watcher is kept and told nothing; back, it is told once what changed. |
| `page.form()` | A page made with `ui.page` that has fields and a button that keeps them: `ctx.show(p.form())`. The shell notes what is in it as it opens (`begin`) and asks *Leave without saving?* when it is left by hand with something else in it (`unsaved`). `ctx.back()` (saved, deleted) and `{sure: true}` don't ask. An update waits for it, 10 minutes at most. |
| `ui.moved()`, `ui.secondTap(e)`, `ui.tapSeen()` | The double-tap guard: something else has just come up; is this tap the second of a double tap, on a place that changed under it? The kit, the shell and the keyboard call them. The 400 ms count only while the page is at rest, not from the move itself: the Kindle draws a list of forty rows for longer than that, in the turn of the move and in the turns after it (rows, measured words, the paint; a list asked of the kernel comes later still), and the second tap, kept waiting, opened the row under the finger (28 Dec 2026, twice: the first mend counted from the first turn after the move). After a move a look is taken every 40 ms: one that comes when it was due found the page at rest (the Kindle's come 0 to 1 ms late then), one that comes 60 ms late or more found it at work and the rest begins anew; the guard ends when the page has rested for 400 ms in one piece, or after six seconds whatever happens. `ui.tapSeen()` says what the guard knew at the last tap with a place: a test's words when one got through. |
| `KOS.like(value, def)` | The value if it is of the kind the default is, else the default; lists lose what isn't one of theirs. `kv.get/peek` and `settings.get` do it with their default, so a list of an older version never stops a page. The kernel's half is `sameKind`. |
| `KOS.saving()` | Is anything still on its way to the kernel? |
| `KOS.events` and the ten seconds | The Kindle's browser ends a script that runs for about ten seconds, in the middle and without a word (no `catch`, no `finally`; asked of the Kindle on 28 Dec 2026: a loop of 8 s came back, one of 12 s did not). So the page asks the kernel for its next events *before* it handles the ones that came (`poll` in `kos.js`): a handler ended that way no longer leaves the page deaf. `KOS.events.watch()` runs every 20 s and takes a line up again that has been quiet for a minute and a half, from where it was; an older line's late answer is passed over, so nothing is heard twice. `KOS.events.asking()` and `.lose()` are for the test (Storage, "The page's line to the kernel"). |
| Next turn first | Whatever repeats sets its next turn before it does its work, so that work which throws, or which the Kindle's browser ends after ten seconds, doesn't stop it for good: the page's line to the kernel (`KOS.events`), a clock told every minute (`KOS.time.everyMinute`; a clock put right tells each listener for itself), the Clock's seconds, the Claude page's and the chat's questions for the next part of an answer. Tests: Storage, "The page's line to the kernel" and "A clock told every minute goes on after its listener threw". |
| A Home tile fits itself when it is on the page | `KOS.widgets.fill` can't measure a tile that isn't on the page yet; `renderHome` asks every tile for `box.kosFit()` in the turn Home is put there. Fitted a turn later (until 28 Dec 2026), the screen could be drawn in between with a word broken in two. Test: Widgets, "A word of ten letters". |
| Where a word is on the Kindle's screen | `ui.inkSpan(el)`: the ink of an element's one line of words, as the screen paints it. The Kindle's canvas keeps 1.8 pixels for each of the screen's (`ui.canvasOwn()`), and its pages are laid out in whole pixels (`ui.wholeLayout()`): see `docs/DESIGN.md`, "centred across by its ink". The judge is the Kindle's own picture: `tools/pixel-audit.js` looks at a tile's word by itself. |
| The bar and the sheet follow the status | `drawStatus` (`ui/js/shell.js`) runs for every word of the Kindle about itself (the kernel's "system" event, twice a minute and at once after a switch). It fits the bottom bar's favourites anew when the status changed its width (the battery's figures or the Wi-Fi sign: `sb.fitLen`), and `qsFollow` writes an open Quick settings sheet's second line and its Wi-Fi tile's sign (`data-ic`) again. The tile's black is the switch and stays the finger's. |
| An icon's box | `ui.boxOf(el)` (`ui/js/ui.js`): where an element stands on the page, an svg too. The Kindle's browser answers with an svg's drawing where it is asked for the svg's box (`getBoundingClientRect`), so a page that puts a picture on a row's middle by that answer puts it there by its ink. There a plain element of the same name, class and size takes the picture's place for the moment of the measure. Weather's `level()` (the week's pictures, bars and arrows between their row's two lines) asks it; the self-test's `ST.icBox` is the same for the tests. `ui.boxOf.lies` is what the browser was found to do (null: ask again). Found 28 Dec 2026: the rain cloud and the storm stood 1 to 2 px off the other days' pictures on the Kindle. |
| A line of facts | `ui.line(el, text)`: facts with " · " between them, each whole on its line (`factsWhole`), the dot kept with the fact before it by a space that doesn't break (`ui.dots`), a time's colon lifted (`ui.put`). A line with a hyphen in it is built fact by fact (a hyphen lets a line end too), **from what `ui.dots` made of it**: built from the plain words it began a line with its dot (Settings' card, 28 Dec 2026). |
| A step's time in one turn | The self-test's runner (`ui/js/selftest/00-runner.js`, `next`) times each step's own work: one the Kindle's browser ended is a failure by its name ("was ended by the browser in the middle"), one that came back late (over 6 s on the Kindle, over 400 ms on a computer) is named in the test's notes. A step measures one font or one number; a loop over many is a step each. |
| A new look, drawn once | A change of theme, font, icon style, text size, larger targets or one-hand mode sets the page's classes and its letter size at once, and draws once in the same moment's next turn, however often it changed (`lookSoon` in `shell.js`): the whole-pixel shapes and the colon's place measured, the open page's pager or Home, the bottom bar. Each change used to do all of it at once: 2.6 s on the Kindle for a font it hadn't measured, and five in one turn were ended by the browser's ten seconds. `shell.looks` counts the draws (test: Storage, "Quick settings changes"). |
| `KOS.exact(json)` | What a page sends arrives letter for letter. The Kindle's browser rewrites a request's body into composed letters (NFC): "o" and the accent U+0301 left as U+00F3, so the path of a file named with such a sign arrived as another, and the file "wasn't there": no delete, no rename, no beam, and what was kept under its path was kept under another (asked of the Kindle itself, 28 Dec 2026: sent `6f 301`, the kernel got `f3`; a path in the address is left alone; of 18,000 characters sent one by one it changed 565, each into what Unicode's NFC makes of it, and no other: `_lab/helpers/probe-rewrite.js`). `KOS.api` passes every JSON body through it: the combining signs, the letters of scripts that join (Indic, Hangul's single letters), the few signs the browser swaps (Å, Ω, Greek with oxia, the CJK doubles) and everything outside the first plane go as JSON's own `\uXXXX`, plain ASCII that nothing rewrites; é, ã, Greek, Cyrillic, CJK and kana stay as they are. The SDK has the same. A body of plain text (a file's content) is sent as it is. Test: Storage, "What a page sends arrives letter for letter". |
| `KOS.sendLeft()`, `kv.again(key)` | What the kernel couldn't take (away for a moment, a full disk) is noted in localStorage (`kos.kv.~left`, `kos.settings.left`), stays in the cache, and is sent again before that key is next read and when the service is back. |
| `kv.get` while a write is on its way | Gives what was written, not what the kernel answers: it may have answered from before it (a task ticked, To-Do left and opened again at once: the tick was gone, 24 December 2026). `KOS.storage.get` in the SDK does the same. |
| A Store app closed while it writes | The SDK sends one write per key at a time and names each to the shell (`save`, `saved`; up to 200,000 characters). What isn't written when the frame goes, the shell writes itself (`finish` in shell.js), and the app opened again at once waits for it. (A game's move, then Home at once on a busy machine: the move waited behind another write and went with its page, 24 December 2026.) |
| `ctx.front(page)` | Is this page the one in front? An answer from the network that comes late opens nothing over something else. |
| `KOS.time.set(offsetMs)` | Another time zone, or the clock put right: the one way to change the offset. Everything that runs with `everyMinute` does so at once. |
| event `day` | Midnight, or the clock set: `KOS.events.on('day', fn)`; a page takes it off again in `onClose`. |
| `ui.need(field, msg)` | What a page's button says when something is missing: the message, the field in sight, the cursor in it and the keyboard open. |
| `ui.prompt(title, {value, placeholder, ok, max, message, type, multiline, check}, cb)` | A question with a field. `check(value)` returns what is wrong with it, or nothing: then the dialog stays open with what was typed and says it in bold where the message was. `cb(null)` on Cancel. |
| `ui.glue(text)`, `ui.lastTwo(text)` | Words that stay on one line (a name, a runner's time); and the last two short words of a sentence, so that none stands alone. The space after a dash stays a plain one: no line begins with a space. |
| `ui.fitBoxes(el)`, `ui.fitButtons(row)` | Writing boxes as high as their text, after a change of font or size; and a row of two buttons whose words don't fit in halves gets 36% and 60% (`.btn-row.uneven`). |
| `ui.dots(text)` | The space before each " · " becomes one that doesn't break, so no line begins with the dot. `ui.h`'s `text` does it by itself; text set with `textContent` calls it. Comparing in a test: `ST.norm`. |
| Pictures that don't come | A listener for `error` on the whole page: an `img` without an `onerror` of its own gets the puzzle icon (in an app's box) or class `nopic` (a thin frame). The Browser and News put the picture's words there (`span.nopic-w`). |
| `KOS.reader.open(ctx, path, title, opts)` | Opens a book in KindleOS's reader. `opts.file`: opened by its file's name (Files), so the book's own title takes its place, and Recent books too. |
| `KOS.util.quote(text)` | The text between “ and ”, with the marks inside it turned into single ones. For every text of a book that is quoted (a highlight, a sentence, a marked passage). The kernel's twin is `quoted` (lock screen, a highlight sent). |
| `KOS.pet.read(report, cb)`, `.keepWord(w, meaning, from)`, `.round(page, opts)`, `.words.chapter(g, n, end, short)` | The reading companion's shared parts (`ui/js/petaround.js`): what was read goes to the pet; a word looked up is kept where "Reading along" is on; one round of questions with answers to choose from; its word at a chapter's end, long and short. |
| `KOS.util.undoList(before, after)` | → `fn(current)`: the current list of `{id}` items with one change taken back (added items go, removed ones return in place, changed fields, nested objects too, go back) while other changes made meanwhile stay. |
| `KOS.todoUtil.ticked(before, r, redraw)`, `KOS.habitsUtil.ticked(before, after, habit, on, redraw, day)` | The toast after a tick by hand (To-Do, Today, the Wall, Habits): *Done*, *Done. Next: Fri*, *Not done*, *Checked in [for 12 Dec]*, *Check-in removed*, each with Undo, which saves the list put back and calls `redraw(items)`. Claude's ticks have no Undo (they were approved). |
| `KOS.kvForget()` | Drops every cached kv value (call it after the kernel's data was replaced, like a restore, before reloading). |
| `KOS.claudeTools` | `read(tool, args, cb)`, `change(tool, args, cb, onAsk)`, `isChange(tool)`, `names()`: Claude's KindleOS tools on the Kindle side. |
| `KOS.noteLinks` | `linksIn(body)`, `byTitle(items, title)`, `backlinks(items, note)` (with the line each link is on), `renameLinks(items, old, new)`, `displayTitle(note)`. |
| `KOS.shell.morningToday()` | True when *Start with Today* is on, Today is installed and it's before noon. Checked at boot and when the Kindle unlocks on Home. |
| `KOS.commands` | Find's *Do* row (`ui/js/commands.js`): `match(text)` → at most one `{icon, title, sub, app, run(done)}` for "timer 10", "dark"/"light"/"high contrast", "task … friday !", "note …", "light 8"/"light off", "wifi on/off", "lock", "refresh" and sums ("(3+4)/2", parsed, never `eval`). `run(done)` calls `done(message)` to toast and clear the box, or opens the app stacked (Back returns to Find). `parseDuration`, `parseDue`, `calc` for the self-test. The Kids profile gets only commands for its own apps; a locked app's command still shows (it only adds). |
| `KOS.find.register(fn)` | Adds a Find provider: `fn(term, add)`, with `add({group, icon, title, sub, app, params})`. |
| `KOS.find.row.task(t)`, `.note(n, term)`, `.sketch(s)`, `.event(e, day)`, `.journal(day, entry)`, `KOS.find.dayOf(ymd)` | Find's own rows for the owner's things, and its way of saying a day ("Today", "Tomorrow", "Yesterday", "Sun 27 Dec"). Use them instead of building a row for a task or a note again. |
| `KOS.pethelp.goodNight()`, `.night(cb)` | The helper's "Good night" (`ui/js/pethelp.js`): `night` gathers `{changes: [{id, icon, title, sub, on, run}], facts}`; `goodNight` shows them in a sheet and does only what is still switched on at the yes. A new thing for the night is one more entry in `night`. |
| `KOS.petask.parse(text, now, weekStart, name)`, `.look(q, add, finders)`, `.says(o)` | "Ask <name>" (`ui/js/petask.js`): a question about the owner's things read by rules, looked up, and said in a line. A new kind of thing becomes askable by its Find group's name in `KINDS`. |
| `KOS.cats` | Home's categories as the user has them (setting `homeCats`, a LIST: settings merge objects): `list()`, `apps(id)`, `of(app)`, `put(app, id)`, `add`, `rename`, `remove`, `move`, `reset`, `ask(cb)`. |
| `ui.slider(value, {min, max, step, icon, label, format}, onchange)`, `ui.level(title, value, opts, onchange)` | A level to slide; the same under its name, with the level in words. `el.put(v)` moves it without telling anybody. |
| `ui.longList(page, into, count, row, {head, cls, top})` | The rows of a list that may be very long: `row(i)` makes row i as the thing is now, `head(i)` the name it stands under. Up to forty are drawn as they are; more stand in blocks of twelve that have their rows only near the screen. Every list whose length the owner decides uses it. |
| `KOS.live` | What is going on, in the bar at the top (`ui/js/live.js`): `add({id, name, app, also, icon, off, kids, get(now)})` makes a new kind of it (it gets its switch in Settings by itself; its default stands in `storage.go`, `live`); `ai.set(id, {app, title, state, open})` and `ai.clear(id)` are an answer whose chat was left (`aichat.js` › `AWAY`, `claude.js` › `follow`: it is followed without drawing, and a change it asks for waits for its chat); `soon()` says that something began or ended; `list()` is all of it now. `page.setLive(el, told)` puts the button before the page's own ones where the title keeps all its words; elsewhere `shell.liveMark(icon)` stands beside the clock at the bottom. Drawn only when its words change: whole minutes, the last minute in tens of seconds. |
| `KOS.tone` | Contrast (`ui/js/tone.js`; the setting `contrast`, 1 to 5, 2 as the styles are written): `step()`, `apply()`, `cls()`. The Kindle's browser knows no CSS variables, so a step changes the few greys where they stand in the style sheets; what is no grey (bold words, thicker lines) is in os.css under `body.c3`, `.c4`, `.c5`. `t-contrast` still stands on the page at Paper with step 5. The Store's apps do the same with the same lines (`ui/sdk/kos-sdk.js`; `tools/check-css.js` holds the two alike). A theme "contrast" from before 29 Dec 2026 becomes paper and 5 when the settings are opened (`oldLook`). |
| `KOS.face` | The Companion's icon (`ui/js/icons.js`): `KOS.icon('pet')` draws the animal that was chosen (`pet-fox`, or `pet-egg` while it is one) if there is a drawing for it in `KOS.icons`, else the general one; locked or in Kids, always the general one. `of(kind)` is the name of an animal's icon, `now()` of the one worn, `wear(kind)` changes it where it stands on the page (each such svg carries `data-face`). Who lives here comes from `petaround.js` (`KOS.pet.wears(kind)`) and is kept in the page's own store (`kos.face`), so Home is right from its first drawing. |
| `ui.soon(box, icon, title)` | "Opening…" on a page whose text is on its way, only when it takes longer than a moment. |
| `ui.pour(box, parts, done)` | A long text without the wait: the first screens at once, the rest behind them. → `{all(), stop()}`. |
| `KOS.pet.here(place)`, `.watch(el, fn)`, `.words`, `.around(place)` | The pet outside its room (`ui/js/petaround.js`): one line where it has to do with what the page is about, drawn from the last glance. Ask `here('yourplace')` and show nothing when it is null: Quiet, a locked Companion, an egg and nobody are all in that. Never a dialog, never a timer of its own. |
| `KOS.pet.sorry(err, title, again, icon)`, `.overEdge(…)`, `KOS.pettalk.go()` | What stands on a page of the Companion's that didn't come: with nobody living here it says so and offers the choice, instead of a *Try again* that can't help. Its head over the edge of a widget (Home). A talk with it, from anywhere: Back leads to where one was. |
| `ui.composer(page, input, send)`, `.words(text, short)`; `ui.hintFits(input, short)` | A chat's writing box; what its empty field says, and what it says where that doesn't fit (a name of 24 letters at 140 %): a hint is never cut. |
| `KOS.forecast.at(f)`, `.now()`, `.watch(el, fn)`, `.sky(code)` | The saved forecast read for this hour (`ui/js/forecast.js`). Never show `kv weather/last` as it is: it says what was true when it came. `at` drops the hours and days that have passed (by the place's own clock, `f.offset`), turns the units into those of Settings, and from an hour on takes every figure from the hour's forecast (`f.old`: one kept by a KindleOS before 25 Dec 2026, which knew the wind, the humidity and "feels like" only for the moment it came); null when it says nothing about now. `watch` calls back at once, when the hour turns and when a newer one comes, for as long as `el` is on the page. |
| `KOS.forecast.day(f, date)` | One day of it by the hour, from midnight, in the units of Settings: `{date, now, today, units, day, hours}`. An hour has `temp`, `code`, `rain` (%), and, in a forecast since 25 Dec 2026, `feels`, `wet` (mm or inches), `wind`, `gust`, `from` (degrees) and `hum`. |
| `KOS.time.of(ms)` | A moment that was kept, as the clock on the screen tells it. (`new Date(ms)` goes by the Kindle's zone, not the one in Settings.) |
| `KOS.sky(f, night)` | A forecast's icon, with the moon at night where the day has the sun. |
| `KOS.widgets.register({...})` | Adds a Home widget (`id, name, icon, description, open, render(box)`). `everyMinute: true` for one that shows a time of day: Home draws it again with each minute (the World clock stood still with Home left open). |
| `KOS.calendarUtil` | `occursOn(ev, d)`, `eventsOn(events, d)`, `upcoming(events, n)`, `timeRange(ev)`; `hours(ev)` ("09:30 – 10:00" by your clock, or "All day") and `often(ev)` ("Every week"), which Find writes too. |
| `KOS.habitsUtil` | `currentStreak(hb)`, `bestStreak(hb)`, `weekCount(hb)`. |
| `KOS.journalUtil` | `promptFor('YYYY-MM-DD')`, `moods`. |
| `KOS.readingUtil` | `cached()`, `fetch(cb)` (`/api/reading`, cached in localStorage), `progressLine(b)`, `progressShort(b)` (Home tile), `streakText(rep)`. |
| `KOS.highlightsUtil` | `cached()`, `fetch(cb)` (`/api/highlights`), `toReview(s)`, `reviewLine(s)`, `attribution(clip)`. |
| `KOS.todayUtil` | `summary()` (events, due tasks, habits left), `tasksToday()`. |
| `KOS.todoUtil` | Repeating tasks: `repeatName(r)`, `nextDue(item, today)`, `tick(items, id, done, today)` → `{items, task, next}` (ticking off a repeating task adds the next one, with `next` pointing to it; unticking it the same day takes it back while it's open), `dueWords(ymd)`, `dueLine(item)`. To-Do, Today and Claude's `complete_task` all tick through it. `repeat` is `daily`, `weekdays`, `weekly`, `biweekly`, `monthly`, `yearly` or `after:N`; `rday` keeps a monthly or yearly task's day of the month. |
| `KOS.commands` | Find's commands and what understands them: `match(text)`, `parseDue`, `parseTime`, `parseWhen("dentist friday 10:00")` → `{due, time, end, rest}`, `quickAdd(text)` → an event, a task or a note with `add(cb)` and its undo (Today's field, To-Do's line). |
| `ui/js/pick.js` | `ui.pickDate`, `ui.pickTime`, `ui.dateField`, `ui.timeField`: the month and the clock face to tap. No page has a date to type. |
| `KOS.city()`, `KOS.setCity(result, cb)` | The name of your city (empty while none is chosen), and choosing one as `ui.citySearch` gives it: the clock's time zone goes along, unless you chose one yourself in Date & time. |
| `ui.lists(root)` | After text from outside went into the page: numbered lists get the room their numbers need (`n2` from ten points on, `n3` from a hundred). `ui.markdown` does it by itself. |
| `ui.adder(placeholder, add)` | A line to add something with, and its **+**. |
| Page actions | `{icon, label, onclick, on, off, yields}`: `on` is black, `off` gray and without effect (Undo with nothing to undo); one that `yields` goes into the ⋯ menu first when the bar is short. `more` is always drawn last. |
| `ui.closeSheets()` | Puts away what a tap beside it would. `shell.launch` calls it: a sheet never stays over the next app. |
| `KOS.zones` | `byId(id)`, `page(ctx, {title, on, first, onpick})`: the list of time zones (World clock, Date & time). |
| `U.deg(n)` | A temperature with a real minus sign; `degText` in the kernel does it for the lock screens. |
| `KOS.bin` | Recently deleted (kv `bin/items`, newest first, 30 days, 500 at most): `put(app, item, title, extra, cb)`, `putAll(app, items, titleOf, extraOf, cb)`, `list(app)`, `restore(entry, cb)` (re-reads the app's list from the kernel, adds the item unless its id is there, puts `extra` back: a sketch's thumbnail), `forget(id)`, `empty(app)`, `left(entry)` (days), `foot(app, el, also)` (the *Recently deleted · N* button at a list's end), `merge(local, stored)` and `stale(app, el)` (an app shown again adds what was put back). Apps: notes, todo, calendar, sketch, habits, wallet, cook, cards. |
| `KOS.notify` | `items()`, `unread()`, `fetch(cb)`, `onChange(fn)` (returns a remover), `icon(item)`, `line(item)` (an event's line says how soon, worked out now), `open(item)` (marks it read and opens its app stacked), `dismiss(id, cb)`, `clear(cb)`, `readAll(cb)`. |
| `KOS.shell.openNotify()`, `KOS.shell.setDot(on)`, `KOS.shell.dotShown()` | The Notifications page; the dot by the bar's clock. |
| `KOS.shell.systemCtx(id, name)` | A context for a system page that isn't an app (`__find`, `__notify`): Back and the stack work as for apps. |
| `KOS.ui.put(el, text)`, `KOS.ui.times(text)` | Writes a text into an element, or gives it as HTML, with the colon of every time in it ("18:38", "1:02:45"; not an address's port, not a MAC address) in `<span class="tc">`, lifted to the middle of the figures by `ui.liftColons`, which measures the font once and again when it changes. `ui.h`'s `text`, titles, rows, menus, toasts and widgets use it; code that writes a time by itself does too, never `textContent`. `textContent` reads it back unchanged. Store apps: `KOS.times(text)`. The page sweep reports a time written past it ("a colon not lifted"). |
| `KOS.ui.line(el, text)` | A line of the system's own words that may change while its page is open (a row's gray line, "Saved at 20:05", "in 50 min"): the same writing the first time and every time after (colons lifted, each fact whole, no last word alone), and no redraw when nothing changed. `ui.row` writes its second line with it; an app never writes such a line with `textContent`. |
| `KOS.ui.wholeShapes(rem)` | Switches, knobs, tick boxes and dots in whole pixels for this text size, the inner shape an even number smaller than the outer (style `whole-px`). The same style holds what the font asks for: how far its capitals stand below the middle of their line, for rows (title, gray line, value), titles in their black strips, tables of web pages and class `mid`; in Mono also the room above and below each control's words (`monoRules`). `shell.js` calls it with the root's size. |
| `KOS.ui.lowPx(rem, size, weight, line)` | How many pixels a font's capitals stand below the middle of their line (above: less than 0), at that very size of letters (`size` rem of `rem` px, on a line of 1.35 or of `line` px): a browser fits a font to whole pixels, each size its own way. For Mono's buttons and keys. |
| `KOS.ui.page({…, short, name, swap})` | `short`: the title for where the whole one has no room beside its buttons. `name: true`: the subtitle is a name and may be cut while most of it shows (the system's own words are whole or not there). `swap: true`: a subtitle without room takes the title's place. |
| `KOS.ui.facts(list)`, `KOS.time.dateLong(d, year)` | A line of facts between "·", each whole on its line ("150 ml milk"); a long date, with its year when asked for (`true`) or when it is another one (`'other'`), never broken in two. |
| `KOS.ui.midAcross(list)`, `KOS.ui.hint(long, short)` | Words in a row of cells centred across by their own ink (Weather's hours: a ° fills less of its room); a search field's gray hint, or its short one where the whole one, measured in the page's own letters, has no room. |
| `KOS.ui.mid(text, bold)`, `KOS.ui.tableRule(where, pad, family)` | Words of their own in a cell, on its middle by their ink (class `mid`, `mid-b` for bold ones): one rule a font, nothing measured word by word. The second is the rule for the cells of a table in a font of its own (a book's), as text for a style. |
| `KOS.ui.rowsOf(font, sample)` | The rows of pixels a text fills at its own size, `{up, down}` from its line: what `inkOf` measures to a fraction, as the screen really shows it. The bar's battery takes its height from it. The Kindle draws no letter under 20 px on a canvas, so the canvas is made smaller, never the letters. |
| `KOS.ui.inkCentre(el, sample)`, `KOS.ui.inkOf(font, sample)` | Optical centring: measures where a font's glyphs really draw (on a canvas at 4 px per CSS px and no wider than its words, every other column read, each font kept in localStorage `kos.ink`: measured once, 53 ms after the first on the Kindle; a third argument `true` measures anew and keeps nothing, for a check) and nudges `el` with `top` so its ink, not its line box, sits on the middle. Descenders and Q/J's tails are left out of the sample: titles centre on capitals and x-height. The bar's clock and battery %, tab titles use it; see `tools/ink-measure` for checking screenshots. Figures beside letters are left out too (serif ones hang). `ui.inkAcross(el, within)` does it from left to right. |

**Note history.** When a note's editor closes, the note is kept as a version
in kv `notes/hist-<id>` (`{at, title, body}`, oldest first, the last 20), unless
it matches the last one; a note with no history gets its first version when it
opens. Restore keeps the text it replaces as a version first. History stays
while the note is in Recently deleted and is deleted with it when the bin lets
it go (deleted now, emptied, after 30 days).

**Notes links and sketch pages.** A link is the text `[[Title]]` in a note's
body, matched to a note's title without regard to case; nothing else is stored, so
links can't fall out of step with the text. Backlinks are found by reading every
note, only when a note is opened, saved or previewed, never per keystroke (500
notes take about 1.5 ms on a desktop; expect tens of ms on the Kindle). A rename is applied when the
renamed note's editor closes, never while typing: the title passes through
prefixes like "B", "Bo" on the way to "Bob" and could match another note. A
sketch page is a sketch with `note: <note id>`, so deleting the sketch removes it
from the note. Deleting a note keeps its sketches and clears that field.

**Sketch papers.** `paperShapes(paper, W, H, item)` in `ui/js/apps/sketch.js`
describes a paper once, as lines, boxes, dots and labels in the sketch's own
coordinates; `drawPaper` draws that on the paper canvas (under the strokes, so
the eraser, which cuts only the stroke canvas, never reaches it) and on
thumbnails, and `paperSvg` writes it into an SVG export. Papers: `blank`,
`lines`, `grid`, `dots`, `check`, `cornell`, `week` (its first day kept in the
item as `week`, from setting `weekStart`) and `music`.

**What comes from outside** (`kernel/answers.go`). Every answer of a server is read to
its end or not used (`readAnswer`: half of one is an error), a web page where data
belongs is the Wi-Fi's own sign-in page (`isPage`, "This Wi‑Fi asks you to sign in
first"), JSON of another shape is refused (each app looks at the field it needs), and
nothing of it is kept. `netWords` turns the system's words into a sentence. Weather asks
one question at a time and gives its answer to all who wait.

**A server that says no.** `saidNo{who, status}` is the error for an answer with an
error's number: its words say who answered and what to do ("… has had too many
questions for now"), and `writeErr` sends the number along as `refused`, so a page can
tell it from having no Wi-Fi. A message that ends in "…" is taken away by what it waited
for: the page, the sheet or the dialog that opens (`awaited` in ui.js).

**Data that isn't as it should be.** `inWords` takes the path out of a file's error;
`ageOf` counts a mark from the future (the clock was wrong) as very old; a data file
that isn't JSON is put beside itself as `.corrupt` (`KVStore.whole`); whoever reads a
value, judges it and writes it back uses `KVStore.PutIf`, which writes only while the value is still
what was read (a page may have written in between), and for a list of things with ids `KVStore.PutItems`
(`kvlist.go`), which brings both sides together: notes, tasks, habits, recipes, alarms, Recently deleted; a restore is
checked whole before anything is changed; a list shared with another Kindle isn't
synced when it can't be read (or the other would lose its tasks); and with the Kindle on
USB (`folderAway`: none of KindleOS's folders is there) nothing is written, so that no
empty copy grows in their place. `start.sh` takes a lock (`/tmp/kindleos-start`, with
its pid): two taps in KUAL start one.

**kv reads and writes.** A `get` whose answer could predate a local `put` or
`del` of the same key (one made after the read went out, or one not yet stored
by the kernel) answers with the cache and leaves it alone, so an older value
can't come back over a newer one (found by the self-test: Claude adding a task
and ticking another in one reply lost the new task).

Apps that write another app's data (Today ticks tasks and habits) re-read the
list with `peek` right before changing one item, then `put` the whole list, so
edits made elsewhere are never lost.

**Its own log has an end.** `logs/kosd.log` is written by the shell that starts
the kernel (`>>`), and nothing made it shorter: 17.5 MB on the Kindle after nine
days of the lab. `kernel/logcap.go` cuts every `logs/*.log` over 2 MB to its
newest megabyte, from a whole line on, with a first line that says so; when the
kernel starts and once an hour. The file is made shorter in place, never
replaced: the shell holds it open to append, so the next line lands at the new
end.

**A range of text that has no box.** The Kindle's browser answers `null` from
`Range.getBoundingClientRect()` for a space where a line ends, a text between
two paragraphs or a range of nothing; every other browser answers a box of
nothing. `kos.js` puts `KOS.boxed` over it once (and `kos-sdk.js` does the same
inside a Store app), so `range.getBoundingClientRect().width` is a number
everywhere. `getClientRects()` was never the matter: it answers an empty list.

**An answer says which question it belongs to.** A page that asks by itself (a
timer, an hour that turns) and also draws the answer to a tap has two questions
on their way at times, and the kernel may answer the newer one first. The older
answer must not be drawn over it. Each such page counts what was done (`acts` in
the pet's room and on the Wall), or notes the thing the answer is for (Chess: the
game; the chats: `turn`), and an answer of before is dropped and asked anew;
where one question at a time is the rule, the newer one is kept and asked next
(`again` in Weather, `stale` in the pet's glance). Each has a self-test that
holds an answer back, does the newer thing, and lets the old answer arrive.

**What is tapped while something is on its way.** In the pet's room one thing is
done at a time (`act` in `ui/js/apps/pet.js`), and a tap that comes meanwhile
waits its turn (`waiting`, six at the most, in their order): on the Kindle an
answer takes most of a second, and a second stroke did nothing. A rub does not
wait (there is one for every thumb's width), nor what a sheet does and waits
for; an error or the room left empties the line. What is asked for less than a
third of a second after the thing before it, while something is on its way, is
the same touch (two fingers, a palm, one touch told twice): one thing is done.

## Design language: "Tab"

Our own take on Palm OS, built for E-Ink:

- **Forms.** Each page has a black title tab (‹ to go back) sitting on a 2px rule,
  with actions on the right.
- **Fields and buttons.** Fields have dotted underlines. Buttons are rounded-rect push
  buttons and push-button groups. Lists use dotted separators. Tapping a button
  inverts it.
- **Dialogs.** Dialogs have a black title strip, and sheets a small title tab.
- **Bottom bar.** It stands in for Palm's silkscreen and hardware app buttons: Home,
  Find, up to 4 favourite apps (the *dock* setting), and the clock, Wi-Fi and
  battery, which open quick settings.
- **Launcher.** The time sits in the tab, an *All ▾* category picker is on the right,
  then widgets and bare 1-bit pictograms.

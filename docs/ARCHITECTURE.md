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
  - `config/secrets.json`, mode 0600, which can be written but never read back;
  - `data/<app>/<key>.json`, a per-app key/value store.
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

**Free memory** (`kernel/stock.go`, setting `freeMemory`, off by default): stops
Amazon's Home and its Java framework (about 155 MB with their swap) while KindleOS
is open. A fixed list, one program at a time, only with `initctl list`, `stop` and
`start`, and only programs an Upstart job runs, since only a job can be started
again. What was stopped is written to `cache/stock-stopped` before it is stopped (and what it held to `stock-freed.json`),
so a restarted kosd, `stop.sh` and `start.sh` can all start it again. A job that
stopped along with it starts again right after it; when that is one KindleOS needs
(`stockKeep`: never stopped, always allowed to start) the program comes back at once
and stays. They start
when KindleOS doesn't answer for a minute, when the owner goes back to the Kindle,
and when a book opens in Amazon's reader (the shell shows a still page meanwhile:
`shell.waitStock`). Amazon's reader and dialogs live inside the framework, so kosd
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

**A book's address for Amazon's reader** (`readerURI` in `files.go`) has its path
percent-escaped: with a plain space in it the reader stops with "Application Error"
(its log says `URI Syntax`).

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
remaining percentage divided by the pace over the last 14 days. `GET /api/reading`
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

**The kernel's half** (`kernel/book.go`, `kernel/bookclean.go`): an EPUB is opened
where it lies and handed over one part at a time as plain, safe HTML: a file of the
book, or a piece of at least 48 KB of one longer than 100 KB, cut between
paragraphs. The cleaner keeps what a page is made of (paragraphs, titles, lists,
tables, notes, links, pictures) and reads the few styles that mean something from
the book's CSS and its own `<style>`: italic, bold, small capitals, centred, right,
set in, no indent, hidden. Everything else in the book's design is dropped. A line
of plain text that is a title ("Chapter 3", "Capitolo IV: …", "Epilogue") becomes
one. Nothing in a book runs, nothing is fetched for it, names point only inside it,
and what it unpacks to is limited. A locked book (DRM) says so.

**Every other kind** (`kernel/bookbox.go`): whatever the format, the reader sees one
thing, a box of named pieces, each made only when it is asked for. What a file is, is told
by its first bytes, not its name; a lock (DRM, a PDF's password) is seen there too, before
the book is tapped, and nothing here opens one. `mobi.go`: MOBI, AZW and AZW3, a chapter
unpacked when it is read. `booktext.go`: Markdown, web pages, RTF, Word, FictionBook and
plain text, read once and written down as simple HTML in pieces of 90 KB. Both go through
the same cleaner as an EPUB. KFX and locked books go to Amazon's reader; CBR and DjVu are
not read.

**PDFs and comics** (`kernel/bookpages.go`, `kernel/pdf`): a page is one part of the book.
Its HTML has only the words, unseen, each piece with its place, so that they can be held,
marked, found and followed as in any book; `reader.js` puts the pictures in
(`/api/book/page`), cut to the screen, the next page ahead. Package `pdf` was written for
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
| `POST /api/system/screenshot` | saves the screen to `documents/screenshots/<date time>.png` (fbgrab on the Kindle, a labelled stand-in image in the simulator) |
| `GET /api/system/battery`, `POST /api/system/activity` | battery report (24 h of samples, use, time left, saver state); the shell reports use at most once a minute |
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
| `GET /api/ask`, `POST /api/ask` | Translate and Ask: `{ways: [{id, name, to}], langs}`; one question `{way, kind: translate \| ask, text, lang, question, from}` → `{id}`, read at `/api/ai/jobs/<id>` (see *Held words*) |
| `GET /api/report`, `POST /api/report/preview\|send\|take` | Support: `{can, why, next, waiting, sent, crashes}`; the very text that would go; send it `{id}`; take a waiting one back (see *Reports*) |
| `/api/claude/status\|pair\|unpair`, `/api/claude/b/*` | pairing with kosbridge; authenticated proxy to it |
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
| `/api/fs/*`, `/api/books`, `/api/books/open`, `/api/net/fetch` | files and network. `/api/fs/read?path=&limit=N` gives the first N bytes (never half a letter) and the file’s whole size in `X-Whole-Size`: a text of 500 MB opens with its beginning. `POST /api/fs/delete {path}` moves to `.trash/<time>/`; `GET /api/fs/trash` counts what is there (`{files, bytes}`); `POST /api/fs/erase {path}` deletes for good, and only `.trash` or something in it, however the path is written (refused in the Kids profile) |
| `GET /api/book/page?path=&n=&k=&x=&y=&w=&h=[&dark=1][&turn=1]` | a piece of a PDF's or a comic's page, drawn when the page is `k` dots wide |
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
  `ExtractArticle` (`kernel/article.go`) and is saved as
  `documents/Articles/<Title>.txt`.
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
- **Making room.** While shown: `body.kb-on` (the bottom bar hides), `#view`
  and `#overlay` end at the keyboard's top, a dialog that would reach under it
  moves up (`data-kb-top`/`-bottom` keep where it was), and the focused field
  (in a tall text area, the caret's line) is scrolled 0.6rem clear of the edge.
  The page's pager is updated (`KOS.shell.refreshTop()`).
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
tabs and keyboard keys across by `ui.inkShift(font, text)`, and so is every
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

**Formulas and raised figures** (`kernel/mathtext.go`, `kernel/raised.go`;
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
from, search, page, when, root, more})` in `ui.js` puts it on a page: the mark, its two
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
  list of moves is the example. (An `overflow: auto` box doesn't move on the Kindle.)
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

`kernel/web.go` (`k.Web`, routes, cookies, forms, pictures), `kernel/webclean.go`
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
(the name with `\/:*?"<>|` as "-", at most 80 letters). The menu entry shows
only when `claude.bridge` is set; without a sync folder the kernel says to run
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
photographed each other's pages):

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
  pictures of a scripted place (`--all` prints every gap it measured; `tools/scenes/` holds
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
  `lab.until` (now + 4 h, set only by `POST /api/lab`) hold, not in the Kids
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

## Shell APIs shared between apps

| API | What it does |
|---|---|
| `KOS.shell.launch(id, params, {stack: true})` | Opens an app on top of the current one, so Back returns to it (Today uses this). Without `stack`, launching closes the current app first. Notes takes `{id, only}` (open that note; `only` skips the list), Sketch takes `{open: id}` or `{attach: {note, title}}` (a new sketch page for a note), also with `only`. |
| `ui.toast(msg, {action, onaction, ms})` | A toast with one action button (*Undo*): 5 seconds, the button hides it and runs `onaction`; a new toast replaces it. `ui.toast(msg, ms)` as before. A plain one leaves with the next tap (0.9 s after it came at the earliest). |
| `ctx.show(page)`, Back | The page under it keeps its place: when it is back, the shell puts its scroller where it was, also when the page draws itself again on `onShow` or a little later (up to four seconds, until a finger touches the screen). Nothing to do in an app; what scrolls is `page.scroller`, not `page.body`. |
| `page.form()` | A page made with `ui.page` that has fields and a button that keeps them: `ctx.show(p.form())`. The shell notes what is in it as it opens (`begin`) and asks *Leave without saving?* when it is left by hand with something else in it (`unsaved`). `ctx.back()` (saved, deleted) and `{sure: true}` don't ask. An update waits for it, 10 minutes at most. |
| `ui.moved()`, `ui.secondTap(e)` | The double-tap guard: something else has just come up; is this tap the second of a double tap, on a place that changed under it? The kit, the shell and the keyboard call them. |
| `KOS.like(value, def)` | The value if it is of the kind the default is, else the default; lists lose what isn't one of theirs. `kv.get/peek` and `settings.get` do it with their default, so a list of an older version never stops a page. The kernel's half is `sameKind`. |
| `KOS.saving()` | Is anything still on its way to the kernel? |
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
| `KOS.util.undoList(before, after)` | → `fn(current)`: the current list of `{id}` items with one change taken back (added items go, removed ones return in place, changed fields, nested objects too, go back) while other changes made meanwhile stay. |
| `KOS.todoUtil.ticked(before, r, redraw)`, `KOS.habitsUtil.ticked(before, after, habit, on, redraw, day)` | The toast after a tick by hand (To-Do, Today, the Wall, Habits): *Done*, *Done. Next: Fri*, *Not done*, *Checked in [for 12 Dec]*, *Check-in removed*, each with Undo, which saves the list put back and calls `redraw(items)`. Claude's ticks have no Undo (they were approved). |
| `KOS.kvForget()` | Drops every cached kv value (call it after the kernel's data was replaced, like a restore, before reloading). |
| `KOS.claudeTools` | `read(tool, args, cb)`, `change(tool, args, cb, onAsk)`, `isChange(tool)`, `names()`: Claude's KindleOS tools on the Kindle side. |
| `KOS.noteLinks` | `linksIn(body)`, `byTitle(items, title)`, `backlinks(items, note)` (with the line each link is on), `renameLinks(items, old, new)`, `displayTitle(note)`. |
| `KOS.shell.morningToday()` | True when *Start with Today* is on, Today is installed and it's before noon. Checked at boot and when the Kindle unlocks on Home. |
| `KOS.commands` | Find's *Do* row (`ui/js/commands.js`): `match(text)` → at most one `{icon, title, sub, app, run(done)}` for "timer 10", "dark"/"light"/"high contrast", "task … friday !", "note …", "light 8"/"light off", "wifi on/off", "lock", "refresh" and sums ("(3+4)/2", parsed, never `eval`). `run(done)` calls `done(message)` to toast and clear the box, or opens the app stacked (Back returns to Find). `parseDuration`, `parseDue`, `calc` for the self-test. The Kids profile gets only commands for its own apps; a locked app's command still shows (it only adds). |
| `KOS.find.register(fn)` | Adds a Find provider: `fn(term, add)`, with `add({group, icon, title, sub, app, params})`. |
| `KOS.cats` | Home's categories as the user has them (setting `homeCats`, a LIST: settings merge objects): `list()`, `apps(id)`, `of(app)`, `put(app, id)`, `add`, `rename`, `remove`, `move`, `reset`, `ask(cb)`. |
| `ui.slider(value, {min, max, step, icon, label, format}, onchange)`, `ui.level(title, value, opts, onchange)` | A level to slide; the same under its name, with the level in words. `el.put(v)` moves it without telling anybody. |
| `ui.soon(box, icon, title)` | "Opening…" on a page whose text is on its way, only when it takes longer than a moment. |
| `ui.pour(box, parts, done)` | A long text without the wait: the first screens at once, the rest behind them. → `{all(), stop()}`. |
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
| `KOS.ui.inkCentre(el, sample)`, `KOS.ui.inkOf(font, sample)` | Optical centring: measures where a font's glyphs really draw (on a canvas at 4 px per CSS px, every other column read, each font kept in localStorage `kos.ink`: measured once, 53 ms after the first on the Kindle) and nudges `el` with `top` so its ink, not its line box, sits on the middle. Descenders and Q/J's tails are left out of the sample: titles centre on capitals and x-height. The bar's clock and battery %, tab titles use it; see `tools/ink-measure` for checking screenshots. Figures beside letters are left out too (serif ones hang). `ui.inkAcross(el, within)` does it from left to right. |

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
that isn't JSON is put beside itself as `.corrupt` (`KVStore.whole`); a restore is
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

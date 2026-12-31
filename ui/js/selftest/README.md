# Self-test runner

The Self-test app (`ui/js/apps/selftest.js`) asks the kernel for a sandbox
(`POST /api/selftest/start`): a throwaway KindleOS with empty data, a fake
Kindle and fake outside services (`kernel/selftest*.go`). The sandbox serves
the real `ui/` with every file in this folder added before the shell boots, in
name order. The app shows the sandbox in a frame; the runner (`00-runner.js`)
then runs every test, like a person would, and reports back.

Files: `00-runner.js` (the runner), `01-expect.js` (what must be reached),
`NN-<area>.js` (the suites), `99-*.js` (the last ones). Two-digit prefixes
keep the order: `10` Welcome, `20`s shell, `30`s daily apps, `40`s media and
files, `50`s Settings, Store, backups, `60`s AI and the rest, `70`s Store apps,
`86`–`87` fingers and the shell's own functions, `95`–`97` odd situations
(`docs/BREAK-IT.md`), `90` the kernel checks.

## What must be true at the end

- **Every control that appeared was used.** Every element that gets a tap or a
  hold (`ui.tap`, `ui.hold`, `onclick` in `ui.h`) is a control. Its key is
  `<app> › <label>` (`bar › Notes` for the bottom bar, `any › tap outside a
  dialog` for a dialog's scrim, `home › widget weather`, `settings › switch
  Wi‑Fi saver`). Numbers in labels count as one (`#`). Text fields count as
  used once typed into (`t.type`). Controls made from data (one row per note)
  are one control: `ST.alike('notes', /^…$/, 'a note')`, or, when their labels
  have nothing in common (the Calculator's answers), a `data-kind` on each: one
  of a kind used is enough. A control that must
  not be used (it would leave the sandbox for real) is `ST.exempt(app, re,
  why)`: it shows as not run, with the reason.
- **Every app was opened, every widget shown, every Find source gave a result,
  every Claude tool ran, every Store app was installed and opened**
  (`01-expect.js`, recorded when they really run).
- **Every kernel route was called** (the kernel counts them), and every route
  of Receive's phone page.

Anything missing fails the Coverage suite. A run that went on after
the Kindle's browser crashed can't know its coverage (the counts began again
with the new page and sandbox): it reports one skipped line, "Coverage isn't
known for this run", and the new sandbox gets the finished setup the Welcome
suite had made.

## Writing a test

```js
(function () {
  'use strict';
  if (!window.ST) return;
  var T = function (name, fn, o) { ST.test('Notes', name, fn, o); };
  T('Add a note, it is saved and found', function (t) {
    t.launch('notes')
      .tap('Add')                       // a control by its label (exact), or a RegExp
      .type('Title', 'Groceries')       // a field by placeholder or aria-label
      .type('$textarea', 'Milk', { blur: true })   // '$' = a CSS selector
      .back()
      .see('Groceries')                 // text on the top layer (dialog or page)
      .kv('notes', 'items', function (v) { return v && v[0].title === 'Groceries'; })
      .api('GET', '/api/settings', null, function (d) { return !!d; });
  });
})();
```

Before a run, `node tools/check-selftest.js` (also run by `build.ps1` and
`build.sh`) reads every check and flags one that judges itself wrongly: an
`ok`/`until` that can return text it read on success (`return el &&
el.textContent`, or a helper that returns a row's title), any check (`ok`,
`until`, `kv`, `setting`, `kernel`, `api`) that can return a number, a list,
an element or an object instead of `true`, a `do` that returns a message (`do`
ignores strings), or a check with no `return`. It found 48 such `ok`/`until`
checks on 28 Dec 2026, 22 of them hollow: written `n === 60 || n`, they
answered 30, which the runner took for a yes. It follows helpers in the same file and `X.name = function` in
any suite. Strings in failure positions (after `||`, the other branch of
`cond ? true : …`, `'…' + x`, `JSON.stringify`) are messages and are fine. A
line that really means it can end with `// selftest-lint: ok`.

Steps run in order; each waits for what it needs (up to 6–8 s) and fails with
what was on screen. The first failure ends the test. After each test the
runner closes dialogs and goes Home.

| step | what it does |
| --- | --- |
| `launch(id, params, stack)` | opens an app (`KOS.shell.launch`) |
| `home()`, `back()` | the shell's Home and Back |
| `tap(target)` | waits for it, then taps it. target: label, RegExp, `'$css'`, element, `{text, in}` |
| `tapIf(target)` | taps it only if it's there |
| `hold(target)` | press and hold |
| `type(target, text, {enter, append, blur})` | types into a field |
| `see(text or RegExp)`, `notSee(text)` | text on the top layer |
| `toast(text)` | a toast appeared |
| `until(fn, what, ms)`, `ok(fn, what)` | wait for, or check, anything: `fn` passes **only with `true`**. A string says what is wrong and becomes the failure's detail (as in `kv` and `api` checks), so write `return cond \|\| 'what I saw'`, with words: `\|\| list.length + ' rows'`, `\|\| names.join(', ')`. Any other answer (a number, a list, an element, an object) is a failure too and is shown as it is; for "it is there" write `!!el` |
| `do(label, fn)` | runs fn; returning `false` fails |
| `step(label, fn(done))` | anything asynchronous: `done()` or `done('what went wrong')` |
| `wait(ms)` | a pause (prefer `until`) |
| `api(method, path, body, check(data, status, err))` | calls the sandbox kernel; check returns true or a message |
| `kv(app, key, check(value))` | what the kernel stored (retried while saves land) |
| `setting(path, check(value))` | a setting (`'lockscreen.style'`) |
| `kernel(id, args, check)` | a kernel check, run by the Self-test app outside the sandbox |
| `noOverlay()` | the dialog closed |
| `skip(why)` | marks the test skipped (only for a real reason, said plainly) |
| `note(text)` | adds to the passed test's detail |

Setting a setting: `ST.kit.set(t, {keyboard: {on: true}})` (a patch, as the
kernel takes it). `t.setting(path, check)` only looks.

Fingers: a click is not what a real finger sends. `ST.touch(el, type, [x, y],
fingers)` sends one touch event, `ST.mouse(el, type, x, y)` one of the mouse
(the Kindle's screen sends only these). `t.slide(name, level, {tap, touch, from,
dy})` puts a finger on a slider and takes it to a level.
`ST.longWait(ms)` waits for something slow without the runner giving up.

Helpers: `ST.find(target)`, `ST.layer()` (the top dialog or page),
`ST.textIn(el)`, `ST.mouse(el, type, x, y)`, `ST.key(el, type, keyCode)`,
`ST.fixtures` (the fake services' address), `ST.state.marks`.

A test that reloads the page passes `{reloads: true, after: function (t) {…}}`:
the runner continues with `after` once the page is back. Without `reloads`,
`after()` runs at the end of the test, passed or failed; `KOS.get`, `KOS.post` and
`KOS.api` a test put something else in place of are put back by the runner itself.

Each test has two minutes (`{timeout: ms}` changes that). **At its limit a
test is asked whether a step of it has ended since the last look.** If so it
gets the same time once more, four times at the most, and says in its notes
that it needed more ("took 310 s, more than its 120 s, and never stood
still"); if not, it stood still, and fails with the step it stood at ("took
longer than 120 s, at: …", or "stood still for 120 s, after 240 s of work, at:
…"). The Kindle does the same work several times slower than a computer: in
its first whole run with the Odd suites (28 Dec 2026) 28 tests were ended in
the middle of their work and said nothing about what they test. A longer
`timeout` is still right for a test with one long step. Something that throws after the last step (the
coverage sweep, or the cleanup that closes dialogs and goes Home) fails that
test with the error and the first lines of its stack, and the run goes on.
Before, such a throw stopped the whole run without a word.

**What the Kindle's whole run of 28 Dec 2026 taught about writing a test:**

- *Catch your own request, not "the first one".* A test that puts something in
  place of `KOS.post` or `KOS.api` passes every other path on to the real one:
  a tap posts `/api/system/activity` (the shell's sign of life, once a minute
  at most), and two tests of KOReader and one of News took it for theirs.
- *Between two steps the Kindle takes its time.* "Two page turns at once" were
  two turns with a read page between them; a click "right after" a touch came
  after the guard's time. Do in one step what has to happen at once.
- *A guard that counts time can't count from when the page began to move:* the
  Kindle draws for longer than the guard waits (`ui.secondTap`, which counts
  only while the page is at rest). To play that in the simulator, make the
  page slow in the same turn, as "The same on a Kindle that needs longer to
  draw the new page than the guard waits" does, **and in the turns after it**,
  as "And on a Kindle that goes on working in the turns after the move" does:
  the first mend passed the first of the two and fell on the Kindle again.
- *A cursor is only what a field with the focus says it is.* On the Kindle a
  field that has lost the focus reads `selectionStart` 0 (a writing box) or an
  old place (a one-line field), and a writing box that was only given its text
  has its cursor at the beginning. A test that sets or reads a cursor does it
  on a field that has the focus; to play the Kindle in the simulator, put the
  cursor at 0 before the focus comes, as "A field with words in it gets the
  focus and then its cursor at the end" does.
- *Two hundred presses are not one turn.* "Fast thumbs" pressed 200 keys in one
  turn: 12.8 s on the Kindle once, and 13.8 s the next time, when the browser
  ended it in the middle. Ten presses a turn.
- *An `<svg>`'s rectangle on the Kindle is only what is painted in it*, not its box: a picture of
  762 px "stood" 692 px high there (30 Dec 2026). Ask `getComputedStyle` for its width and height.
- *A stand-in that holds an answer back* (a channel somebody must take from) needs a way out: stopped
  before the question was even put, nobody takes it and the whole run hangs (`TestPetTalkThinks`, on
  a busy computer).
- *The pet's talk* is judged on what it says to a list of sentences: `kernel/testdata/pettalk.txt`, and on the
  Kindle with its own model through the kernel test `pet-lines` (69-pettalk.js, the last two tests; the
  lab leaves sentences in kv `selftest/lines` and reads `selftest/said`).
- *Two taps on the pet's tiles need a third of a second between them* while the
  first is still being answered: the page takes a quicker one for the same
  touch (`quickBath` in 65-petcare.js).
- *What a tap saved is asked for more than once.* The save and the question go to
  the kernel side by side, and on a busy computer the question comes first. `t.kv`
  waits up to seven seconds; a helper of a suite's own must too (`got` in
  `69-pethelp.js` asked once until 29 Dec 2026, and fell in a whole run).
- *Only `true` is a yes.* Until 28 Dec 2026 `ok` and `until` passed with any
  answer that was no string. A check written `cards().length === 60 ||
  cards().length` answered 30 and passed; as an `until` it never waited, and
  the diary's test tapped "Earlier days" a second time before the first tap's
  answer had come (which found a fault of the page too: the same thirty days
  twice). "What a check answers" in 53-selftest.js holds the rule, and the
  lint finds such a check before it runs.
- *An answer held back is one request, caught by its address.* To play a slow
  kernel, stand in for `KOS.get` for the one address and give the stand-in back
  when it has caught it, as `hold()` in 70-petdiary.js does; the runner puts
  `KOS.get`, `post`, `api`, `put` and `del` back at each test's end whatever
  happened.
- *Something of the test's own on the page* (a field under the bar, to scroll
  to) is seen by the runner as the page's: make it a thing the runner does not
  count as a control, or take it away within the same step.
- *A failure says its figures.* "64 to 1341 of 1338" and two strings whose
  last sixty letters were the same told nothing of why; the message carries
  the boxes it compared and the place where two strings part.

`K.save` keeps a setting that isn't set as `null`, and `K.restore` puts the
`null` back. `KOS.settings.get(path, def)` reads a stored `null` as unset (it
gives `def`), so a `null` like that can't break a page.

## The fake services

`ST.fixtures` serves: kosbridge (pair code `246810`; a chat message with
"task" asks for `list_tasks` and `add_task`; `calls: [{"tool": …, "args": …,
"write": …}]` asks for exactly those calls), Gemini (key
`selftest-gemini-key`), Open-Meteo (weather, and places: Lisbon ×2, Tokyo,
Kathmandu), GitHub at `/github` (token `selftest-github-token`, repos
`kindle/backups` private, `kindle/public` public), WebDAV at `/dav` (user
`selftest`, password `selftest-pass`), `/feed.ics`, `/article.html`,
`/book.epub`. The kernel check `fixtures-log` returns everything they were
asked; `device-log` what the fake Kindle was asked to do (front light, Wi‑Fi,
lock, refresh…).

**The computer's folder** (`/folder/*`, `kernel/selftest_folder.go`) is filled by the tool `pcfolder` of
`/api/selftest/check`: `{name, off, none, files: [{id, path, text, kb}], gone: [id], waiting, trouble, asks, slow, takes}`. It
answers `{got, have, rounds}`: what came up from the Kindle, what the Kindle says it has, how often it asked. `text: "png"` is a real
picture, an `.epub` without text a small book. `none: true` takes the folder away and empties the sandbox's list.
A file comes a moment later, never at once: wait for its row before asking for the file (`MF.exists` looks once).
The simulator's storage is made full with `POST /api/sim/storage {freeMB}`; put 0 back.

## Running part of it

`KOS.shell.launch('selftest', {only: ['Notes', 'To-Do']})` runs only those
suites (by suite name), starting from a finished setup. The result is in
`window.KOS_SELFTEST_LAST`; a partial run isn't saved as the last run.

## Cut letters

After every step the runner looks at each new piece of text in a box that
hides its overflow (`sweepCut`, 00-runner.js) and fails the test when the last
line that shows has no room for its tails (g, j, p, q, y). It uses the Kindle
font's own measures, so the simulator finds the same faults. A one-line label
needs a line height of 1.15 or more, or `padding-bottom: 0.12em`.

When that look itself throws, the test fails with "looking at the screen (the
dots) before “…” broke: …": the words in brackets say which of its checks was
at work (`window.KOS_REACH.part`, 00-reach.js). The Kindle's errors carry no
line and no stack, so this is all there is to go by: a new check there sets
its name first. (The Kindle measured a space at a line's end as `null`, and the
look threw at it for two evenings before it could say where: 27 Dec 2026. The
fault itself is mended in `kos.js`, `KOS.boxed`.)

## Side by side

The simulator runs `kernel/kosd.exe`: build it again after a change in `kernel/`. The tools
refuse one that is older than its sources (`tools/fresh-kernel.js`), for its tests would pass
and say nothing about the change.

`node tools/sim-parallel.js "Suite,Suite" "Suite" [--min=20]` runs each group
in a simulator of its own, on a copy of the project's data. A group is a
suite's name, a part of it (`"Notes 2/3"`), or `"~words"`: every test whose
"Suite: name" matches these words (a regular expression). A name nobody has
gives no tests, and no line: look at the count. Coverage still
needs one whole run (`node tools/sim-selftest.js ""`).

A failure is printed with its time, and beside it what the worker's kernel wrote then about a
slow storage, a panic or a fatal end (`(kernel) …`): look there first when a test says that the
service did not answer.

**Over midnight** the runner saves, loads the page again and goes on with the next test: the
suites lay down "today" and "tomorrow" while the page loads, and a page of yesterday tests
today's answers against yesterday's days (four tests fell so on the Kindle, 31 Dec 2026).

The page under test has the Kindle's own size, 1072 × 1448, exactly: the window is 200 px
higher, for the strip at its top (110 px, 180 at the biggest text), and the Self-test app makes
its frame never taller than a Kindle's screen of that width. (Until 25 Dec 2026 the strip took
its pixels from the page, all letters stood 7 % smaller, and what had no room on the Kindle had
room in the tests. From then until 28 Dec the frame was 1538 high, 90 px more than any Kindle
has: whatever was "on one screen" had 90 px to spare.)
`SIM_FRAME=1` gives the small page, as on a Kindle that tests itself: 1072 × 1338, the letters
8 % smaller, and what goes by the page's width (a square picture, the pet's room) not. Such a
page is taller for its frame than it is for the screen, so a check of "all on one screen" allows
for the pixels that frame lacks (`ST.lack()`, 0 in the simulator) and decides nothing on the
Kindle: it is proved in the simulator.

What is seen for a few seconds only (a meal, a line that is said) is watched for from before
the tap that brings it (`watch` and `watched` in 67-petplaces.js): between a tap and the next
look of a test lie three steps, before each the runner reads the whole screen, and on the
Kindle that takes longer than the six seconds.

What a test makes itself has to be right on the Kindle too. Its browser told us, 28 Dec 2026:
- A canvas turned into a picture (`toDataURL`) comes out larger than it was made: 1072 × 1338
  became 1926 × 2404, after 3.3 s. A picture of an exact size is an SVG data address (15 ms).
- A part of an app has no width before that app's style is there: open the app once first
  (Focus's dots measured 0 px).
- A test's typing leaves the caret before the first letter: a check of "the caret is inside
  its field" allows the caret its own width at either edge.
- A word's width in a hidden span is the word's; `scrollWidth` of its button is not, by a
  pixel or two (a dialog's long button).
- Letters are whole pixels high there: 35 px at 100 % in the test frame, 49 at 140 %; the
  simulator's are fractions. Use `ST.fullText` for a check that depends on the largest letters.
- It rewrites a request's body into composed letters: "o" and U+0301 leave as U+00F3. A path
  in the address is left alone. `KOS.api` sends such signs as `\uXXXX` (`KOS.exact`); a test
  that sends a body by hand (`XMLHttpRequest`) must do the same. And a helper that forgives a
  404 ("already gone") hides exactly this: check afterwards that the file is gone.
- An array has no `entries` there, and has one in the simulator's browser: `d.entries || d`
  is the array on the Kindle and a function on the PC.
- **A script may run for about ten seconds there.** Then the browser ends it in the middle,
  without a word: no `catch`, no `finally`, and nothing after that point. A step that does a lot
  at once (five changes of the look in one turn) is ended so; the runner says "… was ended by
  the browser in the middle". Do the work in turns (`step`, `until`), and never loop for long.
  Measuring is the usual way there: a sign's ink takes the Kindle a second the first time, so
  a step measures one font or one number, never a table of them (three tests were ended so
  in the night's run of 28 Dec 2026). The runner names a step that came back late in the
  test's notes ("… ran 0.6 s in one turn": over 400 ms on a computer, over 6 s on the Kindle):
  read the notes of a whole run for them.
- **What the page was told a moment ago is not what the Kindle says now.** A test that asks the
  kernel itself and compares with the page is wrong whenever the figure moved in between (the
  battery on a charger: 99 on the page, 100 in the answer). Have the page ask anew, or say the
  figure yourself: `KOS.events.emit('system', …)` is the Kindle's word about itself, on the
  Kindle too.
  A chain of timers that arms its next turn last dies with such an end: arm first, then work.
- **A wait of a fixed length is a guess about the Kindle's speed.** "The kernel answers a second and
  a half late, and meanwhile the page shows…" held in the simulator and fell on the Kindle two
  hours into a whole run, when opening the page took longer than the wait. Keep the answer back
  and let it go when the test has seen what it wanted to see (`28-weather.js`, "Saved places
  from the kernel").
- **An svg's box is its drawing on the Kindle.** `ST.icBox(svg)` gives its square there; a page
  asks `KOS.ui.boxOf`. A page that measured an icon by `getBoundingClientRect` passes every test
  in the simulator: to see it there, make up the Kindle's answer (`28-weather.js`, "The week's
  pictures stand on their row's middle by their square", gives `SVGSVGElement` a
  `getBoundingClientRect` of the drawing and takes it away in `after`). The unmended page fell
  there with the same words as on the Kindle.
- **`K.iconIs(el, name)` asks which picture it is,** not where it stands: a picture moved by a pixel
  (a style of its own) is still that picture.
- **Where a word stands, to the pixel.** Its pages are laid out in whole pixels, and a word in the
  middle of its block is said to begin at the pixel under its true place (300 for 300.5) and painted
  at the next: with an odd number of pixels to spare, the paint is one pixel right of what
  `getBoundingClientRect` says. And its canvas keeps 1.8 pixels for each of the screen's: a word
  drawn there plainly has the letters of a larger size. A test that measures ink draws through
  `scale(1 / own)` and adds that pixel (`ST.inkSides` in 00-runner.js, written apart from the
  page's `ui.inkSpan` on purpose). Until 28 Dec 2026 the test measured as the page did, passed on
  the Kindle, and the word stood a pixel out in the Kindle's picture.
- **A test of the page's own that passes there is not the Kindle's picture.** Pixels are judged on
  its pictures (`tools/pixel-audit.js`, "On show" below). And the Self-test's frame has letters of
  35 px where the owner's pages have 38: a real page is pictured too where one exists
  (`sh _lab/helpers/pic.sh NAME 4 'KOS.shell.quickSettings()'`).

What a test expects must hold for every pet, clock and day. A companion's taste comes from the
moment its egg came: one in eleven loves porridge and then says "Now you know: Pip loves
porridge!", not "Pip eats the porridge." (a test that fell once in a dozen runs, 28 Dec 2026).
When a test falls "now and then", run it alone a dozen times before anything else
(`node tools/sim-parallel.js "~words" "~words" "~words"`), and give its watcher a trail.

`SIM_SLOW=6` before either command slows the browser down six times and makes every
answer of the kernel come later, as on the Kindle. Run a new suite that way once:
it finds what only works because a PC is fast (a jump in a book was lost so).

`SIM_COVER=library,web` (or `all`) before either command prints, at the end, the
controls those apps showed and no test used. Coverage itself needs a whole run in one
simulator; this answers for a few suites in minutes. A control another suite presses is
listed too: leave those out.

`SIM_AUDIT=<folder>` before it also measures every screen the tests go through
(centring and gaps, `tools/pixel-audit.js`) and keeps the pictures there. Six
groups at once load the computer: rerun a failure alone before believing it.
`SIM_KEEP=1` with it keeps a picture of every different screen, not only of those with a
fault; `tools/contact-sheet.js` lays them out in sheets to look at.
`SIM_LOOK='{"textScale":1.4,"bigTargets":true,"font":"serif"}'` runs the same tests in another
look (any settings; a test that sets one of them itself keeps its own). The runner puts
that look back after every test. In the largest one a screen may say less (DESIGN,
*Accessibility*), so the tests ask for it in words that allow it: `ST.daily.barIs('Library
4 books · Recent')` accepts a title that gave up its last parts, `ST.daily.foot(t,
'Checklist')` finds a button that hides while the keyboard shows, `ST.greets(text, owner)`
a greeting without the name, `ST.storeKit.titled(name, level)` a game's title; `t.tap` and
`t.see` look behind ⋯ by themselves.

`tools/pixel-audit.js` measures, besides what stands in a box, two things side by side
(kind `magnifier`: a search field's picture and its words). A sign that hangs below the
line (Q, g, comma, %) isn't counted: the letters' own middle is.

The lock screens are drawn by the kernel: `KOS_SHOT=<folder> go test -count=1 -run LockInk .`
in `kernel/` measures all seven styles and keeps their pictures there.

What every screen is asked after every step stands in `00-reach.js`: everything there can
be reached and is whole (down to the foot of every letter, in the simulator), the gaps
round " · " are even, nothing lies over a button, no two icons stand closer than they
should (*squeezed*), no word is broken in two (*split*; a hyphen of an
article's or a book's own is fine), the system's own short words and
an empty field's hint are whole (*ownWords*), and spaced capitals are centred without the
white after their last letter (*spaced*), and nothing inside a round box lies over its
corners (*corners*: the Kindle's browser cuts such a box straight where the box or what is in it is
placed, the simulator's always round; looked for in the simulator, by the boxes' places and what is
really drawn at that point), and a tick at the head of a row
stands in a page or list with the class `ticks` (*ticked*). What is wrong twice running is a fault, and
its line says in which look and at which step.

The Kindle's own browser measures some things differently. Use `ST.icBox(svg)` for an
icon's box (it answers with the box of what is drawn), `ST.signInk(style, sign)` for the
ink of a sign (its canvases come back at 1.8 times their size), and `ST.near(px)` for a
limit (it puts every letter on a whole pixel). A test that changes `KOS.time` and falls
over leaves nothing behind: the runner puts the time back, and the stand-ins too. A
text of the screen is compared through `ST.norm` (it has spaces that don't break in it),
a date through `ST.dateLong`.

**Nobody stays behind.** What listens to the OS (an event, a change of the settings, every minute,
the keyboard, the document) holds its whole page with it. `ST.nobodyStays(t, [[name, app, params], …])`
opens each way in three times, leaves it, and says who still listens. A new page, a new section of
Settings (`KOS.apps.get('settings').sections()` has them all) and a new way straight to one thing belong
in one of its lists. In the simulator `node tools/scene.js SCENES.js --kept` with `weigh: true` says how
heavy the page is and which pages that were left are still held.

## Every page, opened

`node tools/page-sweep.js [--apps=notes,todo] [--scale=1.4 --big] [--keep]`
opens every app in the simulator, scrolls it, taps each control and checks each
screen's layout (text past the side, cut letters, controls out of their box or
over one another, script errors). `--keep` keeps every picture: look at them,
half of what it was built for was found by eye. Run it after a change to a
shared control (ui.js, os.css), at both sizes.

## On show: pictures from the Kindle

The suite "On show" (98-onshow.js) builds screens in the sandbox and holds each
one until its picture is taken: the room, the egg, the games, and (since 27
Dec 2026) its things, its places, the garden, its book, the collection, the
diary, what it knows, its friends, Ask before a question, who waits in a
friend's garden and Recently deleted, in three looks; since 30 Dec 2026 also its room with the longest
name, its talk, earlier talks, our story, what it looks at, beside the clock, and Home with its head and
its pill.
It is how a page that needs a pet is pictured and measured on a real Kindle
without giving its owner a pet. In an ordinary run every one of its tests
passes at once: a screen is held only when the shell's `window.KOS_TOUR` is
true, which the lab sets.

- A test calls `ST.show(name, done)`; the Self-test app keeps it in
  `window.KOS_SHOW` (`name`, `measure(js)`, `items`, `go()`).
- The lab's side asks `KOS_SHOW.name`, has the sandbox's own page measured by
  `tools/pixel-audit-collect.js` (`measure`; the answer comes into `items`,
  every place moved from the sandbox's frame to the window), takes the Kindle's
  picture, runs `tools/pixel-audit.js` over both, and calls `go()`.
- In the simulator: `SIM_TOUR=DIR node tools/sim-parallel.js "~On show: its things"`
  plays the same watched run, keeps each held screen's picture in DIR and lets it
  go on. A new screen is tried there before the Kindle's time is spent on it.
- A button of the pet's title bar is reached with `viaBar(t, label)`: at the
  larger looks it stands behind "More".
- An icon's box is asked for with the collector's `drawingBox` (in a test:
  `ST.icBox`): the Kindle's browser answers an `<svg>`'s rectangle with its
  shapes, not its square.

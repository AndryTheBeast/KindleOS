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
el.textContent`, or a helper that returns a row's title), a `kv`/`setting`/
`kernel`/`api` check that returns a number, an object or text instead of
`true`, a `do` that returns a message (`do` ignores strings), or a check with
no `return`. It follows helpers in the same file and `X.name = function` in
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
| `until(fn, what, ms)`, `ok(fn, what)` | wait for, or check, anything: `fn` passes with any value but `false`, `null`, `0`, `''` or a string; a string says what is wrong and becomes the failure's detail (as in `kv` and `api` checks), so write `return cond || 'what I saw'` |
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

Each test has two minutes (`{timeout: ms}` changes that); past it, it fails
with the step it was on. Something that throws after the last step (the
coverage sweep, or the cleanup that closes dialogs and goes Home) fails that
test with the error and the first lines of its stack, and the run goes on.
Before, such a throw stopped the whole run without a word.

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

## Side by side

`node tools/sim-parallel.js "Suite,Suite" "Suite" [--min=20]` runs each group
in a simulator of its own, on a copy of the project's data. A group is a
suite's name, a part of it (`"Notes 2/3"`), or `"~words"`: every test whose
"Suite: name" matches these words (a regular expression). A name nobody has
gives no tests, and no line: look at the count. Coverage still
needs one whole run (`node tools/sim-selftest.js ""`).

The page under test has the Kindle's own size, 1072 × 1448: the window is 110 px higher,
for the strip at its top. (Until 25 Dec 2026 the strip took them from the page, all letters
stood 7 % smaller, and what had no room on the Kindle had room in the tests.)
`SIM_FRAME=1` gives the small page, as on a Kindle that tests itself.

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
white after their last letter (*spaced*). What is wrong twice running is a fault, and
its line says in which look and at which step.

The Kindle's own browser measures some things differently. Use `ST.icBox(svg)` for an
icon's box (it answers with the box of what is drawn), `ST.signInk(style, sign)` for the
ink of a sign (its canvases come back at 1.8 times their size), and `ST.near(px)` for a
limit (it puts every letter on a whole pixel). A test that changes `KOS.time` and falls
over leaves nothing behind: the runner puts the time back, and the stand-ins too. A
text of the screen is compared through `ST.norm` (it has spaces that don't break in it),
a date through `ST.dateLong`.

## Every page, opened

`node tools/page-sweep.js [--apps=notes,todo] [--scale=1.4 --big] [--keep]`
opens every app in the simulator, scrolls it, taps each control and checks each
screen's layout (text past the side, cut letters, controls out of their box or
over one another, script errors). `--keep` keeps every picture: look at them,
half of what it was built for was found by eye. Run it after a change to a
shared control (ui.js, os.css), at both sizes.

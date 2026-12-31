# KindleOS Store

This folder is the official KindleOS App Store. It holds the catalog (`registry.json`) and the source of every first-party app (`apps/<id>/`).

## How the store works

1. KindleOS downloads the catalog from the URL in the `store.registry` setting. By default that is
   `https://raw.githubusercontent.com/AndryTheBeast/KindleOS/main/store/registry.json`.
   It also downloads every extra catalog listed in `store.sources` (see [Community registries](#community-registries)).
   The catalogs are merged: the first catalog to list an app id wins. The result is cached for 6 hours, and the cached copy is used when the Kindle is offline.
2. To install an app, the kernel either
   - downloads `https://codeload.github.com/<repo>/zip/<ref>` and keeps only the folder `<path>` (catalog entries with `repo`, `path` and `ref`), or
   - downloads the zip at `download` (a release asset whose files may sit inside one top-level folder).
3. The package must contain a `manifest.json` whose `id` matches the catalog id. The app is staged and then swapped into `apps/<id>/` on the Kindle, so a failed update never leaves a broken app behind. App data (`KOS.storage`) is kept across updates.
4. The app runs full screen in an iframe served by the local kernel at `http://127.0.0.1:8017/apps/<id>/`. The OS top bar (title and back button) stays above it.

## Folder layout

```
store/
  registry.json
  apps/
    com.yourname.myapp/
      manifest.json      required
      index.html         entry page (the name can be changed with "entry")
      app.js             your script(s): keep JavaScript in .js files
      style.css          optional
```

App ids use reverse-domain style, `com.<author>.<name>`. Only letters, digits, `.`, `-` and `_` are allowed, up to 80 characters.

## manifest.json

```json
{
  "id": "com.yourname.myapp",
  "name": "My App",
  "kind": "app",
  "version": "1.0.0",
  "author": "yourname",
  "entry": "index.html",
  "icon": "star",
  "category": "tools",
  "description": "What the app does, in a sentence or two.",
  "permissions": ["storage"]
}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique id; must equal the folder name on the Kindle and the catalog id. |
| `name` | Name shown under the icon. |
| `kind` | `app` or `game` (the kernel also knows `addon`, `theme` and `widget`; a registry entry of kind `wikipack` is an offline Wikipedia pack, not an app: see *Wikipedia* in docs/ARCHITECTURE.md). |
| `version` | Semantic version, e.g. `1.2.0`. |
| `author` | Your name or GitHub user. |
| `entry` | Page to open, relative to the app folder. Default `index.html`. |
| `icon` | An icon **name** from the OS icon set (`ui/js/icons.js`), e.g. `sudoku`, `solitaire`, `chess`, `rss`, `dictionary`, `ruler`. Every app has a pictogram of its own: no two apps share one, and `puzzle` is only what the Store draws for a name it doesn't know. A new app that needs a new pictogram adds it to `ui/js/icons.js` (24×24 grid, line icon, the set's stroke). `node tools/check-store.js` checks all of this. |
| `category` | A category id from the catalog (`games`, `reading`, `tools`, `productivity`, `fun`). |
| `description` | Short description. |
| `permissions` | What the app uses: `storage` (KOS.storage), `network` (KOS.fetch). |

## Catalog entry (registry.json)

`registry.json` looks like this:

```json
{ "version": 1, "name": "KindleOS Store", "updated": "2026-12-15",
  "categories": [ { "id": "games", "name": "Games", "icon": "game" } ],
  "apps": [ { ... } ] }
```

Each object in `apps`:

| Field | Meaning |
| --- | --- |
| `id`, `name`, `kind`, `category`, `version`, `author`, `icon` | Same as in the manifest (keep them in sync). |
| `summary` | One line shown in lists. |
| `description` | 2–4 sentences shown on the app page. |
| `size` | Approximate size of the app folder in bytes. |
| `repo` | GitHub repository, `owner/name`. |
| `path` | Folder inside the repository, e.g. `store/apps/com.yourname.myapp`. |
| `ref` | Branch, tag or commit to download (default `main`). Using a tag makes releases reproducible. |
| `download` | Instead of `repo`/`path`/`ref`: URL of a zip with the app files. |
| `permissions` | Same list as in the manifest. |
| `changelog` | `[{ "version": "1.0.0", "date": "2026-12-15", "notes": ["First release"] }]`, newest first. |
| `featured` | `true` to show the app on the store's front page (use sparingly). |
| `screenshots` | `[{ "file": "shots/<id>/1.png", "caption": "A medium puzzle" }]`: pictures of the app, up to 400 KB each, in a folder beside the registry.json. For KindleOS's own apps, `node tools/store-shots.js` takes them. |
| `features` | Short lines: what is good about it. |
| `functions` | `[{ "title": "Pencil", "text": "Small notes in a square." }]`: every function, and how to use it. |
| `homepage`, `minOS` | Optional. |

## Publishing an app

1. Fork the repository and create `store/apps/<your id>/` with `manifest.json`, `index.html` and your scripts.
2. Run the checks from the project root:
   ```
   node tools/check-es5.js store/apps
   node -e "JSON.parse(require('fs').readFileSync('store/registry.json','utf8'))"
   ```
3. Add your entry to `store/registry.json` (bump `updated`), then open a pull request.
4. For an update, raise `version` in **both** the manifest and the catalog entry and add a `changelog` item. Kindles see the update after their next catalog refresh.

## The SDK

Every store app includes the SDK and the shared stylesheet from the kernel:

```html
<link rel="stylesheet" href="/sdk/kos-app.css">
<script src="/sdk/kos-sdk.js"></script>
<script src="app.js"></script>
```

```js
KOS.ready(function (info) {           // info: {appId, theme, settings, params}
  KOS.storage.get('key', function (err, value) { ... }, defaultValue);
  KOS.storage.put('key', anyJsonValue);           // optional callback(err)
  KOS.storage.del('key');
  KOS.fetch('https://example.com/feed.xml', function (err, res) {
    // res = {status, headers: {'content-type'}, body (string)}
  }, { method: 'GET', headers: {}, body: '' });
  KOS.setTitle('Level 2');   // text in the OS top bar
  KOS.toast('Saved');        // short message
  KOS.flash();               // full E-Ink refresh (clears ghosting)
  KOS.back();  KOS.home();
  KOS.weather(cb);  KOS.system(cb);
  KOS.chess({ moves: ['e2e4'], level: 2, think: true }, cb);   // see below
  if (KOS.pet) KOS.pet.who(function (pet) { ... });   // the Companion, if there is one (below)
  KOS.words(el, { from: 'The Daily' });   // words in el can be held (below)
  KOS.scroll(el, { sheet: dialog });      // a list longer than its place (below)
  KOS.sheet(panel);          // a dialog that must fit the screen (below)
  KOS.esc(text);             // HTML-escape a string
  KOS.times(text);           // the same, with a time's colon ("4:25") on the middle of its figures
  KOS.middle('#board td', 'bold 40px Georgia, serif', '8');   // the figures of these boxes in their middle, by their drawn ink (below)
});
```

- **A figure or a letter in a box of its own** (a game's square): `KOS.middle(selector, font, sample)` gives the boxes the padding that puts the ink of `sample` in their middle, because a line is centred by its own height and each font stands elsewhere in it. For boxes of a set height; call it again with every size. A drawing (`svg`) in a cell is `display: block; margin: 0 auto`: on a text line it stands on the middle of the small letters, some 5 px low. (`KOS.middle` came on 24 December 2026; ask `if (KOS.middle)` first.) An app that places its line itself asks `KOS.low(font, sample)`: how many px the ink of `sample` stands below the middle of its line (less than 0: above it). 2048 gives each tile a line that much lower or higher, for the number's own figures. A measure is made once and remembered, on a small canvas (the Kindle answers a large one slowly, and refuses the tenth in a row); one that fails gives 0. (`KOS.low` came with 0.5.0; ask `if (KOS.low)` first.)
- Call storage and network functions only inside (or after) `KOS.ready`. The session token reaches the app by `postMessage` from the shell; it is never in the URL.
- `info.params` is what the app was opened with, `{}` as a rule. From the shell it is `KOS.shell.launch(id, {…})`.
- An app can be closed at any moment (Home, the lock, an update). Save with `KOS.storage.put` as soon as something changed: what is still on its way when the app closes, KindleOS writes for it.
- Storage keys may use letters, digits, `.`, `-` and `_` only (up to 80 characters). Missing keys return the default value you pass. `KOS.storage.put(key, null)` stores null, the usual way to clear a finished game.
- `KOS.chess(req, cb)` runs the chess rules and engine in kosd. `req` is `{start?, moves[], level 1–4, think?, hint?}`, with moves in UCI (`e2e4`, `e7e8q`); the answer has the board, the legal moves, the notation, the status and, if asked, the engine's move or a hint. See docs/ARCHITECTURE.md, *Chess engine*.
- `KOS.pet` is the owner's Companion, for a game that wants it at the table. It is missing in a KindleOS older than 0.5.0, so ask `if (KOS.pet)` first and let the game be as it was without it. `KOS.pet.who(cb)` gives `null` when there is no pet (or only its egg), and else `{name, kind, age, level, busy}`: `level` is 0 (a baby) to 4 (wise), for how well it should play, and `busy` is a sentence such as "Pip is asleep." when it cannot play now, else empty. `KOS.pet.played(game, {result, score}, cb)` tells it a game is over: `game` is one it knows (`chess`, `2048`, `sudoku`), `result` is `won`, `lost` or `draw` from the owner's side (or left out for a game with a score only). The answer's `say` is its word about it, which is the only thing a game should say in its name; the game counts in its Scores and brings a leaf. Call it once a game. Its words are never a judgement of the player: keep your own lines in that manner ("Pip would go left.", never "wrong").
- `KOS.words(el, {lang, from})`: call it once for an element that holds text to read. A word held there is marked, and the shell offers its meaning, Wikipedia, *Find here*, Copy, a note or a flashcard, as in KindleOS's own pages. `from` (a text, or a function that gives it) is where the words come from: a note ends with it. Text fields have it by themselves.
- `<body class="wait">` with `KOS.shown()`: nothing of the app shows until it has read its saved state and drawn itself, so E-Ink draws it once. Without the call it shows after two seconds.
- `KOS.scroll(el, {sheet, end})`: a list longer than its place. The Kindle's browser scrolls no box inside a page (`overflow: auto` is a wall there): this does, with the finger or a screen at a swipe, as Settings › Display says, with a bar at its right edge. `sheet` is the dialog the list stands in: the list is made as tall as the screen leaves it. `end: true` begins at the end. Call it again when what is in the box changes or the window is resized. The bar is a child of the box, placed by itself and moved by a transform: where it is, is asked of its `getBoundingClientRect()`, not of its `offsetTop`. Give the box no `min-height` of your own: the SDK sets one, to have the Kindle's browser count the box's bottom padding (it forgets it whenever the bar moves).
- `KOS.sheet(panel)`: call it when a panel of yours (an element with a `.sheet` inside) is shown. At a large text its lines move closer together (the class `close` on the panel), and what still finds no room is reached with the finger. A new text size fits it again.
- `window.innerHeight` is the real space for your app, so you can size a board from it. Games should follow the shared game layout in docs/DESIGN.md, *Games*.
- `KOS.fetch` goes through the kernel, so there are no CORS limits. Local addresses are refused, and responses are cut at 8 MB.
- Theme: the SDK adds `t-paper` or `t-ink` to `<html>`. `kos-app.css` already handles `body`, `.btn`, `.input`, `.card`, `.chip` and `.muted`; style your own elements for `html.t-ink` (white on black) too.
- Keyboard: text fields type with KindleOS's own keyboard, nothing to do. The SDK takes a field over when it is touched or focused (it becomes `readonly` to the browser, so the Kindle's keyboard stays shut, and `email`/`number`/`date` inputs become `text`), and each key arrives as the usual `keydown` / `input` / `keyup` events (`e.kosKeyboard` is true on the `keydown`). Don't make a field read-only yourself to stop typing: use `disabled`. A field with its own keypad can opt out with `data-kbd="off"`, and `data-kbd-suggest="off"` turns the suggestions off for one field. Your page gets shorter while the keyboard shows (a `resize` event).
- `kos-app.css` sets `html { font-size: 34px }` and sizes everything in `rem`. Apps may set `document.documentElement.style.fontSize` to about `window.innerWidth / 28 * KOS.textScale()` px like the OS does, so layouts scale across Kindle screens (1072×1448, 1236×1648, ...) and follow the user's text size (Settings → Accessibility, 0.8–1.4). A new text size arrives as a window `resize` event, so refit on resize and it just works. Board games may leave it out: there the board is the thing to read, and bigger text would only shrink it (the first-party games do).

## Rules for Kindle apps

The Kindle browser (mesquite) is an old WebKit, roughly Safari 5. One unsupported feature can stop an app from loading.

**JavaScript: strict ES5.**
- No `let`/`const`, arrow functions, template literals, classes, default parameters, destructuring, spread, `for…of`.
- No `Promise`, `fetch()`, `classList`, `Array.from`, `Object.assign`, `.includes`, `.startsWith`, `.endsWith`, `.padStart`, `.find`/`.findIndex`, `Map`, `Set`, `requestAnimationFrame`, `Intl`. Avoid `Function.prototype.bind` and `dataset` too.
- Use `XMLHttpRequest` (or `KOS.fetch`), `className`, `getAttribute`, callbacks.
- Keep scripts in `.js` files so `tools/check-es5.js` can check them.

**Boards:** a table with a frame of its own and no lines inside wants `border-collapse: separate; border-spacing: 0`: with shared borders the Kindle leaves 2 px after the first row. One with lines inside keeps `collapse`, and the app measures: browsers don't agree on whether a line is part of a square's width or height, so set the size (the height on the rows: the Kindle adds a cell's padding to its own), read `clientWidth` and `clientHeight`, and give each column and row what is missing (`square()` in Sudoku). A picture inside a square gets its size in px, never a height in %.

**CSS:** no flexbox, CSS grid, CSS variables, `vh`/`vw`, transforms, transitions or animations. Use tables, `inline-block` and absolute positioning.

**E-Ink:**
- Grayscale only. Red suits, highlights and states need shapes, borders, inversion or gray tones, not color.
- Update only what changed: keep references to cells and change their `className` or text, instead of rebuilding the whole screen on every tap.
- No animations and no scrolling effects. Long text should be shown in pages with Prev/Next buttons.
- Large touch targets (at least about 1.2rem tall).

**Security:** never insert remote text with `innerHTML` unless it went through `KOS.esc`. Turn remote HTML into plain text first.

**Content:** original content only (texts, word lists, images), or content whose license allows redistribution.

## Community registries

Anyone can host a catalog: put a `registry.json` with the format above in any public repository (or any HTTPS URL) and point its entries at your app folders or zips.

To use one on the Kindle, open **Store › Sources**, add the raw URL of the catalog (for example `https://raw.githubusercontent.com/<you>/<repo>/main/store/registry.json`) and refresh the store. The URL is stored in the `store.sources` setting (a list of URLs). The official catalog always comes first, so a community catalog cannot replace an official app id.

Only add catalogs you trust: their apps run with the same SDK permissions as official ones.

## First-party apps

| Id | App | Category |
| --- | --- | --- |
| `com.andrythebeast.sudoku` | Sudoku — generated puzzles with a unique solution, pencil marks, hints, best times | games |
| `com.andrythebeast.solitaire` | Solitaire — Klondike, draw 1 or 3, tap-to-move, double-tap to foundation | games |
| `com.andrythebeast.2048` | 2048 — slide with buttons, swipes or arrow keys, undo, best score | games |
| `com.andrythebeast.minesweeper` | Minesweeper — three square boards (9, 12 and 15), a safe first tap, flags by long press or Flag mode, best times | games |
| `com.andrythebeast.nonograms` | Nonograms — generated picture puzzles that are always solvable by logic, three sizes, hints | games |
| `com.andrythebeast.chess` | Chess — against kosd's engine at four levels, as white or black, hints, undo, move list | games |
| `com.andrythebeast.wordsearch` | Word Search — themed puzzles in three sizes | fun |

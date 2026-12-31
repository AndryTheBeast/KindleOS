# KindleOS design spec: "Tab"

Every screen in KindleOS (the shell, built-in apps, Store apps) uses these
tokens. When a value isn't in this file, it doesn't belong in the UI. The
shared stylesheet is `ui/css/os.css`; apps should build from its classes and
only add CSS for what is truly their own.

## Principles

1. **Consistent everywhere**: the same thing looks the same in every app.
2. **Even spacing, true centring**: gaps come from the scale below; anything
   centred is centred on its real box (measure, don't eyeball), and on its
   drawn ink too: a centred box can hold digits that sit a pixel high. Check
   strips with `tools/ink-measure`; numbers beside icons use `ui.inkCentre`.
3. **Black on paper**: E-Ink shows 16 grays badly while refreshing. Use black
   and white for structure and the gray ramp only for secondary text.
4. **Few redraws**: update in place; never animate.

## Spacing

| Token | Value | Use |
|---|---|---|
| gutter | `1.1rem` | page side padding (`.pad`), Home, lists inside pages |
| xs | `0.3rem` | icon to label, tight stacks |
| s | `0.6rem` | between related controls, list row inner gaps |
| m | `1.1rem` | between groups (same as the gutter) |
| l | `1.6rem` | between sections |

Inside boxed things (cards, boxed lists, widgets): `0.9rem` horizontal and
`0.7rem` vertical padding.

## Shape

| Token | Value | Use |
|---|---|---|
| radius | `0.55rem` | buttons, cards, boxed lists, segmented controls, widgets, sheets, dialogs, menus |
| radius-s | `0.4rem` | text areas, chips, switches, small icon buttons |
| radius-xs | `0.2rem` | checkboxes, the switch knob, tiny marks |
| round | `50%` | dots and avatars only |

Borders: `2px solid #000` for every outline. `3px` only for dialogs. Row
separators are `1px dotted #777`. Text inputs are underline-only `2px dotted
#000` (solid when focused, the thicker line drawn inwards, so that nothing under the
field moves). Add/empty slots are `2px dashed #000`.

The **tab** (Palm-style title tab): black block, `radius 0 0.75rem 0 0`
(top-right only), sitting on a full-width rule. Page bars, dialog titles,
sheets, section tabs in Claude, and the lockscreen all use it.

## Type

One family (Amazon Ember on the Kindle), two weights: normal and **bold**.

| Token | Size | Use |
|---|---|---|
| caps | `0.72rem` bold uppercase, `0.08em` tracking | section labels (`.caps`) |
| small | `0.8rem` | secondary lines, captions (`.small`) |
| body | `1rem` | everything by default |
| title | `1.15rem` bold | page titles in the tab, card titles |
| h2 | `1.4rem` bold | big values, dialog titles |
| h1 | `2rem` bold | hero numbers |
| display | `3rem`, `4.5rem`, `8rem` light/bold | clocks, timers, calculator display |

Widget labels use `0.62rem` caps (they sit in a 1.2rem label row).

## Gray ramp

Only these values: `#000` `#444` `#767676` `#777` `#aaa` `#ddd` `#fff`, plus
`#bbb` for secondary text in the Ink theme only.

| Gray | Use |
|---|---|
| `#000` | text, borders, fills |
| `#444` | secondary text (`.muted`) |
| `#767676` | dimmed text (done tasks, past events, other months' days, disabled buttons, a field's hint: the Kindle's own hint gray is hardly to be seen on E-Ink), 4.5:1 or more on both white (4.54) and black (4.62) |
| `#777` | separators and borders only (as text it is 4.48:1 on white, just under) |
| `#aaa` | an off pager arrow, light marks (template lines), and dimmed text on Ink (9:1 on black) |
| `#ddd` | subtle fills (progress tracks, selected-day tint) |

**Contrast is a slider with five steps**, for Paper and for Ink (29 Dec 2026; until then
a theme of its own beside them). The ramp above is step 2, *Normal*. The others change
what each gray becomes, never what it means (`ui/js/tone.js`):

| Step | Words on paper: black, quiet, dimmed | Lines | Besides |
|---|---|---|---|
| 1 Low | `#333`, `#666`, `#767676` | `#aaa` | |
| 2 Normal | `#000`, `#444`, `#767676` | `#777` | |
| 3 Medium | `#000`, `#333`, `#767676` | `#444` | a list's lines are whole, not dotted |
| 4 Strong | `#000`, `#000`, `#767676` | `#000` | titles bold, boxes 3 px |
| 5 High | `#000`, `#000`, `#767676` | `#000` | every word bold |

No step goes under 4.5 to 1, on either side (`tools/scenes/greys.js` reads every word on every app's
first page and every section of Settings: 29 Dec 2026, step 1, Paper and Ink, 114 pages, the least 4.54). Write a new style in step 2's values: the
steps follow by themselves. Never give a gray another meaning.

**High contrast** (step 5) has no grey words and no thin ones: every word is black and bold
(white on a black card). What stays grey says something by it: a button that can't
be used, a field's hint, the days of another month. What stays thin says something
too: a headline that was read, a device that is off. A new component with `#444`,
`#767676` or `font-weight: normal` gets its line in os.css under `body.c5`;
`tools/page-sweep.js --contrast=5` finds the ones that were forgotten.

## Components (use these, don't rebuild them)

`.btn` (`.primary`, `.small`, `.block`, `.danger`), `.btn-ic`, `.seg` via
`ui.seg`, `.switch` via `ui.switchEl`, `.stepper`, `.chip`, `.check`
(`.round`), `.input` / `textarea.input` (in a page always through `ui.field`
or `ui.grows`: a writing box is as high as what is written in it, never lower
than its CSS height, so the page scrolls and turns over all of it; in a dialog
`ui.prompt` gives it five whole lines in a frame of their own), `.search`, `.list` / `.list.boxed`
with `ui.row`, `.card` (`.fill`), `ui.action` (the black call-to-action card:
eyebrow, title, line, icon on the right), `.caps`, `.section-title`, `.empty` via
`ui.empty`, `ui.menu`, `ui.sheet`, `ui.dialog`/`ui.prompt`/`ui.confirm`,
`ui.pinPad` (PIN entry on its own keypad: dots, Clear and ⌫ as on the
Calculator, the hint line turning bold to say what went wrong, every gap 0.9rem),
`ui.toast`, `ui.page` (tab bar + scrolling body + optional foot).

Rules that came out of the sweep:

- A segmented control fills its width; equal widths unless a label wouldn't
  fit, then widths follow the labels (automatic in `ui.seg`).
- End cells in rows (`.r-end`) hold switches, values or chevrons and line up
  with the row's left inset (boxed lists widen them automatically).
- Equal columns: wrap 2-5 children in `.cols`; no hand-made percentages.
  The column gutter is padding on each child, so a bordered child (a card,
  a button) goes inside a plain wrapper `div`, or the boxes touch.
- A dialog's two buttons (`ui.fitButtons`): halves; where the action's words need more, 36 and
  60 %; where they need more still, exactly what they need, as long as "Cancel" keeps what its
  own word needs; and where both can't be had side by side, one under the other at the dialog's
  width, the words on two lines if they must (`.btn-row.stacked`). "Stop following" was 2 px
  wider than the 60 % on the Kindle at the biggest text. What a button needs is reckoned from
  its words themselves (their width, the button's own padding and frame), not from what the
  page says scrolls.
- Three figures in a row (`.cols .card.stat`): the card's sides are 0.4rem, so that the name
  under the figure has the card's width ("Used in 24 h" was cut from 105 to 119 %).
- On a page with ticks (`.ticks`: To-Do, Today) a row's picture stands on the middle of the
  ticks above and below it, at every size.
- Button rows: `.btn-row` takes 1, 2 or 3 buttons (a lone button fills the
  row). Never make `<button>` a `display: table-cell`: old WebKit ignores it
  and the buttons bunch up on the left. Put a `span` cell around it instead
  (as `ui.stepper` does).
- A row whose end holds only a chevron gets a narrow end cell automatically,
  so the title gets the room.
- Row titles are one line, ellipsized. Names that must be read whole (a
  self-test's test names, the Kindle checks) pass `titleWrap: true` and wrap
  instead; `wrap: true` does the same for the subtitle. A few short facts in a
  subtitle ("Book (PDF) · 8 MB · Today 05:14") go on to a second line by
  themselves at 140%: what "…" cut there was the time.
- Status marks in the bottom bar's status cluster (the Remote testing antenna)
  are `.sk-item` icons like the Wi‑Fi glyph: 1.15rem, 0.55rem to the left,
  centred on the bar's middle. They come and go with `shell.setLab`-style
  setters that re-fit the bar, so a favourite may step aside while one shows.
- A section title that opens something (Today's sections) keeps the exact
  `caps section-title` look, adds a `0.9rem` chevron on the right that lines
  up with the row chevrons below it, and gets an invisible hit area that makes
  the tap target 2.6rem tall without moving anything.
- Events in a list use Calendar's row everywhere: a clock icon (a sun for
  all-day), the title, and the time range first in the subtitle. Past events
  are `#767676` in both themes, like completed tasks.
- Empty sections on a dashboard page are one quiet row (normal-weight `#444`
  title with an icon and chevron), not a big `ui.empty` block. It's the shared
  class `.row.quiet` in `os.css` (`#bbb` on Ink, inverted while pressed): use
  it, don't restyle one per app. Its sentence goes on on a second line where it has
  no room; it never ends in "…" ("Nothing scheduled …", in Mono at 140%).
- Every search field is `ui.searchField(input, cls)`: the magnifier stands on the middle
  of the words' ink, at every text size, with larger targets and in every font (it stood
  8 px high with larger targets while each app made its own).
- A title's small words (the "4 books · Recent" beside "Library") give up their last
  parts when the tab is full, and go wholly unless 85% of the title can still be read.
  The title comes first.
- A page with nothing to show has a `ui.empty`: letters of 1 rem under a title of 1.15,
  the same in every app, also inside a text with a size of its own (Wikipedia, a book).
  On a page without a bar it stands in the middle, not a hand's width under it.
- Tiles never leave one alone in its row: two or four stand two by two, others by three.
- A flashcard's side is as large as its length allows: 2.4 rem for a word or two (up to
  30 letters), 1.9 rem up to 90, 1.5 rem beyond.
- Touch targets are at least `2.6rem` square.
- Centring applies inside controls too: a switch knob, a checkbox tick and an
  icon-button glyph have the same gap on all four sides. Icons are centred
  with `position: absolute; inset 0; margin: auto` (any icon size), never with
  `vertical-align: middle`, which follows the font's x-height: 1.5 px high in a
  button, 3 px low in the forecast's rows, 5 px low in a game's squares. An icon
  alone in a table's cell is `display: block`. The switch is content-box so its
  border doesn't eat the knob's gap.
- A board's squares are as wide as they are tall between their lines, all of one
  size, and its frame has no break. Browsers share a table's lines differently
  (`square()` in the Store's Sudoku; `SK.squares` in the tests looks at every board).
- A book font's capitals stand lower on their line than the system font's
  (0.055 of the letter's size in the simulator's serif: 3 px at 140%). Words in a
  row, a table's cell, a circle or a black strip are put on the middle of their
  box by it: `ui.row` does it by itself, `ui.mid(text, bold)` for a cell of your
  own (figures alone are taller than capitals: it takes class `mid-n` by itself). The arrow or the picture alone in its cell is centred without it.
- Mono's letters stand high in their line instead: buttons, choices, chips, dates,
  menus, number cards and the keys get their room from `monoRules` (ui.js) and
  `monoLow` (keyboard.js), worked out on the device from the font it has, at each
  size of letters. A new kind of control with its own padding needs a line there
  (and one under `.f-serif` in os.css). No look is left out of the measuring.
- Two fonts on one board (Sudoku's given figures and the player's) each get
  their own padding: `KOS.middle` in the Store kit measures it.
- A line cut short ends in the "…" of the box that cuts it: that box has the
  size and the gray of the words, not of the title before them.
- A word or a letter alone in its box is centred across by its ink, not by the
  room the font gives it: tabs (`ui.seg`) and the keyboard's keys do it with
  `ui.inkShift` (the side room of the first and the last letter), keypads with
  `ui.inkCentreKeys`. A tile's word (`ui.tile`) is measured whole: the word is drawn once on a
  hidden canvas at the screen's own size, its ink found (`ui.inkSpan`), and the word moved by
  whole screen pixels until at most half a pixel is left. The estimate by two letters was a
  pixel out for one word in five on the Kindle (28 Dec 2026). "The screen's own size" has two
  halves there, each a pixel in its pictures: the Kindle's canvas is 1.8 times finer than its
  screen (`ui.canvasOwn()`: the word is drawn through `scale(1 / 1.8)`, or its letters are those of
  a larger size), and a page laid out in whole pixels (`ui.wholeLayout()`) says a centred word
  begins one pixel left of where it is painted when an odd number of pixels is to spare. Brackets, slashes and the @ hang
  below their line: on the keyboard they go up (`ui.inkLift`) until they stand as
  high as the digits. One line in the middle of a page or a card (a PIN, "Ends at
  14:20") is centred with `ui.midInk`, a value between − and + with `ui.midCell`.
- A big number over smaller words at the same margin (Weather's "10°" over "Clear")
  begins where the words' ink begins: `ui.leftInk(number, words)`. A big "1" has 13 px
  of white of its own before it.
- All of these are measured in the font they stand in, so they are measured again
  when the font or the size changes (`ui.recentre(page)`, called by the shell).
- An icon beside words stands on the words' line: `vertical-align: top` and the
  line's own height (1.35em), as in `.btn .ic` and `.menu-item .ic`.
- The serif font's capitals sit lower in their line, so its one-line controls
  have 0.06rem less room above and more below (`.f-serif` in `os.css`). A new
  one-line control needs the same.
- The Kindle's browser fits a font to whole pixels at each size. What stands on the
  middle of a row (`ui.mid`, a row's title and gray line, a number card) is therefore
  measured at its own size, in every font: `sizeRules` in ui.js. A cell with words of
  another size gets its line there.
- A box's last child has no margin below it (`.md > :last-child`), a control
  has a line height of its own (`.btn`: 1.35, also inside an article's 1.55),
  and a heading that starts a sheet has 1.1rem above it.
- A text button's words are centred by their ink (`ui.tap` sees to every `.btn`
  without an icon); in a graph, a number never lies on a curve: the heights stand on
  the side where fewer pass, and one that would still be crossed is left out.
- A dark strip or fill at the edge of a round frame has round corners of its
  own: the Kindle doesn't clip it to the frame's (dialog titles, progress bars). When exactly was asked
  of the Kindle with a card of 36 boxes (29 December 2026): its browser cuts round only if **neither the
  box nor what is in it is placed** (`position`, `opacity`, `transform`); if one of them is, a ground (a white one too),
  a picture and a drawing lie straight over the corner's line. A ground or a picture then gets its own
  `border-radius`; for a drawing (`svg`) that does nothing: it goes into a plain box with
  `border-radius` and `overflow: hidden` (`.pt-in` in the Companion's room). Only the Kindle's own pictures had shown
  it: the foods' boxes without their left corners, the Companion's room without its lower ones.
  `00-reach.js` looks for it on every screen, in the simulator.
- A heading keeps at least 0.9rem from what is above it, 1.1rem under a search field.
- Segmented controls keep equal cells: pick labels short enough to fit
  ("Days", not "Countdown"). The label-sized fallback is a safety net, not a
  layout.
- Lockscreen sections that can't show at least one row aren't drawn at all.
- A section title is never the first child of a wrapper div: `.section-title:first-child`
  drops its top margin to 0.2rem. Put titles straight in the page body, and toggle
  groups of elements instead of wrapping them.
- Secrets (passwords, tokens) use write-only fields: the field clears after saving,
  a note says "Saved on this Kindle" and a small "Forget it" button sits under it.
  Tokens may show their first and last four characters; passwords show nothing.
- Quick settings tiles fill whole rows of four (12 today). Add or remove
  tiles four at a time, or the last row looks broken. Where a tile exists on some Kindles only,
  another one takes its place there (Bluetooth's and Night light's).
- A tile that switches something opens its place in Settings when it is held; the tap that ends
  the hold switches nothing. Its word may be the name of what is connected: too long, it is cut
  with dots and stands in the middle like any other word.
- A tile (`ui.tile`: a pictogram over one word) has its ink as far from its top as from its
  bottom: from the pictogram's ink to the word's line, not from box to box. Its paddings are
  0.98rem above and 1.02rem below for that (a pictogram keeps 2/24 of its box free above, a
  word 0.15em under its line). On the Kindle's real page: 42 px and 42 px (28 Dec 2026).
  The word is in the middle by its drawn ink (above, "centred across by its ink").
- A button with a trailing icon ("Next ›") mirrors the leading-icon margin
  (`margin: -0.2rem -0.2rem 0 0.35rem` on the icon).
- Footer buttons (`ui.page` `footer`) sit in span cells. The outer cells pad
  `0.7rem` so the buttons line up with the 1.1rem gutter, and paired buttons
  have the same width.
- At the end of a sequence, hide the Previous / Next button
  (`visibility: hidden`) rather than disabling it. Disabled controls are
  `#767676` text with a `#777` border on paper, and `#767676` with a `#444` border on ink.
- Home widget values show two lines at most and end in "…" (`-webkit-line-clamp`),
  never cut mid-word at the tile's edge. A widget's name is never cut: where the
  text is too large for both, its little picture goes (`w-bare`).
- **Choosing a city** is `ui.citySearch(onChoose, …)` everywhere: a field, Search
  beside it, the places found under it with their country, and one line saying what
  went wrong. Whoever keeps the city calls `KOS.setCity`, so the time zone follows.
- **An adder** (`ui.adder`: a field and a black **+**): the + is as high as the field;
  tapped with nothing written it brings the keyboard, never a message.
- In a text, a formula on its own line stands 1.2em in (`p.wk-f`), a program in a 2px
  box in the typewriter font at 0.75em (`p.wk-c`).
- Quoted passages (highlights, the Journal) use the reading serif
  (`"Bookerly", "Caecilia", Georgia`) in curly quotes, with the source under them in
  small muted text: "Book  ·  Author".
- Ambiguous icon actions go behind a *More* menu with words ("Hide from review"),
  not an × that reads as Close.
- Stat cards (a big number over a caps label: Battery, Habits, Reading) are
  `.card.stat` in plain wrappers inside `.cols`, three to a row. Labels stay on
  one line, so keep them short ("Streak", not "Current streak"); the row has no
  bottom margin, so the next section title's margin is the only gap.
  The white over the number's ink equals the white under the label's: the card's
  top and bottom padding differ for that, by font and by text size (os.css).
- A progress bar is `.meter > i` (width in %). On a black `.card.fill` it turns
  white automatically.
- Counts in prose use the hyphenated form: "6-day streak", never "6 days streak".
- Icons: `1.5rem` in rows, `1.2rem` inline with text, `1.45rem` in the
  bottom bar, `2.5rem` on Home.
- **An app's icon fills its square.** Of the 24 units an icon is drawn in, its drawing takes at
  least 15 one way and 12 the other; most take 17 by 17, the AI apps 18 or 19. A tile's icon that
  is drawn smaller reads as a smaller tile beside its neighbours: the laptop that stood for "Your
  computer" was 19 by 13.5 with a screen of 14 by 10, and the owner saw it at once (28 Dec 2026).
  Home's test asks every icon of KindleOS's own for its drawing (`getBBox`), and
  `tools/scenes/homeicons.js` prints them, the smallest first.
- **A face in an icon: the outline at the full weight (2.1), what is inside it finer (1.1 to 1.7).** With
  every line at 2.1 the pets' faces clogged at a row's size: glasses became a mask, a nose and mouth a
  moustache, a tortoise's two eyes a snout (the owner saw it on the fox, 29 Dec 2026). Eyes are round
  dots, corners are curves, and a drawing is judged at a row's size (53 px on the Kindle) as well as large.
- In a menu where the current choice has a check, the other items get an
  empty gap the size of the icon (`ui.menu` does it), so every label starts at
  the same x.
- Opening something from a list of results (Find, Notifications) opens it
  alone (`only: true`: a task's editor, a note, a Settings section) and stacked,
  so Back returns to the list.
- The title tab: the ‹ is centred on the tab's full height (an absolutely
  centred icon in a box as tall as the tab), and the title's ink is centred on
  the tab with `ui.inkCentre(title, text, tab)` each time a page is shown or the
  size or font changes (`page.centreTitle`). Letters and marks that hang below or
  reach past the capitals (g, |, brackets, /) don't count. Measured 0.00–0.01 px off at 100%
  and 140%, with larger targets and in the serif font.
- Status marks in the bottom bar take no width: the notification dot
  (`.sk-dot`, a `0.5rem` circle) sits in the gap between the separator and the
  clock with a negative margin, the same distance from both, so it never costs
  a favourite. Text in the bar (the clock, the %) is ink-centred with
  `ui.inkCentre`; dot, Wi-Fi and battery then stand on the rows the clock's
  figures really fill (`levelBar` in shell.js), so all of them have one middle.
- **The battery** is drawn in whole pixels, in the bar (`batteryIcon`) and on every
  lock screen (`canvas.battery`) alike: the same white above, below and on the left
  of its fill, every edge sharp. A line of 4.75 px has one blurred edge and one sharp
  one, and what is centred by the numbers looks off (seen by the user, 2026-12-24).
- **Small shapes are whole pixels**: a switch and its knob, tick boxes, the dots of Home,
  Focus, the PIN and the Calendar (`ui.wholeShapes`, called whenever the text size
  changes). What stands inside another is an even number of pixels smaller, so the white
  on both sides is the same: a knob of 45.7 px with 5.7 px round it was painted with 5
  above and 6 below, or the other way round, as its place on the page fell. A new shape of
  this kind goes into that function, not into a style in rem.
- **A tick box has its own column**, 0.8 rem from its words at normal and at larger targets
  (also in a web page's form), its middle on the middle of their capitals.
  A page with ticks is given the class `ticks`: at larger targets all its rows get the
  wider column, pictures stand on the middle of the ticks, and all words begin in one line.
  The class may stand on the list alone (the welcome's looks, the computers found on the Wi-Fi).
  The self-test names a tick that stands in no such page or list (*ticked*).
- **What needs the computer asks for it with `KOS.computer.need`**, never with a dialog or a
  page of its own: a line on what it is needed for (at the head of a sentence, "The morning
  brief needs it"), how to get kosbridge, *Computers near you*, the code, *Connect*, and *All about your
  computer*. A switch goes back until the computer is there, then turns on by itself; a button's
  work is done as soon as it is connected. A row says "No computer connected", never "not paired", and never
  sends anybody to another app. The two steps stand in ordinary letters (`.pc-step`): they
  are sentences, not names.
- **A step that is done has a tick in its number's place** (`.badge.yes`, the icon `check` in it), in the
  same black square and on the same middle: the square never changes its size, and its row keeps its
  words, so that nothing on the page moves when a step is done. The number's own few pixels of
  room (`badge()` in `ui.js`) are for figures alone. Used by *Your folder* while it isn't set up.
- **A time's colon stands on the middle of its figures**, wherever the system writes a
  time: a font puts it on the line, at the height of small letters. `text:` does it by
  itself (`ui.put`, `ui.times`); on the lock screens `canvas.text` does. A line that
  changes while its page is open is written with `ui.line`, never with `textContent`:
  it was right when the page opened and wrong a minute later. Only what the
  user or a book wrote keeps the font's own.
- A count that opens a page goes in a header as a button with an icon and the
  number (quick settings' bell), filled (`primary`) while something is unread.
  A section would push the sheet's controls off the screen.
- Text buttons in a title bar (`.bar-r .btn.small`) are `line-height: 1.2`,
  vertically middle: the bar's own line height made them 72 px tall.
- A title bar's buttons stand on the bar's own middle in every font: `.bar-r` has
  `font-size: 0`, because "middle" is the font's (its baseline and half its x-height) and
  put them 3.5 px low in the sans, 2.5 in Mono and 9.5 in the serif at 140 % with larger
  targets. Whatever stands in `.bar-r` sets its own size in rem.
- A button with words beside icon buttons in a bar keeps the icons' own distance: an icon's
  box is wider than its ink, so two icons stood 55 px apart and a worded button 27 px from
  each (`.bar-r .btn-ic + .btn.small`, and the other way round: 0.75 rem, 1 rem with larger
  targets). Measured on the ink: 54, 55 and 54 px.
- A system page that isn't an app (Find, Notifications) uses
  `shell.systemCtx`; what it opens is stacked, so Back returns to it.
- The seven lock screens share one head, one foot and one clock (`lockscreen_ink_test.go`
  measures them): everything in a card is centred by its ink, "AM"/"PM" stands small beside
  the clock on every style, and events use the clock's own way of writing hours.
- On the lock screen an alert is a filled (inverted) card in the bottom card's
  place: the title in bold, then "  ·  in 12 min" (which takes at most three
  fifths of the line); whatever doesn't fit ends in "…".
- Wall tiles share one height: when any tile has a graph, all are 7.4rem
  (the line heights are fixed, so the sum is exact); a full-width tile (a
  thermostat) keeps the name, value and icon where the half-width tiles have
  them, and puts its − and + (2.6rem squares, 2px border, 0.6rem apart) at the
  bottom right, level with its last line. A graph is a 2px line in the text
  colour with a dot for now, no axes.
- The morning brief is one line in the bottom card's place, built like the
  alert: numbers in bold ("12°", "09:30", "3"), words regular, parts split by
  "  ·  " in the softer grey. Outlined (not filled: it isn't urgent) in Tab and
  Word; grey like the other bottom lines in the Classic styles. The weather
  icon's ink is centred on the digits' ink, not its box.
- **The chat box** (`ui.composer`, in Claude, Gemini and AI chat): a rule,
  then the field and Send side by side, both in a 2px box of 0.4rem radius
  and the same height (1.4rem of content + 0.7rem all round), 0.45rem above
  and below, Send's right edge on the gutter. The field is one line and
  grows to three. Its hint is our own line, not the browser's placeholder
  (the Kindle draws that 2 px too high). Never pin a `display: table` with
  `bottom: 0`: the Kindle makes it shorter than its content, and the field
  ran 24 px under the bar. Pin a block, put the table inside.
- **Nothing moves when a value changes size.** A line whose type shrinks to
  fit (the Calculator's sum, Clock's big line, the PIN pad's hint) keeps a
  fixed height: the keys and buttons under it stay where the finger expects
  them.
- **Display type fits the page at every text size.** A size given in rem
  grows with the text setting: Clock's 8rem time was 1081 px wide in a
  956 px column at 140%. Type that large is brought down to its column's
  width (Clock's `fitWidth`), never left to run under the scroll bar.
- **A rule for a card's own mark names that mark.** `.card .ic { … }` also
  catches the icon of a button inside the card (Gemini's "Paste API key"
  had a 76 px keyboard). Write `.card > div > .ic`, or give the mark a class.
- **The head of an app's page** (`.app-head`, `.ah-ic`): the pictogram in its box,
  the name, one grey line under it. The Store's app pages and "How it works" share it.
- **Pictures in a row** (`ui.pictures`): two side by side, a caption under each, ‹ and ›
  beside the heading when there are more; a tap shows one large. A grey frame of the
  picture's size holds its place until it comes.
- **A page with the whole screen** (`page.fullscreen`, the book reader): no bottom bar.
  Its menu is asked for (a tap at the top) and lies over the page; a line it would cut
  in half is covered whole.
- **A still page** (`.covered-page`): a title, a line and one sentence in the middle of an empty page while
  another program draws on the screen (KOReader), Amazon's side starts again or KindleOS
  updates itself (`KOS.readers.still`). It takes no taps.
- **Long text for reading** is even on both sides from about 34 letters a line; in a
  narrower column it is ragged, since the gaps would get wider than the words.
- **Page by page: nothing is hidden, nothing is cut.** Everything is whole on some page
  and clear of the ▲ n/N ▼ box there. No page begins or ends in the middle of a row, a
  button, a field, a box to choose from, a tile, a table's row, a picture or a square code
  (up to 0.8 of the page's height; what is taller is cut), nor with the last edge or the
  empty foot of a card that belongs to the page before. A line with a tick or a round
  button in it is as high as that button (a web form). A little air (0.5rem at most) stays above the first line. The last page
  is full where that cuts nothing, and ends above the box. ▲ goes back through the same
  pages as ▼. "6 / 6" sits in the middle by its ink. The number is counted again when
  the page grows (`refreshPager`). `ui/js/selftest/86-fingers.js` turns every page there
  and back, at 100% and at the largest size.
- **Home's ▲ n/N ▼ box has a strip of its own** under the apps (`ui.pager`'s `under`):
  over them it hid the last app of each page, and no page showed that one whole.
- **Home shows whole rows.** The grid's window is cut to whole rows of apps
  and scrolling comes to rest on a row (`ui.pager`'s `rows`). The rows sit
  midway between the rule above and the bar below, measured by their ink
  (the pictograms' tops, the names' baseline).

## Dark ("Ink") theme

`body.t-ink` swaps black and white. Any app CSS that sets a color, border or
background needs a matching `body.t-ink` rule. Secondary text (`#444` on
paper) becomes `#bbb` on ink. Check every new screen in both themes.

Words stand at least **4.4 to 1** from what is behind them, in every theme.
`tools/page-sweep.js` measures it for every text on every page ("hard to see:
…"); it found the Calculator's hint, a note's tags and its quotes nearly
invisible in Ink (24 Dec 2026), each a `#444` nobody had given an Ink rule.

## QR codes and pages for other devices

- A QR code on screen is always black on white with a quiet zone, in Ink too,
  so phones can read it: two modules in a card (Receive), the standard four
  where the code stands on its own (Wallet, and `KOS.qrView`, the full-page
  code for a phone: Notes' Show as QR code, Settings' Share this Wi-Fi).
  `KOS.qrView` makes the code as big as the page allows, whole device pixels
  per module, and puts it with its caption in the middle of the screen: the
  same gap above and below (it keeps the page's larger, bottom padding on both
  sides), and on both sides across (one more device pixel of quiet zone when
  what is left is odd). In a card, it gets the same gap on all
  four sides. Cards are padded 0.9rem top and bottom but 1rem at the sides, so
  pad the code's cell by 0.1rem vertically (Receive does).
- A page that KindleOS serves to a phone (Receive's `/drop`) speaks the same
  language: the black tab header, caps section titles over a 1px rule, 2px
  borders, 0.4rem inputs, 0.55rem buttons at least 2.9rem tall, and black
  round status marks in lists. It is one self-contained file with no external
  requests.
- Articles in the Library's text reader: the title in bold at 1.45em; the source
  and address in small sans-serif over a dotted rule; section headings in bold
  and unindented; paragraphs as in books.
- Wikipedia articles are set the same way (serif, 1.55 line height, the Library's
  text size), but ragged-right as on Wikipedia: their bold links leave
  justified lines gappy where nothing hyphenates. Links are bold with a 2px
  underline; the infobox is a few facts in a small table; the source and
  licence close the article over a dotted rule. The meta line's short parts
  (Wikipedia · language · N min read) never break inside.
- Pages scroll with the finger; the ▲ n/N ▼ box belongs to *Page by page* only.
  The one exception is long reading text (the Library's texts, Wikipedia
  articles), which turns like a book's (`ui.page({paged: true, lines: true})`):
  don't add others. There,
  the next page starts with the first line that wasn't read whole (cut by the
  bottom or under the pager box), and ▲ goes back to exactly the page before.
  The page number in the title tab changes with the turn, not after it.

## Read-only items

- Something the user can't change here (a subscribed calendar's event) opens a
  detail page, not the editor: the page is named for the kind of thing
  ("Event") with its source as the subtitle, the full title as a 1.3rem heading
  that wraps, then a boxed list (When, Location, From), caps sections for long
  text, and one outlined action that makes an editable copy.
- In lists, its row says where it comes from as the last part of the sub line.
- A heading or button inside a page keeps the same gap (1rem) above and below.

## Reading first, then changing

- A thing opens to be read (a note, an event, a book, an article): the pencil in the
  bar changes it. A form is never the first thing shown.
- A tap on a row opens the thing itself. What else can be done with it is under the
  row's **⋯**, at its right end; in the bar, **⋯ is always the last button**.
- Undo instead of a question: what changes in place and can be brought back (a cleared
  page, a tick, "mark all as read", a list added to) is done at once, and the toast has
  **Undo** for 5 seconds. Deleting a thing asks, since it leaves the screen, and says
  that Recently deleted has it for 30 days.
- A button with nothing to do is gray (`off`), not absent and not answered by a toast.
- What has been seen stays where it is until the page is opened again. Bold is new or
  unread; normal weight is read or done.
- Previous and Next stand at the page's foot, at its two ends (`.pic-nav`), and never
  move; what changes between steps is above or between them.

## Words

- **What a list leaves out is said under it, once and quietly:** a line in `.small.muted`
  through `ui.line`, at the list's own left edge, 0.9rem under the last row ("12 more books
  here are locked, or of a kind KindleOS doesn’t read. They are in the Kindle’s own Library,
  outside KindleOS."). It says how many, why, and where they are; never as a row, which would
  look like something to tap, and not while a search or a filter narrows the list.
- **Nothing leads to a thing KindleOS can't do.** A book it can't open has no "Read" in its
  menu; a tap says why in a dialog with one button ("This book is locked" / "Not a book for
  KindleOS"). No button names another program as the way out.
- An error is a sentence for the reader: what didn't work, then why. `ui.said` gives the
  kernel's words a capital and a curly apostrophe. "Try again", never "Retry";
  "Couldn’t", never "Could not".
- Places are written with **›** ("Settings › Display"). Minus signs are real ones.
- **A text that is quoted stands between “ and ”, and what it quotes itself gets the single
  marks** (`KOS.util.quote`, the kernel's `quoted`): a highlight, a sentence of a book, a
  marked passage. Never `'“' + text + '”'` for a text from a book: one that begins with
  somebody speaking stood between two pairs of marks. (A title or a name the owner typed
  keeps the plain pair.)
- Things side by side in one line stand between " · ". No line begins with the dot:
  it stays with what is before it (`ui.dots`, which every `text:` goes through). In a
  row a fact of 24 letters or less is never broken in two, nor at its hyphen ("6-day
  streak"); a date never is anywhere. Wi-Fi, E-Ink, To-Do and sign-in are one word each.
- A book's title is the book's, without the code Amazon puts at the end of its files'
  names, and what stands in the title isn't said again as its author.
  The gaps before and after it are the same: one space each, measured on every screen
  of the self-test (`00-reach.js`; on 24 December 2026 the one before it was twice as
  wide on every list, and nobody had seen it).
- What must be read whole is never cut: an ingredient, a step, a headline and the
  words of a question wrap. A name in a list is cut with "…" and is whole on its own
  page. When a name and a date share a line, the date comes first ("02:11 · Harbour
  Gazette"): a long name may lose its end, a date never.
- A plain list begins with a line of its own, so it never stands on the box, card or button above it:
  0.9rem between them (`.fm-mine`); `tools/pixel-audit-collect.js`, rule 6, says so when it does.
- What explains a setting is read whole: in a boxed list a row's two lines wrap at the
  big text, in High contrast, in Mono, in a serif **and with larger tap targets** (a
  larger switch leaves its words less room: "…while KindleOS is op…", 28 Dec 2026).
- A field's gray hint is the longest of up to three that fits it (`ui.hint(long, short,
  least, field)`): measured at every size against the field itself, and chosen again
  when the size or the font changes. "Ask Pip, or search everything", "Ask Pip",
  "Ask, or search".
- The names under Home's icons are whole and of one size: where the longest is wider
  than its tile, all of them are set smaller together, down to three quarters, and the
  line keeps its height (`fitNames`, shell.js). Under that the longest ends in "…": five
  and six in a row are the owner's choice.
- Words about hardware are only there on a Kindle that has it ("warm first" with a
  warm light only).
- A number stays with its word ("Code\u00a0128"), and no last word stands alone on a
  line of its own under an empty page, in a dialog, a toast or a gray line: the last two
  go over together (`ui.lastTwo`; the headings of dialogs, sheets and empty pages,
  `ui.said` and every `text:` of a `.muted` or `.wrap`
  element, of a `p` and a `li`, and every sentence in a `div` go through it; a text
  written into an element later asks for it itself: `ui.line(el, text)`, never
  `el.textContent = 'A sentence.'`, which is how "…and how far you / are." came to
  stand under the lock screen's choices at 140 %). Only two short words are glued
  (15 letters together, the last of 8 at most): two long ones left a hole in the line above.
- "Wi-Fi" and "E-Ink" are never split at their hyphen, nor a number from its unit
  ("15 min", "8.4 KB"): `ui.dots` writes them with the hyphen and the space that don't
  break. The sources keep plain ones, copied text gets plain ones back, and a test
  compares through `ST.norm`.
- Letters keep their feet: a line lower than 1.3 of its letters inside a box that hides
  what runs over cuts the tail of a g. Give the words 0.2rem below and take it back with
  a margin (`convert.js`). `00-reach.js` measures it for every letter on every screen.
- Words stand at least 0.3rem from the next column's and 0.2rem from a line beside them.
- A black card's name (the book you are in, today's featured article) takes two lines
  before it is cut, and three at a large text size.
- In an article, a few words over a list that are no sentence are its name: bold, at
  the margin, and nearer to their own list than to the one before (`.wk-lab`).
- A list's numbers stand inside the page's margin like the words above them, also at 10
  and at 100, and in Mono (`ui.lists`).
- An event's hours and how often it comes are written one way everywhere, Find too:
  "Sun 27 Dec · 10:00 – 11:00 · Every week".
- A name too long for its tab stands whole on the page under it (`ui.page`'s
  `whole: true`; `'sub'` also shows a subtitle that had no room).
- A title of the system's own is never cut. Give it a `short` one for where it has no
  room ("Recently deleted" → "Deleted"); its small words are whole or not there. Only a
  name (`name: true`) may end in "…", and only while most of it shows. Where neither has
  room, the thing's name is worth more than the app's: To-Do's tab says "Personal"
  (`swap: true`).
- A unit is never shortened to its last word: "Miles an hour" is no "Hour", "Square
  metres" are no "Metres" (`convert.js`, `BRIEF`). A currency may be: its code says which.
- A date keeps its year, a number what it counts, on one line: `KOS.time.dateLong(d,
  true)`, `ui.facts([…])`. A longer fact (over 24 signs, fewer in a wider look) may break
  between two of its words, never inside one ("reade / r"): `ui.facts` sees to it.
- An accent that came as a sign of its own (a book's file name) is joined to its letter
  before it is drawn, "Música": the Kindle's fonts put the loose one beside it
  (`ui.composed`; in the kernel `norm.NFC`).
- Spaced capitals that are centred leave out the white after their last letter
  (`.center .caps` has it built in; a class of an app's own: `margin-right: -0.08em`):
  "FEELS" stood 2 px left of the middle. The self-test says so wherever it finds one.
- A small button at the end of a row is as wide as its own words; the row's text gets
  the rest.
- A word wider than its tile gets smaller letters (Home's widgets), down to the normal text
  size's smallest: 0.75rem at 100 %, 0.6rem at 120 %, 0.55rem at 130 and 140 % (0.7rem divided
  by the text scale; on the screen that is never smaller than 0.7rem at 100 %). Twelve letters
  stay whole in every font up to 140 %; only a longer word is broken.
- The bottom bar is fitted anew whenever its status changes its width: the battery's figures,
  the Wi-Fi sign, the dot, the Remote testing mark, a longer time. No favourite is ever
  narrower than its icon.
- An open sheet follows what it shows: Quick settings' time, its battery and network line and
  the Wi-Fi tile's sign change with the Kindle, not when the sheet is opened next.
- No line begins with the dot between two facts: the dot stays with the fact before it
  (`ui.line`; never write facts with " · " into a line by hand).
- A picture's place is taken from its square, never from its drawing: ask `ui.boxOf(icon)`,
  not the svg's own `getBoundingClientRect` (the Kindle answers that with the drawing, and a
  rain cloud stood a pixel off the other days' pictures).
- Whether a box hides a line of its text is asked with `ui.hidesLine(el)`, not by comparing
  `scrollHeight`: Bookerly's lines say they are 4 px taller than they are.
- Three widgets as lines are equally tall, with their words at one height, also when a long
  name is cut with "…".
- A big time keeps one size from minute to minute: it is chosen with "00:00" and with room
  for the shift that centres it (the desk clock, the Wall).
- `ui.midInk` looks at where the browser really put the text and corrects itself: the Kindle's
  puts every letter on a whole pixel.
- A message in a dialog is a whole sentence with its full stop (`ui.alert` adds a
  forgotten one), and the toast that announced what then failed goes with it.
- A toast is in its place when it first shows (one drawing on E-Ink, not two).
- The Manual calls a page, a switch or a button by the name it has on the screen
  (`tools/check-names.js`).
- A title has no small words when there is nothing to count: never "0 notes" or "0 open".
- A name inside a message stands in quotes, as it is written: “notes.txt” already exists.
  (Without them it got a capital at the beginning of the sentence.)
- No line begins with a space or a dot (the page sweep looks for both).
- An empty page says what would be on **this** page: *Completed* says "Tasks you tick
  off are kept here", not what the page before it said.
- The day's high and low are written one way everywhere, highest first: "13° / 11°". Only
  Weather's own page has the room to say "High 13° · Low 11°".
- An hour alone is "14h" on a 24-hour clock and "2 PM" on a 12-hour one, on every lock
  screen, widget and card.
- What has little room has a second, shorter wording instead of "…": a widget's line and
  its name ("World clock", then "World"), a unit ("Kilometres an hour", then "Km an
  hour"), a currency ("British pound", then "Pound"). `KOS.widgets.fill` takes a list of
  wordings, the longest first (and `line`, the wordings of a widget as wide as the page);
  `KOS.convert.named` does it for units and money.
- A row whose end is a picture alone (a chevron, a tick) gives it the narrow end cell, so
  the words before it have the room.
- Dates as people say them ("Wed 23 Dec", "In 3 days"), never 2026-12-23. A date or a
  time is tapped (`pick.js`), never typed.

## Sheets, menus and toasts

- Every menu has a title: the name of the thing, or what it is ("Note").
- A menu's row may have a second, smaller line that says what it does. The choice that is
  on has a check; the others an empty gap, not a dot.
- A sheet taller than the screen scrolls inside, with its title in place.
- A toast stands on whatever is lowest on the page: the keyboard, a sheet, the page's
  foot, a writing box, the page buttons, or the bottom bar. It has a white edge, so black
  on black stays apart. One sentence has no full stop in it, two have both.
- A dialog with a field stands above the keyboard, whole.
- A picture that can't be fetched never shows the browser's torn page: an app's box
  gets the puzzle piece, a picture in a page its own words, any other a thin frame.
- Sheets and dialogs of any length scroll inside; OK and Cancel are always on the
  screen. A name inside a question is shortened with "…", the question never is.
- A plain message leaves with the next tap, one with a button (Undo) stays its five
  seconds, and "Asking…" goes the moment its answer comes.
- An answer a dialog can't use keeps the dialog open, with what was typed, and says in
  bold, where its message was, what is wrong (`ui.prompt`, `check`). A page's button that
  misses something brings that field and the keyboard (`ui.need`); never only a message.
- A sheet with a field of its own keeps the keyboard; any other closes it.
- A page with fields and a button that keeps them (an event, a task, a habit, a
  recipe, a pass, an alarm) asks when it is left with something written: *Leave
  without saving?*, with *Leave* and *Cancel* (`page.form()`). A page that saves by itself (Notes,
  Journal) never asks.
- What has just come up can't be pressed by the second tap of a double tap (the
  same place, until the new page has been at rest for 400 ms: while it is still
  being drawn, nobody has seen it). Nothing needs to be done
  for it: the kit sees to it, and a fast hand on two different things is never held
  back.
- What can't be saved is said once, in a toast ("Not saved yet: …"), and is tried
  again; the words stay where they are.
- No line under a title tab, a search field or a wide button: the thing itself is
  the line. A list that comes right after one of those has no first line of its own
  either (os.css does it for the usual places; `.list.bare` for any other).
- Raised and lowered signs (x², a button's 10ˣ) are written with `ui.powers`, in the
  letters around them: the font's own ² comes from another font on some sizes and
  sits at another height.
- `ui.seg` breaks into more lines when its words don't fit, or stands as a column
  (`column: true`) beside what it changes (the lock screen's Style, beside its picture).

## Levels, figures and waiting

- A level (the front light, warmth, an alarm's light) is a **slider** and nothing
  else, no − and + beside it: a wide bar with the corners of a button, black from the
  left as far as the level, its icon on it at the left, and "Off" or "40%" at the right
  of its name above. The whole bar is for the finger. The icon is drawn twice, dark on
  the empty bar and light on the black, so any level cuts it cleanly (`ui.slider`,
  `ui.level`).
- What applies to the whole screen (the contrast) is drawn once, when the finger is lifted;
  meanwhile only the bar and its word follow (`late`).
- **What is going on** (a timer, a download, an answer on its way) stands in the bar at the top
  as one small button: an icon, one word or a few signs ("12 min", "Writing", "Low"), and "+1"
  when there is more. It comes before the
  page's own buttons and only where the title keeps all its words; elsewhere its icon stands
  beside the clock at the bottom. Whole minutes, never running seconds. A tap opens it, holding
  it lists it with Pause and Stop. The app it belongs to doesn't show it. The Companion's stands
  there while nothing else does: its face and one or two words. (It stood in the bottom bar's
  middle for an afternoon: a fifth thing between four keys, squeezed on both sides. The bottom
  bar is for going somewhere, the top one for what is so: 30 Dec 2026.)
- **An empty field's hint is whole.** With a name in it there is a shorter one for when it doesn't
  fit: `words(text, short)` of a composer, `ui.hintFits(input, short)`.
- **A clock stands on the middle of its 0**, not of all ten digits: the Kindle's Mono has a 3, 4, 5, 7
  and 9 that hang below the line, and Home's clock stood 4 px high for them (30 Dec 2026).
- **A dialog's title of one line stands on the middle of the black that is seen**: the strip and the
  frame's own line above it (`midTitle` in ui.js).
- **What stands under a page's writing box keeps the gap of the boxes above it.** A line that is
  empty most of the time ("Saved at 22:29") takes no place while it is.
- A big figure is centred by its ink, and its unit under it by its own (Focus's "5"
  over "minutes"). Figures that must fit shrink; they never end in "…".
- A number too long for its place says so in a smaller size first; only a sum being
  typed is cut, and then between two keys, never inside "sin(".
- What is on its way says so in words after a moment (`ui.soon`), in the place where
  it will stand. Nothing moves when it arrives.
- No connection has one picture everywhere (`wifiOff`), one sentence, and Try again.
  The title says what didn't happen ("Couldn’t open the article"), the line under it
  why ("Couldn’t reach Wikipedia. Is the Kindle online?"); never the same words twice.
- What is known without the internet is still said: the city's name over a forecast
  that hasn't come, never "Set your city" to somebody who has set it.
- An error says what happened and what to do, in words for a reader: never an address,
  a file's path, "HTTP 500" or a program's own words (`kernel/answers.go`, `inWords`).
- A page about a day (Today, Calendar, Journal, To-Do, Habits, Focus) is about the new
  one after midnight, without being opened again. Words being written in the Journal
  stay with the evening they began in.
- The night has its own sky: a clear or cloudy night shows a moon, never a sun.
- Nothing shows a focus frame: the Kindle has no pointer, and one was left standing
  around the page after an update.
- **An answer that is written while you wait** (an assistant's) says in its own bubble
  what happens before its first sentence, in italics: "2 questions are before this one…",
  "The model is starting on your computer…", "Reading part 2 of 5…", "Thinking…". It then
  arrives a whole sentence at a time (one partial refresh for each, never one for each
  word), and Stop stands where Send stood, at every moment.
- **Who answered** stands under an answer in the small grey line, joined by dots: the
  model, "on your computer" when it never left it, where it looked ("from Calendar"), how
  long it took. A row that names an assistant says its state in the same words everywhere:
  "sleeps until you ask", "starting", "awake", "it doesn’t answer just now".
- **Never somebody else's answer**: when the one who was asked can't answer (switched
  off, asleep, no model), the page gives the reason and Try again, with the other ways
  beside it. It never sends the words elsewhere by itself.

## Text to read

- Any text in the OS that can be read can be held: the word gets a gray mark with two
  handles, and the panel (dictionary, Wikipedia, Copy, Highlight) comes up whole.
- A highlight is a gray band under the letters, never over them.
- Lists, texts, books, Wikipedia and the Browser all follow **Settings › Display ›
  Scrolling**. No page decides that for itself.
- An article: its title at 1.6em bold, one line of who and when in gray over a dotted
  rule, then the text; what comes next is a boxed row after its end.

- **A page that is a picture** (PDF, comic) follows the same rules as a text: the same
  head, foot, turning and panel; only the picture moves under it. The next page is drawn
  ahead, and while a sharper piece comes the coarser one stays.
- **Sending words away** (Translate, Ask, a report): the page names who gets them before
  the button that sends them, in one gray line, and shows what is sent. No assistant set
  up: the page says so and leads to Settings, it doesn't hide the button.

## Pictures to choose from

- Tiles, three to a row at every text size, each in the
  shape of **the screen, not of the page**: on the Kindle the page is 112 px shorter. The
  shape comes from the kernel. Every tile of a row is equally high, its name under it whole.
- A tile keeps its place while its picture comes: an empty frame, then the picture. What is
  wanted in large opens on a page of its own, with who made it under it.

## The companion's pictures

- **Black line, white paper, four dot tones** (12, 25, 50, 75 % ink; a dot is two pixels of
  the panel). No grey of the ramp inside a picture: a dot tone is only black and white, so
  the fast partial refresh, which knows only those two, draws it as it is.
- **Drawn for the panel's pixels.** The kernel is asked for the size the frame has, and the
  picture is shown at exactly that size. Never scale one with CSS, and never put one inside
  something that is scaled: the dots turn grey (measured on the Kindle).
- **A picture is a board:** paper in every theme, in the frame every picture has (2 px,
  the radius of a card; white frame in Ink).
- **The pet stands in the middle of its room, on its floor;** what belongs to a mood (the
  marks of gladness, the z's of sleep, a thought) is drawn in the corners of its own box,
  and the room's furniture keeps out of them, so nothing ever touches. Nor does a mark
  touch the pet: six pixels of paper stay between them, measured for each kind at each age
  (an ear, a tuft or a tail moves the mark; a kind with no room for it is drawn smaller).
  A wish is a round thought of 38 with two small ones leading to its head.
- **A face is never hidden** by what stands before the pet: a tub, a towel or a blanket
  ends under its eyes, lower for a kind whose face sits low.
- **A portrait** (a tile of the album, of the kinds to choose from) stands in the middle of
  its frame by all its ink, the marks of its mood with it.
- **An unhappy face asks,** its brows rising towards the middle; only a grumpy one frowns.
- **Never animated.** A change of mood is one new picture; the room is redrawn only when
  the picture differs from the one that stands there.
- **What it says** stands under the room in the middle of the place two lines take, so the
  buttons under it never move. A sentence that needs more (a name of 23 letters at 140 %) is
  written smaller until it is no higher than two lines; its place keeps its height.
- **Its room is one screen.** The room takes the height the rest of the page leaves (never
  less than 0.36 of its width), so nothing of the page is ever under the edge: at 140 % with
  larger targets the room is lower, and the pet in it as large as before.
- **Its levels** are six small bars under its line, each under its pictogram, all the same
  width, redrawn in steps of 5. They say how it is at a glance and are one control: a tap
  opens them with their words.
- **What can be done with it** is a row of tiles (`ui.tile`: a pictogram over one word),
  five in its room, three in the tub, the same height in both. A tile that is on (Wake,
  while the lamp is off) is black.
- **Its leaves stand in the bar** as words ("74 leaves"), not as a pictogram with a badge:
  the number is the button, and it opens its things. An egg has none.
- **The shop and the wardrobe are one page:** every thing under where it goes, three tiles a
  row, a square picture over its name and one line of small print. That line is grey for a
  price ("20 leaves") or a season ("In spring") and black and bold for what it has ("On",
  "In its room", "Its own"): what is the pet's reads as a name, what is the shop's as a
  price. A change of one thing redraws only that line, never the page.
- **A thing is tried on in its sheet:** the pet with it, half the sheet wide, or its room
  with it, three quarters wide and lower than wide; then one line about it, one line of
  words for what it takes and what the pet has ("It takes 35 leaves, and Pip has 200."),
  and one button. Too dear, the button leads to how leaves come; another season's has no
  button at all.
- **Its places are behind a door in the bar** (book, door, leaves, About, in that order): a
  menu of five lines, each with a word under it, and "Pip is here" under the one it is in.
  No page of its own and no map: the room's picture is the place.
- **Its book is a menu of three lines** (Album, Growth, Collection), each with how much
  there is under it ("5 pictures", "14.5 cm · 537 g", "3 of 77"). They were rows of About
  until that sheet was longer than the screen and its two buttons lay under the edge: a
  sheet that is opened to read a few facts fits the screen at 100 %. About keeps what the
  pet *is* (kind, age, hatched, what it became), the owner's birthday, Rename and Say
  goodbye. Where the bar is too narrow for four, About goes behind "More" first, then the
  book, then the door: the leaves stay longest.
- **The collection names what was found and counts the rest** ("3 of 5", never the two that
  are missing): a book to fill, not a list to work off. A found name is whole on its line
  (`.pt-whole`): a line ends after a comma, never inside "Half-moon glasses".
- **A day of the year is picked without a year** (`ui.pickDay`, a birthday): the month by
  its name, its days from 1 in rows of seven, no weekdays over them, February with its
  29th. What is not kept is not shown. Five rows always, so the sheet keeps its height; the
  cells a month has not are gaps, and no keys.
- **Outside its room the pet has one line, and it is polite.** In Focus and Habits a muted
  line under the page's own (same grey, same size, same left edge, no gap of its own); in
  Today a section like the others; in Weather a quiet row between the sky and its three
  boxes, 1 rem from each; in the Journal the day's own card with its face in place of the
  quote mark. Nothing where it is not wanted: no heading, no empty room, no "Locked" row.
  It never opens a message: its pride rides in the timer's own dialog. It never says what
  it wants on the lock screen, which is looked at fifty times a day.
- **Home's widget is the pet in three words**: its name where a widget has its label, how
  it is ("Content", "Hungry", "Asleep") as the value, "Day 12 together" under it. As a line
  (the largest text): "Content  Pip · Day 12 together".
- **The lock screen's pet card is a card of its own height** (160, the others 96): a
  portrait needs room, and a 60-pixel pet is a smudge. Its tones are dots, as in its room.
- **More than six choices are not one line** (`ui.seg(…, false, most)`): the lock screen's
  eight cards stand four and four, each as wide as the others, at every text size. Side by
  side at 100 % their words had 6 px of room.
- **A cake stands beside it on a birthday, in every place,** on the little table indoors
  and on the grass in the garden; a hundredth day and New Year's Day have a line and no
  cake. A feast never hides what it needs.
- **A place is drawn at the sides of the room only.** The pet stands where it always
  stands, as large as always; what makes a kitchen, a bathroom, a garden or a library is
  left and right of it and behind it, in the same strokes and tones as its own room. Its
  own things (wallpaper, rug, lamp) stay in its own room.
- **Night out of doors is dark paper with light ink:** the sky and the grass in the dark
  tone, fence, moon and rain in white. An empty shelf of the library has a back in the
  lightest tone, so a case with no book in it is a case and not a white box.
- **A tile's drawing fills its square alike:** every thing is scaled by the measure of its
  place (a hat by the widest hat), so a small one is small beside a large one, and none is
  under a third of its tile. A wallpaper's tile is four whole steps of its pattern, a rug's
  a rounder rug of the same pattern.
- **A date under a picture is short** ("23 Sep", and "13 Oct 2025" for another year), day
  and month held together: a long month beside its year was cut in the middle of the year
  at the biggest text. The sheet that opens says it in full.
- **What can be touched in the picture** has a button laid over it with a name of its own
  ("Stroke Pip", "The lamp"), at least a tap target large, never over another.
  The room itself is a scene (`data-scene` on its frame): the pixel audit measures the
  places in it and never the room as "a box with its content in the middle". A picture in
  a tile (a food, a portrait) is still measured.
- **The larder** is four shelves, one under the other: the shelf's name in bold caps with its line
  under it, then its foods side by side, three to a row, all on one screen at the usual text. A food
  is a wide, low box: its picture on the left, and in the middle of the room beside that its name and
  what was found out about it (a heart, "New", "No thanks"; nothing for what it likes). The middle is
  counted from what is seen: on Ink from the edge of the picture's white ground, on Paper from the
  drawing, half a rem before that. Where a word has no room beside the picture (140 %), all of the
  boxes are drawn tall: the picture above, the words under it. Checked by "The larder's names".
- **The words under a picture** (an age, a date, a taste) are the OS's own and are never
  cut short: where a tile is too narrow for them (Mono at the biggest text) they go on to
  a second line. (A name the owner gave, as under a background, may end in "…".)
- **Choosing:** tiles three to a row, as pictures to choose from; one in large on a sheet
  with what it is like, smaller where the words need the room, so the sheet's button is
  never under the screen's edge.
- **Under a page of a book** the companion is a portrait in a seat of 1.8 × 2 rem at the
  left of the line under the page, its middle on the line's, the chapter's name half a rem
  after it. One picture for a look of the pet, shown at its own size, never one a page. In
  the Ink theme it sits on a white tile, as every picture of it. Its word there is never
  cut: the long one, a short one, or the chapter's name.
- **Where it answers** ("Ask <name>", Find's page) it is a portrait of 2.4 × 2.64 rem at
  the left of its line (`.ask-says`, 0.9 rem under the field), and the line stands in the
  middle of the portrait's height; a line of several rows grows downward from there. The
  line is its own words in the first person, in the page's sans at the text's size, never
  bold, never in a box: it is said, not shown. With nothing to say the whole of it is
  gone, portrait and all. On the page with nothing typed the pet itself stands where an
  empty page has its icon, as high as that icon (3.6 rem, so 3.27 wide), and its place is
  kept until the picture comes: one draw, not an icon and then a picture.
- **What it would change is a sheet of switches** ("Good night"): one row a change, its
  icon at the left, what it does as the title, the detail under it, a narrow switch at the
  end; what stands as it is comes after the list as plain sentences in the small muted
  type, never as rows without a switch (rows are things to touch). The two buttons are
  always in sight: a sheet that needs the height is `tall` (97 % of the screen, as the
  pickers are), and its first line is one short sentence.
- **A suggestion is its line and two rows**, under the section title "A suggestion" where
  the results stand: the row that opens the place (the app's icon, a chevron), and "Not
  this kind again" (the close icon, no chevron: it opens nothing). It takes the empty
  page's place, never stands above it, and nothing about it is bold, boxed or badged.
- **Suggested words on the keyboard are never cut.** A long one makes all three smaller
  together (0.9, 0.8, 0.72, 0.65 rem), so the row stays in one size.
- **A page that is the pet's keeps the page's own parts.** "Ask <name>" is Find with a
  line, not a second page that looks like Find: the same field, section titles and rows,
  the rows made by `KOS.find.row`. Whatever it does for its owner elsewhere should be
  built the same way: the page that is already there, and one line of its own.

## A round of questions

`KOS.pet.round(page, opts)` is the one part for asking with answers to choose from (a
chapter's questions, the words it keeps). Use it, don't rebuild it.

- The question in bold (1.15 rem); a sentence of the book under it in the book's own
  serif; the answers in a boxed list, their text in normal weight and wrapped, read whole.
- An answer's row ends in a mark's cell, as wide as an arrow's (`endCls: 'chev'`): the
  text has the room up to it. Empty before an answer; then a tick on the right one and a
  cross on a wrong choice, the right one in bold. An answer is given once.
- Under the list one line: "Right." or "Not this time.". It keeps its height when empty,
  so nothing moves when it is said. Never a word of blame, and no score while it runs.
- The way on ("Next", "See how it went") comes only after an answer, where it would
  stand all along. With a place to read it: two buttons, "Read it there" and the way on.
- Longer than the screen (large text, long answers): after an answer the page goes to its
  end, so that what was said and the way on are seen. The next question begins at its top.
  **Whatever an action brings must be on the screen after it**, here and anywhere else.
- The bar says the round and "2 of 5". At the end: how many were right, in the empty
  state's shape, with "Another round" and the way back.
- In High contrast every answer is bold: the marks tell right from wrong.

## Asking before a change

- When something other than the user (Claude) wants to change the user's data, show
  a dialog titled with the question ("Add a task?"), one plain line saying who asks,
  then the exact values as a label/value table (caps labels, bold values, dotted
  rules, aligned on the baseline), an outlined preview box for longer text, and two
  buttons: *Don’t* and a verb naming the change (*Add task*). Gaps are all 0.9rem.
  It can't be dismissed by tapping outside; a request that goes away closes it with
  a toast.
- What was changed is listed on the reply afterwards with a check icon per line.
- **A question with a choice in it** ("Turn on remote testing?", for 4, 8 or 12 hours): the
  words end in what is chosen ("It turns itself off after:"), then a `ui.seg` as wide as the
  two buttons, 1.1rem under the words and 1.1rem over the buttons (`.dialog > .seg`), its
  safest choice on, and on again each time the question opens. Such a question is its own
  dialog on `ui.overlay` with `onclose`: Cancel, Back and a tap beside it are all a no, and
  each puts back the switch that asked. The Self-test suite's `askGaps` measures it.
- **An answer that goes on:** while more of an answer is on its way, a gray italic line
  under it says so ("Still writing…", like "Thinking…" before the first words); it goes when
  the answer is whole. Where the answer is longer than the screen, that line is below its
  edge, and the page is not moved under a reader's eyes: then the empty writing box says it
  (`composer.hint()`), which is always in view. Under a whole answer stands who wrote it; a
  sentence that the Kindle said itself is marked "This Kindle", never with a model's name.
- **What has been changed, the Kindle says itself** ("I added “Work” to your Calendar:
  Tuesday, 29 December (tomorrow), 08:30 – 19:30, at the library."): with every value it
  wrote, so that a wrong one is seen at once. Never a model's word for it, and no toast
  beside it that says the same.
- **A change of something that is there** shows each value that changes with the old one
  under it, on a line of its own in regular weight ("was 08:30 – 19:30"), and the others as
  they are; the button names the deed ("Change event").
- A tick by hand (a task, a habit, wherever it is) says so in a toast with
  **Undo**: the message on the left in bold, the button on the right, inset
  0.4rem from the toast's top, right and bottom (white on the black toast,
  black on Ink's white one), 2.6rem tall. It stays 5 seconds. Undo takes back
  exactly that tick and the screen is drawn again; there's no second toast.

## Accessibility

- Size everything in rem. The text size multiplies the root font, so a px size is
  a bug: it won't grow with the rest.
- Give every page action a `label` (it names the button for screen readers and is
  its text in the ⋯ menu when the bar is crowded). Put the actions that matter
  most last: the leftmost ones go into the menu first, and before them any that
  says `yields` (the Calculator's History: Units and Currency stay side by side).
- A menu line that needs two lines goes on under its own words, never under the
  icon; the icon stands on the row's middle (class `hang`, `ui.menu` sets it).
- A field's gray hint is whole in the widest look too (Mono at 140%: some 23
  letters beside a +): `tools/page-sweep.js` says when one is cut.
- What changes with the time is measured at every time, not at the one the test
  happens to run in: at 00:25 the lock screen's clock stood 1.5 px off the middle
  and a minute later it didn't (25 Dec 2026).
- Larger tap targets only grows existing components. A new component that can be
  tapped needs its own `body.a-big` rule next to the others at the end of os.css.
- A screen that has to fit one page (a keypad) fits itself at every size: shorter
  keys first, tighter gaps next, smaller text only as a last resort and never
  below the 100% size where the screen allows it.
- At the largest text a screen may say less, never half a word: Weather shows every
  second hour, Currency three amounts, a widget leaves its picture out, a title's
  buttons go behind ⋯, the bottom bar holds fewer apps. What went is still one tap away.
- While the keyboard shows, the box being written in is as tall as whole lines allow,
  and no line of it is cut by the title bar.
- Dialogs sit low in one-hand mode; don't position a dialog yourself. The three
  buttons of its bar (Back, ▲, ▼) are centred by their ink at every text size.

## Links in text

- A link inside text (a `[[note]]` in Notes) is bold with a 2px solid underline. A
  link to something that doesn't exist yet is regular weight with a dashed
  underline; tapping it offers to create the target. No colour, no icon.
- Where a list of connected things is shown, use caps sections in the same order
  everywhere: what this links to, what links here, attachments (sketch pages),
  then one outlined action to add more.

## Games

Every game in the Store uses the same frame, so moving between them feels like
one OS:

- A text bar on top in bold: what you're playing on the left, the time or the
  state in the middle, the score or count on the right. No buttons in the bar.
- The board in the middle, as large as the space allows and centred.
- One row of buttons at the bottom: 2px borders, 0.55rem radius, 2.6rem tall,
  0.85rem bold labels, 0.25rem apart, with the outer edges on the page margins.
  A selected mode is inverted; an unavailable button is #767676 (its border #777).
- Gaps between the bar, board, captions and buttons are all 0.6rem, rounded to
  whole pixels. The block is centred top to bottom, with the same space above
  and below. Solitaire's columns take all the height that's left, so its
  buttons sit at the bottom.
- New games, results and choices appear in a panel that covers the page. When a
  game ends, the panel's button returns to the finished board ("See the
  picture"), so you can look at what you made.
- Boards that are pictures (the chess board) look the same in Paper and Ink.
- What stands in a corner of a board's square (the letters and digits at the edge of the chess board) stands inside every
  frame that square can get: 6 px in where the thickest frame is 5 (a selected square 4, the last move 2 + 2, a hint 2 + 3).
  The pieces of a set stand on one floor, like letters on a line; the set is balanced round the middle of the square (the
  tallest a little above it, the smallest a little below), not each piece by itself.
- A panel is shown with `KOS.sheet(panel)`: at a large text its lines move closer, and
  what still finds no room is reached with the finger. One button in it is black, the one
  that goes on ("Continue", "New game"); the others are outlined.
- The level stands in the title as small words ("Sudoku  Medium"), a time is m:ss, and a
  best time is kept to the second.

### Games with the Companion

The pet's own games are pages of its app, not frames, so they are built from the OS's
parts and follow the rules above only where a board is one:

- A game's page: the pet's face and its line on top (`.ask-says`, as on the Ask page),
  then the game, then one row of buttons. The line is where everything is said: whose
  turn it is, what happened, the result. No toast for a turn.
- A board is a `.keys` grid (noughts and crosses, the sixteen cards, the letters, the
  four throws): one kind of key for everything that is tapped in a square. A mark or a
  letter stands in its key's middle by its ink (`ui.inkCentreKeys`). A pair that was found
  and a letter that is in the word are inverted; a letter that is not is an unavailable
  key (#767676). Nothing else on a board is gray.
- A count, a word and a clue stand in a box of their own (2px border, the common radius),
  the line in its middle by ink (`ui.mid`, across with `ui.midAcross`).
- What has to be looked at stays until the next tap, with a black button to go on
  ("Go on", "Ready"). Nothing blinks, moves or counts down.
- The end of a game: its word in the line, the leaf under the board in small gray words
  ("1 leaf for playing."), and two buttons, **Enough** (outlined) and **Again** (black).
- In a Store game the pet has no face: its name stands in the words ("Pip would go
  left."), a hint in its name fills nothing by itself, and the game's own keys keep one
  width whether its key is there or not.
- A message lies over the page for a few seconds like the bars do; its button is never
  counted as lying over what the page shows under it.

### The Companion's pages of words and of friends

- **A day of its diary** is a card: the day in small capitals (`.caps`), then its words in
  running text, left-aligned, never cut. A Sunday's letter stands under a hairline in
  italics. Today's card says so in its capitals ("· TODAY"). Cards of "On this day" say
  how long ago first ("A WEEK AGO · …").
- **A line it knows** is a boxed row: the sentence bold and wrapped, where it has it from
  in small gray words under it. What was struck out stands in a box of its own under
  "Struck out", the words crossed through, "Know again" at the right.
- **Who wrote it:** an answer a model wrote has one small gray line under it, centred
  like the answer ("Written by this Kindle's own model"). A line of the pet's own rules
  has none.
- **Somebody with a face** (the one it visits, a visitor, one in a friend's garden) is a
  card with a small portrait at the left in the common picture frame, a bold line and a
  small gray one beside it, both in the portrait's middle, and the buttons in one row
  under them: the one that brings somebody home is black, the other outlined.
- **A postcard** is a card with the picture of the two in its frame, centred, the day in
  small capitals and one line of words: who, and where.
- **A Kindle's name is its owner's**: it wraps and is never cut (`titleWrap`), on the
  Friends page, in Beam and in Settings › Known Kindles.

## Keyboard

- Every field uses KindleOS's keyboard; never set `readonly` yourself on a field
  people type in, and use `data-kbd="off"` only for fields with their own keypad
  (the PIN pad). A screen with a field must still work in the space above the
  keyboard (46% of the screen at most): keep the field near the top or let the
  page scroll it into view, and keep empty states short.
- Keys: 2px borders, 0.55rem radius, bold; function keys have a #777 border;
  Enter is inverted; a pressed key is inverted. Icons 1.45rem (1.4rem in the
  suggestion bar). The suggestion bar's cells are flat, split by 1px dotted
  #777 rules, the first suggestion bold.
- Nothing slides or fades: the keyboard appears and goes in one redraw.
- A key counts where the finger went down. Sliding off Delete, Shift or Hide does
  nothing, and while the keyboard shows, a swipe up from the bottom edge is typing,
  never Home. (The Kindle's browser sends no `mouseleave`: compare places.)

## Checklist for a new screen

- [ ] Gutter is 1.1rem; nothing touches the edge except full-bleed rules.
- [ ] Only tokens above; no new radius, size or gray.
- [ ] Everything that looks centred is centred, and gaps are even, by the drawn ink: `node tools/page-sweep.js --apps=<app> --pixels`, at 100% and with `--scale=1.4 --big`; then on the Kindle.
- [ ] Rows in a list have equal heights and one separator style.
- [ ] Nothing under a value moves when the value gets longer, shorter or smaller.
- [ ] What repeats by itself (a tick, a poll, a preview) gives no picture a new address each time, and the page's memory on the Kindle is the same after an hour of it.
- [ ] Dates from strings go through `U.parseYmd`: the Kindle can't read `new Date('2026-12-21T12:00:00')`.
- [ ] Works with Follow finger and Page by page scrolling.
- [ ] Looks right in Paper and Ink, at 536x724 (the Kindle's CSS size); every grey has its Ink rule (the sweep's "hard to see" finds none).
- [ ] Still fits at 80% and 140% text, with Larger tap targets on, and in one-hand mode.
- [ ] A hint in a field (`placeholder`, the writing box's) fits it whole at 140% in Mono: the system's words never end in "…" ("Message your compute…", 27 Dec 2026; the sweep looks at hints now).
- [ ] A sentence written as HTML went through `ui.dots` first ("Wi-Fi" is one word, a dot stays with what is before it); `h(…, { text })` does that by itself.
- [ ] A part that more than one app shows (a dialog, a card) brings its own styles: the confirm dialog read "TaskBuy milk" in an app that had never opened the one that styled it (27 Dec 2026).

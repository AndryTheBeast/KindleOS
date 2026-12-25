# Everything a user could do to break KindleOS

The user, 2026-12-23: "Think of everything that a user could do that could
somehow break the OS". Standing rule 16 (docs/NEXT-SESSION.md). Each line is
something a person can really do, however unlikely. **Tested by** names the test
that does it: `odd` is the self-test suite "Odd situations"
(`ui/js/selftest/95-odd.js`), `hands` is "Odd hands" (`96-odd-hands.js`),
`world` is "Odd world" (`97-odd-world.js`), `go` a Go test (`TestOdd…` in
`kernel/odd*_test.go`), `storm` the random run (`tools/storm.js`), another word
a suite of the self-test. "Kindle" means only the real device can show it: those
wait for a session with the Kindle on the lab. An empty cell is not tested yet:
say so in reports.

## Fingers

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 1 | Taps a button twice at once (Save, Add, Delete, Send, Install) | It happens once | hands |
| 2 | Taps an app's icon twice, or two icons at once | One app opens, one Back leaves it | hands |
| 3 | Taps Back many times fast | Home, and Home stays | hands |
| 4 | Taps Home while a dialog, a sheet, a menu or the keyboard is open | Everything closes, nothing is left over Home | hands |
| 5 | Opens the same app from Find, a notification and the bar while it is open | It shows what was asked for; Back does not walk through copies of it | hands |
| 6 | Drags with two fingers, or puts a second finger down while dragging | The page stays where the first finger left it | hands |
| 7 | Rests the palm on the screen, taps the very edges and corners | Nothing opens by itself; edge gestures only from the edge | hands |
| 8 | Drags a list past its end, over and over | It stops at the end | hands |
| 9 | Taps on something that is just being replaced (a list that reloads) | The thing under the finger, or nothing | hands |
| 10 | Holds words and turns the page, goes Back or Home with the panel open | The panel closes, no marks stay | hands |
| 11 | Taps outside a dialog, on it, and on what is behind it | Behind is never pressed through | hands |
| 12 | Taps wildly for minutes | No error, no frozen page | storm (`--app=` for one app) |

## Typing

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 13 | Leaves every field empty and presses Save | A plain message, nothing saved | hands |
| 14 | Only spaces | As empty | hands |
| 15 | 300 letters without a space as a name (note, task, event, list, folder, habit, deck, city) | Cut with …, nothing pushed off the page | hands |
| 16 | `<script>`, `&amp;`, quotes, backslashes, `../`, `%00`, `"},{` in any field | Shown as typed, never run, never a path | hands; go Names |
| 17 | Emoji, Greek, Arabic, Chinese, combining marks | Kept as typed | hands; go Names |
| 18 | 100,000 letters pasted into a note | Saved whole, the page still answers | hands |
| 19 | Types while the page behind saves or reloads | No letter lost | hands |
| 20 | Closes the keyboard, opens a dialog, comes back | The field keeps its words | hands |
| 21 | Leaves a half-written note, event or recipe with Back, Home, the lock, a restart | It is kept, or it asks | hands |
| 22 | Numbers where words belong and words where numbers belong (servings, ports, PINs, minutes) | A plain message | hands |

## Lists and data

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 23 | Has nothing at all | Each page says what to do first | hands |
| 24 | Has one thing; deletes the last one | The empty page comes back | hands |
| 25 | Has thousands (2,000 notes, 3,000 tasks, 1,000 events on one day, 5,000 files) | The page opens, scrolls to the last one | hands |
| 26 | Two things with the same name | Both stay, each opens its own | hands |
| 27 | Deletes a thing that is open somewhere else (a note from Find, a list being shared, a city shown as a widget) | No error; the page says it is gone | hands |
| 28 | Undo pressed twice, or after leaving the page | Comes back once | hands |
| 29 | A contents, menu or list longer than the screen | Its last row can be reached, both ways of scrolling | every suite (`sweepReach`) |

## Dates and the clock

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 30 | An event in 1900 or 2099, on 29 February, at midnight, over the change of the hour | Right day, right order | world; go EventDays, EventReminders |
| 31 | An event that ends before it starts, or lasts 40 days | Refused, or shown on each day | go LongEvents; Calendar |
| 32 | The clock set back a day, or a year ahead (a Kindle with an empty battery wakes in 1970) | No storm of reminders, streaks and logs stay | go WrongClock, WrongClockReading, MarksFromTheFuture, EventsAfterTheClockWentBack |
| 33 | Changes the time zone while a timer runs | The timer ends when it should | world; go ZoneWhileATimerRuns, AlarmInTheZoneOfSettings |
| 34 | Two alarms in the same minute; an alarm while another rings; an alarm while a dialog is open | Each rings, Stop stops the one shown | world; go TwoAlarms |
| 35 | The day changes while Today, Calendar or Journal is open | The page is about the new day | world, Today |

## Settings

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 36 | Changes text size, theme, font, targets or scrolling with a dialog, a book or a game open | All of it follows, nothing is cut | hands |
| 37 | Text at 140% with larger targets on every page | Everything is reachable | `page-sweep --scale=1.4 --big` |
| 38 | Turns every switch off; hides every app; takes every widget and favourite away | Settings and the way back stay | hands |
| 39 | Locks Settings itself with the app lock and forgets the PIN | There is a way, and it is written down | hands |
| 40 | Kids profile without a PIN, with no app at all, restarted inside it | A child can't get out, the parent can | hands, Kids profile |
| 41 | Resets all settings in the middle of anything | A working Home | hands |
| 42 | Values no page would write (a settings file edited by hand, from an older or a newer version) | The defaults, no error | hands; go RubbishInSettings, SettingsOfAnotherKind |

## Wi-Fi and the outside

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 43 | No Wi-Fi at all, in every app that needs it | It says so, and what works without it | `page-sweep --offline` |
| 44 | Wi-Fi goes while an article, a picture, a feed, an install or a backup is coming | A message and Try again; nothing half kept | go CutWikipedia, HalfKept, GeminiCut, Answers |
| 45 | A hotel's sign-in page instead of the answer | A message, never its page taken for data | go Answers, BrowserRemembers |
| 46 | A server that never answers, answers rubbish, 404, 429, 500, or 200 MB | A message within a minute; the Kindle's memory stays | go Answers, SilentServers, WaitsAMinute, HugeAnswers |
| 47 | Leaves the page before the answer comes | The answer goes nowhere, no error | world; go LeftBeforeTheAnswer |
| 48 | An address with a typing mistake, without https, a file://, the Kindle's own address | A plain message; never the Kindle's own pages | go Addresses, SafeTransport |
| 49 | Presses Refresh again and again | One request at a time | world; go RefreshAgainAndAgain |
| 50 | Someone else on the same Wi-Fi calls the Kindle's ports | Nothing without the PIN or the token | go Strangers, ListensAtHomeOnly |

## Files and storage

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 51 | The disk is full while anything is saved | The old copy stays, a message says why | world; go FullDisk, FullDiskReceive, StartsOnAFullDisk |
| 52 | Pulls the USB cable, or the power goes, in the middle of a save | The file before or after, never half | go PowerCut, PowerCutInAnUpdate; a real one: Kindle |
| 53 | Deletes KindleOS's own data files over USB, or one of them | It starts, with what is left | go DataDeleted |
| 54 | Puts rubbish into a data file | That file is set aside, the rest works | go RubbishInData, RubbishInSettings, RubbishSetAside |
| 55 | A book, picture or text of 0 bytes, of 500 MB, damaged, or with the wrong ending | A message | world; go FilesThatArent |
| 56 | A file deleted or renamed over USB while it is open or being read | A message; the list is right again | world; go FileGoesWhileRead |
| 57 | Names with `/ : * ? " < > |`, a dot in front, 255 letters, two that differ only in capitals | Refused plainly, or kept | world; go Names, NamesReceived; the disk’s own rules: Kindle |
| 58 | Moves a folder into itself; deletes the folder being shown; a folder 30 deep | Refused plainly; up to what exists | world; go Folders |
| 59 | Restores a damaged, an old or somebody else's backup; a zip that wants out of its folder | Refused before anything is changed | go Backups, Zips |
| 60 | Opens the Kindle on a computer while KindleOS runs (USB storage takes the folder away) | It waits, and goes on | world; go FolderAway; the cable itself: Kindle |

## Store apps

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 61 | Installs twice at once; removes while it installs; closes the Store meanwhile | One whole copy, or none | go InstallTwice, PowerCutInAnUpdate; hands (Install twice) |
| 62 | Removes an app that is open, on Home, a favourite or a widget | It is gone from all of them | world; go AppStorage |
| 63 | An app that hangs, throws, fills its storage or asks for what it may not | Back and Home still work | world; go AppStorage |
| 64 | An update in the middle of a game | The game goes on | world |

## Lock, sleep and power

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 65 | Locks and wakes ten times fast | The page that was there | world; go TenLocks |
| 66 | Locks with the keyboard, a dialog, a timer, a download or a drawing under way | All of it is there after waking | world (a download at the lock: not tested) |
| 67 | The battery runs empty; a forced restart (40 s on the button) | KindleOS starts again with everything saved | Kindle |
| 68 | Leaves it for a month | Opens as it was; reminders are not a hundred | Kindle |
| 69 | Opens the Kindle's own home, a book, KOReader, and comes back | One KindleOS, not two | Kindle |
| 70 | Starts KindleOS twice from KUAL | One runs | go TwoKosd, StartTwice; two taps in KUAL: Kindle |

## The computer and other Kindles

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 71 | A wrong code or PIN again and again | It waits longer each time, and says so | go WrongPINs (the bridge’s own code only read) |
| 72 | The computer sleeps or goes while Claude answers | A message; the words so far stay | world; go ComputerGoes, GeminiCut |
| 73 | Pairs with a second computer; removes the pairing on one side only | Says so, and pairs again | go ComputerGoes; Claude (a second computer: not tested) |
| 74 | Two Kindles change the same shared list at once | Both changes stay | go TwoKindlesAtOnce, SharedListSurvives |
| 75 | Sends a page, a huge or an empty file to Receive; two phones at once | Each arrives, or a message | go Receive, ReceiveHuge |

## Books and games

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 76 | Opens a book twice; changes the text size a hundred times; jumps from end to start | The place is kept | hands |
| 77 | A book of one word, of 5,000 chapters, without a title, with a contents that points nowhere | It opens | hands |
| 78 | Leaves a game in the middle, by Back, Home, the lock, an app over it | It goes on where it was | hands |
| 79 | Divides by zero, 9999999999 ^ 99999, a formula of 500 signs, a graph of 1/x | An answer in words, no freeze | hands |

## Found on the way (24 Dec 2026)

| # | What the user does | What must happen | Tested by |
| --- | --- | --- | --- |
| 80 | A finger that slides off Delete or Shift, or slips on Hide, while typing fast | The key it began on, or none; the keyboard stays | Keyboard; proved on the Kindle |
| 81 | Goes on typing as the keyboard closes | The page behind isn't tapped | Keyboard |
| 82 | Presses the power button, or closes the cover, with Free memory on (Amazon's framework stopped) | KindleOS locks by itself, at once | go; proved on the Kindle |
| 83 | Updates KindleOS with Free memory on | It loads itself again, nothing of Amazon's comes up | proved on the Kindle |
| 84 | Turns Free memory off, and Amazon's Home opens over KindleOS | KindleOS comes back in front | go; proved on the Kindle |
| 85 | Amazon's lipc-daemon hangs as its framework starts | KindleOS ends the hung helper; the start goes on | go; proved on the Kindle |
| 86 | The network drops just as the computer hands over a lab job | The job is handed over again | go (bridge) |
| 87 | A wrong answer in a small dialog (a name that is taken, a number too large) | The dialog stays with the words, and says why | hands |
| 88 | A picture on a page or in an article that can't be fetched | An empty frame with its words, never a broken sign | Browser, Wikipedia |
| 89 | Forgets the PIN of the app lock | A file `forgot-pin.txt` over USB takes it away; the pad says where to read it | go ForgottenPin; App lock |
| 91 | Has no Wi-Fi for days, or crosses midnight, or changes °C to °F offline | The last forecast goes on hour by hour, for a week; then "No forecast", never an old one as today's | Weather; go ForecastAtThisHour |
| 92 | Leaves the Kindle asleep all night: snoozes, kept wake-ups, "fetched 5 minutes ago" | Every kept moment goes by the clock on the wall, which counts the sleep | go WallCountsSleep, KeptWakePasses; Kindle |
| 93 | Taps deep in a long text, or taps in it after scrolling | The line under the finger is in view, and no line is cut by the title bar | Keyboard |
| 94 | Writes forty lines in the journal, a card's answer or a task's notes, then swipes over them | The box grows with the text; a swipe over it scrolls and brings no keys, a tap that slips a little marks nothing | Fingers; Kindle |
| 95 | Gives a ticket a name of several lines | The square code stays large enough for a scanner; the name goes on below it | Wallet |
| 96 | Leaves the Kindle locked for a day, cover on, with the clock running | One lock picture in the page, however long: 86 MB before and after an hour's worth of minutes. (It was a new one each minute: 327 MB and a Kindle that answered nothing.) | Shell; proved on the Kindle; a whole night: Kindle |
| 97 | Something new fills the page's memory all the same | KindleOS begins anew in the same app while nobody looks, and never with words not saved | go MemWatch; Odd hands |
| 98 | Goes away with *Stay online while locked* on: no known network, Wi-Fi turned off, battery nearly empty | It tries less and less often, turns nothing on, and stops under 10% | go Online |
| 99 | Turns a web form page by page to its end, and taps ▼ once more | The last page begins with something whole, and stays | Browser |
| 100 | Makes a move in a game and presses Home before it is saved, on a Kindle that is busy | The move is there next time: what the game hadn't written, KindleOS writes | Store app: SDK; hands |
| 90 | Opens a dialog and taps the same place again at once | The second tap of a double tap presses nothing that has just come | hands |

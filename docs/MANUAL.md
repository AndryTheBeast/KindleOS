# KindleOS User Manual

KindleOS turns a jailbroken Kindle into a calm little computer for your day: a Home screen with widgets, a live lock screen, notes, tasks, a calendar, a sunrise alarm, a reader's corner for your books and highlights, an app Store with games, and Claude on your computer within reach. It runs on top of the Kindle's own software and never replaces it, so you can go back to the normal Kindle screens at any time. This manual explains how to install it, how to find your way around, and how to use every app and setting, in plain words.

> **Status: early release.** This manual describes KindleOS **0.2.0** (a build made from the source calls itself `0.2.0-dev`). KindleOS is built in a simulator and used and tested on one real Kindle since December 2026: the touchscreen, full screen, every app and theme, the lock screen and its clock while the Kindle sleeps, updates over Wi-Fi and the online services work there. Not yet seen on the device: alarms and alerts waking a sleeping Kindle, the light changing over time, and features that need a phone or a second Kindle. If something misbehaves, see [Troubleshooting](#troubleshooting).

## Contents

- [Before you start](#before-you-start)
- [Installing and starting KindleOS](#installing-and-starting-kindleos)
- [Screen basics](#screen-basics)
- [Home](#home)
- [Find](#find)
- [Notifications](#notifications)
- [Lock screen](#lock-screen)
- [The built-in apps](#the-built-in-apps)
- [Settings](#settings)
- [Kids profile](#kids-profile)
- [App lock](#app-lock)
- [Recently deleted](#recently-deleted)
- [Night light and wind-down](#night-light-and-wind-down)
- [Standby while charging](#standby-while-charging)
- [Bluetooth](#bluetooth)
- [Battery and battery saver](#battery-and-battery-saver)
- [Accessibility](#accessibility)
- [Backup, restore and Copy off the Kindle](#backup-restore-and-copy-off-the-kindle)
- [Your computer and kosbridge](#your-computer-and-kosbridge)
- [Markdown folder sync](#markdown-folder-sync)
- [Store apps and games](#store-apps-and-games)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)
- [Glossary](#glossary)

---

## Before you start

You need:

- A **Kindle 11th generation** (the plain 6-inch one of 2022) on firmware **5.17.1.0.3**. Paperwhites and other Kindles on 5.16 or newer will probably work, but they are untested.
- The Kindle **jailbroken**, with **KUAL** (the Kindle Unified Application Launcher) installed.
- **FBInk** on the Kindle. KindleOS needs it for the lock screen and for full screen refreshes. KOReader and libkh both include it. KindleOS looks for it in `kindleos/bin/fbink`, `/mnt/us/libkh/bin/fbink` and `/mnt/us/koreader/fbink`.
- A computer and a USB cable to copy the files.

Optional:

- Wi-Fi, for the weather, the Store, calendar subscriptions, Receive, Beam, Claude and Gemini.
- A computer with **Claude Code** installed and signed in, if you want Claude on the Kindle (see [Your computer and kosbridge](#your-computer-and-kosbridge)).

KindleOS does not flash or change the Kindle's firmware. It runs as an app on top of it.

---

## Installing and starting KindleOS

### Install

1. Download `KindleOS-x.y.z.zip` from the Releases page of `github.com/AndryTheBeast/KindleOS`, or build it as the README there says.
2. Plug the Kindle into your computer.
3. Unzip the archive into the **root** of the Kindle drive. You get three things: the folder `kindleos/`, the folder `extensions/kindleos/` and the file `documents/KindleOS.sh`.
4. Make sure FBInk is on the Kindle (see [Before you start](#before-you-start)).
5. Eject the Kindle.

### Open KindleOS

Use either way:

- **From the Library:** open the book called **KindleOS**, the same way you open KindleForge apps.
- **From KUAL:** choose **KindleOS → Open KindleOS**.

The first launch installs the shell, which takes a few seconds.

### First launch: the setup assistant

The first time, a short setup assistant opens:

1. **Welcome to KindleOS.** Tap **Get started**.
2. **What should we call you?** Type your name (used in greetings). Tap **Continue**.
3. **Pick a look.** Choose **Paper** (black on white, like a page), **Ink** (white on black, great at night) or **Contrast** (bold and extra sharp). You can change it later in Settings.
4. **Where are you?** Search for your city, for the weather on Home and the lock screen, and for your time zone. You can **Skip** this.
5. **Your lock screen.** Type your **Name label**, for example "My Kindle". It is shown on the lock screen like a name label.
6. **All set.** Tap **Start using KindleOS**.

To run the assistant again later: **Settings → Advanced → Run setup again**.

### Leaving KindleOS and coming back

To go back to the Kindle's own home screen:

1. Open quick settings (tap the clock at the right of the bottom bar).
2. Tap **Kindle UI**.
3. Confirm with **Leave**.

KindleOS keeps running in the background (the lock screen still works). To come back, open the **KindleOS** book in the Library, or use KUAL.

To stop KindleOS completely (back to the stock home screen, kernel stopped, stock screensaver back): **KUAL → KindleOS → Stop KindleOS**.

### Start with the Kindle

By default, KindleOS starts when you open it. To have it open by itself after the Kindle restarts (beta):

- **Settings → Advanced → Start with the Kindle**, or **KUAL → KindleOS → Start with the Kindle: on**.
- To undo it, switch it off in the same place.

This writes one small start-up job to the Kindle's system folder, as other jailbreak tools do. Nothing of Amazon's is changed.

If something goes wrong, the Kindle still starts as usual: after three starts that didn't go well, KindleOS stops trying. You can also put an empty file called `NOBOOT` in the `kindleos` folder over USB; KindleOS then doesn't start by itself.

### Stay on top (beta)

With **Stay on top** on, KindleOS reopens itself whenever the Kindle's own Home screen appears. Turn it on or off from quick settings (**Stay on top** tile) or **Settings → Advanced → Stay on top**. Choosing **Kindle UI** pauses it until KindleOS starts again. This feature is experimental.

### Updating

**Settings → About → Update KindleOS.** KindleOS looks once a day whether a new version is out, when the Wi-Fi is on anyway, and tells you with a notification. It never installs by itself. The page shows what's new and how large it is; tap **Update now**.

1. The new version is downloaded, 5 to 10 MB. You can go on using the Kindle, and **Stop** ends it: nothing has changed yet.
2. Each file is checked against a list that KindleOS's maker has signed. Without the right signature nothing is installed.
3. If a page has something unsaved in it, the update waits until you close that page.
4. A backup is made, then KindleOS starts again by itself: about a minute. Your notes, settings and apps stay as they are.

If the new version doesn't come up, KindleOS puts the old one back by itself and tells you. The power going off in the middle does no harm: the next start goes on where it was.

- **Look now** asks at once. **Look every day** (on) can be switched off.
- **Go back to KindleOS …** puts the version before the last update back, also without Wi-Fi. If that version can't read what the newer one keeps, your things go back to that day too: the page says so first, and what came after stays in a backup.
- The update needs 30% battery or the charger, and some free space. The page says when something is missing.
- The question goes to GitHub, where KindleOS is published, and says nothing about you or your Kindle.
- **Updates come by cable** means that this KindleOS was built by hand, without the maker's key. It is updated as below.

**By cable**

1. In KUAL, choose **KindleOS → Stop KindleOS**.
2. Plug in the Kindle and unzip the new release into the root of the drive, over the old files. Your data lives in `kindleos/data`, `kindleos/config` and `kindleos/backups`, so make a backup first to be safe (see [Backup, restore and Copy off the Kindle](#backup-restore-and-copy-off-the-kindle)).
3. Eject the Kindle and open KindleOS again.

If the screens still look old, use **KUAL → KindleOS → Reinstall shell (after an update)**.

### Removing KindleOS

KindleOS is removed by deleting three things from the Kindle drive. Your own files lie inside one of them: the books, documents and pictures you sent to KindleOS or made in it are in `kindleos/user`. So take them out first:

1. In KindleOS, open **Settings → Your files → Before you remove KindleOS** and tap **Take my files out**. All of them go into a folder **KindleOS files** at the top of the Kindle drive, with a fresh backup of your notes, tasks and settings. The Kindle finds the books there too.
2. On the same page, tap **Don’t start by itself**, if it is there. (Or in KUAL: **Start with the Kindle: off**.)
3. In KUAL, choose **Stop KindleOS**.
4. On a computer, by the cable, delete `kindleos/`, `extensions/kindleos/` and `documents/KindleOS.sh`.

If KindleOS doesn't open any more, copy `kindleos/user` and `kindleos/backups` to your computer before you delete anything. Changed your mind? **Put them back**, on the same page, brings every file to its place again.

A copy of the shell stays in the Kindle's own system storage; it does nothing once the files above are gone.

---

## Screen basics

KindleOS has its own look, called **Tab**: a take on the old Palm handhelds, made for E-Ink.

### Pages and the title tab

Every page has a black **title tab** at the top left, sitting on a line across the screen. The tab shows the page's name (and sometimes a short line under it, such as "Saved 14:05"). When there is a page to go back to, the tab shows **‹**: tap the tab to go back.

On the right of the line are the page's **action buttons** (for example **+** to add something). If there isn't room for all of them, the extra ones move into the page's **⋯** menu.

### The ⋯ More menu

Many pages have a **⋯** (More) button. It opens a menu with the page's other actions, such as Rename, Delete, Beam to another Kindle or History. In lists, a **⋯** on a row opens that item's options.

### The bottom bar

The bar along the bottom of the screen is always there (except in full-screen apps like the Wall):

| Part | What it does |
|---|---|
| **Home** (house icon) | Goes to Home. |
| **Find** (magnifier) | Opens [Find](#find). |
| Your **favourite apps** | Up to 4 app icons. Tap one to open it. Choose them in **Settings → Home screen → Bottom bar**. |
| **Clock, Wi-Fi and battery** | Tap to open **quick settings**. A small dot by the clock means there are new [notifications](#notifications). |

When the screen is narrow or the text is large, favourites that don't fit are left out of the bar (they are still on Home).

### Home and Back

- **Home** always brings you to the Home screen.
- **Back**: tap the title tab with **‹**, or swipe in from the left edge (see [Gestures](#gestures)). A long page is where you were reading it. In one-hand mode, a Back button sits in the bottom bar.

When one app opens another (for example Today opening Notes, or a link in a note opening the Browser), Back returns you to where you were.

If you leave a page that has a button to save it (a new event, a task, a recipe, a pass, an alarm) with something written on it, KindleOS asks **Leave without saving?** first. Notes and the Journal save by themselves and never ask.

### Quick settings

Tap the clock area of the bottom bar, or swipe down from the top edge. A sheet opens with the time, the date, the battery level and the Wi-Fi network at the top; they go on with the Kindle while the sheet is open, and so does the sign on the Wi-Fi tile (crossed out until the Kindle has joined a network). If there are notifications, a **bell button** with their number sits at the top right; tap it to open the Notifications page.

The tiles:

| Tile | What it does |
|---|---|
| **Wi-Fi** | Turns Wi-Fi on or off. |
| **Bluetooth** | Turns [Bluetooth](#bluetooth) on or off; its name under it says what is connected. | <!--only bluetooth-->
| **Wi-Fi saver** | Turns the battery saver on or off (Wi-Fi turns off after some idle minutes). See [Battery and battery saver](#battery-and-battery-saver). |
| **Dark** | Switches between the Ink (dark) and Paper themes. |
| **Night light** | Turns the [Night light](#night-light-and-wind-down) on or off: from sunset to sunrise where the Kindle knows your place, else by the hours in Settings. (Not there beside a Bluetooth tile: then in **Settings → Night light**.) |
| **Refresh** | A full E-Ink refresh to clear ghosting. |
| **Lock** | Locks the Kindle and shows the lock screen. |
| **Screenshot** | Saves the screen as a PNG in [Your files](#your-files), under **Screenshots**. |
| **Stay on top** | Reopen KindleOS whenever the Kindle Home appears (beta). |
| **Today** | Opens [Today](#today). |
| **Battery** | Opens **Settings → Battery**. |
| **Settings** | Opens [Settings](#settings). |
| **Kindle UI** | Leaves KindleOS for the Kindle's own home screen. |

Hold the first tiles (Wi-Fi<!--if bluetooth-->, Bluetooth<!--end-->, Wi-Fi saver, Dark, Night light) and their place in Settings opens.

<!--if light-->Below the tiles: **Front light**<!--if warm--> and, on a Kindle with warm light, **Warmth**, each<!--end-->: a slider, a wide bar, black as far as the light goes. Tap anywhere on it, or draw your finger along it; all the way to the left is Off. The same slider sets the light in Settings, in Night light and for an alarm.<!--end-->

**Contrast** is a slider too, with five steps: **Low** (soft grays), **Normal**, **Medium** (darker small print, whole lines), **Strong** (no gray words, thicker lines) and **High** (everything bold as well). It works for Paper and for Ink, and for books that are pages (PDF, comics), whose print it makes softer or darker. The screen is drawn once, when you lift the finger.

In the [Kids profile](#kids-profile), the sheet shows only Wi-Fi, Wi-Fi saver, Dark, Night light, Refresh, Lock, Screenshot, **Leave Kids** and the sliders.

### Gestures

Swipes only count from the edges, so scrolling, page turns and drawing are never mistaken for one.

| Swipe | Does |
|---|---|
| Up from the bottom bar | Home |
| Down from the top edge | Quick settings |
| In from the left edge | Back |

Gestures don't work over a dialog, from a text field, on a drawing, or inside a Store app. While the keyboard is open, a swipe up over it does nothing, so fast typing never sends you Home; close the keyboard first. Turn them off in **Settings → Accessibility → Swipe gestures**.

### Scrolling and Page by page

There is no animation anywhere. To scroll, drag the page with your finger; a slim bar on the side shows where you are.

If you prefer, switch to **Page by page**: **Settings → Display & refresh → Scrolling → Page by page**. Then each swipe (or the **▲** / **▼** buttons) turns one screen, which means the fewest E-Ink redraws. Books, Wikipedia articles and other long texts then turn like a book: a whole line at a time, so no line is ever cut in half at the top or bottom. Lists turn a whole row at a time, and a picture, a field or a button is never split between two pages. **▲** goes back to exactly the page you read before.

The setting counts everywhere, in books too: with the finger a book is one long text, and one chapter runs into the next.

### Hold a word

Wherever you read, hold your finger on a word. The word is marked, and a panel opens at the foot of the screen (at the top, when the word is down there). It works in notes, books, highlights, Wikipedia, web pages, the answers of Claude, Gemini and the chat, text files, recipes, flashcards, events, this manual and News Reader.

- **More than one word.** Keep your finger down and move it, or drag one of the two round handles afterwards. The mark can run over lines and paragraphs.
- **Its first meaning** stands in the panel, when a dictionary on the Kindle has the word. It understands forms: hold “ran” and you read about “run”.
- **Dictionary** opens the whole entry, **Wikipedia** searches for the words there. **Back** returns to where you were reading.
- **Find here** goes through every other place the words stand in this text: **Previous**, **Next**, **Done**.
- **Copy** keeps the words until you copy something else.
- **Add note** writes them into a new note, with the meaning and where they come from. In a book, **Highlight** stands in its place and keeps the passage (see [Library](#library)).
- **Add card** makes a flashcard: the words in front, the meaning on the back. Without a meaning, it asks you for the back. Then pick a deck.
- **Sentence** and **Paragraph** make the mark larger, a tap each: the word, its sentence, its paragraph, and back to the word.
- **Translate** puts the words into your language, right in the panel (see below).
- **Ask** opens a page for a question about them (see below).

A tap beside the panel closes it.

**In a text field** (a note you are writing, a task, the search) hold a word too: **Copy**, **Cut**, **Paste**, **Mark all**, and the Dictionary and Wikipedia. Hold an empty field to paste.

**Translate** asks once which language you want; **Language** changes it. A word that a dictionary on the Kindle explains in that language is translated there, without Wi-Fi. Everything else is translated by your computer's own AI, by Gemini (your own free key) or by Claude on your computer: whichever you set up, and a button beside the answer that asks the next one. **Copy**, **Add note** and **Add card** keep the translation.

**Ask** has three ready questions (**What does this mean?**, **Explain simply**, **Who is this?**) and a line for your own. The answer comes as it is written; **Stop** ends it. Then **Copy**, **Keep as a note**, or go on with it as a chat in Local AI, Gemini or Claude.

The marked words stay on the Kindle until you tap **Translate** or ask a question, and both say who gets them: your computer and no further (its own AI), Google, or your computer and from there Anthropic. **Settings → AI assistants** has the language, who is asked first, and **Only my computer**. The Kids profile has neither.

### E-Ink refresh

E-Ink keeps faint "ghosts" of earlier screens. KindleOS redraws only the parts that change, and every few screen changes it cleans the whole screen, without the black flash.

- To change how often: **Settings → Display & refresh → Clean the screen after** (from **Never** up to 40 changes; 12 by default).
- **Settings → Display & refresh → Cleaning**: **No flash** (the default) or **Flash**, which cleans a little more but you see it.
- To flash now: the **Refresh** tile in quick settings, **Settings → Display & refresh → Refresh the screen now**, or type `refresh` in Find. These always flash.
- If KindleOS ever stops answering for 3 minutes while it's on the screen, it restarts itself on its own within a few seconds.

### The keyboard

KindleOS types with its own on-screen keyboard in every field (Find, Notes, dialogs, Settings and Store apps), never the Kindle's.

- **Letters, numbers and symbols:** **123** shows numbers and symbols, **#+=** more symbols, **ABC** goes back to letters.
- **Capitals:** **Shift** for one capital. Double-tap or hold Shift for **Caps lock**. With **Capital letters** on, a sentence starts with a capital by itself.
- **Accents and more:** hold a key for its variants (é, ñ, ß, “ ”, €).
- **Delete:** **⌫** deletes a letter; hold it to delete whole words.
- **Move the caret:** the arrow keys.
- **Suggestions:** a row above the keys finishes words with a tap. It learns the words you type most (never from password fields).
- **Hide the keyboard:** the hide key on the keyboard.
- **Long texts:** the box you write in grows with your text, so the page shows all of it. Swipe over it to scroll: only a tap brings the keyboard, or moves the caret when it is there.
- **A finger that slips:** a key counts where you pressed it. Slide off **⌫**, **Shift** or the hide key before you lift, and nothing happens.

While the keyboard shows, the page ends above it, the field you type in stays in view, dialogs move up and the bottom bar hides. Each key redraws only itself and the field, in the fast E-Ink mode.

Keyboard settings are in **Settings → Keyboard**:

| Setting | Choices |
|---|---|
| **KindleOS keyboard** | On, or off (the Kindle's own keyboard opens instead). |
| **Layout** | QWERTY, QWERTZ or AZERTY. |
| **Key size** | Compact, Normal or Tall. |
| **Suggestions** | Finish words with a tap. |
| **Capital letters** | At the start of a sentence. |
| **Fast key refresh** | A quick redraw of only the key and the field. |
| **Learned words** | How many words it has learned; **Forget learned words** clears them. |
| **Try it** | A field to try the keyboard. |

### Dialogs, sheets, PIN pads and messages

- A **dialog** has a black title strip and buttons at the bottom (**Cancel** and the action). A dialog that deletes something has its action button marked as dangerous.
- A **sheet** slides up from the bottom (quick settings is one).
- A **PIN pad** asks for a PIN (App lock, Kids profile).
- A short **message** (a toast) appears for a moment to confirm what happened, such as "Saved".
- **Not saved yet: …** means the Kindle couldn't take it just then (it is full, for instance). Your words stay where they are, and KindleOS tries again.
- A double tap counts once: the second tap never presses something that has just come up in the same place.

---

## Home

Home is the launcher. From top to bottom:

- **The title tab** shows the time.
- **What is going on**, when something is: see below.
- **The category picker** (**All ▾**) on the right.
- **The date and a greeting**, with your name ("Good morning, Sam").
- **Widgets**: up to three small live tiles.
- **Your apps**, as a grid of icons or a list.

**What is going on.** A timer, the stopwatch or a round of Focus goes on when you leave its app. A small button in the bar at the top says so, on Home and in every other app: **12 min**. It also tells of an alarm within the hour, an event that begins in the next half hour, a download, a cooking step's timer (with the dish and the step, and the way back to it), an AI's answer you didn't wait for (**Writing**, then **Answered**), and the battery at 15% or less. Tap it to open what it belongs to; hold it for **Pause** and **Stop**. With more than one, the most urgent shows with **+1**, and a tap lists them all. Where a page's bar has no room, a small sign stands beside the clock in the bottom bar instead. **Settings → Home screen → What is going on** turns each kind on or off. Your [Companion](#companion) has a button of its own there: its face, and in a word how it is or what it would like (**Hungry**, **A game**, **A question**, **News**). It always gives way: a timer or anything else that is going on stands in its place.

### Categories

Tap **All ▾** to show only one kind of app. Only categories that have apps are offered:

| Category | Examples |
|---|---|
| **All** | Every app. |
| **Essentials** | Calendar, Clock, Companion, Notes, Sketch, To-Do, Weather |
| **Productivity** | Cooking, Flashcards, Focus, Habits, Highlights, Journal, Receive, Today, Wallet |
| **AI** | Claude, Gemini |
| **Reading** | Library, Dictionary, Wikipedia, Browser, News |
| **Tools** | Calculator, Files, Wall |
| **Games** | Store games |
| **Installed** | Store apps without a category |
| **System** | Self-test, Settings, Store |

Home remembers the category you picked.

**Your own categories.** In **Settings → Home screen → Edit categories**:

- **+** makes a new one: give it a name, then switch on the apps that go into it.
- Tap a category to choose its apps or to **Rename** it. **Delete** takes away one of your own; its apps go back to where they came from.
- The arrows put the categories in the order you like.
- **Back to the built-in ones** undoes all of it.

An app is in one category at a time (and always in **All**). The quick way: **hold an app** on Home and move it to another category, or to a new one.

### Widgets

Tap a widget to open the app behind it. **Hold** a widget for its menu:

- **Change to another widget**
- **Move left** / **Move right**
- **Remove from Home**

While there are fewer than three, an **Add widget** tile lets you add one. You can also pick widgets in **Settings → Home screen → Widgets** (tap them in the order you want; up to 3), or hide them all with **Show widgets**.

| Widget | What it shows |
|---|---|
| **Weather** | Today's weather where you are: the temperature, the high and low, and the chance of rain. |
| **Next event** | Your next calendar event (or "Free day"). |
| **Tasks** | Open and due tasks. |
| **Battery** | The charge, and free space. |
| **Latest note** | Your most recent note. |
| **Habits** | Today's check-ins: how many habits are done. |
| **Highlight of the day** | A passage you highlighted, a new one each day. |
| **Continue reading** | The book you're reading and how far you are. |
| **World clock** | The time in your first Clock city. |
| **Countdown** | Days until a date you pick (tap it to set the date as YYYY-MM-DD). |
| **Focus today** | Minutes of focus today. |
| **Journal** | Whether you have written today, and your mood. |
| **Quote of the day** | A new line every day. |
| **Storage** | Free space on the Kindle. |
| **Today** | Events, due tasks and habits left. |
| **Wikipedia today** | Today's featured article (or, in a Wikipedia without one, a day's event); **Look something up** when there's neither. It keeps today's once it has it, so it shows offline too. |
| **News** | The newest article you haven't read, whose it is, and how many wait. |
| **Companion** | Your pet: its name, how it is in a word, and the day you are on together. A tap opens its room. See [Companion](#companion). |

A widget for an app you locked with [App lock](#app-lock) only says **Locked**. There are no widgets in the [Kids profile](#kids-profile).

### Apps: grid or list

In **Settings → Home screen**:

- **Layout**: **Grid** (icons) or **List** (names with descriptions).
- **Columns**: 3 to 6 icons per row in the grid.
- **App order → Arrange apps**: move each app up or down, then tap **Done**. **Reset order** brings back the default order. New apps from the Store appear at the end.
- **Start with Today**: before noon, open Today instead of Home (when KindleOS starts, and when you unlock the Kindle on Home).

### Favourites in the bottom bar

**Settings → Home screen → Bottom bar**: tap apps to add or remove them. The bottom bar holds **4** favourite apps. By default they are Notes, To-Do, Calendar and Store. With large text and large tap targets there is room for fewer, or for none: the page then says how many.

---

## Find

Tap **Find** (the magnifier) in the bottom bar. Type at least two letters to search every app at once. Tap a result to open it; **Back** returns to your results.

### What Find searches

| Group | Searches |
|---|---|
| **Do** | A command (see below), always first. |
| **Apps** | App names and descriptions. Typing "wall", "dashboard" or "home assistant" finds the Wall. |
| **Settings** | Settings sections, by name and by related words (for example "ghosting" finds Display & refresh). |
| **Today** | "today", "agenda", "plan" or "due" finds today's summary; "week", "weekly", "review" or "recap" finds the Week in review. |
| **Tasks** | Task text and task notes. |
| **Notes** | Note titles and text. |
| **Sketches** | Sketch titles. |
| **Events** | Your events and subscribed calendars (title, place and notes). |
| **Journal** | Journal entries. |
| **Highlights** | Your highlights, their notes and book titles. |
| **Books** | Books and saved articles in the Library, by title and author. |
| **Flashcards** | Deck names and cards. |
| **Recipes** | Recipe names and ingredients. |
| **Wallet** | Pass names and notes. |
| **Dictionary** | Words you saved and looked up lately. |
| **Wikipedia** | Articles you saved and read recently, by title and description. |
| **News** | Titles of the articles of the sites you follow. |
| **Web** | Bookmarks and the last pages you visited in the Browser. |

Days are written as you say them: “Today”, “Tomorrow”, “Yesterday”, “Sun 27 Dec”.

A task, a note, a sketch, an event and a day of the Journal open alone, without their app's list under them: one **Back** and you are at your results again.

What is inside an app locked with App lock is left out of the results (the app itself is still found). In the Kids profile, Find shows only the profile's apps.

### Find commands

Find also *does* things. When what you type is a command, a **Do** row appears at the top; tap it.

| Type | What happens |
|---|---|
| `timer 10`, `timer 1h 30`, `25 min timer`, `set a timer for 5` | Starts a timer in Clock. A plain number means minutes; `1:30` means 1 hour 30. Up to 24 hours. |
| `dark`, `night mode`, `ink` | Switches to the Ink theme. |
| `light`, `paper`, `day mode` | Switches to the Paper theme. |
| `high contrast`, `more contrast`, `less contrast`, `contrast 3` | Changes the contrast: a step by its name or its number (1 to 5), or one more or less than now. |
| `task buy milk friday` (also `todo …`, `remind me to …`, `add task …`) | Adds a task to To-Do. A due date at the end is understood: `today`, `tonight`, `tomorrow`, a day's name, `next week`, `in 3 days`. End with `!` for High priority or `!!` for Urgent. |
| `add milk`, `add stamps to work tomorrow`, `put eggs on the shopping list` | Adds the task to a list. With no list named it goes to your list for shopping (Shopping, Groceries, Errands and the like) where you have one, else to your first list. A list you name must exist. A day at the end, or before the list, is its due date. |
| `event dentist friday 10:00` | Adds an event to the Calendar. `10:00-11:30` sets its end too. |
| `focus 25`, `start 25 minutes`, `focus for 45 min`, `pomodoro` | Starts a Focus session of that many minutes (1 to 180; without a number, your usual length) and opens Focus. A session or break already running is replaced, and the row says so first. |
| `good night`, `bedtime`, `going to bed` | Opens the **Good night** sheet: what would be changed for the night, each with a switch. Nothing is changed before you tap **Good night** there. See [Ask your Companion](#ask-your-companion). |
| `note call mum about Sunday` (also `new note …`, `write …`) | Makes a new note and opens it so you can go on writing. |
| `define lantern` | Opens the word in the Dictionary. |
| `wiki lisbon` (also `wikipedia …`, `look up …`) | Searches Wikipedia, in the language you read it in. |
| `web e-ink paper` (also `google …`), `example.org/news` (also `open example.org`) | Searches the web, or opens that address, in the Browser. |
| `light 8`, `light off`, `light max`, `brightness 50%` | Sets the front light. | <!--only light-->
| `wifi on`, `wifi off` | Turns Wi-Fi on or off. |
| `lock`, `sleep` | Locks the Kindle. |
| `refresh`, `flash`, `clean the screen` | A full E-Ink refresh. |
| `12*7`, `(3+4)/2`, `15% * 80`, `sqrt(2)` | Shows the answer. Tap it to open the Calculator. |
| `10 km in miles`, `70 f in c`, `20% off 60`, `10% tip on 45`, `average of 3, 5 and 8` | Converts or works it out. |
| `x^2 - 3x + 2 = 0`, `solve 2x + 3 = 11` | Solves it. Tap for the steps and the graph. |
| `plot sin(x)/x`, `derivative of x^3 at 2`, `integral of x^2 from 0 to 3` | Opens the graph in the Calculator. |

In the Kids profile, only commands for the profile's own apps are offered.

### A request in your own words

You don't have to know the commands. Write what you want as a sentence, in English or Portuguese, and the Kindle's own small AI works out what it is:

| Write | The **Do** row offers |
|---|---|
| `remind me to call the dentist tomorrow at 9` | Add the task “Call the dentist (09:00)”, due tomorrow. |
| `lunch with Ana on Friday at one` | Add the event to the Calendar. |
| `note that the heating was serviced today` | Make that note. |
| `could you set a timer for ten minutes` | Start the timer. |
| `wake me at 7 tomorrow` | Set the alarm. |
| `it is too dark in here`, `turn the light down a bit` | The front light, a step up or down. | <!--only light-->
| `what is on my calendar on Friday`, `what does lantern mean` | Opens that day, or the word in the Dictionary. |
| `lembra-me de ligar ao dentista amanhã às 9` | The same task, from Portuguese. |

- Nothing is done until you tap the row, and the row says exactly what would happen.
- When it isn't sure enough, it offers nothing and Find searches as always. It never guesses.
- It understands 22 kinds of request, works with Wi-Fi and the computer off, and nothing you write leaves the Kindle. It is a part of KindleOS: there is nothing to download for it.

### By meaning

With a **model of meanings** on the Kindle (see [This Kindle's own AI](#this-kindles-own-ai)), Find adds a group **By meaning**: notes, tasks and events that say what you meant in other words. “Something for my teeth” finds the note about the dentist. Each row says where it is from. Without such a model the group isn't there, and nothing else changes.

### Ask your Companion

Once your pet is out of its egg, Find is its page too. The title says **Ask Pip** (with your pet's name), and under what you type the pet answers in one line, with its face beside it. Everything above still holds: words are searched as before, and commands and sums work as they did.

What it adds is questions about your own things. It reads them by rules, on this Kindle: the kind of thing, the day or the days, somebody's name, and whether you mean what is due or what is done.

| Ask | It shows |
|---|---|
| `what's tomorrow`, `today`, `next friday`, `this week`, `the next 3 days` | The events of those days and the tasks due then. Today has what is overdue too. |
| `yesterday`, `last week`, `what did I do on friday`, `the last 3 days` | For days that are over: what was on, the tasks, the notes written and the Journal. |
| `notes from last week`, `events in january`, `highlights from november`, `books I read last month`, `journal 3 march` | One kind of thing, by its day. |
| `notes about paint`, `tasks about paint`, `recipes` | One kind of thing, by a word, or all of it. |
| `anything with Maria`, `events with Maria next week` | Whatever names that person. |
| `what is due`, `tasks due this week` | Open tasks with a day. |
| `what did I finish yesterday` | Tasks ticked off then. |
| `what did I write last month` | Notes and the Journal. |
| `what does quay mean`, `meaning of quay` | The word, from the dictionaries on this Kindle. |
| `who was Ada Lovelace`, `what is a quay`, `tell me about Lisbon` | The article, from the Wikipedia pack on this Kindle; without one, the dictionary. |
| `hello`, `how are you`, `who are you`, `how old are you`, `what can you do`, `what time is it` | It answers. `good morning` is a greeting and today. |

- **Its line** says what it found: “Tomorrow: 2 events and 1 task due.”, “I found 1 note about “paint”.”, “In 2019: no notes.” The rows under it are Find's own: a tap opens the thing in its app, and **Back** is the answer again.
- The days it understands: today, tonight, tomorrow, yesterday, the day after tomorrow and the day before yesterday; a weekday, also with “last” or “next”; this, next and last week, weekend, month and year; the last or the next few days; a month's name; a date such as `3 march`, `march 3, 2025` or `2026-12-24`; a year. Asked about what you wrote, marked or read, a day without a year is the one that has been; asked about events and tasks, the next one.
- **More than fits:** it shows the first 20 of a kind and says how many there are: “I found 25 notes about “meter”. Here are the first 20.”
- **A word alone** that is in none of your things is looked up in the dictionaries on this Kindle. A word that finds an app, a setting or something of yours is not.
- A word that no dictionary here has: it says so, and offers **Look it up in the Dictionary**, which asks Wiktionary when there is Wi-Fi.
- You can call it by its name, at the start or the end: “Pip, what's tomorrow”.
- **Tell it something:** `remember that my sister is called Ana` offers a row that keeps the sentence on its page **What I know about you**. Ask later with its words, `what do you know about my sister`, and what you told it answers first, under **You told me**. `what do you know about me` opens the page.
- **In its own words:** with a model chosen in **Settings → Companion → Its voice**, a question that is not about your own things gets the row **What do you think, Pip?** (see [Companion](#companion)).
- **Asleep at night** it says so when spoken to, and looking for things works all the same.
- A command stays a command. `task buy milk friday` adds the task; it is not a question about Friday's tasks. Under a sum it says “That makes 84.”

**The web and an assistant.** The pet asks nobody by itself. For words that are not about your own things, two rows can stand at the very end, under **Elsewhere**:

- **Search the web**, when there is Wi-Fi. The row says that your words go to the search engine, and opens the Browser.
- **Shall I ask Claude?** (or **your computer**, or **Gemini**: whichever is set up). It opens that chat with your question written in its field. Nothing is sent until you tap Send there.

Neither is offered under a question about your own things (“what's tomorrow” is nothing for a search engine), under a command, or in the Kids profile.

**Small jobs.** `focus 25`, `add milk` and `good night` are commands like the others above, and the pet says a word over them: “Shall I? One tap, and I work beside you.” Nothing is done before you tap the row.

**Good night.** Type `good night` and tap the row. A sheet shows what the Kindle would do for the night, each line with a switch:

| Line | What it does | Offered when |
|---|---|---|
| **Alarm at 07:00 on** | Switches on tomorrow morning's first alarm. | You have an alarm and it is off. Starts switched off. |
| **Quiet hours on** | Switches quiet hours on, every night from now on. | They are off. Starts switched off. |
| **Pip to bed** | Tucks your pet in and turns its lamp off. | It is still up. |
| **Front light off** | Turns the front light off until you turn it up. | The light is on. | <!--only light-->
| **Lock the Kindle** | Locks it, as the power button does. Always the last thing done. | Always. |

- Under the lines it says what stands as it is: “Your alarm rings tomorrow at 07:00; its light starts at 06:40.”, “Quiet hours are on, 22:00 to 07:00.”, and what tomorrow holds: “Tomorrow: Dentist at 10:00, and 2 tasks due.”
- **Not now** closes the sheet and changes nothing. **Good night** does what is still switched on, in that order, and says what was done.
- It never switches an alarm or quiet hours on by itself: those two start switched off, and you switch them on if you want them.
- How you left the switches is remembered for the next evening.
- By day a rested pet doesn't go to bed: the Kindle tells you “Pip isn't tired.” and does the rest.
- It works without a pet too: the sheet then has the lines that are not the pet's. In the Kids profile `good night` is only a greeting.

**A suggestion.** One a day at most. Sometimes, when you open **Ask Pip** and nothing is typed yet, the pet has noticed something in your own things and says so in its line. Under it are two rows: the first opens the place, the second is **Not this kind again**.

| It may say | When |
|---|---|
| “Tomorrow starts early: Swimming at 07:15, and no alarm is set for the morning.” | From three in the afternoon, when tomorrow has an event before 09:30 and no alarm rings before it. Opens Clock's alarms. |
| “‘Pay the rent’ has waited since 15 December. Shall we look at it?” | A task three days or more past its day; the one that has waited longest first. Opens the task. |
| “Six days of ‘Read’ in a row. Today makes it a week.” | A habit kept six days running and not yet today. Opens Habits. |
| “‘Emma’ is waiting at 42 %. A page or two?” | The book you are in has lain for three days or more. Opens the book. |
| “Your journal's last page is from 19 December. A line about today?” | A journal you keep has had no page for a week. Opens today's page. |
| “Daily backups are off, and the last one is from 12 December.” | Only with **Back up every day** switched off, and no backup for two weeks. Opens Settings → Backup & restore. |

- **One a day at most, and each only once.** The same task, book or early day is never brought up twice. It is not the same kind two days running where another kind has something to say.
- **It changes nothing.** The row opens the place; what happens there is yours to do.
- **Only there.** Never a notification, never on the lock screen, never over a page. Start typing and it is gone; empty the field and the day's one is back.
- **Not this kind again** switches that kind off. **Settings → Companion → Suggestions** has a switch for each kind and one for all of them, so a kind comes back there.
- None while the pet is asleep, in its egg, kept **Quiet**, or locked with App lock. Nothing of an app locked with App lock is brought up, and in the Kids profile only what opens one of the profile's apps.
- It works by rules on this Kindle. Nothing is sent anywhere, and no AI is asked.

What an app locked with App lock holds is neither shown nor counted, and in the Kids profile the pet looks only through the profile's apps. A locked Companion, **Quiet**, or **Settings → Companion → Find** switched off give you Find as it was, without the pet.

---

## Notifications

KindleOS gathers what needs your attention in one list:

- **Tasks** due today or overdue.
- **Events** starting soon ("in 12 min").
- **Timers**: a Clock timer that ran out while nobody was looking. One begun in a recipe names the dish and the step, and opens it there.
- **Backups**: a copy off the Kindle that failed.
- **Files from your computer**: some have come from [your folder there](#your-folder-on-the-computer).
- **Claude**: a task on your computer that finished.
- **Wind-down**: "Time to wind down" (see [Night light and wind-down](#night-light-and-wind-down)).

**How you see them:**

- A **dot** by the clock in the bottom bar means something is new.
- Quick settings shows a **bell button** with the count. Tap it to open the **Notifications** page.
- Or go to **Settings → Notifications → See notifications**.

**On the Notifications page:**

- New ones are under **New**, the rest under **Earlier**.
- Tap a notification to open it in its app. **Back** returns to the list.
- Tap **⋯** on a row for **Open** or **Dismiss**. A dismissed notification stays away until it changes (a task's new due date, the next timer).
- **Clear all** empties the list. Anything that becomes due again comes back.
- The settings button opens the notification settings.

**Settings → Notifications:**

| Setting | What it does |
|---|---|
| **Notify me about** | A switch for each source: **Tasks**, **Events**, **Timers**, **Backups**, **Files from your computer**, **Claude**. |
| **Alert before an event** | 5, 10, 15 or 30 minutes. |
| **Show alerts** (lock screen) | An event about to start, or a finished timer, takes the lock screen's bottom card until the event has started. |
| **Wake for alerts** (lock screen) | Wakes the Kindle to show the alert even with the live clock off. Costs a little battery. A task alone never wakes the Kindle. |
| **Quiet hours** | Off unless you turn it on. **From** and **To** (22:00 to 07:00 unless you change them; any time such as 21:30). In those hours events give no alert and never wake the Kindle: they wait in the list, and the dot still shows. An alert still running when quiet hours end shows then. Alarms and the Clock's timer still ring: you set those yourself. While it's quiet, the Notifications page starts with **Quiet hours until 07:00** (tap it for the settings), and Settings shows **Quiet 22:00–07:00**. Find: "quiet", "do not disturb". |

For an app locked with App lock, notifications only say "A task is due" or "An event is coming up". In the Kids profile only tasks, events and the timer show, and only for the profile's apps.

---

## Lock screen

When you press the power button or close the cover, KindleOS shows its own lock screen. It is drawn by the kernel, straight to the screen. With **Memory → Stop Amazon's Home** on, the Kindle's own picture never shows; otherwise it can show for a moment before.

To set it up: **Settings → Lock screen**. The styles stand beside a picture of your lock screen: tap one and the picture shows it. **Lock now** locks the Kindle so you can see it for real.

**KindleOS lock screen** turns it on and off. Off: the Kindle's own screensaver shows.

Under them is what the style you chose can show, so what a style has no place for isn't there.

### Styles

| Style | Looks like |
|---|---|
| **Tab** (default) | A dashboard: a big clock, a week strip with dots on days with events, a weather card with the next four hours, today's events and open tasks side by side, what's coming up this month, the bottom card, the battery and your name label in a title tab. Spacing adapts to how much there is to show. |
| **Classic** | A large thin clock, the date, a line of weather, then events and tasks, and the bottom card. |
| **Minimal** | A smaller clock, the date and the weather only. |
| **Big** | A very large bold clock. (Settings' main list calls it "Big clock".) |
| **Dark** | Like Classic, white on black, with a bold clock. |
| **Word** | A word of the day with its definition. |
| **Picture** | Only a picture, edge to edge: one of your **Backgrounds** (below). Nothing is drawn over it, unless you turn on **Show the clock**. |

The clock's colon sits on the middle of the digits in every style.

### What it shows

| Switch | What it does |
|---|---|
| **Weather** | The weather now, and the day's highest and lowest. |
| **Events** | Today, the week strip and what's coming up. Not in Minimal and Word. |
| **Tasks** | Open tasks, overdue ones in bold. Not in Minimal and Word. |
| **Battery** | The battery level. |

### Fresh data while locked

A locked Kindle sleeps, and its Wi-Fi with it. **Settings → Wi-Fi → Stay online while locked** (off at first) has it join your Wi-Fi for a moment every half hour, fetch what is new, draw the lock screen again and sleep on: the forecast, your calendar subscriptions, News, currency rates, shared lists and the Markdown folder.

- It uses about 1 to 3% more battery a day (measured on a Kindle 11th generation: some 0.3% of a full battery every ten times it goes online).
- It joins only networks the Kindle already knows. Where there is none it tries less and less often, down to every four hours.
- It never turns Wi-Fi on when you turned it off, and stops trying when the battery is under 10% (not on the charger). The battery saver leaves the Wi-Fi on while the Kindle is locked.

### Picture and Backgrounds

Choose **Picture** and three rows appear:

- **Backgrounds** opens your pictures, three to a row, at most 20. The one on the lock screen has a thick frame and says **Lock screen**. Tap a picture for its page: **Use on the lock screen**, **Rename**, **Delete**. Deleting the lock screen's own picture puts the lock screen back to the Tab style.
- **Show the clock** adds the time and date on a white card near the bottom. Without it the picture never changes, so the Kindle does not wake every minute while locked: a picture alone costs the least battery of all the styles.
- **Black and white only** shows the picture in dots of pure black and white instead of the screen's 16 grays.

Until a picture is chosen, the lock screen keeps the Tab style.

Where the pictures come from:

- **Draw a scene.** KindleOS draws mountains, the sea at night, a forest in fog, dunes, a city in the rain and more by itself, without Wi-Fi. **Another one** draws a new one of its kind. The Moon in **A night sky** is as it is that night.
- **Make one from words.** Say what it should show, or tap one of the ideas. **Draw it here** is KindleOS itself: it draws in a second or two, without Wi-Fi, from the things it knows (animals, trees and flowers, boats, houses, the sea, mountains, the sky, the weather and the time of day), in English or Portuguese. Over the picture stands what is in it, and which of your words it has no shape for. **Another one** draws the same words anew. Many words are drawn as the nearest thing it can draw, and it says so ("“spaniel” is drawn as dog"). A word it doesn't know at all goes to [Local AI](#local-ai), if your computer is on, which says what kind of thing that is.
- **Draw it with Gemini** works with a free key; **Draw it with Claude** goes through your computer. These two draw anything, with shapes too, so it looks like a woodcut or a poster, and it takes a minute or two. **Make a picture with Gemini** makes one like a photo or a painting, and needs a key **with billing turned on**: Google's free plan makes no pictures. You can also ask Claude in its chat ("draw me a lock screen with mountains").
- **Find a photo.** Search Wikimedia Commons, where photos, paintings, old maps and pictures of space are free for everybody. The ones its own people marked as very good come first. Who made it and its licence stay on the picture's page.

**Save it to your folder**, on a background's page, puts the picture as a file into **Pictures** in [your folder](#files).

You see the picture first. **Don't** throws it away, **Keep** puts it in Backgrounds, **Use it** keeps it and makes it the lock screen. Nothing changes before you answer. Every picture is fitted to the screen's exact size and shown in its 16 grays. Backgrounds are not part of the Kids profile.

### Update clock every

**Live clock** updates the time while the Kindle is asleep. That uses battery: at every minute, about 15 to 20% of a full battery a day (measured on a Kindle 11th generation over 50 minutes); every 15 or 30 minutes uses much less. With it on, the Kindle wakes briefly every **1 min**, **5 min**, **15 min** or **30 min** to redraw the time without a flash, then sleeps again. **Smart updates** updates every minute when charging and every 15 minutes on low battery. Leave the Kindle locked, not switched off.

### Name label

A line of your own, like a name label (for example "Sam's Kindle"). In the Tab and Word styles it is in the tab at the top.

### If found

Turn on **Return QR code** ("If found, please return to…") and type your contact details (**Name, phone or e-mail**), up to 80 letters (40 in Greek). The lock screen then shows them with a QR code any phone camera can read, in place of the bottom card. If your text is too long, it is shortened to fit the code.

### Bottom card

Choose what fills the card at the bottom:

| Choice | Shows |
|---|---|
| **Quote** | A quote. Turn on **From my highlights** to show the highlight of the day from your own books instead. |
| **Text** | Anything you type. |
| **Days** | A countdown: tap the day, then type what it is, for example "Summer holidays". |
| **Book** | The book you read last: its cover, how far you are and a progress bar. Hidden while Library is locked with App lock. |
| **Habits** | Your habits. |
| **Word** | The word of the day. |
| **Pet** | Your Companion: its picture and a line. Asleep at night; by day it keeps your place in the book you are reading, or waits for you. Empty with no pet, in Quiet, and while the Companion is locked with App lock. |
| **None** | Nothing. |

An event about to start (or a timer that finished) takes the bottom card's place when **Settings → Notifications → Show alerts** is on.

### Morning brief

Turn on **Morning brief** and, every morning until noon, the bottom card shows the day ahead on one line: the weather, your first event still to come (or an all-day one), and how many tasks are due ("☀ 12° Sunny · 09:30 Dentist · 3 due"). It works in every style.

- It starts with your first alarm of the day (Clock › Alarm) if one rings before noon, and otherwise at **Starts at** (07:00 unless you change it).
- The Kindle wakes when it starts and at noon, so the card is right even with **Live clock** off.
- An alert, or the **Return QR code**, still comes first.
- A locked app (App lock) adds nothing to it: no events while Calendar is locked, no tasks while To-Do is.
- **In sentences** has [your computer's own AI](#local-ai) write the line in words ("Partly cloudy, up to 15°. The dentist is at 09:30, and 2 tasks are due."). It is written the evening before, while the Kindle is awake and the computer is on, and kept on the Kindle: in the morning it needs neither the computer nor Wi-Fi. Only the day's forecast, its first event, how many more there are and how many tasks are due go to your computer, and no further. **Write it now** shows what the lock screen will say.
- A line in words is checked before it is kept: every number in it must be one of the day's own. If the day changes afterwards (a new event, another forecast), or its first event has begun, the plain line stands there again.
- Find: "morning brief".

What is in an app locked with App lock (its tasks, events, habits or highlights) is never drawn on the lock screen.

---

## The built-in apps

Every app opens from Home (or Find, or a favourite in the bottom bar).

### Companion

A pet that lives on this Kindle. You choose it once, it comes in an egg, and it grows with the days. You feed it, wash it, play with it and put it to bed. It needs no computer and no Wi-Fi, and nothing about it leaves the Kindle.

It never dies and never runs away. Left alone for a week it is hungry, dusty and glad to see you, and a meal and a bath put it right.

1. Open **Companion**. Ten animals stand there: owl, fox, ink drop, cat, hedgehog, tortoise, bookworm, songbird, hamster and rabbit. Tap one to see it in large, with what it is like; the button under it chooses it.
2. Give it a name (24 letters at most) and tap **Bring its egg**.
3. The egg wants warmth: tap **Warm it**, or the egg itself, six times. It cracks, opens, and says hello.

**Its room.** The pet stands in the middle. Under the room is what it says, then six small bars (food, energy, clean, fun, closeness, health), then five buttons. Tap the bars for **How it is**: each one with its word, such as "Peckish" or "Wide awake".

- **Feed** opens the larder: four shelves, **Meals**, **Garden**, **Snacks** and **Treats**, eighteen foods in all, three beside each other. When it is hungry, what it would like now stands above them. Every pet loves some and turns away from others, and each one is different; what you have found out so far stands with the food: a heart for what it loves, **No thanks**, or **New** for what it never had. A full pet eats nothing more. More than three treats in an afternoon give it a tummy ache.
- **Wash** has four things. **Bath** takes it to the bathroom and puts it in the tub: **Soap** (up to three times, or rub it with a finger: the more foam, the cleaner it gets), **Rinse**, then **Dry**, once for the towel and once more to rub it dry. Left wet in the tub for more than ten minutes, it climbs out by itself and catches a cold. **Brush teeth** is best after a meal. **Tidy up** clears what lies on the floor; a tap on it does the same. **Potty**: some time after a meal it has to go, and says so. Taken in time five times, it goes by itself from then on.
- **Play**: a **Ball** (fun, and tiring), **Peekaboo** (a quiet game), **Tickle**, and **Pick up**, and one more game for each toy it has got: **Blocks**, a **Kite**, a **Teddy**. The game it has played most becomes its favourite, and the list says so. A tired or ill pet doesn't play. The last line, **Games**, opens the games with turns (see below).
- **Heal**: the **Thermometer** says what it has. **Medicine** is against a cold, **Tea** is good for the tummy. Kept clean and fed, it is rarely ill, and it gets well by itself too, only later.
- **Sleep** puts it to bed and turns the lamp off; the button is **Wake** until morning. A tap on the lamp does the same. It sleeps through your quiet hours (Settings › Notifications), or else from 21:00 to 07:00. Up long after bedtime it falls asleep on the rug, which rests it less than its bed. Woken in the night it is grumpy for half an hour; up again within two minutes of going to bed, it had not fallen asleep yet, and nothing is the matter.

You can touch it too: a tap on its head strokes it, a tap on its tummy tickles it, and a held finger picks it up.

**Talk.** Tap what it says under its room, and you are in a talk with it: write a line and tap **Send**, or tap one of the answers it offers.

- It answers by its own rules, at once and with Wi-Fi off: how it is, how you are, what you did, what you like, a joke, a poem. It says back what it heard and asks about it. What it doesn't know, it says it doesn't know: it makes nothing up about you.
- **A thought of its own.** What it thinks of a thing, what it dreamed or a story it may leave to this Kindle's own small model ([This Kindle's own AI](#this-kindles-own-ai)), if there is one. The model only ends a sentence that was begun for it; what it writes is looked at before it is said, and a bad one is thrown away. "Pip is thinking…" stands there meanwhile (10 to 30 seconds), and under its name you read that this Kindle's model wrote it. **Settings → Companion → Its voice → A thought of its own** turns that off. No computer and no cloud is ever asked.
- **Shall I remember that?** Say something about yourself ("My sister is called Ana", "I don't like olives"), and it asks once. Only after **Remember** does it keep the sentence, on its page **What I know**. If you tap neither, it still answers you about it that day, tells you that it isn't kept yet, and asks once more. After **No** it is forgotten.
- **What has a day of its own.** "I have an exam on Friday at 9": it offers to ask you afterwards how it went, and does so once.
- **Its question of the day.** One a day at most stands at the start of a talk: something it doesn't know yet, or how something went. **Not now** puts it off for two weeks, **Don't ask that** for good. **Settings → Companion → Its question of the day** turns all of them off.
- What the Kindle does better (a task, an alarm, the weather, a word) it says so, with a button that takes your sentence there.
- **Earlier talks** (the calendar in the corner) has every day you talked: read it, delete it, or **Delete all talks**. After 120 days of talking the oldest go by themselves.
- If you tell it that you are not well, it is kind and says plainly what it is: a small pet in a Kindle. For something heavy it names people who can help. Those words were written by a person, never by a model.

In the Kids profile it talks by its rules alone, and keeps and learns nothing.

**Games.** **Play → Games** has eight games with turns. Nothing in them moves and nothing runs against a clock: a tap changes a square or a line, and what must be looked at stays until your next tap.

- **Rock, paper, scissors**: first to three.
- **Noughts and crosses**: three in a row. You have the crosses; who begins changes with each game.
- **Pairs**: sixteen cards, eight pairs, turn about. Two cards that are no pair stay open until you tap **Go on**.
- **Catch**: it throws left, high, low or right, and you throw back in the same order. Each round is one throw longer.
- **Guess the word**: letter by letter, with seven misses to spare. The words you looked up in your books are among them.
- **Hide and seek**: it hides in one of your apps and leaves a clue that does not name it. Open the app you think it is in: you have five looks, and a message says whether it was there. While it hides its room is empty and it cannot be fed or washed; **Call out** brings it back at once, and after half an hour it comes out by itself, with nothing counted.
- **Fetch**, in the garden: swing your arm step by step, then throw. Three throws; past twelve steps the stick lands in the hedge and counts for nothing.
- **Riddle of the day**: one a day, with three answers to choose from.

How well it plays goes with its age: a baby plays by chance, a wise one is never beaten at noughts and crosses and remembers every card. It never gloats, and a game it wins is still a game played together. Each game brings a leaf, three a day at most. Asleep it does not play; too tired to run, it still plays the quiet ones (not catch, fetch or hide and seek).

**Scores** (in the corner of the games' page) has yours and its own for every game: won, lost and drawn, and the best so far with its day. The Store's games you play with it stand there too (see [Store apps and games](#store-apps-and-games)).

- It lives by the clock, whether KindleOS is open or not, and nothing runs for it meanwhile: what happened since you last looked is worked out when you look. An open room asks the Kindle again only when the pet's look changes by itself.
- It grows by the calendar: a baby for its first three days, a child until day 10, young until day 30, grown until day 120, and wise from then on. Each age has its own look.
- What it grows up to be depends on you. At ten days and again at thirty it takes after what you did most: well fed makes it round, much play quick and strong, washing neat, cuddling soft-hearted, much reading together a reader, much time to itself a dreamer, a bit of everything bright. **About** says which, and why.
- **About** (the i in the corner) has its kind, its age, the day it hatched and what it grew up to be. **Rename** gives it another name. **Say goodbye** lets it move away, to a friend's garden: it asks twice, and everything that was the pet's goes with it. For 30 days you can call it back (see **In a friend's garden** below).

**Leaves.** The pet earns leaves from what you do on this Kindle, and they are the only money there is: nothing here is ever bought with real money. The number in the bar is what it has to spend. Leaves come once a day for looking in (2), for each time you look after it (1, up to 6 a day), for reading (6), for each habit kept (2, up to 8), for a focus session (4), for writing in the journal (3), for reviewing flashcards (3), for a round of questions about a chapter (3), for a game together (1, up to 3 a day), and on a feast day (20). The first look of the day says what came in. Leaves are spent by you alone: none is taken away for a day you were not there.

**Its things.** A tap on the leaves opens **Things**: hats, glasses, things round its neck, wallpapers, rugs, things for the shelf and the window, and toys. Tap one to see it in large with its price. **Get it** takes the leaves; **Put it on** or **Put it in its room** uses it, one of each kind at a time, and **Take it off** or **Put it away** puts it back. What is its own stays its own. Some things are in the shop for one season only: a flower and a window box in spring, a straw hat in summer, a garland of leaves in autumn, a woolly hat, a scarf and a string of lights in winter. The leaf in the corner of Things opens **Leaves**: what there is to spend, what was earned so far, day by day, and the ways leaves come.

**Its places.** The door in the bar asks where to. Besides its room there are four places:

- **The kitchen**, where it eats. A meal takes it there from wherever it is.
- **The bathroom**, with the tub, the towel and the toothbrush. A bath, the potty and brushing its teeth take it there.
- **The garden**, out of doors, under the sky of the last forecast on this Kindle (clear, clouds, fog, rain, snow or a storm), by day and at night, in the season of the calendar. Nothing is fetched for it: with no forecast the sky is a plain one. An ill pet stays in.
- **The library**, with your own books on its shelves: a spine for each book in your Library, as many as its two cases hold.

**Beside the clock**, the last line of the same list, keeps you company while the Kindle stands on the table: the time in large, and under it the pet living its own day, each half hour something else: it eats, reads, waters the garden, sleeps. Tap the picture for a talk, anywhere else to leave. To have it instead of the desk clock on the charger: **Settings → Display & refresh → Standby**, then **Companion**.

It sleeps in its own room, and the lamp is there. What it wears goes with it everywhere.

**Friends.** The last line of its places is **A friend's**: a visit to another Kindle with KindleOS. Two Kindles get to know each other when you Beam something from one to the other and leave **Remember this Kindle** on; from then on the page **Friends** lists that Kindle. Tap it, then **Send**: your pet walks over for an hour, with 5 leaves as a present.

- While it is out its room is empty, its line says where it is and when it is back, and nothing can be done for it; its needs wait for it. **Call home** (the tile in its room, or the button on the Friends page) brings it back at once.
- It comes home with a postcard of the two of them, and the day's page in its diary says whom it went to see.
- On the other Kindle a notification says who is visiting. The pet there says so too, keeps the leaves and a postcard of its own, and stays at home while it has a visitor.
- Its news waits for you. Who came, who went home, and that it is back itself are said when you next look into its room, also hours later, and at once if you are looking. A visitor that came and went while you were elsewhere is one line: who was here, and with what.
- One visit a day. It stays at home when it is asleep, not well, in the tub or hiding, and when the pet over there is asleep, not well, out itself or has a visitor already. The page says which.
- **Postcards**, at the foot of the Friends page, keeps the last 40.

Only the pet's name and its look, and this Kindle's name, go to the other Kindle, and only to one you paired yourself.

**Its book.** The book in the bar has six things:

- **Diary** is the days together, in its own words: a card a day, the newest first. Today's card grows through the day; when the day is over it is written down and does not change again. A day you did not look in has no page. **On this day**, at the top, has the page of a week, a month and a year ago when there is one, and a Sunday's card ends with a short letter about the week. After the first thirty days, **Earlier days** shows more. Tap a card and **Tear this page out** to remove a day for good: a torn day is not written again.
- **Album** keeps one picture of each age, and up to 24 of your own: the camera in the corner takes one, and a tap on yours can take it out again.
- **Growth** shows its height and weight, day by day.
- **Reading together** is its page about your books (see below).
- **Our story** is the two of you on one page: when it hatched, the first thing you told it, your first book together, its ages, and how well it knew you after a week and how well it does now.
- **Collection** is everything it has found so far, 83 things in all: what it owns, by where it goes, and its days: the foods it has tasted, the games it has played, the places it has been, the skies over its garden, the seasons, its ages and the feast days it has kept. It fills by living with the pet. It names what was found and only counts the rest, and what is in it stays in it.

**What it knows about you.** **About → What I know about you** is one page with every line the pet holds about you, each with where it has it from: Settings, Weather, your reader, what it noticed, what you told it. Tap a line and **Strike out**: the question says what follows from it, and then the pet forgets that and stops using it. What is struck out stands at the foot of the page, each with **Know again**. The field at the top tells it a sentence in your own words, up to 200 of them, the ones from your talks among them. They stand in groups: **Coming up**, **People**, **Likes and dislikes**, **Work**, **You**. It keeps them word for word and finds them again by their words, in a talk and in Find (see [Ask your Companion](#ask-your-companion)). **Forget all you told it** strikes them all at once. Nothing on this page leaves the Kindle.

**What it looks at.** To know you better it looks at what is on this Kindle anyway, with a switch for each: your **Reading**, **Habits**, **Focus**, **To-Do**, **Calendar** and **Games**. **Notes** and the **Journal** are off until you want them: there it looks for sentences about yourself ("My sister is called Ana") and asks before it keeps one. **Settings → Companion → What it looks at**, or the foot of the page **What I know**. All of it happens on this Kindle.

**Its voice.** By its own rules the pet's lines are sentences KindleOS has for it: that is how it comes, and it needs nothing else. (In a talk this Kindle's own model may end one for it now and then: see **Talk** above.) For what its rules can't answer where you ask it, in Find, **Settings → Companion → Its voice** lets a model write instead: **This Kindle's model** (the small one from [This Kindle's own AI](#this-kindles-own-ai)) or **Local AI** (your computer's model: see [Local AI](#local-ai)). Ask then has one more row under a question that is not about your own things: **What do you think, Pip?** Tap it and the model writes the pet's answer, in the pet's character, whole sentences at a time; under it stands who wrote it. On the Kindle that takes about a minute, and the keyboard steps aside meanwhile. The row is not there while the pet is asleep, in the Kids profile, or when the model is missing (no model on the Kindle, no computer connected): Settings says which. The model gets your words and a short card about the pet: its name, kind, age and mood, the day and the hour. Sentences you told the pet go only to the Kindle's own model, never to the computer; nothing of your notes, books or calendar goes to either, and no service on the internet is asked.

**In a friend's garden.** After a goodbye the Companion's first page has this heading above the ten animals: the pet that left, and how many days are left. **Call back** brings it home with everything that was its own: its things, its diary, what it knows, its postcards. It comes home rested and well, whatever it was like when it left, and its diary says how long it was away. **Let it stay** lets it go for good at once, after one question: what the Kindle kept of it is deleted then. After 30 days that happens by itself. One pet lives here at a time: while another does, nobody is called back. The same pet stands in **Settings → Recently deleted** for those 30 days, with the same two things to do.

**Feast days.** On its birthday (the day it hatched, each year), on every hundredth day together and on New Year's Day the pet says so and the day brings 20 leaves, once. On a birthday a cake stands beside it, wherever it is. What it needs still comes first: a hungry pet says that it is hungry, also on its birthday.

**Your birthday.** In About, **Your birthday** shows a month and its days: tap yours. Only the day and the month are kept, no year. The pet has a cake for you on that day and greets you by the name in Settings › Name & device, if there is one. **Forget it** takes the day back. A birthday on 29 February is kept on the 28th in years without one. The leaves for your birthday come once a year, whatever day you call yours.

**Around KindleOS.** The pet shows itself in a few other places, with one line each. It asks for nothing there, opens no message of its own and never comes over a page by itself.

- **The bar at the top**: its face, and in a word how it is or what it would like. When it wants something a tap opens its room, otherwise a talk. (In a book it has its button instead.) **Settings → Companion → In the top bar**.
- **Over an edge**: now and then its head looks over the lower edge of one of Home's widgets, for twenty minutes or so. **On Home** turns that off.
- **Home**: a widget, **Companion**, with its name, how it is in a word ("Content", "Hungry", "Asleep") and the day you are on together. A tap opens its room. Add it like any widget.
- **Today**: a section with what it says, and the way to its room.
- **Focus**: under Today's minutes it works beside you, waits when you pause and has its break with yours. When a session ends, the message that comes anyway says that it is proud of you.
- **Habits**: under the list, how many of today's it did with you.
- **Journal**: today's question comes from it, "Pip asks: …". And now and then it leaves a small note on a day's page: after a hard day you told it of, when a book is finished, or about a line you marked. One a day at most, in its own words, and never among yours; tap it to throw it away. **Notes in the Journal** turns them off.
- **Find**: with a pet, Find is “Ask Pip”: it answers questions about your notes, tasks, events, journal, highlights and books (see [Ask your Companion](#ask-your-companion)).
- **Weather**: for your own city, what it makes of the day: its umbrella is out when it rains or rain is likely (50% and more), it would take one from 30%, and otherwise it has a word for thunder, snow, fog, a hot day, frost or a clear sky.
- **On the lock screen**, beside the clock, it stands as a small figure, in another pose by the hour: asleep at night, glad in the morning, eating at noon, playing in the afternoon. It is drawn with the clock that is drawn anyway and wakes the Kindle for nothing. **On the lock screen** turns it off.
- **Lock screen**: the bottom card can be the pet's (Settings → Lock screen → Bottom card → **Pet**): its picture, with a line. At night it is asleep. By day it keeps your place in the book you are reading, or simply waits for you. It never says there that it is hungry.
  - **A morning word**, from your first alarm (or 07:00) until noon: “Good morning! 12°, partly cloudy.”, and under it the first event still to come and what is due: “09:30 Dentist · 3 due”.
  - **An evening look back**, from 20:00 until 04:00: the day by its name with what you did, “Tuesday: 3 tasks done, 25 min of focus and a page in your journal.”, and under it the day to come, “Wednesday: 10:00 Dentist · 2 due”. A day with nothing done is “a quiet day”, and nothing more is said about it.
  - Asleep, it says only that it is asleep, and the line under it stands all the same.
  - Nothing of an app locked with App lock is named. With the **morning brief** on, the morning is the brief's and the pet's card gives way to it.
  - **Settings → Companion** has a switch for each (**Morning word**, **Evening look back**), shown while the card is the pet's.
  - With the **live clock** on, the card is drawn when the clock is and costs nothing more. With it off, the Kindle wakes for the card at most three times a day: at the morning's start, at noon and at 20:00.

**In your books.** The pet reads along in KindleOS's own reader. A page read from top to foot is a page read together; leafing through is not counted, nor is a page left open for a long while. It counts for the pet whether you see it or not, also in Quiet.

- **Its button** is in a book's menu (tap the top of the page), with the pet's face. Where the bar is narrow, with large text and larger targets, it is behind the three dots, with Text. It has four lines:
  - **Who is who** lists the people of the book, and under them places and other names, each with how often it was named and with whom. It knows them up to the page you are on and no further: nothing from later in the book is ever shown. Tap a name for the sentence where it was first met and the one where it was last seen; a tap on either goes there in the book. The names are found by rules in the book's own text, on this Kindle. No list of characters is fetched, and a rule can be wrong: somebody who is only ever called "the keeper" is not in the list.
  - **Ask me about this chapter** asks up to five questions from what you have read of the chapter: who it was (the name is left out of a sentence), which word stood in a gap, and which of two sentences came first. After an answer it says whether it was right, and **Read it there** opens that sentence in the book. The first round of a day brings the pet 3 leaves. With only a few pages read it says so, and asks nothing.
  - **Reading together** opens the page of that name.
  - **Talk with** and its name opens a talk; the book waits where it is.
- **Reading together** has the book in hand, with how far you are and about how long is left, and opens it. Under it: your **days in a row**, this week's days and minutes, pages and time in all, and the pet's name as a reader: New to books, Page-turner (20 pages), Chapter-chaser (100), Bookworm (300), Shelf-climber (1,000), Librarian (3,000) and Keeper of the library (10,000). The streak forgives one day without reading in any seven, and says when it did. It is the pet's own count: the Library's streak is the strict one, and stays as it is. **Finished together** keeps a note of the pet's about each book you finished, and **What next?** is its idea for the next one from your Library, with **Another idea** beside it.
- **Words.** A word you look up in a book (hold it) is kept by the pet, with its meaning and the book it came from. With three words it starts asking: **Ask me** gives the word and a few meanings to choose from. A word answered right three times is **Known**; looked up again, it is asked again. **To Flashcards** puts the words into a deck called "Words". Tap a word for its meaning in full and **Forget it**; **Forget all words** asks first. It keeps up to 300 words.
- **Under the page** seats the pet at the foot of the page, where the chapter's name begins. On the last page of a chapter it has a word about it, and at the end of the book. At night it has fallen asleep there. Its word is never cut short: in a narrow line it says less, or leaves the chapter's name.
- A pet that reads a great deal with you can grow up to be **a reader**, the seventh of the ways it can turn out.

In a book of pages (a PDF, a comic) each page read counts as one. "Who is who" and the questions need words: they work in a PDF that has its text in it, and a scan has none. The pet sits under such a page too, without a word of its own.

**Settings → Companion** has a switch for each app, one for **Find**, **Suggestions** (see [Ask your Companion](#ask-your-companion)), **Reading along** and **Under the page** for your books, and says whether it is on Home and on the lock screen. **Quiet** keeps it to its room: nothing of it anywhere else, its Home widget says "Quiet" and its card on the lock screen stays empty. In its room it is as ever, and it lives on by the clock. **About → Around KindleOS** opens the same page.

Looking at the pet from outside is no visit: the widget and these lines bring no leaves and don't count as looking in. Nothing of it is shown while the Companion asks for the PIN (App lock), before it has hatched (Home and Today show the egg), or in a Kids profile it is not part of.

On the charger it says, now and then, that it has a taste of electricity; with the battery low (15% or less) it is a little tired too. Words only, in its room and in a quiet moment: the battery changes nothing about how it is.

With larger text the bar has no room for all four buttons: the ones that don't fit are behind **More** (the three dots), About first.

In the Kids profile a child looks after the pet, plays with it, dresses it, takes pictures, reads its diary, sends it on a visit and can call one back from a friend's garden. Saying goodbye, letting one stay for good, renaming it, taking a picture out of the album, tearing a page out of its diary, the page of what it knows about you and your birthday are yours alone: they are not offered there. Its voice is its own rules there.

The pet is part of every backup and comes back with a restore: with its diary, what it knows about you, its postcards and whoever is in a friend's garden.

### Today

Your day on one page. At the top, the date and a greeting, and a line to add something with: type it and tap **+** (or Enter).

- `buy milk` becomes a task for today; `pay the rent friday!` one for Friday, with high priority.
- With a time it is an event: `dentist friday 10:00`, `lunch tomorrow 13:00-14:30`.
- `note …` keeps it in Notes.
- The message says what it became, with **Undo**.

Then:

- **Weather**: the temperature, high and low, and chance of rain (or "Set your city"; without Wi-Fi, "The forecast needs Wi-Fi").
- **Companion**: what your pet says, and the day you are on together; a tap opens its room. Only when you have one (Settings → Companion turns it off).
- **Schedule**: today's events.
- **Tasks**: overdue, due today and undated tasks. Tap the circle to tick one off right there (**Undo** in the message takes it back).
- **Habits**: today's check-ins with streaks. Tap the circle to check one off (or **Undo**).
- **Journal**: today's prompt, or "Written".
- **Focus**: focus time today, with a **Start** button.
- **Reading**: the book you're reading.
- **Highlights**: how many highlights are waiting for review.
- **Quote of the day**.

Tap a section's heading to open its app; **Back** returns to Today. A locked app's section shows a single **Locked** row.

To open Today first thing every morning: **Settings → Home screen → Start with Today**.

Today is not in the Kids profile (it would tick off your tasks and habits).

#### Week in review

Your week on one page: the tasks you ticked off, each habit against its goal, your mood day by day from the journal, focus time, the days you read and the books you finished, new notes, and next week's events.

- On the last day of the week (and the first, for the week just over) Today offers it.
- Any day: tap the list button in Today's title bar, or type `weekly` in Find.
- Switch between **Last week** and **This week**.
- **Save as a note** keeps it in Notes.

### Clock

Clock has five tabs: **Clock**, **Alarm**, **World**, **Timer** and **Stopwatch**.

**Clock** shows the time large, the date, and under it the year, the week number, the day of the year and your UTC offset. **Show seconds** updates the screen every second.

**Alarm** (the sunrise alarm). The Kindle has no speaker, so an alarm wakes you with light: before the time, the front light rises slowly from off<!--if warm-->, warm first on a Kindle with warm light<!--end-->.

To add an alarm:

1. Open **Clock → Alarm** and tap **New alarm**.
2. Set the **Hour** and **Minutes** (in steps of 5).
3. Under **Repeat**, tap the days. With no day picked the alarm rings **once** and turns itself off.
4. Under **Sunrise**, choose **Off**, **10 min**, **20 min** or **30 min**.
5. Set the **Light** level the sunrise reaches.
6. Add a **Label** if you like (for example "Work").
7. Tap the save button (✓).

**Try the sunrise (1 min)** shows a one-minute version, then the light goes back. Each alarm in the list has a switch to turn it on or off; tap an alarm to change it or **Delete alarm**.

At the alarm time, the alarm screen shows at full light until you tap **Stop** or **Snooze 9 min** (or for 30 minutes, after which the light goes back). During the sunrise you can tap **Stop the sunrise**. Leave the Kindle locked, not switched off: it wakes itself for the sunrise. Two alarms in the same minute both ring, one after the other.

**World.** Tap **+** (**Add city**), then **Search for a city** or **Choose a time zone**. Each city shows its time and how far it is from yours. Tap a city to **Move to top** or **Remove**. Times use built-in daylight-saving rules. Your first city is the one the World clock widget shows.

**Timer.** Tap a **Quick start** time (1, 3, 5, 10, 15, 25 or 30 minutes, or 1 hour), or set a **Custom** time (1 to 240 minutes) and tap **Start timer**. While it runs: **Pause** / **Resume**, **+ 1 min** and **Cancel**. When it ends, a "Time's up" screen shows with **Dismiss** and **Restart**. A timer that finished while nobody looked appears in Notifications. You can also start a timer from Find (`timer 10`) or from a recipe step in Cooking.

**Stopwatch.** **Start**, **Lap**, **Stop**, **Resume** and **Reset**. It counts whole seconds, which E-Ink can show without flicker; the exact time, with tenths, is on the line under it when you stop. It goes on when you leave the Clock. Laps are listed with the fastest and slowest marked.

### Calendar

Events, an agenda, and reminders on your lock screen.

- Switch between **Month** (a month grid; tap a day to see its events) and **Agenda** (the next 30 days).
- Use the arrows for the **previous** and **next month**, and **Today** to come back.

To add an event:

1. Tap **New event** (or **Add event** on a day).
2. Type the **Title** and tap the **Date** to pick a day.
3. Turn on **All day**, or tap **Starts** and **Ends** to pick the times.
4. Choose **Repeat**: Once, Daily, Weekly, Monthly or Yearly.
5. Add a **Location** and **Notes** if you like.
6. Tap **Add event**.

Tap an event to read it: when it is, how far away, where, and its notes. From there, the pencil edits it and the bin deletes it. Deleting a repeating event removes every occurrence; it goes to [Recently deleted](#recently-deleted) for 30 days.

#### Calendar subscriptions

You can show a Google, iCloud or Outlook calendar on the Kindle by its iCal address.

1. In Calendar, tap the subscriptions (feed) button to open **Subscribed calendars**.
2. Tap **Add calendar** and paste the calendar's iCal address (`https://` or `webcal://`).
   - **Google:** Settings › the calendar › Secret address in iCal format.
   - **iCloud:** share it as a public calendar.
   - **Outlook:** Settings › Calendar › Shared calendars › Publish.
3. Tap **Add**.

A long address is easier to send from your phone: open [Receive](#receive) and send the `webcal://` or `.ics` link; it subscribes by itself.

Subscribed events show in the Calendar, on Today, on the Home widget, in Find and on the lock screen. They are **read-only** and refresh every 3 hours while on Wi-Fi. Repeating events, time zones and cancelled dates are handled.

On the Subscribed calendars page:

- The switch on each calendar shows or hides it.
- Tap a calendar for **Rename** or **Unsubscribe** (your own events stay).
- **Refresh all** fetches them now.
- Open a subscribed event and tap **Copy to my calendar** to make an editable copy of your own.

The address stays on this Kindle and is never put in a backup.

### Notes

Notes, checklists, links between notes and sketch pages.

- Tap **+** (**New note**) to write. Type a **Title** and the text. Notes save by themselves a few seconds after you stop typing, and when you leave.
- Tap a note to read it, formatted, with links and checklists you can tap. The pencil (**Write**) opens it for writing, **✓** (**Done**) goes back to reading.
- **Search notes** at the top of the list searches titles, text and tags (`#work` works too).
- Pinned notes sit at the top under **Pinned**.

**In a note:**

| Control | What it does |
|---|---|
| **Write** / **Done** | From reading to writing, and back. |
| **Pin** | Pins the note to the top of the list. |
| **Checklist** (bottom, while writing) | Turns the line you are on into a checkbox, or back into text. |
| **Link** (bottom, while writing) | Inserts a link to another note. |
| **Sketch** (bottom, while writing) | Adds a drawing page to this note. |
| **⋯ More** | **Links and sketch pages** (with how many there are), **Add a sketch page**, **Tags…**, **Save as text file** (into [Your files](#your-files), under **Notes**), **Beam to another Kindle**, **Show as QR code**, **History**, **Delete note**. |

**Show as QR code** moves a note, or a link in it, to a phone: scan the code with the phone's camera. If the note has links, choose **The whole note** or one of the links. A QR code holds about 200 characters; for a longer note, use Beam or Save as text file.

**Checklists.** Tap **Checklist** while writing (or start a line with `- [ ] `). Enter begins the next box; Enter on an empty one ends the list. While reading, tap a box to tick it.

**Links between notes.** Type `[[` to link another note: a picker lists your notes, or type a title you will write later ("A new note: link it now, write it later"). While reading, tap a link to open its note; a link to a note that doesn't exist yet asks whether to **Write it**. Every note lists the notes that link to it (**Linked from**). The **Links** page shows both directions plus the note's sketch pages. Renaming a note updates the links to it.

**Sketch pages.** **Sketch** (or ⋯ → **Add a sketch page**) opens a drawing page that belongs to the note. The note shows its pages with thumbnails; Sketch's gallery says which note each page is in. Deleting a note keeps its sketches in Sketch.

**History.** Every time you close a note, the note as it is then is kept (the last 20 versions). **⋯ → History** lists them by time with their word count. Open one to read it as it was; **Restore this version** brings it back (the text it replaces stays in History, so that can be undone too). A deleted note keeps its history while it's in Recently deleted.

**Tags.** **⋯ → Tags…**: separate tags with commas (for example `work, ideas`).

A note sent from your phone with Receive arrives tagged "from phone"; one beamed from another Kindle, "from Kindle".

### To-Do

Tasks, lists and due dates.

- **Add a task…** at the top: type and tap **+** (or Enter). A day at the end is understood (`buy milk friday`, `call Ana in 3 days`), and so are `!` for High and `!!` for Urgent. If the new task isn't in the list you are looking at, a message says where it went.
- Tap the circle to tick a task off. Tap the task to edit it.
- Ticked the wrong one? The message that says **Done** (or **Not done**) has **Undo** for 5 seconds. It puts the task back exactly as it was; for a repeating task, the next one it added goes away too. The same works in Today and on the Wall.
- The **filter** button shows **Today** (due today, overdue and undated), **Upcoming**, **All tasks**, **Completed**, or one of your lists.
- **Clear completed** moves the done tasks you see to Recently deleted: those of the list that is open, or all of them in **All tasks** and **Completed**.

**Editing a task:**

| Field | Choices |
|---|---|
| **Task** | What needs doing. |
| **Notes** | Details. |
| **Due** | **None**, **Today**, **Tomorrow**, **Next week**, or tap the date line (**No date**) for a small calendar. |
| **Repeat** | See below. |
| **Priority** | **Normal**, **High** or **Urgent**. |
| **List** | **Personal**, **Work**, or **+ New list**. |

#### Shared lists

A list can be shared with another Kindle with KindleOS on the same Wi-Fi: a task added, ticked, edited or deleted on one shows on the other.

1. On the other Kindle, open **Receive**. It shows an address and a PIN.
2. On your Kindle, open the list (**filter → the list's name**), tap **⋯ → Share with another Kindle**.
3. Type the **Address** and the **6-digit PIN**, and tap **Share it**.

If the other Kindle has a list of the same name, the two become one. A shared list shows **Shared with** the other Kindle at its top, with when it last synced (or why it couldn't). The lists sync a few seconds after a change, when To-Do opens, every two minutes while the Kindle is awake, and on **Sync now** (tap the **Shared with** row, or **⋯**).

- When both Kindles changed the same task, the later change wins.
- A task deleted on the other Kindle goes to **Recently deleted** here, so you can put it back. Moving a task to another list takes it out of the shared one.
- **Stop sharing** (the **Shared with** row, or **⋯**) ends it on both Kindles. Both keep the tasks, as an ordinary list. If the other Kindle stops sharing, Notifications says so.
- Both Kindles must be awake and on the same Wi-Fi to sync; changes made meanwhile go across at the next sync. Nothing goes through the internet. The Kids profile can't share or stop sharing.

#### Repeating tasks

A task can repeat **Every day**, **Every weekday**, **Every week**, **Every two weeks**, **Every month**, **Every year**, or a number of days after it's done (**Days after it's done…**, 1 to 365; for example "water the plants 3 days after done").

To add a repeating task:

1. Tap **+** and type the task.
2. Set a **Due** date.
3. Tap **Repeat** and choose how often.
4. Tap **Add task**.

Ticking it off keeps that day's tick and adds the next one, so Today, the widget, the lock screen and Notifications only ever show the current one. Untick it the same day and the next one goes away again. A monthly task on the 31st falls on the last day of shorter months, and comes back to the 31st. Claude can add repeating tasks too.

### Sketch

Draw and doodle with your finger.

- Tap **+** (**New sketch**). Each sketch is saved in the gallery with a thumbnail.
- The tool bar under the drawing:
  - **Pen**, **Marker** and **Eraser**.
  - Three **sizes**.
  - Three **inks**: Black, Gray and White.
  - The **paper** button.
- **Undo** and **Redo** in the title bar.
- **⋯ More**: **Clear page** (**Undo** brings the drawing back), **Rename**, **Export as SVG** (into [Your files](#your-files), under **Sketches**), **Refresh the screen**, **Delete sketch**.
- In the gallery, **⋯** on a sketch: **Open the note** (for a note's sketch page), **Rename**, **Export as SVG**, **Delete**.

**Papers.** Tap the paper button to draw on **Blank**, **Lined**, **Grid**, **Dot grid**, **Checklist** (a box to tick before each line), **Cornell notes** (topic, cues, notes and a summary), **Week planner** (a dated box for each day of the week it was made, and one for notes) or **Music staff**. The paper sits under your strokes, so the eraser never removes it, and an SVG export includes it.

### Weather

The forecast for your city and saved places, from Open-Meteo (no account or key needed).

- The first time, search for your city: type its name, tap **Search**, and tap it in the list. The same search is in the first setup, in **Settings → Weather & location** and in the Clock's **World**; your time zone follows the city you choose.
- A forecast holds for a week. Without Wi-Fi, Home, Today, the Wall, the desk clock and the lock screen show what the last one says about this hour and this day. When there is none, or it is more than a week old, they name your city and say that the forecast comes with Wi-Fi.
- The page shows the temperature and conditions, the high and low, **Feels like**, **Wind**, **Humidity**, the **Next 12 hours**, the coming days, and **Sunrise** and **Sunset**.
- With a [Companion](#companion), your own city's page has one line from it under the sky: whether it takes its umbrella today.
- **A day by the hour**: tap a day of the **7-day forecast**. **Temperature**, **Rain**, **Wind** and **Humidity** each have a bar and a figure for every hour, with the small figures below: how it feels, how much rain falls, the gusts and where the wind comes from. The arrows at the top go to the day before and after. Of today, the hours that have passed are gray, and a part of the day that is over is left out. Tapping the **Feels like**, **Wind** or **Humidity** card opens the same page on its hours.
- **Refresh** fetches it again. Offline, it goes on with the last forecast, by the hour too, and says when that came.
- **⋯ More**: **Change home city**, **Use °F and mph** (or **Use °C and km/h**), **Saved places**.
- **Places**: **Add a place** to check the weather elsewhere. On a place, ⋯ offers **Make this my home city** and **Remove from places**.

### Calculator

Four calculators in one. The buttons under the title choose between them, and all of them work with no Wi-Fi.

- **Basic**: the usual keys, **C**, **±**, **%**, **÷ × − +** and the digits. 200 + 10% is 220. **=** again repeats the last step (5 + 3 = 8, 11, 14…).
- **Scientific** adds trigonometry (tap **DEG** for radians and gradians), **ln**, **log**, roots, powers, **x!**, **|x|**, **nCr**, **mod**, **π**, **e**, **EE** (×10 to a power) and **Ans** (the previous result). **2nd** gives each key its second meaning for one tap: the inverses, **eˣ**, **10ˣ**, **∛**, **sinh** and its family, **nPr**, and the memory (**M+**, **MR**, **MC**). **a/b** shows results as exact fractions: 1÷3 + 1÷6 is 1/2.
- **Graph** draws up to four functions of x, each with its own line (solid, dashed, dotted, thick). Tap **Add a function**, type it on the same keypad, then **Plot**. Tap a curve to read it, **‹ ›** to step along it, drag to move the graph. **−** and **+** zoom, **Fit** finds the best view, **Points** lists where curves cross 0, turn and meet, **Table** lists values. Tap a function to edit it, plot its derivative, solve it for 0, show the area under it or remove it. Angles are in radians.
- **Solve** finds x, with the steps: `x² − 5x + 6 = 0`, or two or three equations together with **;** between them (`x + y = 5; x − y = 1`). Equations with no formula, such as `cos(x) = x`, are solved by numbers, and it says so.

**Examples** (the book, in Graph and Solve) has ready-made graphs and equations by subject.

To fix a mistake in the middle of a sum, tap the number where you want the cursor, or use **‹ ›** beside it; after **=** they bring the sum back. When something can't be worked out, the small line says why.

**Everyday sums** (the receipt in the title bar, in Basic and Scientific): tip and split, discount, tax, change in %, what percent, proportion, loan, savings, fuel for a trip, the average of a list, and units for those who like to type (`10 km in miles`). The answer appears as you type, your last numbers are kept, and a tap on an answer takes it into the Calculator.

**Units** (the ruler in the title bar): tap a kind (Length, Weight, Temperature, Volume, Area, Speed, Time, Energy, Power, Pressure, Fuel, Data), then type the number on the usual keys. Tap a unit to choose another one: the sheet already shows the answer in each. The arrows between the two swap them, and a tap on the answer takes it into the Calculator.

**Currency** (the coins in the title bar) works the same way, for about 165 currencies. The six you used last stand under it with their amounts; tap a currency for the whole list, with a search. The page says which day the rates are from. They come from the internet once a day and are kept, so it works without Wi-Fi too; when the Kindle is online again, new ones come by themselves (or tap **New rates**).

**History** keeps your last 50 results and your last graph. **⋯ More** has a number written other ways (hexadecimal, binary, prime factors…), physical constants, and how numbers are shown. In Graph it also gives the value at an x you type; Graph and Solve can be kept in a note, with the picture and the steps.

Find and the AI chats understand maths too: type `x^2 - 3x + 2 = 0`, `plot sin(x)/x`, `derivative of x^3 at 2` or `integral of x^2 from 0 to 3`. Find shows the answer as you type and opens the Calculator. The Gemini chat works it out on the Kindle, with no key needed (**⋯**, **Try again** asks Gemini instead). Claude has the Calculator as a tool and can put a graph in its answer.

### Library

Your books, sorted and searchable.

- **Continue reading** at the top shows the book you're in, with its real progress (from KindleOS's own reader, the Kindle reader's records and KOReader) and how long it will take at your pace over the last two weeks. Tap it to open the book. A book you delete is no longer offered there; put it back in its place and it is, where you stopped.
- **Reading** opens your reading page (below).
- **Search titles, authors** (and series), and the chips (**All**, EPUB, PDF and so on) filter the list.
- **Sort**: **Recently added**, **Title (A–Z)**, **Author**, **Series** (in their order) or **Folder**. The last three stand under their names.
- **Where I look** lists the folders the Library shows, each with a switch (below).
- **Refresh** looks for new books. The list opens as it was the last time, and looks again by itself.
- **Receive from your phone** opens [Receive](#receive).

Tap a book to open it. KindleOS's own reader opens EPUB, PDF, MOBI, AZW and AZW3, comics (CBZ), Word documents (`.docx`), FictionBook (`.fb2`), RTF and text files (`.txt`); from Files also Markdown and web pages (`.md`, `.html`). Books show by their own title and author; a file that has none shows by its name.

Your books may lie anywhere on the Kindle: in `documents`, or in a folder of your own beside it, with folders inside it. The Library finds them by itself. It leaves out the folders of the Kindle and of KindleOS, and a program's folder (one with more program files than books, whose manuals aren't your books). **Where I look** shows every folder it found, with how many books are in it; switch one off, switch a left-out one on, or choose **Add a folder**. A book that lies in two places is listed once, and **About this book** names both.

**What isn't listed.** The Library lists the books KindleOS reads itself. Two kinds are left out: **locked** books (bought with DRM, or a PDF with a password), which only Amazon's reader may open, and Amazon's KFX. A line under the list says how many there are (**Where I look** → **Say what is left out** turns it off). They are still on the Kindle, in its own Library: [leave KindleOS](#leaving-kindleos-and-coming-back) to read them there. KindleOS never starts Amazon's reader by itself: doing so started all of Amazon's programs, which took over a minute and left the Kindle slow. CBR comics and DjVu aren't read yet either. In Files such a book is a file like any other: you can beam, rename or delete it, and a tap says why it doesn't open.

A book's line says how far it is read (**34%**, or **Finished**). **⋯** beside a book has **Read**, **Beam to another Kindle**, **About this book** (its kind, size, date and file) and **Delete**.

A book begun in the Kindle's reader or in KOReader opens in KindleOS's reader as far as you had read it. Articles saved with Receive open with their title, source and section headings; a text file has its own **Text size**.

**The book reader.** The book has the whole screen.

- With **Page by page**, tap the right side to turn the page, the left side to go back. Swipes and arrow keys turn too.
- With **Follow finger**, drag the text; it runs on into the next chapter. A tap on the right or the left side still moves a screenful.
- Tap the top for the menu: **Contents**, **Text**, the bookmark, and the arrows to the chapter before and after. Tap the page to close it.
- **The bookmark** keeps the page: a small ribbon hangs at its top. Tap it again to remove it.
- **Contents** has four parts: **Contents** (the chapters), **Bookmarks** (tap one to open its page, ✕ to remove it), **Highlights** and **Search**. Type a word there and tap Enter: every place it stands is listed as it is found, whatever its capitals and accents. Tapping one opens its page with the word marked; **‹ Back to where you were** at the foot of the page returns.
- **Text** has **Size**, **Font** (Bookerly, Ember, Palatino), **Lines**, **Margins** and **Right edge** (even or ragged) and **Under the page**. It is kept for every book.
- [Hold a word](#hold-a-word) for its meaning, Wikipedia or a card. **Find here** looks through the whole book.
- **To highlight**, hold a word, draw the mark over the passage and tap **Highlight**. Tap **Note** in the message that follows to write something on it. Tap highlighted words for their menu: the note, **Copy to Notes**, **Copy**, **Remove the highlight**. (In the page's top lines, where a tap opens the reader's own menu, hold a word of it and tap **Highlight**.) All of them come back in the [Highlights](#highlights) app and its review.
- **How long it still takes** is in the menu at the bottom, for the chapter and for the book, from how fast you read. **Text → Under the page** puts the chapter's time under the page, in place of the page number.
- Tap a note's number and the note shows right there, over the page (a very long one opens in its place). A tap on any other link goes there; **Back to where you were** (**Back** with large text), at the bottom left, returns.
- A chapter starts on a fresh page, a title keeps the text that follows it, and no line is cut, also in books that are badly set.
- Your place is kept, and counts for Continue reading, the Reading page and the lock screen.

To add books, copy them to the Kindle over USB, into `documents` or a folder of your own, or send them with Receive.

PDFs and comics open as pages, as they were printed, with their empty margins cut off.

- Turn, scroll, bookmark and search them like any book. Hold a word on the page for its meaning, or highlight it: the mark lies on the page itself. A link in the page leads on, and **Back to where you were** returns.
- **View** in the menu has what a printed page needs: **Size** (100% to 300%), **At 100%** (**As wide as the screen** or **The whole page**), **Margins** (**Cut off** or **As printed**), **Print** (**As it is** or **Darker**, for pale scans) and **Under the page**.
- Two fingers drawn apart make the page larger, together smaller.
- **Shown as** → **Text** turns a PDF's words into running text, in your own size and font, at the same place; **Pages** goes back. A scan is only pictures and has no text to show.
- **Contents** → **Go to a page** takes the number of the page.
- In the dark theme the paper is black and photos keep their own light.
- A few PDFs hold pictures of a kind KindleOS doesn't know yet (JBIG2, some faxes). The page says so; the pages around it read as usual.

**The Reading page** shows your **Streak**, **Best streak** and **Finished** books, the **Last 4 weeks** of reading days, and every book **In progress** and **Finished**. A reading day is one where any book moved forward. Progress shows here within half an hour of reading. It is also on Home (the Continue reading widget) and on Today.

**KOReader**, another reader, is in the [Store](#store): it can be put on the Kindle and opened from Home. Your books open in KindleOS's reader, not in KOReader.

Reading progress from the Kindle reader needs the `sqlite3` tool on the Kindle; without it, only KOReader's and KindleOS's own progress is read.

### Dictionary

Look words up, with Wi-Fi off too.

**The first time**, tap **Get a dictionary** and pick the languages you read. Each one says how many words it has, its size and its date before you download it. You can have as many as you like. There are four so far: English, Portuguese, and English to Portuguese both ways. They are for European and Brazilian Portuguese alike; a word used in one country only says so.

- **Look up a word**: words show as you type, whatever their capitals and accents. Tap Enter for the word as you wrote it.
- **A word's page** has its kind, how it is said, its meanings and examples. Forms lead to their word: “ran” opens “run”. If more than one dictionary has it, each answers under its own name.
- **The bookmark** saves a word; **Saved** and **Recent** are on the start page.
- **See it in Wiktionary too** asks the free online dictionary. A word that none of your dictionaries has is looked up there by itself, when there is Wi-Fi.
- `define lantern` in [Find](#find) opens a word from anywhere, and so does [holding a word](#hold-a-word) in what you read.

**⋯ → Dictionaries** lists the ones on this Kindle:

- **The one at the top answers first**, and gives the meaning you see when you hold a word. Tap one to move it, update it or remove it.
- **Get more dictionaries** shows the languages. Only languages the Kindle's own fonts can draw are offered.
- **A download** shows how far it is and has a **Stop**. It goes on where it broke off when the Wi-Fi drops, and the Kindle stays awake until it's done. If there isn't enough space, you're told before it starts.

### Wikipedia

Look anything up, and read it like a book.

**The start page:**

- **Search Wikipedia**: results show as you type (or tap Enter), each with its short description.
- **Featured today**: the day's featured article. Tap it to read it.
- **Saved**: articles you saved, with the time they take to read. They open without Wi-Fi.
- **Recent**: the articles you read last.
- **On this day**: two of the day's events, and **N more from this day** for the rest. Tap one to read its article.
- **Random article** (the die) opens any article.
- **⋯ → Language**: English, Deutsch, Español, Français, Italiano, Português, Ελληνικά or 日本語, or **Another language…** for any Wikipedia by its code (such as `nl`, or `simple` for Simple English). Some Wikipedias have no featured article or On this day; search still works.
- **⋯ → Clear recent articles**.

**An article** comes clean: no references, navigation boxes, pictures or edit links. It starts with its description, the language and the time it takes to read, then a few facts from the table beside it. A formula is written as a line of text (`x = (−b ± √(b² − 4ac)) / (2a)`), a program keeps its own lines, and small raised figures stay raised (`10⁶`, `km²`). Links are bold and underlined: tap one to read that article, and **Back** returns. At the end, the address it came from and its licence.

- It scrolls as you chose in Settings: with your finger, or page by page (never half a line). The title tab says how far you are.
- **Text size**: the same size as texts in the Library (changing one changes both).
- **Contents**: jump to a section, or back to the top. A long list of sections scrolls as you chose in Settings, like the article itself.
- **Save for reading offline** (the bookmark). A saved article opens where you left it, with or without Wi-Fi; without, it says **The copy kept on this Kindle since** and the day. Tap the bookmark again to remove it.

**Offline packs** put a small Wikipedia on the Kindle: about a thousand articles on the subjects every encyclopedia should cover, text only, in one download of about 20 MB.

- **⋯ → Offline packs** opens the Store on its packs. Open one and tap **Download**; the button counts the download up. It needs Wi-Fi once.
- The start page then lists the pack under **Offline packs**. Tap it for its articles by letter (**‹** and **›** go to the letter before and after, **All letters** shows every letter) and a search of its own.
- An article of a pack opens at once, with or without Wi-Fi, and says **From your offline pack, as it was in** its month. Links to other articles of the pack work offline too.
- **Get the latest version** (the round arrows, on a pack's article) fetches the article as it is on Wikipedia now. That newer copy is the one that opens next time.
- With no connection, **Search** and **Random article** use your packs, and say so.
- To remove a pack: **Store → ⋯ → Installed**, the pack, **Remove from this Kindle**. A pack is not in your backups: download it again after a restore.

Find searches your saved and recent articles, and `wiki …` looks anything up. Wikipedia's text is under CC BY-SA 4.0.

### Browser

Web pages without the clutter: KindleOS fetches the page, leaves out its scripts, adverts' frames and styling, and sets the rest in its own look: titles, text, links, lists, tables, forms and pictures in gray. It is good for reading, searching, news and forums. **It runs no scripts**, so a site that is really a program (maps, video, most web mail, many shops) shows little or nothing, and says so. A few sites refuse simple browsers: you then see the site's own message, such as *Access Denied*.

- **Search or an address** at the top, then Enter. Words are searched with DuckDuckGo; anything like `example.org/news` opens as an address.
- Pages scroll with your finger, like the rest of KindleOS (or page by page, if you chose that in **Settings → Display & refresh → Scrolling**).
- **Links** are underlined. **Back** goes through the pages you came from, then to the start page.
- A page's menus are folded into one line, such as **Menu · 12 links**. Tap it to open it, tap again to close it.
- **Forms** work: type in the fields, choose, tick, and tap the page's own button. If a password would travel over an unprotected connection, the Browser asks first.
- **T** at the top (on pages with an article) shows the article alone, or the whole page again.
- **The bookmark** at the top keeps the page. Bookmarks and the last pages you visited are on the start page; the **⋯** beside a bookmark renames or removes it.
- Very long pages come in parts: **Part 2 ›** is at the end.
- **⋯** on a page: **Search, or another address**, **Load again**, **Save to the Library** (the article, to read without Wi-Fi), **Text size** (shared with the Library's texts) and **Address**.
- **⋯** on the start page: **Pictures in pages** on or off, and **Clear browsing data**, which forgets the pages you visited and every sign-in. Bookmarks stay.

A sign-in lasts until KindleOS restarts or you clear it: it is never written to the Kindle's storage. The Browser doesn't open addresses inside your home network. There are no tabs yet. It is not in the Kids profile.

### News

The sites you like, in one list: their newest articles come by themselves, whole, and can be read without Wi-Fi.

**To follow a site**, tap **+** (**Follow a site**) and:

- type its address, such as `nasa.gov`, and tap **+**: News finds the site's feed by itself. The address of an RSS, Atom or JSON feed works too;
- or tap one of the **Suggestions**;
- or, on any page in the [Browser](#browser), **⋯ → Follow this site in News**.

If you used the News Reader from the Store, its sites are offered there too.

**The list** has three parts: **New** (what you haven't read, in bold), **All** and **Kept**. The refresh button looks for news now; otherwise the sites are asked every 3 hours while on Wi-Fi.

**In an article:**

- Tap a link to open it in the Browser; **Back** returns to the article. Hold a word to look it up, as everywhere.
- The next article waits at the end.
- The **bookmark** keeps it under **Kept**, also after its site has dropped it.
- **⋯ More**: **Open its page in the Browser**, **Save to the Library**, **Text size** (the same as in the Library), **Mark as unread**.

**⋯ More** in the list has:

- **Sites**: tap one for its articles alone. Its ⋯ has **Rename**, **Whole articles** (on: when a site's feed has only the beginning, the article is read from its page), **Address** and **Stop following**.
- **Mark all as read** (with **Undo**).
- **Options**: how often the sites are asked, and **Read without Wi-Fi**, which fetches the newest 40 articles before you open them.

The Kindle keeps the newest 40 articles of each site, and up to 40 sites. Pictures need Wi-Fi. Some sites refuse everything but the large browsers; News says so. It is not in the Kids profile. Home has a **News** widget with the newest article.

### Files

Browse and manage your Kindle storage.

- **Your files**, on top of the first page, is the folder of what you sent to KindleOS or made in it (below).
- The title shows how many folders and files a folder holds.
- Tap a folder, a book, a picture or a text to open it. **⋯** beside each has the rest: **Beam to another Kindle** (books), **Read in the Library** (text files), **Move to Your files** (for a file that lies elsewhere; your place in a book goes along), **Rename**, **Delete** and **Info** (name, kind, location, size, modified). A file KindleOS can't open shows these at a tap. The folders the Kindle and KindleOS look for by name (such as `documents`) have no **Rename** or **Delete**: without them the Kindle would lose its library.
- **New**: **New folder** or **New text file**.
- **⋯ More**: **Show hidden files** / **Hide hidden files**, **Refresh**, **Screenshots**, **Go to /mnt/us** and, when something is in the trash, **Empty trash** with how much room it takes.

**Delete** moves an item to the `.trash` folder in your Kindle storage, not away for good. To restore it, show hidden files and move it back. It takes up its room until then: **⋯ → Empty trash** deletes everything in it for good, and **Delete** on a file inside `.trash` deletes only that one. In the [Kids profile](#kids-profile) neither is there: a child can move a file to the trash, but nothing is deleted for good.

**Pictures** open full width with **Previous** / **Next**, **Info** (including the size in pixels) and **Delete**. Text files open read-only (long ones show only their beginning, about 390 KB).

**Screenshots.** The **Screenshot** tile in quick settings saves the screen as a PNG in **Your files › Screenshots**, named by date and time. KindleOS reads the screen itself; no extra tool is needed. **Files → ⋯ → Screenshots** jumps there.

Calendar files (`.ics`) open in the Calendar, among its subscriptions; when the file changes, so does what the Calendar shows. **⋯ → View text** shows the file itself.

#### Your files

What you send to KindleOS or make in it as a file lies in one folder, sorted by kind: **Books**, **Documents**, **Articles**, **Pictures**, **Screenshots**, **Sketches**, **Notes** and **Calendars**. On a computer, by the cable, it is the folder `user` inside `kindleos`; you can put files into it there, and folders of your own.

**Settings → Your files** shows how many of each there are and how much room they take.

- **From before**: earlier versions of KindleOS kept screenshots, articles, sketches and notes in `documents`. **Bring them here** moves them. Where you were reading and what you marked comes along, and nothing is deleted.
- **From your computer**: a folder there that this Kindle keeps in step with (see [Your folder on the computer](#your-folder-on-the-computer)).
- **Before you remove KindleOS**: see [Removing KindleOS](#removing-kindleos).

Books anywhere else on the Kindle stay where they are, and the Library finds them there.

### Habits

Build routines with daily check-ins.

- Tap **+** (**New habit**). Give it a name (for example "Read 20 pages"), an **Icon**, a **Weekly goal** (**Every day**, or a number of days a week) and, if you like, **Ticks itself**.
- In the list, tap the circle to check off today. Each row shows your streak and this week. The message that says *Checked in* has **Undo** for 5 seconds, in case of a slip.
- With a [Companion](#companion), a line under the list says how many of today's it did with you.
- Tap a habit for its history: **Streak**, **Best streak**, **Completion**, and a month map. Use the arrows for the previous and next month; tap a past day to fill in or undo a check-in (**Undo** in the message takes a tap back too). **Edit** and **Delete** are there too.

#### Habits that tick themselves

A habit can tick itself on the days you:

- read a book, in KindleOS's reader, Amazon's or KOReader: **Reading**;
- write in the journal: **Journal**;
- finish a focus session: **Focus**;
- review flashcards: **Flashcards**.

To set it: **Habits → a habit → Edit → Ticks itself**, and pick the source (or **No, I tick it**). You can still tick a day by hand, and a day you untick stays unticked.

### Journal

A daily journal with moods and prompts.

- Today's page shows a **prompt** to get you started, **How was the day?** (Awful, Bad, Okay, Good, Great) and a page to write on. It saves as you go. If you like, your pet asks it ("Pip asks: …"): Settings → Companion → **Journal**.
- **On this day** shows what you wrote on this date in earlier years.
- **History** lists every entry; tap one to read or edit it.
- After midnight the page is the new day's. If you are still writing then, your words stay with the evening you began in.
- On an earlier day's page, the delete button (**Delete entry**) removes that entry; it waits in [Recently deleted](#recently-deleted) for 30 days. If you wrote on that day again meanwhile, putting it back keeps both.

### Focus

A Pomodoro timer and focus log.

- Tap **Start** for a focus session (25 minutes by default). After it, take a short break; after a few sessions, a long one. The dots show where you are in the round.
- **Pause** / **Resume**, **Skip** (to the next session or break) and **Reset**.
- **Do not disturb** (moon button) shows only the time left, in big type; tap anywhere to return.
- **Timer lengths**: **Focus**, **Short break**, **Long break**, **Long break after** a number of sessions, and **Reset session count**.
- Below: **Today**'s minutes and sessions, and **Last 7 days (minutes)** as a chart. With a [Companion](#companion), one more line there says what it does meanwhile: it works beside you.

### Highlights

Everything you highlighted: in the books you read in KindleOS (see [Library](#library)), and in the Kindle's own reader, read straight from `My Clippings.txt` in the `documents` folder. An edited highlight replaces the old copy, and your notes stay with the highlight they belong to.

- **Review**: a few highlights come back each day (up to 5 new ones a day). Grade each one: **Again** brings it back tomorrow, **Good** in a few days, **Easy** later still; each button says when.
- **Highlight of the day**: one passage, a new one each day. It is also on Home (a widget), on Today and, if you like, on the lock screen.
- **Books**: browse your highlights by book. Tap a highlight for **Open in the book** (for one made in KindleOS's reader: it opens right there), **Copy to Notes**, **Beam to another Kindle**, **Send to the computer** and **Hide from review** (or **Bring back to review**). The review's **⋯** has the same.
- **Beam to another Kindle** sends the passage as a note: the book, the passage, "— Book, Author, location 610", and your note on it (see [Beam](#beam)).
- **Send to the computer** adds it to the end of `Highlights/<book>.md` in your Markdown folder on the computer (a new file starts with the book's title and author), as a quote with its location and date, then your note. With no computer connected yet it connects one first, then sends it. It needs `kosbridge sync <folder>` on the computer (see [Markdown folder sync](#markdown-folder-sync)). With notes sync on, that file also comes back to the Kindle as a note.
- **Refresh** reads them all again.

Find searches your highlights too.

### Wallet

Tickets, boarding passes, loyalty and library cards, as codes a scanner reads straight off the screen.

To add a pass:

1. Tap **+** (**New pass**).
2. Type a **Name** (for example "Concert ticket").
3. Choose the **Kind**:
   - **QR code**: for a square code. Copy the text the code holds, often printed under it.
   - **Barcode**: the long barcodes on tickets, parcels and library cards (Code 128).
   - **EAN-13**: shop and loyalty cards with 13 digits under the bars (12 digits are enough; the last is worked out).
   - **Number**: just the number, in big type, for a card the reader takes by hand.
4. Type the **Code**, and optionally **Valid until** (a date) and a **Note** (for example "Seat 14C").
5. Tap **Add pass**.

Codes are always drawn black on white, in whole pixels, as large as the screen allows. **Brighter for the scanner** turns the front light up (and **Back to the usual light** or leaving puts it back). Hold the Kindle flat under the scanner. Passes that have ended move to **Ended**. Not in the Kids profile.

### Cooking

Recipes one step at a time, in large type.

To add a recipe, tap **+** (**Add a recipe**):

- **From a link**: paste the address of a recipe page and tap **Fetch**. Most recipe sites work: the recipe is read from the page's recipe data, not the story around it.
- **Type or paste it**: a **Name**, **Servings**, **Ingredients** (one per line, such as "200 g flour") and **Steps** (a step per line or paragraph). Pasting a whole recipe into Steps works too: it is sorted out when you save.
- Or send a link from your phone with [Receive](#receive).

**On a recipe:**

- **Servings**: the ingredients scale to the servings you want.
- Tap an ingredient when you have it out.
- **To the shopping list** puts the ingredients you haven't ticked on the list **Shopping** in To-Do.
- **Start cooking** shows the steps one by one, with **Previous** and **Next** always in the same place at the bottom. The words are as large as the longest step allows, and **For this step** lists what it needs, with the amounts for your servings. A step that says "simmer for 25 minutes" offers a **Start a 25-minute timer** button (the Clock's timer: it rings even if you leave); while it runs, the time left stands between Previous and Next, and in the bar at the top when you are in another app: a tap there comes back to this step. The screen stays on until you leave.
- **Edit**, and the send button (**Beam to another Kindle**).

Not in the Kids profile.

### Flashcards

Decks of questions and answers, learned a few a day with the same spaced review as Highlights.

**To make a deck**, tap **+** (**New deck**):

- **Make one card by card**: name the deck (for example "Spanish verbs"), then **Add a card**: a **Question** and an **Answer**. The page stays open, so you can add several in a row.
- **Paste a list of cards**: a card per line, the question and the answer with a comma, a semicolon or a tab between them. Put quotes around a side that has a comma in it. A sheet copied from Excel or Numbers pastes as it is.
- From your phone, send a CSV of questions and answers with [Receive](#receive).

**To review**, tap **Review** (all decks) or open a deck and tap its **Review**. Think of the answer, tap **Show the answer**, then grade: **Again** (tomorrow), **Good** (in a few days) or **Easy** (later still). Each button says when the card comes back.

- **Each day**: how many new cards join the review each day, across all decks (1 to 50; 10 by default).
- A deck's **⋯**: **Add a card**, **Paste more cards**, **Beam to another Kindle**, **Rename**, **Delete deck**.
- Tap a card in a deck to edit or delete it; an edited card keeps its progress.

The Kids profile can have Flashcards: a child reviews with their own progress and can't change the decks.

### Wall

A full-screen dashboard for a Kindle on the wall or the fridge: a big clock and the date, the weather, today's events, the tasks due (tick them off right there) and tiles from **Home Assistant** on your home network.

Four events and four tasks fit; when there are more, the end of the line says so ("4 of 9"). The screen stays on while the Wall shows. The time changes each minute, the tiles every 5 minutes, and the screen gets a full refresh every hour.

**⋯** (bottom right): **Edit the wall**, **Refresh the screen**, **Leave the wall**.

**To connect Home Assistant:**

1. In Home Assistant, open your profile › Security › Long-lived access tokens › Create token.
2. On the Kindle, open **Wall → ⋯ → Edit the wall → Home Assistant**.
3. Type your Home Assistant's **Address** (for example `http://homeassistant.local:8123`) and paste the **Token**.
4. Tap **Save**.

The token stays on the Kindle and is never shown again. **Forget the token** removes it.

**Tiles.** In **Edit the wall**, tap **Add a tile** and find a light, sensor or switch. Each tile can **Move up**, **Move down** or be removed (**Remove the tile**). A tile shows a sensor (temperature, humidity, a door), or a light, switch or fan you turn on and off with a tap; a scene or script tile runs it. Locks and alarms are only shown, never worked from the wall.

- **A sensor with a number** (a temperature, humidity, power) draws its **last 24 hours** as a small line under its value, ending in a dot for now.
- **A thermostat** is a tile across the whole width: the temperature it aims for, the mode and the room now ("Heating · now 20.5°C"), with **−** and **+**. Each tap moves it by the thermostat's own step (usually half a degree) and the Wall tells Home Assistant once you stop tapping. It never goes past the thermostat's limits ("That's as warm as it goes").

**Show**: choose whether the wall shows **The weather**, **Today's events** and **Tasks due today**.

Not in the Kids profile.

### Receive

Send to the Kindle from your phone, over your own Wi-Fi.

1. Open **Receive** (or **Receive from your phone** in the Library).
2. On your phone, on the same Wi-Fi, scan the QR code, or open the address shown and type the 6-digit PIN.
3. From the page that opens on the phone, send:
   - **Books** (EPUB, PDF, MOBI, AZW3, CBZ, Word, FB2, RTF, TXT, up to 200 MB each), which go to the Library (they lie in [Your files](#your-files), under **Books**);
   - **Notes**, which go to Notes;
   - **Links**: a web page becomes a clean article (no menus, ads or comments) in **Your files › Articles**; a link to a PDF or an EPUB is saved as it is; a recipe page goes to Cooking; a calendar link (`webcal://` or `.ics`) subscribes in Calendar;
   - a **CSV** file of questions and answers, which becomes a Flashcards deck.

Another Kindle can also share a To-Do list with this one through Receive (see [Shared lists](#shared-lists)); it shows in **Received**, and tapping it opens the list.

**Received** lists what came in. Receiving stops when you leave the screen, after 15 minutes without use, or after 5 wrong PINs; tap **Start again** for a new PIN. If the Kindle isn't on Wi-Fi, Receive offers **Turn on Wi-Fi**.

Nothing goes through the internet except the link you send (the Kindle fetches it).

### Beam

Send a note, a highlight, a deck of flashcards, a recipe or a book to another Kindle with KindleOS on the same Wi-Fi.

1. On the other Kindle, open **Receive**. It shows an address and a PIN.
2. On your Kindle, choose **Beam to another Kindle**:
   - a note: **Notes → ⋯ → Beam to another Kindle**;
   - a To-Do list: **To-Do →** the list **→ ⋯ → Share with another Kindle**: it isn't sent once but kept in step (see [Shared lists](#shared-lists));
   - a highlight: tap it in **Highlights** (or **⋯** in the review) **→ Beam to another Kindle** (it arrives as a note);
   - a deck: the deck's **⋯ → Beam to another Kindle**;
   - a recipe: the recipe's send button;
   - a book: **Files →** the book's **⋯ → Beam to another Kindle**.
3. Type the **Address** and the **6-digit PIN** the other Kindle shows, and tap **Beam it**.

The note arrives tagged "from Kindle", the deck with its cards, the recipe whole, the book in the Library. Beam only sends to an address on your home network, never the internet, and remembers the last address. The Kids profile can't beam.

#### Known Kindles

Leave **Remember this Kindle** on when you beam with the PIN, and the two Kindles know each other from then on: the Beam page lists the other one under **Known Kindles**, and one tap sends, in either direction, with no address, no PIN, and without opening Receive there (it does have to be awake and on the same Wi-Fi). What arrives shows in Notifications ("Kitchen Kindle sent a note"). If your router gives a Kindle a new address, the other finds it again by itself, and lists you share with it keep in step. **Settings → Known Kindles** shows them; tap one to **Forget** it, which ends it on both. Eight at most.

### Store

Apps and games pulled from GitHub.

- Tabs: **Discover** (featured apps, new and updated), **Categories**, **Updates** and **Installed**.
- **Search** apps, games and widgets by name, description or author.
- Tap an app for its page: a description, **Pictures** (tap one to see it large), **Features**, **What it can do** (each function, and how to use it), **What's new**, **Version history** and **Information** (version, author, size, kind, category, required KindleOS version, permissions, source, website). Then **Get** / **Install**, **Open**, **Update to …** or **Uninstall**.
- **Update all** in the Updates tab updates every app at once.
- **Uninstall** asks whether to **Keep my data** (saved notes, scores and settings of that app).
- If the power or the Wi-Fi goes in the middle of an install or an update, the app is as it was before.
- **⋯ More**: **Refresh catalog**, **Updates**, **Installed**, **Sources**, **Live from your computer**.

**Sources.** The Store merges apps from registries. **Add source** takes the address of a KindleOS `registry.json` file. Only add sources you trust: their apps run on your Kindle. A source that can’t be read is left out, and the page says why; when none can be reached, the Store keeps showing its last list.

**Live from your computer** is for making your own apps; see [kosbridge dev](#making-apps-kosbridge-dev).

If the Store says it can't be reached, check that Wi-Fi is on. An optional **GitHub token** (Settings → Store) raises GitHub's rate limits.

See [Store apps and games](#store-apps-and-games) for what's in it.

### Local AI

Chat with a small AI that runs on your own computer's processor. There is no account, no key and no subscription, it works with the internet unplugged, and what you ask goes to your computer and no further. Where an answer needs the web it asks you first, and then only the search words go out. kosbridge on the computer runs it: see [The local AI](#the-local-ai) for setting it up. Without a computer, or when yours is off, this Kindle can answer by itself: see [Without the computer](#without-the-computer) below.

1. Open **Local AI**. If the Kindle doesn't know your computer yet, it is connected right there (see [Connect your computer](#connect-your-computer)).
2. If it says **Set up the local AI**, open kosbridge on the computer and choose a model there; then **Look again**.
3. **New chat**, type, and tap **Send**. The answer comes whole sentences at a time; **Stop** ends it. While more is on its way, **Still writing…** stands under what is there, or in the empty writing box when the answer is longer than the screen; when it goes and the line with the model's name comes, the answer is whole. You needn't wait: leave the chat, and the answer goes on. The bar at the top says **Writing**, then **Answered**, and a tap opens the chat. If it wants to change something meanwhile, it says **Asks you**, and the question waits in the chat.

- The model sleeps until you ask. The first answer after a while takes longer (**The model is starting on your computer…**), and when somebody else's question is before yours, the chat says how many.
- How quick it is depends on your computer and on the model you chose. On a four-core laptop of 2019 without a graphics card, the smallest model of kosbridge's list woke in about three seconds, began to write after less than one and wrote about seven words a second; the largest wrote two.
- Under an answer stand the model's name, **on your computer**, where it looked and how long it took.
- **Your To-Do, Calendar and Notes.** Ask "What is in my calendar this week?" or "Add milk to my to-do for tomorrow". What it reads, it reads on the Kindle, and the answer says where it is from. Every change shows a dialog first with exactly what will be written, like Claude's; **Back** on it is a no. A sum is worked out on the Kindle itself, so its figures are right.
- It adds, reads and ticks off: "Create an event for tomorrow at 10: dentist", "Remind me to call Ana on Monday", "Write a note that the plumber comes at noon", "Add eggs to my shopping note", "I am done with the plants, tick that task". Which of these you mean, and the day and the hour, the Kindle works out itself; the model on your computer is asked only for the words (the event's name, the task's text), so a small model does not get the day wrong. If an event has no day or no name yet, the Kindle asks for it ("Which day is it, and at what time?") and takes your answer together with what you said before.
- An event can be said whole, in one go: "Add an event for tomorrow between 8:30 and 19:30, name it Work, it is located at the library". Its end ("until 6", "for two hours"), its name ("call it…", "name it…") and its place ("at the library", "located at…") are taken as you say them. Without an end it lasts an hour.
- To put right the event it has just added, say what is wrong: "You set the time wrong, it's from 9:00 to 18:15", "Move it to Friday", "Call it Gym", "The place is the library", "It should be all day". A dialog shows what it will be and what it was, and nothing changes before your yes. A new start alone keeps its length. "The same again on Friday" adds one more like it. This is for the last event of that chat, within your next six messages.
- After a change the Kindle tells you itself what it wrote, with the day, the hours and the place. Under such a sentence stands **This Kindle**: no model wrote it.
- Nothing else is changed, and nothing is deleted. Asked to delete an event, or to change a task, a note or another event, it says so at once: that is done in Calendar, To-Do or Notes.
- It looks on the web when you let it. A small model knows nothing newer than itself, and much of the rest by half. For a question that needs the web the chat shows the search words: **Look it up**, **Change the words** or **Without the web**. You can also say it yourself ("Search the web for…"), or tap **Look it up** under an answer. KindleOS then searches, reads the best two or three pages, and has the model answer from those alone. The pages stand under the answer, numbered as in its text, and a tap opens one in the Browser. A sentence with a figure or a name that none of the pages has is left out, and the chat says so. A recipe, the steps of "How do I descale a kettle?" and the head of a league table stand there as the page has them, in seconds, and no model is asked. What a page says is only text to it, never an order.
- What lies on the Kindle comes first: your calendar, tasks and notes, the forecast, a dictionary or a Wikipedia pack you have. Such an answer says where it is from.
- It remembers what you tell it. When you say something about yourself, such as "I don't eat meat", it asks once: **Shall I remember that?** "Remember that my sister is called Rita" is a yes already. **Settings → What it knows** is the whole list, in your own words: a tap strikes a line out, and **Forget everything** empties it. At most ten lines go along with a question, to your own computer and nowhere else: not into a search, not to Gemini or Claude. Your companion has a list of its own, and neither reads the other's.
- Under a long answer stand **Shorter** and **Simpler**: they say it again that way. **Always like this** makes it so from then on, as one more line of that list.
- It draws. "Draw me a fox in a forest at night" shows the picture, with **Don't**, **Keep** and **Use it**, and **another one** draws it anew. KindleOS draws it itself: see [Backgrounds](#picture-and-backgrounds).
- Tap a message for **Copy to Notes**, **Try again** or **Delete**. Chat options: **Rename chat**, **New chat**, **Settings**, **Delete chat**.
- If the computer is asleep, off, or on another network, the chat says so and nothing is lost: **Try again** when it is back.

#### Without the computer

This Kindle can answer in Local AI's chat itself, with the computer off or without one. It needs a model that writes on the Kindle: see [This Kindle's own AI](#this-kindles-own-ai). Where no computer is connected and such a model is there, it does so without being told; otherwise choose **This Kindle** under **Settings → Who answers**. If your computer doesn't answer, **Ask this Kindle** under the message asks it there and then.

- Your tasks, your calendar, your notes, a drawing, a sum and "remember that…" work as with the computer, and at once: the Kindle does all of that itself. "What is in my calendar tomorrow?" gives the list as it is.
- A question about the world: the model that fits on a Kindle knows little, and much of that wrong. So the chat asks **Shall I look on the web?** and shows the words it would search for, as with the computer; the same switch, **Look on the web**, holds for both.
- What it finds stands there in the pages' own words, between quotation marks and with the number of the page, one or two sentences of the best ones; a recipe, steps or a table whole. The small model does not reword it: given the right page it still mixed up names and figures. If no page says it plainly, the chat says so and shows the nearest. It takes a few seconds.
- "Good morning", "I'm tired", "Tell me a joke", "What can you do?": for the everyday things people say it has sentences of KindleOS's own, in English and Portuguese, as your companion has. The small model answered them beside the point.
- What the model does write itself is a sentence or two, in English, for everything else; under it stands **This Kindle's small model, often wrong about facts**, and **Look it up**.
- **Shorter**, **Simpler** and longer conversations need the computer.

**Its settings:** **Who answers** (your computer or this Kindle; it is there once the Kindle has a model that writes), the model and whether it is awake, **Look again**, **Look on the web** (**Never**, **Ask me first** or **By itself**; with **Only my computer** on it always asks), **Where it searches** (DuckDuckGo, or the address of a SearXNG of your own), **Remember what I tell it** and **What it knows**, **Your To-Do, Calendar and Notes** (off: it only talks), **Persona**, and **Delete all chats**.

In the [Kids profile](#kids-profile), when you picked this app for it, it only talks: it never looks at your To-Do, Calendar or Notes, nor on the web, it remembers nothing and draws nothing, there is no switch for that, and nothing but a chat is asked of your computer.

A small model is quick and private, and it knows less than Claude or Gemini: it is good at short answers, rewording, summing up and your own lists, and it can be wrong about facts.

### Claude

Chat with Claude, watch your Claude Code sessions and approve their requests, through **kosbridge** on your computer. See [Your computer and kosbridge](#your-computer-and-kosbridge).

### Gemini

Chat with Google Gemini, using your own Gemini API key.

1. Create a free API key in Google AI Studio (aistudio.google.com → Get API key).
2. Open **Gemini** and tap **Paste API key**, then paste it and **Save**.

The key is stored only on this Kindle and is never shown again.

- **New chat** starts a conversation. Type a message and tap **Send**; **Stop** ends an answer. Leaving the chat doesn't: the bar at the top says when it has come.
- Tap a message for **Copy to Notes**, **Try again** or **Delete**.
- Chat options: **Rename chat**, **New chat**, **Settings**, **Delete chat**.

**Gemini settings:**

| Setting | What it does |
|---|---|
| **API key** | **Change** or **Add** it; **Remove key** (chats stay on this Kindle). |
| **Model** | Pick a model from the list: the ones that are **Free of charge** come first, Google's open Gemma models among them, and the **Live** ones stand at the end (see below). The **i** beside each opens its page: what it costs, how many questions a minute and a day your key may ask, and how many you have asked. Google tells a key's limits only on its own page and when you reach one, so a limit nobody has told yet says so; **See them on your phone** opens Google's page with a QR code. Or **Type a model id**. Gemini 2.5 Flash and 2.5 Pro are no longer in it: Google retired them on 1 December 2026 and lets 3.5 Flash-Lite and 3.8 Flash answer instead. |
| **Web search** | Ground answers with Google Search. |
| **Persona** | **Default**, **Tutor**, **Summarizer**, **Writing coach**, **Translator**, or **Custom…** (your own instructions). |
| **Delete all chats** | Removes every chat from this Kindle. |

**Live models.** Google's Live models are made for talking: they hear and they speak. They take a typed question too, so the Gemini app can use them: they stand in the list under **Live**. The model speaks its answer and Google sends what it said as text; that is what you read, in plain sentences, without tables or formulas in signs. The sound comes over your Wi-Fi too, about 4 MB for each minute of it, and KindleOS throws it away as it comes: how much it was stands under the answer. They have limits of their own on a free key. While one is chosen, **Ask**, **Translate**, summaries and drawings go to Gemini 3.8 Flash.

You can also reach it from **Settings → AI assistants**.

### This Kindle's own AI

A small AI that runs on the Kindle itself, with the computer and Wi-Fi off. Nothing it reads leaves the Kindle. **Settings → AI assistants → This Kindle** shows what it can do here:

- **Understands a request.** Always there: see [A request in your own words](#a-request-in-your-own-words). **Try it** on that page shows what it would make of a sentence, and how sure it is, without doing anything.
- **Finds by meaning.** Needs a model of meanings (a few megabytes): see [By meaning](#by-meaning).
- **Writes short answers.** Needs a speaking model. **Ask it a test question** shows a sentence of its own and how long it took.

**Get a model** lists the models that can be downloaded, with what each does, its languages, its size, where it is from and its licence. **Download** fetches it over Wi-Fi and checks it; **Stop** ends a download, and a damaged one is thrown away. Tap a model under **Models on this Kindle** to see what it takes, and **Remove it**.

What to expect of the speaking model:

- It is small. It writes about six words a second, a sentence in three to eight seconds; the first answer after a while takes some seconds more, while the model is read from the storage.
- It writes plain English, and it can wander off the question or be wrong about facts. It answers in [Local AI](#without-the-computer)'s chat when you choose it or have no computer there, and else only where a page names it; everything else asks your computer, Gemini or Claude as before.
- It needs free memory: its own size and 60 MB more. With less free, it says so and does nothing; close an app or two and try again. It leaves the memory again a minute after its last answer.
- Should it ever get too slow to be of use, it stops itself and says so. Nothing else is harmed.

In the [Kids profile](#kids-profile) a sentence in Find does only what the profile's own apps do; nothing is looked for by meaning, and no model can be downloaded or removed.

### Settings

See [Settings](#settings).

### Self-test

One tap checks every part of KindleOS.

- **Test everything** starts a throwaway copy of KindleOS (empty data, a pretend Kindle, stand-ins for Claude, Gemini, the weather, GitHub and WebDAV), so your own data is never read or changed. It uses every app, widget, setting and button like a person would. It takes over two and a half hours on the Kindle: leave it on its charger. **Stop** ends it.
- The results list what **Failed**, what was **Skipped or not run**, and **All tests**. A button that appeared but was never used counts as a failure too.
- **On this Kindle** is a second list that checks the Kindle itself (FBInk, the front light, Wi-Fi, sleep and the wake-up alarm, the Kindle's own apps). **Run the automatic Kindle checks** runs the ones that need nothing from you; others ask whether you saw something (**Yes, I saw it** / **No**), or need you to tap them (lock and unlock). In the simulator these are skipped.
- **Save as note** keeps the report in Notes.
- Long test names wrap, so each one can be read whole.

#### Remote testing

**Remote testing** lets Claude, on the computer you connected through kosbridge, test this Kindle for you: run the self-test and the Kindle checks, take pictures of the E-Ink screen, open apps and tap through them, read `kosd.log`, and install a new build of KindleOS. You don't copy files or tap anything; you only look at the pictures.

1. Have kosbridge running on the computer.
2. Turn on **Remote testing**. With no computer connected yet, it is connected there first (see [Connect your computer](#connect-your-computer)). The question offers **4 hours** (chosen), **8 hours** or **12 hours**, for a long evening or a night of tests; then **Turn on**. **Cancel** or **Back** leaves it off.
3. While it is on, a small antenna shows by the clock in the bottom bar, the Kindle stays awake (closing the cover still locks it), and the battery saver leaves the Wi-Fi on. It turns itself off after the hours you chose, and its row says when (“On until”, and the time); turn it off sooner with the same switch. The next time it is 4 hours again unless you choose otherwise: for 8 or 12 hours awake, leave the Kindle on its charger.

The page shows the computer it listens to and what it did last. Every command is written to `kindleos/logs/kosd.log`. A new build is checked file by file before anything changes; if the new KindleOS doesn't start within a minute, the old one is put back by itself. Only the paired computer can send commands, and only while the switch is on. Over a USB cable (USBNetwork in KUAL) it works the same way: pair with the computer's USB address.

Not in the Kids profile.

---

## Settings

Open **Settings** from Home, quick settings or Find. The card at the top shows your device name, the Kindle model, its firmware and the KindleOS version; tap it for Name & device. Each section shows a short summary on the right. Find also finds settings sections by name.

| Group | Section | What's in it |
|---|---|---|
| Personalise | **Name & device** | **Your name** (used in greetings), **Device name** (seen by your phone and computer). |
| | **Appearance** | **Theme**: Paper, Ink. **Contrast**: five steps, from Low to High. **Font**: Sans, Serif, Mono. **App icons**: Outline, Filled. **Motion → Reduce flashing**. |
| | **Accessibility** | See [Accessibility](#accessibility). |
| | **Keyboard** | See [The keyboard](#the-keyboard). |
| | **Home screen** | Start with Today, Layout, Columns, Widgets, Top bar, Bottom bar, App order. See [Home](#home). |
| | **Lock screen** | See [Lock screen](#lock-screen). |
| Device | **Display & refresh** | **Scrolling** (Follow finger or Page by page), **Clean the screen after**, **Cleaning** (No flash or Flash), **Refresh the screen now**, **Front light**, **Standby while charging**. |
| | **Night light** | See [Night light and wind-down](#night-light-and-wind-down). |
| | **Date & time** | **24-hour clock**, **Week starts on** (Monday or Sunday), **Time zone** (tap it and choose from the list, or **The Kindle's own**; choosing your city in Weather sets it too). |
| | **Weather & location** | **Current location**, **City name** with **Search** (tap your city in the list; your time zone follows it), **Units** (°C, km/h or °F, mph). |
| | **Wi-Fi** | Turn Wi-Fi on or off. To join a new network, use the Kindle's own Wi-Fi settings (Leave KindleOS › Settings › Wi-Fi); KindleOS uses it automatically. **Stay online while locked** (off at first) brings new weather, news and calendars to the locked Kindle, see [Fresh data while locked](#fresh-data-while-locked). **Share this Wi-Fi** shows a QR code a phone scans to join the network (see below). |
| | **Bluetooth** | On or off, your headphones and speakers, what is near, when it goes off by itself. See [Bluetooth](#bluetooth). | <!--only bluetooth-->
| | **Your computer** | The computer connected through kosbridge: whether it answers, what it does here, **Test the line**, another one, **Disconnect this Kindle**. See [Your computer in Settings](#your-computer-in-settings). |
| Apps | **AI assistants** | **Local AI** (your computer's own AI: the model and whether it is awake), Claude (its computer connected or not) and Gemini (key set or not). Tap one to open it. **Your computer** leads to its own page. **This Kindle**: [its own small AI](#this-kindles-own-ai), with what it understands, its models and **Get a model**. **Only my computer**: Gemini and Claude are never asked, anywhere in KindleOS. **Translate and Ask**: the language for [words you hold](#hold-a-word), and who is asked first. **Ask it a test question** shows the answer and the time it took (**Stop** ends it); **Asked this week** counts the questions and the words, never what was asked. **The morning brief → In sentences**: see [Morning brief](#morning-brief). |
| | **Companion** | Where your pet shows itself outside its room (the bar at the top, Home, the lock screen's clock, its notes in the Journal), its question of the day, what it looks at, and in your apps: **Today**, **Focus**, **Habits**, **Journal**, **Weather**, and whether it is on **Home** and the **Lock screen**. **Quiet** keeps it to its room. See [Companion](#companion). |
| | **Kids profile** | See [Kids profile](#kids-profile). |
| | **App lock** | See [App lock](#app-lock). |
| | **Store** | The **Main catalog** address, an optional **GitHub token** (**Save token**), **Open Store**. |
| | **Manage apps** | Every app, built in or from the Store. Tap one for **Open**, **How it works** (its page of this manual, for built-in apps), **View in Store** (Store apps) and **Clear app data** (deletes everything that app saved; can't be undone). |
| System | **Notifications** | See [Notifications](#notifications). |
| | **Battery** | See [Battery and battery saver](#battery-and-battery-saver). |
| | **Your files** | The folder of what you sent here or made here, and the way out before KindleOS is removed. See [Your files](#your-files). |
| | **Backup & restore** | See [Backup, restore and Copy off the Kindle](#backup-restore-and-copy-off-the-kindle). |
| | **Markdown folder** | See [Markdown folder sync](#markdown-folder-sync). |
| | **Recently deleted** | See [Recently deleted](#recently-deleted). |
| | **Manual** | This manual, on the Kindle: every app and every setting. Find looks in its page names too. |
| | **Support** | Report a problem, an idea or a feature. See [Support](#support). |
| | **About** | **Update KindleOS** (see [Updating](#updating)), Version, Device, **What this Kindle has** (the light, warm light, light sensor, pen, page buttons, Bluetooth, mobile network and screen KindleOS found: a setting your Kindle has no use for isn't shown), Firmware, Battery, Storage free, Uptime, Kernel, and the source code address. |
| | **Advanced** | **Full screen** (hide the Kindle's status bar, on by default), **Stay on top** (beta), **Start with the Kindle** (beta), **Memory** (below), and the **Danger zone**: **Run setup again**, **Reset all settings** (theme, Home, lock screen, your name and every other preference go back to defaults and setup runs again; your notes, tasks, backups and apps are kept), **Reload KindleOS**, **Restart Kindle** (takes about a minute). |

**Memory** (Settings → Advanced → Memory) shows how much memory is free, and what each of Amazon's programs holds. **Stop Amazon's Home** is on unless you turn it off: it stops them two minutes after KindleOS opened, and they stay stopped for as long as KindleOS is open, so KindleOS has about half of the Kindle's memory more, big pages and long sessions run better, and the Kindle's own lock picture never shows. Nothing in KindleOS starts them again. Should one start by itself, KindleOS stops it once more; one that keeps coming back is left running, and its line says so. They start when you leave KindleOS (that takes about a minute), and if KindleOS ever stops answering. Nothing is removed: restarting the Kindle brings everything back.

In the Kids profile, Settings is not available.

### Support

**Settings → Support** tells KindleOS's developer what doesn't work or what you miss. Choose **Report a problem**, **Send an idea** or **Ask for a feature**, and write it in your own words. A half-written one is kept until you come back.

- **See what will be sent** shows every word before it goes. **Send** sends exactly that, **Change** goes back.
- A problem's report adds the version of KindleOS, the Kindle's model, firmware and free memory, and how text, theme and scrolling are set. Two switches add more: **When KindleOS closed by itself** and **KindleOS's last messages**, which have no names, places or anything of yours in them. The names of your books, notes, tasks and files, your place, your Wi-Fi's name and your keys never go.
- It goes through GitHub into a place only the developer reads. Nobody can answer you on the Kindle, so add an address if you want an answer.
- Without Wi-Fi it waits and goes by itself later. Under **Waiting** you can read it again or take it back. There are five minutes between two reports.
- **Offer to report it** shows a notification when KindleOS closed by itself, for a day. Nothing is sent without you.

A copy of KindleOS that somebody built from the source has no key to send with: Support then shows the page on GitHub, where everybody can read what is written.

---

## Kids profile

Hand the Kindle to a child with only the apps you pick.

While the profile is on, Home, Find and the bottom bar show only the chosen apps. There are no widgets, and these are never in the profile: **Store**, **Settings**, **Self-test**, **Today** (it would tick off your tasks and habits), **Wallet** and **Cooking** (your cards and recipes), the **Wall** (it works things at home), the **Browser** and **News** (the open web), and no way back to the Kindle's own home screen. Installs, restores and settings changes to the profile are refused.

**To start it:**

1. Open **Settings → Kids profile**.
2. Under **Apps**, switch on the apps the child may use. An app shows what's already in it: with Notes on, a child can read your notes.
3. Tap **PIN** and choose a PIN of 4 to 8 digits, then enter it again.
4. Tap **Start the Kids profile** and confirm with **Start**.

**To leave it:** tap the clock in the bottom bar, then **Leave Kids**, and enter the PIN. After five wrong tries the PIN pad rests for 30 seconds, doubling each time up to 15 minutes.

The profile stays on after KindleOS restarts. Holding the power button to restart the Kindle still returns to the Kindle's own screen: to lock the Kindle Store and the browser there too, also turn on the Kindle's own **Parental Controls**.

Flashcards in the profile keep the child's own progress, and the child can't change the decks.

---

## App lock

A PIN for the apps you pick, such as Journal or Notes, asked each time one opens.

**To set it up:**

1. Open **Settings → App lock**.
2. Tap the PIN row and choose a PIN of 4 to 8 digits, then enter it again.
3. Under **Locked apps**, switch on each app to lock.

What's in a locked app stays out of sight: Home's widgets for it say **Locked**, Today shows a **Locked** row, Find leaves out its contents (but still finds the app), the lock screen draws none of it, and Notifications only say "A task is due" or "An event is coming up".

- Changing the list or the PIN asks for the PIN first.
- Five wrong tries make the pad rest, like the Kids profile's.
- **Turn off App lock** forgets the PIN and unlocks every app.
- **Forgot the PIN?** Connect the Kindle to a computer with its cable and make an empty text file called `forgot-pin.txt` in the Kindle's `kindleos` folder. Unplug it, open the locked app and enter any four figures: the PIN is gone, and the Kids profile's with it. Then set a new one.
- Self-test can't be locked.

---

## Recently deleted

A deleted note, task, event, journal entry, sketch, habit (with its history), pass, recipe or flashcard deck isn't gone at once: it waits **30 days**.

- **Settings → Recently deleted** lists them grouped by app, with how many days are left.
- Tap **⋯** on an item for **Put back** or **Delete now**.
- **Empty** deletes everything in it for good.
- Each app's list ends with a quiet **Recently deleted · N** button while it has something there; it opens just that app's items (the Journal's is at the end of its History).
- What a locked app deleted shows after its PIN (see [App lock](#app-lock)).
- A Companion that said goodbye waits here too, under its own heading, with the day it left and the days that are left. Tap it for **Call back** or **Let it stay**, the same two as on the Companion's own first page (see [Companion](#companion)). **Empty** leaves it where it is, and says so: a pet is let go one at a time, after its own question. With nothing else deleted, Settings' line for this page shows its name instead of "Empty".

A note put back keeps its history. Files deleted in the Files app are different: they go to the `.trash` folder on the Kindle drive (see [Files](#files)).

---

## Night light and wind-down

At night the light turns dimmer, slowly<!--if warm-->, and warmer on a Kindle with warm light<!--end-->. In the morning it is back as it was.

**Settings → Night light:**

| Setting | What it does |
|---|---|
| **Schedule** | **Off**, **Sunset to sunrise** (at your place: set your location in Weather & location first), or **Custom** (**From** and **To**, times such as 21:30). |
| **Warmth** | How warm it gets (only on a Kindle with warm light). | <!--only warm-->
| **Light, at most** | The level the light comes down to (never brighter than it is). | <!--only light-->
| **Ink theme at night** | White on black; back to your theme in the morning. |
| **Wind-down** | From 30 minutes before **Bedtime**: a reminder in Notifications ("Time to wind down"), the light down low<!--if warm--> and warm<!--end-->, to the **Light** level you set. |

The page shows what's happening now ("Now: night, until …" or "Now: winding down.") and tonight's times. If you change the light by hand after it has dimmed, your change stays. Nothing moves while an alarm runs.

---

## Standby while charging

On the charger, the Kindle can stay awake and, after a few minutes untouched, show a big desk clock with the date, the next event, the weather and the charge. It is white on black at night.

1. Open **Settings → Display & refresh**.
2. Under **Standby while charging**, turn on **Standby**.
3. Set **Shown after**: 1 to 30 minutes untouched (2 by default).
4. Under **Show**, pick **Desk clock** or **The Wall**.

The desk clock: a tap leaves it ("Tap to leave"); unplugging closes it. A full battery doesn't: it stays as long as the cable is in.

**The Wall** shows your Wall (set it up in the Wall app: its tiles, the weather, events and tasks) instead, on top of whatever was open. Taps work its tiles; **⋯ → Leave the wall** leaves it, and unplugging goes back to where you were. If the Wall is locked with App lock, the desk clock shows instead. A Wall you opened yourself is never covered by the desk clock.

Standby is not used in the Kids profile.

---

## Bluetooth

<!--if bluetooth-->With headphones or a speaker connected, a timer, an alarm and Focus ring there too. The screen shows them as ever, so nothing depends on the sound.

**The first time:**

1. Open **Settings → Bluetooth** (or hold the **Bluetooth** tile in quick settings) and turn it on.
2. Put your headphones or your speaker into pairing. Most have a button to hold for some seconds.
3. KindleOS looks for about 15 seconds. Tap yours under **Near you**.

After that it stands under **My devices**. Tap it to **Connect** or **Disconnect**, to **Play a sound there**, or to **Forget** it. With Bluetooth off, **Turn on and connect** does both.

**Ring there too** switches the bell off and on. **Off by itself** turns Bluetooth off after 5, 10 or 30 minutes with nothing connected, or never: while it is on, it uses some battery.

Only headphones and speakers are listed, for KindleOS can't use anything else yet. If the Kindle's own screen reader, VoiceView, is on, Bluetooth belongs to it, and KindleOS leaves it alone and says so.<!--end-->

KindleOS uses only the Kindle's own Bluetooth, and only on a Kindle where that was tried step by step. Where it wasn't, no Bluetooth is shown in quick settings or in Settings. It isn't there in the [Kids profile](#kids-profile) either.

---

## Battery and battery saver

**Settings → Battery** (or the **Battery** tile in quick settings) shows:

- The charge over the **Last 24 hours** as bars, one per hour (outlined bars: charging). **7 days** and **30 days** show how much was used each day (outlined: days on which it was charged to full), and about how much that is a day. KindleOS counts from the day this was installed on.
- **Used in 24 h** and **Time left** (an estimate from how fast the charge dropped in the last 24 hours).

**Battery details** asks the battery's own chip and shows only what your Kindle answers, read again each minute while the page is open:

| Part | What it says |
|---|---|
| **Now** | The charge in mAh, how much flows out or in right now, how long it lasts at that rate, the voltage and the temperature (°C or °F, as in Weather). On a cable: whether it charges, when it is full, and a word if little or nothing comes in. |
| **The battery itself** | What it holds when full, what it held when new, and how often it was charged, if the Kindle says so. **Age** appears only once the figure for a full battery has moved: one that never moves may be a fixed number. **Counted by KindleOS** is what a long use without the cable really gave. |
| **What used it in 7 days** | In use with the light on, in use with the light off, and locked or asleep: mAh and hours. |

These figures stay on the Kindle, and in no backup: they belong to this battery.

**Battery saver:**

| Setting | What it does |
|---|---|
| **Turn Wi-Fi off when idle** | After the idle time without a tap, Wi-Fi goes off (never while charging). |
| **Turn Wi-Fi back on** | When you use the Kindle again (only if the saver turned it off). |
| **Idle time** | 5 to 60 minutes (15 by default). |

The **Wi-Fi saver** tile in quick settings turns the saver on and off. If you switch Wi-Fi by hand, the saver never undoes your choice.

---

## Accessibility

**Settings → Accessibility:**

| Setting | What it does |
|---|---|
| **Text size** | 80% to 140%. Everything grows or shrinks together: text, icons, buttons, spacing, the bars, and the text apps from the Store. |
| **Larger tap targets** | Bigger buttons, rows and switches. |
| **Swipe gestures** | Turn the edge swipes on or off (see [Gestures](#gestures)). |
| **One-hand mode** | **Off**, **Left hand** or **Right hand**. Back and page up/down (▲ ▼) take the favourites' place in the bottom bar, on the side of the hand holding the Kindle, with Home and Find next to them, and dialogs open low, within reach of your thumb. |

At big text sizes the bars make room on their own: a page's extra buttons go into its ⋯ menu, favourites that don't fit stay on Home, and the Calculator keypad always fits one screen.

---

### Share this Wi-Fi

**Settings → Wi-Fi → Share this Wi-Fi** shows a QR code that a phone scans with its camera to join your Wi-Fi: handy for a guest.

1. The first time, type the **Network** name (it starts with the one the Kindle is on), choose the **Security** (**WPA**, **WEP** or **None**), type the **Password**, and turn on **Hidden network** if the network doesn't show in a phone's list.
2. Tap **Save and show**.
3. KindleOS warns that the code holds the password: anyone who can see the screen can scan it. Tap **Show**.

The next time, it goes straight to the warning and the code. On the code's page, **Change** (the pencil) edits the network; leave the password blank to keep the one saved. **Forget this network** removes the name and password.

The password is kept on this Kindle only, with your API keys: it is never shown as text, never sent back by KindleOS's API, and never in a backup. The Kids profile can't show it.

## Backup, restore and Copy off the Kindle

**Settings → Backup & restore.**

- **Back up now** saves your settings and every app's data (notes, tasks, events, habits, journal and more) to a file in the `kindleos/backups` folder. API keys, passwords and tokens are never included.
- **Back up every day** takes a backup each day and keeps the last 7 automatic ones.
- **Backups** lists them (Manual, Automatic, Before a restore). Tap one for **Restore this backup** or **Delete**.

**To restore a backup:**

1. Tap the backup in the list.
2. Choose **Restore this backup**.
3. Confirm with **Restore**.

A restore always saves what you have now first (as a "Before a restore" backup), so you can undo it. A damaged file, or one that isn't a KindleOS backup, is refused before anything is changed. You can also copy the backup files to a computer over USB.

### Copy off the Kindle

Keep a copy of each backup somewhere safe, so losing the Kindle doesn't lose your notes and journal.

1. Open **Settings → Backup & restore → Copy off the Kindle**.
2. Under **Where**, choose **WebDAV** or **GitHub**.
   - **WebDAV** (Nextcloud, ownCloud, most NAS boxes): the **Folder address** (it must start with `https://`), the **User** and the **Password** (an app password is best). Each backup is saved as its own file.
   - **GitHub**: make a **private** repository, then a fine-grained token with "Contents: read and write" for that repository only. Type the **Repository** (owner/name) and the **Token**. Each copy updates `kindleos/backup.json`; the repository's history keeps every version. Public repositories are refused.
3. Leave **Copy each new backup** on: it tries again every hour until it works.
4. Tap **Copy the newest backup now** to try it.

The page shows when the last copy went out, or why the last try failed. A failed copy also appears in Notifications. The password or token stays on this Kindle (`config/secrets.json`): it is never in a backup, never shown again, and only sent to the server you set. **Forget it** removes it.

---

## Your computer and kosbridge

A small program on your computer, **kosbridge**, lends the Kindle what a computer can do. You connect the two once, and everything in KindleOS that needs the computer uses it:

- **Claude**: chat, Claude Code sessions and approvals (see [The Claude app](#the-claude-app)).
- **Local AI**: a small AI on the computer's own processor (see [Local AI](#local-ai)). **Translate**, **Ask**, the morning brief in sentences and your pet's voice can use it too.
- **Your folder**: books, pictures, documents and calendars you put into a folder on the computer come to the Kindle by themselves, made ready for it, and what you make here goes back into it (see [Your folder on the computer](#your-folder-on-the-computer)).
- **Markdown folder**: your notes and tasks as files there (see [Markdown folder sync](#markdown-folder-sync)), and **Send to the computer** for a highlight.
- **Live from your computer** in the Store, and **Remote testing** in Self-test.

Claude works without an API key: kosbridge uses **Claude Code** on the computer, signed in with your own Claude account. The Kindle keeps only a pairing token, never your Claude login. kosbridge never contacts Anthropic itself: it only starts `claude` and receives Claude Code's hooks.

### What you need

- For Claude: Claude Code installed and signed in on the computer (running `claude` in a terminal works). Nothing else here needs it.
- The Kindle and the computer on the same network, or both on Tailscale.

### Install kosbridge on your computer

kosbridge is one file, and its window does the rest. Take the one for your computer from the KindleOS Releases page:

| Computer | File | Open it |
|---|---|---|
| Windows | `kosbridge-windows.exe` | Double-click it. If Windows says it protected your PC, choose More info, then Run anyway: the program has no paid certificate. |
| macOS | `kosbridge-macos.zip` | Unpack it and open `kosbridge.app`. The first time, macOS refuses: allow it in System Settings, Privacy & Security, Open Anyway. If it says the app is damaged, run `xattr -dr com.apple.quarantine kosbridge.app` in a terminal, in its folder. |
| Linux | `kosbridge-linux-amd64.tar.gz` (a Raspberry Pi 4 or 5: `kosbridge-linux-arm64.tar.gz`) | Unpack it and start `kosbridge`. |

A window opens, **KindleOS on this computer**, with three choices:

- **Connect Claude**: chat, sessions and approvals on the Kindle, with your own Claude Code. Without Claude Code on the computer, the window says so and leads you to it.
- **Set up the local AI**: a private AI that runs on your computer alone. You choose its model after the set-up (see The local AI below).
- **Start with the computer**: in the background, without a window.

Tap **Set up**. The window then shows a 6-digit code for the Kindle. If Windows Firewall asks, allow kosbridge on **private networks**. If Windows treats your Wi-Fi as a **public** network, the Kindle can't reach kosbridge until you allow it there too (or set the network to Private in Windows settings).

What it changes on the computer: the program copies itself to `%LOCALAPPDATA%\KindleOS` (macOS and Linux: `~/.kindleos-bridge/bin`), so you can delete the download. With Connect Claude on, it adds hooks to Claude Code's `~/.claude/settings.json`; the file is backed up first to `settings.json.kindleos-backup`, and your other settings stay as they are. Claude Code sessions you start afterwards report to the Kindle; restart any that were already open.

You can close the window: kosbridge goes on in the background. Open it again from the Start menu (KindleOS bridge), or by opening the app again, to connect another Kindle, switch something off, disconnect the Kindles, or remove kosbridge with everything it put there. In a terminal, `kosbridge install` does the same as the window.

### Connect your computer

1. On the Kindle, open **Settings → Your computer**, or just use what needs the computer: Claude, Local AI, Translate, Ask, **Send to the computer**, the Markdown folder. With none connected yet, they show the same few lines right there.
2. Your computer is found on the Wi-Fi and shown under **Computers near you**. Type the **Pairing code** from its window.
3. Tap **Connect**. The Kindle then goes on with what you had asked for: the question is sent, the word translated, the switch turned on.

The code is valid for 10 minutes and works once; after five wrong tries it is over. For a new one, tap **New code** in the window, or run `kosbridge pair`.

If the computer isn't found, tap **Look again**, or **Type the address** and enter the one the window shows, for example `192.168.1.20:8018` (over Tailscale you always type it). After a minute without a Kindle the window says what usually keeps it out: another Wi-Fi, or the firewall.

If the computer gets a new address (a router restart can do that), the Kindle finds it again by itself: after about half a minute without an answer, it asks the other computers on its Wi-Fi which one is its bridge. Only the bridge it paired with can answer, and the pairing token never goes over the network while it looks.

When the computer is only asleep or away, no code is asked for: **Your computer doesn't answer** says when it last did. Wake it, then tap **Try again**.

### Your computer in Settings

**Settings → Your computer** shows which computer is connected and whether it answers.

- **Test the line** asks it now and says in how many milliseconds it answers. If nothing answers at its address, the Kindle looks for it at another one.
- **What it does here**: Claude, Local AI, your folder and the Markdown folder, each with how it stands. Tap one to open it.
- **The connection**: its address, its kosbridge's version, and since when the two know each other.
- **Connect another computer**: it takes this one's place. A Kindle uses one computer at a time. In the
  list the one connected now stands under its name; choose the other.
- **Disconnect this Kindle**: you'll need a new code to connect again.
- **It no longer knows this Kindle**: the Kindles were disconnected on the computer. **Connect it again** takes a new code.

### The Claude app

The Claude app has four tabs: **Chat**, **Sessions**, **Approve** and **Tasks**. The title bar shows whether **Away** is on, and a **⋯** menu.

**Chat.** Type a message and tap **Send**. Answers come from `claude -p` on your computer, with your plan. Claude can search the web and read the project folders you list (see Tasks). **⋯ → New chat** clears the conversation. You can leave while it answers: the bar at the top says **Writing**, then **Answered**, and a tap opens Claude again.

**Your tasks, events and notes.** In chat, Claude can read your To-Do list, calendar and notes on the Kindle, and add tasks (repeating ones too), add events, add notes, tick off a task or add to a note. Every change shows a dialog on the Kindle first ("Add a task?", "Tick off a task?", "Add an event?", "Add a note?", "Add to a note?") with exactly what will be written; nothing happens until you tap the button (**Add task**, **Mark done**, **Add event**, **Add note**, **Add to note**), and **Don't** declines. The reply lists what was changed. Claude can also **draw a background** for the lock screen: you see the drawing and choose **Don't**, **Keep** or **Use it** (see *Lock screen › Picture and Backgrounds*). This works while the Claude app is open; when you leave while it answers, it can still read, and a change waits until you open Claude (the bar at the top says **Asks you**). To turn it off: **⋯ → Stop Claude using my tasks, events and notes** (and **Let Claude use my tasks, events and notes** to turn it back on).

**Sessions.** Every Claude Code session running on the computer, marked **Working**, **Needs you**, **Idle** or **Ended**. Tap one for its **Last prompt** and **Last step**. A chart shows **Tool calls, last 7 days**.

**Approve (Away mode).** When you are at your desk, Claude Code asks for permissions on the computer as usual. Turn on **Away** (**⋯ → I'm away (send approvals here)**, or **Turn Away on** in the Approve tab) and permission requests ("run this command?", "edit this file?") wait on the Kindle until you tap **Allow** or **Deny**. If nobody answers within the hold time (10 minutes by default), or you turn Away off, Claude Code asks on the computer again. **⋯ → I'm at the desk (Away off)** turns it off.

**Tasks.** Hand work to Claude Code in a project folder, then read the result when it's done.

1. On the computer, add your project folders to `projects` in kosbridge's `config.json` (in `~/.kindleos-bridge/`), for example `"myapp": "C:\\Users\\me\\code\\myapp"`, and restart kosbridge.
2. On the Kindle, open **Claude → Tasks → New task for a project**.
3. Pick the project, type what Claude Code should do, and tap **Start**.

At most two tasks run at once, and each is stopped after one hour. A task's permission requests always come to the Kindle (Away or not), under **Approve**. In chat, Claude can also hand work over on its own. When a task finishes, you get a notification.

**⋯ → How this works** sums all this up on the Kindle.

### The local AI

kosbridge can also run a small AI on the computer itself, for the **Local AI** app, **Translate** and **Ask**, and the morning brief in sentences. It needs no Claude and no account.

1. Open kosbridge's window on the computer and choose **Set up the local AI**.
2. Under **Its model**, pick one. The window says its size, where it comes from and its licence before anything is fetched, and with the first model comes the program that runs it. The fetch shows how far it is; it can be stopped and gone on with later, and the file is checked against the one we know before it is used.
3. When it says **ready for the Kindle**, open **Local AI** on the Kindle.

- The model runs on the computer's own processor and listens only on the computer itself; the Kindle reaches it through kosbridge, with its pairing token. Nothing is sent anywhere else, with or without the internet.
- It sleeps until it is asked and goes to sleep again after a while, so it costs no memory when idle. One question is answered at a time.
- A model that is already on the computer (served by Ollama or LM Studio) can be used instead: the window lists what it finds.
- **Use** changes the model, the bin beside one removes it, **Remove the local AI** removes all of it. The switch turns it off without removing anything.

### Your folder on the computer

Choose a folder on your computer, and it becomes the Kindle's: a book, a picture or a document you put into it is on the Kindle a few minutes later, made ready for E-Ink.

1. Open kosbridge's window on the computer and choose **Set up the folder**. It suggests a new folder **My Kindle** in your own folder on the computer, beside your documents; you can take another one.
2. Put files into it, or drop them on the window. The new folder has a place for each kind (**Books**, **Documents**, **Pictures**, **Calendars**), but a file is known by what it is, wherever it lies. Folders you make inside are kept on the Kindle.
3. The Kindle asks for them by itself while KindleOS is open. **Settings → Your computer → Your folder** shows what comes, what came last (tap one to open it) and **Sync now**. What takes longer stands in the top bar. When something has come, one notification says what, however many files they were.

**What becomes of them.** Your own file is never changed: what is made ready is a copy.

| Kind | What is done | Where it goes |
|---|---|---|
| Books (EPUB; text, Word, FictionBook, RTF, Markdown and web pages become one) | Page numbers and page headings in the middle of the text, lines and words broken by a conversion, missing chapters, title and author. A well-made book goes as it is. | **Books** |
| MOBI, AZW3, PDF, comics | They go as they are. A PDF or a text outside the folder **Books** counts as a document. | **Books** or **Documents** |
| Pictures | Turned upright, made the size of the Kindle's screen, in its 16 grays. | **Pictures** |
| Calendars (`.ics`) | They show in the [Calendar](#calendar-subscriptions), and change there when the file does. | **Calendars** |
| Music, and files KindleOS can't open | They stay on the computer: KindleOS plays no music yet. You can send them all the same. | |

A click on a file in the window says what was put right in it, line by line for a book, before and after for a picture; **Send it as it is** takes the untouched file instead. A book with a shop's lock (DRM) can't be read here and stays on the computer: the window says so.

**Where things go, and how**, in the window:

- **Where they go on the Kindle**: for each kind, a folder on the Kindle. KindleOS's own (see [Your files](#your-files)) unless you choose another.
- **Put books right** and **Ask the local AI**: rules in the program do the work. Only the lines they aren't sure of are shown to the [local AI](#the-local-ai) on the same computer, which answers with their numbers. It never writes a word of the book, and nothing leaves the computer. Without it, unclear lines stay as they are.
- **Pictures for E-Ink**, **Turn wide pictures**, **Pictures lighter or darker**.
- **A file you delete here**: **Ask me about the Kindle** (as it comes), **Delete it on the Kindle too** or **It stays on the Kindle**. A file goes from the Kindle once the deleting has come to rest, some seconds later. When it is a lot (over ten files, and over half of the folder), it always asks, also when they went one after another within ten minutes.
- **What you make there** and **Its backups**: a copy of your notes, sketches, screenshots and articles, and the last ten backups, come into **From the Kindle** in the folder.

Good to know:

- A file you delete on the Kindle isn't sent again, and yours on the computer stays.
- A file you rename or move on one side keeps your place in it and your highlights. A book that lies open is replaced only when you close it.
- A Kindle that sleeps or loses its Wi-Fi goes on where it stopped. When it is full, its page says how much room is missing.
- When the folder is gone (a stick that isn't plugged in), nothing is changed on the Kindle until it is back.
- **Stop using a folder** in the window leaves every file where it is, on both sides.
- Hidden files, and files that are still being copied, are left alone. Up to 5,000 files.
- The Kids profile can't start it by hand.

### kosbridge on the computer

| Command | What it does |
|---|---|
| `kosbridge` | Opens the window. |
| `kosbridge run` | Runs the bridge in the foreground. |
| `kosbridge install` | Sets up config, Claude Code hooks, start at login, starts now; prints a pairing code. Options: `--no-autostart`, `--no-start`, `--settings <file>`. |
| `kosbridge pair` | Prints a new pairing code (valid 10 minutes, once). |
| `kosbridge status` | Shows what is set up and running. |
| `kosbridge dev <folder>` | Serves an app folder to the Kindle (see below). |
| `kosbridge folder <folder>` | Keeps a folder for the Kindle in step with it (see [Your folder on the computer](#your-folder-on-the-computer)). Without a folder it says which one is set; `--off` stops, and the files stay. |
| `kosbridge sync <folder>` | Keeps a Markdown folder in step with the Kindle's notes and tasks (see [Markdown folder sync](#markdown-folder-sync)). |
| `kosbridge uninstall` | Removes its hooks and the autostart, stops the bridge. `--purge` also deletes `~/.kindleos-bridge` and the installed program. |
| `kosbridge version` | Prints the version. |

Other settings in `~/.kindleos-bridge/config.json`: `port` (8018), `hold` (seconds a permission request waits for the Kindle, 600), `claude` (the path to `claude`), `chat_model` and `task_model` (`sonnet`), `chat_tools`, `no_kindle_tools` (`true` leaves the KindleOS tools out of the chat) and `allow_remote_approve`. See `bridge/README.md` for details.

### Making apps: kosbridge dev

To make a Store app and see it on the Kindle as you work:

1. Make a folder with a `manifest.json` (with an id such as `com.you.app`) and an `index.html` that loads `/sdk/kos-sdk.js`.
2. On the computer, run `kosbridge dev path/to/your-app`.
3. On the Kindle, open **Store → ⋯ → Live from your computer** and turn on **Live reload**.

Each time you save, the Kindle installs the app again and reloads it if it's open. What the app logs prints in the computer's terminal. **Get it now** fetches it at once. Ctrl+C on the computer stops serving it. Live reload turns itself off after 2 hours. The Kids profile can't use it. For how to write an app, see `store/README.md`.

### Security notes for kosbridge

- The Kindle talks to kosbridge over **plain HTTP**. On your home network, anyone who can read your Wi-Fi traffic could see the chat and the token. Use it only on networks you trust.
- **Away from home:** install Tailscale on the computer and the Kindle (or its network) and connect to the computer's `100.x.y.z` address. Don't open the port to the internet.
- The chat can't edit files, run commands or start other agents. Work in a project goes through a separate session, whose permission requests come to you.
- A Kindle you paired gets only what lies in the folder you chose for it, and writes only into **From the Kindle** in it.
- To lock out every paired Kindle, delete `token` from `config.json` and restart the bridge; each Kindle then has to pair again.

---

## Markdown folder sync

Keep your notes and tasks in step with a folder of Markdown files on your computer, such as an Obsidian vault, through kosbridge.

- Each note is a `.md` file.
- The tasks are `- [ ]` lines in **"KindleOS Tasks.md"**, with a due date written the Obsidian Tasks way: a calendar emoji, then the date (2026-12-24).

**To set it up:**

1. On the computer, run `kosbridge sync path/to/your/vault`. The folder is remembered.
2. On the Kindle, open **Settings → Markdown folder** and turn on **Sync**. With no computer connected yet, it is connected there first (see [Connect your computer](#connect-your-computer)).

A change on either side reaches the other every 5 minutes, and soon after you edit. **Sync now** syncs at once; the page shows the folder, how many notes and tasks, and the last sync.

- When both sides changed the same note, the Kindle's note stays and the computer's version becomes a note of its own ("… (from the computer)"), so nothing is lost.
- Nothing is deleted on the computer: a note deleted on the Kindle moves its file into `.kindleos-trash` in the folder.
- A file deleted on the computer puts its note in Recently deleted on the Kindle.
- A note replaced from the computer is kept in its History first.
- A repeating task ticked on the computer is ticked, but its next one is made only when you tick it on the Kindle.

On the computer, `kosbridge sync` (no folder) says which folder is set, and `kosbridge sync --off` stops (the files stay). Hidden files and folders (such as `.obsidian` and `.git`) are left alone. The Kids profile can't start a sync.

---

## Store apps and games

The official Store has these apps and games, each made for E-Ink:

| App | What it is |
|---|---|
| **Sudoku** | Endless puzzles with exactly one solution, easy to hard, pencil mode, undo, hints, optional mistake highlighting, best times. With a Companion, **Hint** first points at a square and says why; the next tap fills it. |
| **Solitaire** | Klondike, draw 1 or draw 3, tap to move, double-tap to send a card home, undo, Auto. |
| **Word Search** | Puzzles in ten themes, three sizes, timer and best times. |
| **2048** | Swipe or use the arrows; undo; your game and best score are saved. With a Companion there is a **Hint** key: it says which way it would go. |
| **Minesweeper** | Three square boards (9 × 9, 12 × 12 and 15 × 15), a safe first tap, long press or Flag mode, undo for the last tap, best times. |
| **Nonograms** | Picture logic puzzles made on the Kindle, each solvable by logic alone; drag to fill rows, undo, hints. |
| **Chess** | Play against KindleOS's own engine at four strengths (Beginner to Strong), as white or black, with hints, undo, the move list and the full rules. With a Companion you can play against it: it is the first of the opponents and plays as well as its age allows. |

The games share one layout, keep every move as you make it (leave whenever you like, or lock the Kindle), and work in the Paper and Ink themes. Apps from the Store run in their own frame under the title tab; the **‹** in the tab takes you back.

Three of the games know your **Companion**, if you have one: it plays Chess against you, and looks on in 2048 and Sudoku with a word for a new biggest tile or a number finished. A game ended with it counts in its **Scores** and brings a leaf like its own games. Without a pet, and in an older KindleOS, the games are as they were.

For writing and publishing your own apps, see `store/README.md`.

---

## Privacy and security

**What stays on the Kindle:**

- All your notes, tasks, events, habits, journal, sketches, passes, recipes, decks and settings. They live in `kindleos/data` and `kindleos/config` on the Kindle drive, and your files in `kindleos/user`.
- Secrets (the Gemini API key, the kosbridge pairing token, the GitHub and Home Assistant tokens, the backup password or token, calendar subscription addresses, the App lock and Kids PINs) are kept in `config/secrets.json`. KindleOS can write them but never shows them again, and they are never put in a backup.
- When Claude reads your tasks, events and notes, the data goes from the Kindle to kosbridge on your computer and then to Claude as part of your chat. Every change asks you first.

**What goes on the network, and when:**

| What | Where to | When |
|---|---|---|
| Your location's coordinates | Open-Meteo (weather, and city search) | When the weather refreshes or you search a city. |
| App downloads and the catalog | GitHub | When you use the Store. |
| A request for the day's exchange rates (nothing about you, not even which currencies) | exchangerate-api.com, or the European Central Bank | Once a day at most, after you have used Currency. |
| Calendar subscription addresses | The calendar's server | Every 3 hours on Wi-Fi, and when you refresh. |
| What you ask **Local AI**, what it reads of your tasks, events and notes for an answer, and what you told it to remember | kosbridge on your computer (plain HTTP on your network), and no further: its AI runs there | When you chat with it, tap **Translate** or **Ask** with it, or try the test question. |
| The search words of a **Local AI** question, and nothing else of the chat | DuckDuckGo (or your own search), and Wikipedia if that finds nothing; the two or three pages it reads see your internet address | When you tap **Look it up** or tell it to search, whether your computer answers or this Kindle; without asking only if **Look on the web** is **By itself**. |
| The day's forecast, its first event, how many more and how many tasks are due | Your computer, and no further | The evening before, if the morning brief is **In sentences**. |
| Your Gemini messages and key | Google | When you chat with Gemini. |
| Words you marked, your question, and where they are from | Your computer alone (its own AI), Google (Gemini), or your computer and from there Anthropic (Claude) | When you tap **Translate** or ask a question. With **Only my computer** on, never Google or Anthropic. |
| What a background should show | Google, or your computer and from there Anthropic | When you tap **Draw it with…** or **Make a picture with Gemini**. **Draw it here** stays on the Kindle; only a word that it doesn't know goes to your own computer's AI. |
| What a photo should show, and the photo you choose | Wikimedia Commons | When you search in **Find a photo**. |
| A report you wrote | GitHub, where only the developer reads it | When you tap **Send** in Support. |
| A look for a new version (nothing about you) | GitHub | Once a day, unless you turned it off, and when you tap **Look now**. |
| Chat, sessions and approvals | kosbridge on your computer (plain HTTP on your network) | While the Claude app is open, or a task is running. |
| The files of your folder, in both directions; the names of the folders on this Kindle, how full it is and its battery | kosbridge on your computer (plain HTTP on your network), and no further | While KindleOS is open, if you chose a folder there. |
| Backups | Your WebDAV folder or private GitHub repository | Only if you set up Copy off the Kindle. |
| Home Assistant requests | Your Home Assistant | While the Wall shows. |
| What you search and the articles you open | Wikipedia (and Wikimedia's feed for the featured article and On this day) | When you use Wikipedia, or the Wikipedia widget is on Home. Only the words and titles go, with KindleOS's name, never yours. |
| The pages you open in the Browser, and what you type into them; your searches | Those sites; DuckDuckGo for searches | When you use the Browser. Sites see your internet address and that it is KindleOS. |
| A link you send with Receive, or a recipe link | That web page | When you send or fetch it. |
| Notes, decks, recipes and books you Beam | Another Kindle on your home network | When you beam. |
| Your pet's name and how it looks, and this Kindle's name | A Kindle you paired (Beam, **Remember this Kindle**), on your home network | When you send the pet on a visit, or call it home. |
| What you typed to your pet, and a short card about the pet (its name, kind, age and mood, the day and the hour) | Your computer, and no further: its AI runs there | When **Its voice** is **Local AI** and you tap **What do you think, …?** Nothing of your notes, books or calendar goes, and nothing of what you told the pet. |
| Words you look up that no dictionary on the Kindle has, or when you ask for Wiktionary | Wiktionary | When you look such a word up. |
| Store apps' own requests | The services those apps use | When you use them. |

**Receive** opens a small page on your Wi-Fi only while the Receive screen is open, and only for phones that know the PIN. **Beam** only sends to addresses on your home network. While a Kindle is known (or a list is shared), a second small door stays open on your Wi-Fi for those Kindles only: each call must carry the key the two agreed on when they paired.

**Protecting the Kindle itself:** use [App lock](#app-lock) for private apps, the **If found** card on the lock screen, and Copy off the Kindle for backups.

---

## Troubleshooting

**First place to look:** the log file `kindleos/logs/kosd.log` on the Kindle drive (and `kindleos/logs/start.log` for start-up). Plug the Kindle into a computer and open it with any text editor. The log keeps its newest megabyte: once it is over two, the older lines are cut, and its first line says when.

| Problem | What to try |
|---|---|
| "KindleOS service not running: start it from KUAL" or "The KindleOS service did not answer" | The kernel isn't running. Open **KUAL → KindleOS → Open KindleOS**. If it keeps happening, check `kosd.log`. |
| The screens look like the old version after an update | **KUAL → KindleOS → Reinstall shell (after an update)**. |
| Something looks wrong or crashed | **Settings → Advanced → Reload KindleOS**. |
| "The Kindle stopped feeling touches" | The Kindle's own screen program sometimes stops taking touches while the clock goes on, and everything looks frozen. After two taps that reached nobody KindleOS notices, reads the glass itself and says so once: everything in KindleOS works as before. The Kindle's own pages and other programs would not hear you, so tap **Restart** when it suits you (or **Settings → Advanced → Restart Kindle**); that mends it. |
| Ghosting (faint old images) | Tap **Refresh** in quick settings, or lower **Clean the screen after** in Settings → Display & refresh. |
| "FBInk isn't installed" / the lock screen doesn't appear | Copy FBInk to `kindleos/bin/fbink` (or install KOReader or libkh, which include it). Check that **Settings → Lock screen → KindleOS lock screen** is on. |
| The lock screen clock doesn't update | Check **Live clock** is on and the Kindle is locked, not switched off. On the charger the Kindle stays awake and KindleOS redraws each minute; asleep, the Kindle's own timer wakes it for each new time. |
| The Kindle's own screensaver shows for a moment first | The Kindle draws it while Amazon's programs run. With **Settings → Advanced → Memory → Stop Amazon's Home** on, it doesn't show at all. |
| "Can't reach the Store" | Check that Wi-Fi is on, then **Try again**. If you hit GitHub's limits, add a GitHub token in **Settings → Store**. |
| "Needs KindleOS … or newer" on a Store app | Tap **Update KindleOS** under it (see [Updating](#updating)); the app may not work correctly until then. |
| "The update was taken back" | The new version didn't start or its pages didn't come up, so the version before was put back. Nothing is lost. Try again later, or with the cable. |
| Weather unavailable | Check Wi-Fi and try again. Once a forecast has come, the last one is shown without Wi-Fi too. |
| Receive: "Not on Wi-Fi" | Connect the Kindle to the same network as your phone (**Turn on Wi-Fi**). |
| Receive: "Receiving stopped" | It stops after 15 minutes without use, after 5 wrong PINs, or when you leave the screen. Tap **Start again** for a new PIN. |
| Beam: "Can't reach the other Kindle" | Open Receive on the other Kindle, on the same Wi-Fi, and type its address and PIN exactly. |
| "Couldn't connect", or "Your computer doesn't answer" | Is the computer awake, with kosbridge running (`kosbridge status`)? Same Wi-Fi (or Tailscale)? Allow kosbridge on private networks in the firewall (and on public ones, if Windows treats your Wi-Fi as public). |
| The pairing code doesn't work | Codes last 10 minutes and work once. Tap **New code** in kosbridge's window, or run `kosbridge pair`. |
| "It no longer knows this Kindle" | The Kindles were disconnected on the computer. **Settings → Your computer → Connect it again**, with a new code. |
| Claude: no sessions show | Restart Claude Code sessions that were open before kosbridge was installed. |
| Markdown folder: "No computer connected" or "Not synced yet" | Connect yours there, then run `kosbridge sync <folder>` on the computer. |
| Calendar: "The calendar is private" or "No calendar at that address" | Use the calendar's secret iCal address (see [Calendar subscriptions](#calendar-subscriptions)). |
| Cooking: "No recipe found on that page" | Paste the recipe as text instead (**Type or paste it**). |
| Library: "No reading progress found yet" | Open a book in the Kindle reader or KOReader; progress shows within half an hour. Kindle reader progress needs `sqlite3` on the Kindle. |
| Highlights: "No highlights yet" | In a book, hold a word, stretch the mark over the passage and tap **Highlight**. What you highlight in the Kindle's reader is read from `documents/My Clippings.txt`. |
| Home Assistant: "Can't reach Home Assistant" / "refused the token" | Check the address (such as `http://homeassistant.local:8123`) and make a new long-lived token in your profile. |
| Copy off the Kindle: "the repository is public" | Backups only go to a private GitHub repository. |
| Copy off the Kindle: "the server refused the user or password" | Check the WebDAV user and password (an app password is best). |
| "Too many tries. Wait …" on a PIN pad | Wait the time shown. Five wrong PINs make the pad rest, longer each time. |
| The Kindle went back to its own home screen | Open KindleOS from the Library or KUAL. **Stay on top** (beta) can reopen it for you. |

---

## FAQ

**Does KindleOS replace the Kindle's software?**
No. It runs on top of the stock firmware. Choose **Kindle UI** in quick settings to go back at any time, or **Stop KindleOS** in KUAL to stop it completely.

**Can I still read books normally?**
Yes. KindleOS's own reader opens EPUB, PDF, MOBI, AZW3, comics, Word documents and texts. Locked books bought from Amazon, and KFX, open in the Kindle's. Highlights and reading progress from both are in KindleOS.

**Do I need an internet connection?**
No. Most apps work offline. Wi-Fi is needed for the weather, the Store, calendar subscriptions, Receive, Beam, Local AI, Claude and Gemini.

**Do I need a Claude API key?**
No. Claude works through Claude Code on your own computer, with your own Claude sign-in, through kosbridge. Gemini does need your own Gemini API key.

**Is there an AI that works with the computer and Wi-Fi off?**
Yes, a small one: see [This Kindle's own AI](#this-kindles-own-ai). It understands a request written in Find without anything to download; finding by meaning and writing short answers each need a model on the Kindle. With one that writes, **Local AI**'s chat works without the computer too; for facts it asks to look on the web, which needs Wi-Fi.

**Is there an AI that needs no account at all?**
Yes: **Local AI**. kosbridge runs a small model on your computer's own processor, and what you ask goes no further than that. It can look on the web, asks you first, and sends only the search words; with **Look on the web** on **Never** nothing goes out at all. **Settings → AI assistants → Only my computer** keeps Gemini and Claude out of everything.

**Can Claude change my notes without asking?**
No. Every change shows a dialog on the Kindle with exactly what will be written, and nothing happens until you tap the button. You can also turn the tools off in **Claude → ⋯**.

**Why doesn't the alarm make a sound?**
The Kindle has no speaker. The alarm wakes you with light, rising slowly like a sunrise.

**I deleted something by mistake.**
Look in **Settings → Recently deleted** (for 30 days). Files deleted in Files are in the `.trash` folder on the Kindle drive. A note's older versions are in its **History**.

**How do I move my data to another Kindle?**
Back up, copy the file from `kindleos/backups` to the other Kindle's `kindleos/backups`, and restore it there. Secrets (keys, tokens, PINs) are not in backups, so set those up again. A list of locked apps without a PIN locks nothing.

**Why are there only three widgets and four favourites?**
That's what fits on the Kindle's screen without crowding.

**Can a child get out of the Kids profile?**
Not without the PIN from inside KindleOS. A restart of the Kindle itself leads to the Kindle's own home screen, so also turn on the Kindle's Parental Controls.

**Will it work on my Kindle model?**
It is built and tested on the Kindle 11th generation (the plain 6-inch one of 2022) on firmware 5.17.1.0.3. Paperwhites and other Kindles on 5.16 or newer will probably work, but nobody has tried them yet.

---

## Glossary

| Term | Meaning |
|---|---|
| **Bottom bar** | The bar at the bottom of the screen: Home, Find, your favourite apps, and the clock, Wi-Fi and battery. |
| **E-Ink** | The Kindle's paper-like screen. It keeps its image without power but redraws slowly and leaves faint ghosts. |
| **FBInk** | A tool that draws on the Kindle's screen. KindleOS uses it for the lock screen and full refreshes. |
| **Full refresh** | A full-screen black flash that clears E-Ink ghosting. |
| **Ghosting** | Faint traces of earlier screens on E-Ink. |
| **Jailbreak** | Unlocking a Kindle so it can run software like KindleOS. |
| **Kernel (kosd)** | The part of KindleOS that runs in the background on the Kindle: it keeps your data, draws the lock screen and talks to the device. |
| **kosbridge** | The small program on your computer that lends the Kindle Claude Code, a local AI and a folder for your books, pictures and documents. |
| **KUAL** | The Kindle Unified Application Launcher, a menu for jailbreak tools. |
| **Live clock** | The lock screen clock that keeps ticking while the Kindle sleeps. |
| **Page by page** | A scrolling mode that turns one screen at a time. |
| **Name label** | Your own line on the lock screen, like a name label. |
| **Quick settings** | The sheet with Wi-Fi, theme, light and other tiles, opened from the bottom bar's clock. |
| **RTC wake** | The Kindle's real-time clock waking it from sleep at a set time (for the live clock, alarms and alerts). |
| **Shell** | The part of KindleOS you see and touch: Home, the apps and the bars. |
| **Simulator** | A copy of KindleOS that runs on a computer, used to design and test it. |
| **Store app** | An app or game installed from the Store, as opposed to a built-in app. |
| **Tab** | KindleOS's design, after Palm OS: black title tabs, 1-bit icons and push buttons. Also the default lock screen style. |
| **Title tab** | The black tab at the top left of each page, with its name; tap **‹** to go back. |
| **Toast** | A short message that shows for a moment, such as "Saved". |
| **Widget** | A small live tile on Home, such as Weather or Tasks. |
| **⋯ (More)** | The button that opens a menu of further actions. |

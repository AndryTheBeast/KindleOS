A small program on your computer, **kosbridge**, lends the Kindle what a computer can do. You connect the two once, and everything in KindleOS that needs the computer uses it:

- **Claude**: chat, Claude Code sessions and approvals (see The Claude app).
- **Local AI**: a small AI on the computer’s own processor (see Local AI). **Translate**, **Ask**, the morning brief in sentences and your pet’s voice can use it too.
- **Your folder**: books, pictures, documents and calendars you put into a folder on the computer come to the Kindle by themselves, made ready for it, and what you make here goes back into it (see Your folder on the computer).
- **Markdown folder**: your notes and tasks as files there (see Markdown folder sync), and **Send to the computer** for a highlight.
- **Live from your computer** in the Store, and **Remote testing** in Self-test.

Claude works without an API key: kosbridge uses **Claude Code** on the computer, signed in with your own Claude account. The Kindle keeps only a pairing token, never your Claude login. kosbridge never contacts Anthropic itself: it only starts `claude` and receives Claude Code’s hooks.

### What you need

- For Claude: Claude Code installed and signed in on the computer (running `claude` in a terminal works). Nothing else here needs it.
- The Kindle and the computer on the same network, or both on Tailscale.

### Install kosbridge on your computer

kosbridge is one file, and its window does the rest. Take the one for your computer from the KindleOS Releases page:

- **Windows**: `kosbridge-windows.exe`. Double-click it. If Windows says it protected your PC, choose More info, then Run anyway: the program has no paid certificate.
- **macOS**: `kosbridge-macos.zip`. Unpack it and open `kosbridge.app`. The first time, macOS refuses: allow it in System Settings, Privacy & Security, Open Anyway. If it says the app is damaged, run `xattr -dr com.apple.quarantine kosbridge.app` in a terminal, in its folder.
- **Linux**: `kosbridge-linux-amd64.tar.gz` (a Raspberry Pi 4 or 5: `kosbridge-linux-arm64.tar.gz`). Unpack it and start `kosbridge`.

A window opens, **KindleOS on this computer**, with three choices:

- **Connect Claude**: chat, sessions and approvals on the Kindle, with your own Claude Code. Without Claude Code on the computer, the window says so and leads you to it.
- **Set up the local AI**: a private AI that runs on your computer alone. You choose its model after the set-up (see The local AI below).
- **Start with the computer**: in the background, without a window.

Tap **Set up**. The window then shows a 6-digit code for the Kindle. If Windows Firewall asks, allow kosbridge on **private networks**. If Windows treats your Wi-Fi as a **public** network, the Kindle can’t reach kosbridge until you allow it there too (or set the network to Private in Windows settings).

What it changes on the computer: the program copies itself to `%LOCALAPPDATA%\KindleOS` (macOS and Linux: `~/.kindleos-bridge/bin`), so you can delete the download. With Connect Claude on, it adds hooks to Claude Code’s `~/.claude/settings.json`; the file is backed up first to `settings.json.kindleos-backup`, and your other settings stay as they are. Claude Code sessions you start afterwards report to the Kindle; restart any that were already open.

You can close the window: kosbridge goes on in the background. Open it again from the Start menu (KindleOS bridge), or by opening the app again, to connect another Kindle, switch something off, disconnect the Kindles, or remove kosbridge with everything it put there. In a terminal, `kosbridge install` does the same as the window.

### Connect your computer

1. On the Kindle, open **Settings → Your computer**, or just use what needs the computer: Claude, Local AI, Translate, Ask, **Send to the computer**, the Markdown folder. With none connected yet, they show the same few lines right there.
2. Your computer is found on the Wi-Fi and shown under **Computers near you**. Type the **Pairing code** from its window.
3. Tap **Connect**. The Kindle then goes on with what you had asked for: the question is sent, the word translated, the switch turned on.

The code is valid for 10 minutes and works once; after five wrong tries it is over. For a new one, tap **New code** in the window, or run `kosbridge pair`.

If the computer isn’t found, tap **Look again**, or **Type the address** and enter the one the window shows, for example `192.168.1.20:8018` (over Tailscale you always type it). After a minute without a Kindle the window says what usually keeps it out: another Wi-Fi, or the firewall.

If the computer gets a new address (a router restart can do that), the Kindle finds it again by itself: after about half a minute without an answer, it asks the other computers on its Wi-Fi which one is its bridge. Only the bridge it paired with can answer, and the pairing token never goes over the network while it looks.

When the computer is only asleep or away, no code is asked for: **Your computer doesn’t answer** says when it last did. Wake it, then tap **Try again**.

### Your computer in Settings

**Settings → Your computer** shows which computer is connected and whether it answers.

- **Test the line** asks it now and says in how many milliseconds it answers. If nothing answers at its address, the Kindle looks for it at another one.
- **What it does here**: Claude, Local AI, your folder and the Markdown folder, each with how it stands. Tap one to open it.
- **The connection**: its address, its kosbridge’s version, and since when the two know each other.
- **Connect another computer**: it takes this one’s place. A Kindle uses one computer at a time. In the list the one connected now stands under its name; choose the other.
- **Disconnect this Kindle**: you’ll need a new code to connect again.
- **It no longer knows this Kindle**: the Kindles were disconnected on the computer. **Connect it again** takes a new code.

### The Claude app

The Claude app has four tabs: **Chat**, **Sessions**, **Approve** and **Tasks**. The title bar shows whether **Away** is on, and a **⋯** menu.

**Chat.** Type a message and tap **Send**. Answers come from `claude -p` on your computer, with your plan. Claude can search the web and read the project folders you list (see Tasks). **⋯ → New chat** clears the conversation. You can leave while it answers: the bar at the top says **Writing**, then **Answered**, and a tap opens Claude again.

**Your tasks, events and notes.** In chat, Claude can read your To-Do list, calendar and notes on the Kindle, and add tasks (repeating ones too), add events, add notes, tick off a task or add to a note. Every change shows a dialog on the Kindle first ("Add a task?", "Tick off a task?", "Add an event?", "Add a note?", "Add to a note?") with exactly what will be written; nothing happens until you tap the button (**Add task**, **Mark done**, **Add event**, **Add note**, **Add to note**), and **Don’t** declines. The reply lists what was changed. Claude can also **draw a background** for the lock screen: you see the drawing and choose **Don’t**, **Keep** or **Use it** (see *Lock screen › Picture and Backgrounds*). This works while the Claude app is open; when you leave while it answers, it can still read, and a change waits until you open Claude (the bar at the top says **Asks you**). To turn it off: **⋯ → Stop Claude using my tasks, events and notes** (and **Let Claude use my tasks, events and notes** to turn it back on).

**Sessions.** Every Claude Code session running on the computer, marked **Working**, **Needs you**, **Idle** or **Ended**. Tap one for its **Last prompt** and **Last step**. A chart shows **Tool calls, last 7 days**.

**Approve (Away mode).** When you are at your desk, Claude Code asks for permissions on the computer as usual. Turn on **Away** (**⋯ → I’m away (send approvals here)**, or **Turn Away on** in the Approve tab) and permission requests ("run this command?", "edit this file?") wait on the Kindle until you tap **Allow** or **Deny**. If nobody answers within the hold time (10 minutes by default), or you turn Away off, Claude Code asks on the computer again. **⋯ → I’m at the desk (Away off)** turns it off.

**Tasks.** Hand work to Claude Code in a project folder, then read the result when it’s done.

1. On the computer, add your project folders to `projects` in kosbridge’s `config.json` (in `~/.kindleos-bridge/`), for example `"myapp": "C:\\Users\\me\\code\\myapp"`, and restart kosbridge.
2. On the Kindle, open **Claude → Tasks → New task for a project**.
3. Pick the project, type what Claude Code should do, and tap **Start**.

At most two tasks run at once, and each is stopped after one hour. A task’s permission requests always come to the Kindle (Away or not), under **Approve**. In chat, Claude can also hand work over on its own. When a task finishes, you get a notification.

**⋯ → How this works** sums all this up on the Kindle.

### The local AI

kosbridge can also run a small AI on the computer itself, for the **Local AI** app, **Translate** and **Ask**, and the morning brief in sentences. It needs no Claude and no account.

1. Open kosbridge’s window on the computer and choose **Set up the local AI**.
2. Under **Its model**, pick one. The window says its size, where it comes from and its licence before anything is fetched, and with the first model comes the program that runs it. The fetch shows how far it is; it can be stopped and gone on with later, and the file is checked against the one we know before it is used.
3. When it says **ready for the Kindle**, open **Local AI** on the Kindle.

- The model runs on the computer’s own processor and listens only on the computer itself; the Kindle reaches it through kosbridge, with its pairing token. Nothing is sent anywhere else, with or without the internet.
- It sleeps until it is asked and goes to sleep again after a while, so it costs no memory when idle. One question is answered at a time.
- A model that is already on the computer (served by Ollama or LM Studio) can be used instead: the window lists what it finds.
- **Use** changes the model, the bin beside one removes it, **Remove the local AI** removes all of it. The switch turns it off without removing anything.

### Your folder on the computer

Choose a folder on your computer, and it becomes the Kindle’s: a book, a picture or a document you put into it is on the Kindle a few minutes later, made ready for E-Ink.

1. Open kosbridge’s window on the computer and choose **Set up the folder**. It suggests a new folder **My Kindle** in your own folder on the computer, beside your documents; you can take another one.
2. Put files into it, or drop them on the window. The new folder has a place for each kind (**Books**, **Documents**, **Pictures**, **Calendars**), but a file is known by what it is, wherever it lies. Folders you make inside are kept on the Kindle.
3. The Kindle asks for them by itself while KindleOS is open. **Settings → Your computer → Your folder** shows what comes, what came last (tap one to open it) and **Sync now**. What takes longer stands in the top bar. When something has come, one notification says what, however many files they were.

**What becomes of them.** Your own file is never changed: what is made ready is a copy.

- **Books (EPUB; text, Word, FictionBook, RTF, Markdown and web pages become one)**: Page numbers and page headings in the middle of the text, lines and words broken by a conversion, missing chapters, title and author. A well-made book goes as it is. **Books**
- **MOBI, AZW3, PDF, comics**: They go as they are. A PDF or a text outside the folder **Books** counts as a document. **Books** or **Documents**
- **Pictures**: Turned upright, made the size of the Kindle’s screen, in its 16 grays. **Pictures**
- **Calendars (`.ics`)**: They show in the Calendar, and change there when the file does. **Calendars**
- **Music, and files KindleOS can’t open**: They stay on the computer: KindleOS plays no music yet. You can send them all the same.

A click on a file in the window says what was put right in it, line by line for a book, before and after for a picture; **Send it as it is** takes the untouched file instead. A book with a shop’s lock (DRM) can’t be read here and stays on the computer: the window says so.

**Where things go, and how**, in the window:

- **Where they go on the Kindle**: for each kind, a folder on the Kindle. KindleOS’s own (see Your files) unless you choose another.
- **Put books right** and **Ask the local AI**: rules in the program do the work. Only the lines they aren’t sure of are shown to the local AI on the same computer, which answers with their numbers. It never writes a word of the book, and nothing leaves the computer. Without it, unclear lines stay as they are.
- **Pictures for E-Ink**, **Turn wide pictures**, **Pictures lighter or darker**.
- **A file you delete here**: **Ask me about the Kindle** (as it comes), **Delete it on the Kindle too** or **It stays on the Kindle**. A file goes from the Kindle once the deleting has come to rest, some seconds later. When it is a lot (over ten files, and over half of the folder), it always asks, also when they went one after another within ten minutes.
- **What you make there** and **Its backups**: a copy of your notes, sketches, screenshots and articles, and the last ten backups, come into **From the Kindle** in the folder.

Good to know:

- A file you delete on the Kindle isn’t sent again, and yours on the computer stays.
- A file you rename or move on one side keeps your place in it and your highlights. A book that lies open is replaced only when you close it.
- A Kindle that sleeps or loses its Wi-Fi goes on where it stopped. When it is full, its page says how much room is missing.
- When the folder is gone (a stick that isn’t plugged in), nothing is changed on the Kindle until it is back.
- **Stop using a folder** in the window leaves every file where it is, on both sides.
- Hidden files, and files that are still being copied, are left alone. Up to 5,000 files.
- The Kids profile can’t start it by hand.

### kosbridge on the computer

- `kosbridge`: Opens the window.
- `kosbridge run`: Runs the bridge in the foreground.
- `kosbridge install`: Sets up config, Claude Code hooks, start at login, starts now; prints a pairing code. Options: `--no-autostart`, `--no-start`, `--settings <file>`.
- `kosbridge pair`: Prints a new pairing code (valid 10 minutes, once).
- `kosbridge status`: Shows what is set up and running.
- `kosbridge dev <folder>`: Serves an app folder to the Kindle (see below).
- `kosbridge folder <folder>`: Keeps a folder for the Kindle in step with it (see Your folder on the computer). Without a folder it says which one is set; `--off` stops, and the files stay.
- `kosbridge sync <folder>`: Keeps a Markdown folder in step with the Kindle’s notes and tasks (see Markdown folder sync).
- `kosbridge uninstall`: Removes its hooks and the autostart, stops the bridge. `--purge` also deletes `~/.kindleos-bridge` and the installed program.
- `kosbridge version`: Prints the version.

Other settings in `~/.kindleos-bridge/config.json`: `port` (8018), `hold` (seconds a permission request waits for the Kindle, 600), `claude` (the path to `claude`), `chat_model` and `task_model` (`sonnet`), `chat_tools`, `no_kindle_tools` (`true` leaves the KindleOS tools out of the chat) and `allow_remote_approve`. See `bridge/README.md` for details.

### Making apps: kosbridge dev

To make a Store app and see it on the Kindle as you work:

1. Make a folder with a `manifest.json` (with an id such as `com.you.app`) and an `index.html` that loads `/sdk/kos-sdk.js`.
2. On the computer, run `kosbridge dev path/to/your-app`.
3. On the Kindle, open **Store → ⋯ → Live from your computer** and turn on **Live reload**.

Each time you save, the Kindle installs the app again and reloads it if it’s open. What the app logs prints in the computer’s terminal. **Get it now** fetches it at once. Ctrl+C on the computer stops serving it. Live reload turns itself off after 2 hours. The Kids profile can’t use it. For how to write an app, see `store/README.md`.

### Security notes for kosbridge

- The Kindle talks to kosbridge over **plain HTTP**. On your home network, anyone who can read your Wi-Fi traffic could see the chat and the token. Use it only on networks you trust.
- **Away from home:** install Tailscale on the computer and the Kindle (or its network) and connect to the computer’s `100.x.y.z` address. Don’t open the port to the internet.
- The chat can’t edit files, run commands or start other agents. Work in a project goes through a separate session, whose permission requests come to you.
- A Kindle you paired gets only what lies in the folder you chose for it, and writes only into **From the Kindle** in it.
- To lock out every paired Kindle, delete `token` from `config.json` and restart the bridge; each Kindle then has to pair again.

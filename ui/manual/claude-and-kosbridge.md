Claude on KindleOS works through a small program on your computer, **kosbridge**, not through an API key. kosbridge uses **Claude Code** on the computer, signed in with your own Claude account. The Kindle pairs with it over Wi-Fi and keeps only a pairing token, never your Claude login. kosbridge never contacts Anthropic itself: it only starts `claude` and receives Claude Code's hooks.

### What you need

- Claude Code installed and signed in on the computer (running `claude` in a terminal works).
- The Kindle and the computer on the same network, or both on Tailscale.

### Install kosbridge on your computer

**Windows**

1. Download `kosbridge-windows-amd64.exe` from the KindleOS Releases page, or build it (see the README).
2. Open PowerShell or Command Prompt in the download folder and run:
```
.\kosbridge-windows-amd64.exe install
```
3. Note the **Address** (for example `192.168.1.20:8018`) and the 6-digit **Code** it prints.
4. If Windows Firewall asks, allow kosbridge on **private networks**. If Windows treats your Wi-Fi as a **public** network, the Kindle can't reach kosbridge until you allow it there too (or set the network to Private in Windows settings).

The program copies itself to `%LOCALAPPDATA%\KindleOS\kosbridge.exe`, so you can delete the download afterwards.

**macOS**

```
chmod +x kosbridge-darwin-arm64        # Intel Macs: kosbridge-darwin-amd64
xattr -d com.apple.quarantine kosbridge-darwin-arm64 2>/dev/null
./kosbridge-darwin-arm64 install
```

**Linux**

```
chmod +x kosbridge-linux-amd64         # Raspberry Pi 4/5 and other ARM: kosbridge-linux-arm64
./kosbridge-linux-amd64 install
```

On macOS and Linux the program is copied to `~/.kindleos-bridge/bin/kosbridge`.

**What `install` changes:** it adds hooks to Claude Code's `~/.claude/settings.json` (backing the file up first to `settings.json.kindleos-backup`; your other settings stay as they are), sets kosbridge to start when you log in (`install --no-autostart` skips this), starts it, and prints the pairing code. Claude Code sessions you start after the install report to the bridge; restart any sessions that were already open.

### Pair the Kindle

1. On the Kindle, open **Claude**.
2. Type the **Bridge address** and the **Pairing code**.
3. Tap **Connect**.

The code is valid for 10 minutes and works once. For a new one, run `kosbridge pair` on the computer. `kosbridge status` shows what is set up and running.

If the computer gets a new address (a router restart can do that), the Kindle finds it again by itself: after about half a minute without an answer, it asks the other computers on its Wi-Fi which one is its bridge. Only the bridge it paired with can answer, and the pairing token never goes over the network while it looks. It needs the kosbridge that comes with KindleOS 0.1.1 or later.

To unpair: **Claude → ⋯ → Disconnect this Kindle** (you'll need a new code to connect again).

### The Claude app

The Claude app has four tabs: **Chat**, **Sessions**, **Approve** and **Tasks**. The title bar shows whether **Away** is on, and a **⋯** menu.

**Chat.** Type a message and tap **Send**. Answers come from `claude -p` on your computer, with your plan. Claude can search the web and read the project folders you list (see Tasks). **⋯ → New chat** clears the conversation.

**Your tasks, events and notes.** In chat, Claude can read your To-Do list, calendar and notes on the Kindle, and add tasks (repeating ones too), add events, add notes, tick off a task or add to a note. Every change shows a dialog on the Kindle first ("Add a task?", "Tick off a task?", "Add an event?", "Add a note?", "Add to a note?") with exactly what will be written; nothing happens until you tap the button (**Add task**, **Mark done**, **Add event**, **Add note**, **Add to note**), and **Don't** declines. The reply lists what was changed. Claude can also **draw a background** for the lock screen: you see the drawing and choose **Don't**, **Keep** or **Use it** (see *Lock screen › Picture and Backgrounds*). This only works while the Claude app is open. To turn it off: **⋯ → Stop Claude using my tasks, events and notes** (and **Let Claude use my tasks, events and notes** to turn it back on).

**Sessions.** Every Claude Code session running on the computer, marked **Working**, **Needs you**, **Idle** or **Ended**. Tap one for its **Last prompt** and **Last step**. A chart shows **Tool calls, last 7 days**.

**Approve (Away mode).** When you are at your desk, Claude Code asks for permissions on the computer as usual. Turn on **Away** (**⋯ → I'm away (send approvals here)**, or **Turn Away on** in the Approve tab) and permission requests ("run this command?", "edit this file?") wait on the Kindle until you tap **Allow** or **Deny**. If nobody answers within the hold time (10 minutes by default), or you turn Away off, Claude Code asks on the computer again. **⋯ → I'm at the desk (Away off)** turns it off.

**Tasks.** Hand work to Claude Code in a project folder, then read the result when it's done.

1. On the computer, add your project folders to `projects` in kosbridge's `config.json` (in `~/.kindleos-bridge/`), for example `"myapp": "C:\\Users\\me\\code\\myapp"`, and restart kosbridge.
2. On the Kindle, open **Claude → Tasks → New task for a project**.
3. Pick the project, type what Claude Code should do, and tap **Start**.

At most two tasks run at once, and each is stopped after one hour. A task's permission requests always come to the Kindle (Away or not), under **Approve**. In chat, Claude can also hand work over on its own. When a task finishes, you get a notification.

**⋯ → How this works** sums all this up on the Kindle.

### kosbridge on the computer

- `kosbridge` or `kosbridge run`: Runs the bridge in the foreground.
- `kosbridge install`: Sets up config, Claude Code hooks, start at login, starts now; prints a pairing code. Options: `--no-autostart`, `--no-start`, `--settings <file>`.
- `kosbridge pair`: Prints a new pairing code (valid 10 minutes, once).
- `kosbridge status`: Shows what is set up and running.
- `kosbridge dev <folder>`: Serves an app folder to the Kindle (see below).
- `kosbridge sync <folder>`: Keeps a Markdown folder in step with the Kindle's notes and tasks (see Markdown folder sync).
- `kosbridge uninstall`: Removes its hooks and the autostart, stops the bridge. `--purge` also deletes `~/.kindleos-bridge` and the installed program.
- `kosbridge version`: Prints the version.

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
- To lock out every paired Kindle, delete `token` from `config.json` and restart the bridge; each Kindle then has to pair again.

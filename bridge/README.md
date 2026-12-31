# kosbridge: KindleOS on your computer

kosbridge runs on your computer and connects your Kindle to it. With Claude Code there, the Kindle can:

- chat with Claude,
- watch your Claude Code sessions (working, waiting for you, finished, and the last step),
- answer Claude Code's permission requests while you are away from your desk,
- hand work to a project folder ("run the tests in myapp").

It also runs a small AI on your computer for the Kindle, keeps a folder of books, pictures and documents in step with it
([below](#a-folder-for-the-kindle-kosbridge-folder)), and your notes with a Markdown folder. None of these needs Claude.

It uses the `claude` command (Claude Code), signed in with your own account. You don't need an API key, and
the bridge never contacts Anthropic itself. It only starts `claude` and receives Claude Code's hooks.

The idea comes from the bridge in [kindle-palmos](https://github.com/philffm/kindle-palmos).
kosbridge is a separate implementation in Go, a single file with nothing else to install, and it has its own JSON protocol.

## Requirements

- Only for Claude: Claude Code installed and signed in on the computer, so that running `claude` in a terminal works.
- The Kindle and the computer are on the same network, or both are on [Tailscale](https://tailscale.com).

## Install

Take the file for your computer from the Releases page and open it. Its window does the rest: choose what the
Kindle may use, press **Set up**, and type the code it shows on the Kindle (**Claude → Connect**), which finds the
computer by itself.

- **Windows**: `kosbridge-windows.exe`. SmartScreen may warn, since the program has no paid certificate: More info,
  then Run anyway. If Windows Firewall asks, allow kosbridge on **private networks**.
- **macOS**: `kosbridge-macos.zip`, with `kosbridge.app` in it (Apple's and Intel's chips). It isn't notarized: allow
  it in System Settings › Privacy & Security, or run `xattr -dr com.apple.quarantine kosbridge.app`.
- **Linux**: `kosbridge-linux-amd64.tar.gz` or `-arm64.tar.gz` (Raspberry Pi 4 and 5). Unpack it and start `kosbridge`.

The window is a page that kosbridge serves to this computer alone (127.0.0.1, a random port, a key made for that one
time), shown by Edge, Chrome or another browser that can give it a window of its own, or else in a tab. Closing it
doesn't stop the bridge.

Without a screen, or if you prefer a terminal:

```
kosbridge install      sets everything up and prints the code (--no-autostart, --no-start)
kosbridge pair         a new code: valid for 10 minutes, once
kosbridge status       what is set up and running
kosbridge uninstall    takes it away again (--purge: the data and the program too)
```

The program copies itself to `%LOCALAPPDATA%\KindleOS\kosbridge.exe`, or to `~/.kindleos-bridge/bin/kosbridge` on
macOS and Linux, so you can delete the download afterwards.

Claude Code sessions that you start after the install report to the bridge. Restart any sessions that were already open.

## What it changes on your computer

- **`~/.claude/settings.json`**: it adds HTTP hooks for `SessionStart`, `UserPromptSubmit`, `PreToolUse`,
  `Notification`, `Stop`, `SessionEnd` and `PermissionRequest`. Each hook points to
  `http://127.0.0.1:<port>/hook` and carries a secret header. Before the first change, the file is copied to
  `settings.json.kindleos-backup`. Only the bridge's own hooks are ever added or removed. Your other settings and
  hooks stay as they are. To use another settings file, pass `--settings <file>` or set `KOSBRIDGE_CLAUDE_SETTINGS`.
- **Start at login**:
  - Windows: the shortcut `KindleOS bridge` in your Startup folder (`shell:startup`). It starts the bridge without a window and needs no admin rights.
  - macOS: a LaunchAgent, `~/Library/LaunchAgents/com.andrythebeast.kosbridge.plist`.
  - Linux: a systemd user unit, `~/.config/systemd/user/kosbridge.service`.
  - The window's switch, or `install --no-autostart`, leaves this out.
- **Its place among your programs**: `KindleOS bridge` in Windows' Start menu, `~/.local/share/applications/kosbridge.desktop` on Linux.
- **`~/.kindleos-bridge/`** (set `KOSBRIDGE_HOME` to use another folder):
  - `config.json`: settings and the secret token.
  - `state.json`: chat history, handed-over work and usage.
  - `bridge.log`: the log.
  - `chat/`: the folder the chat runs in, with `kindleos-mcp.json`, which gives the chat the KindleOS tools.

## KindleOS tools in the chat

The chat's Claude gets twelve tools from an MCP server that is the bridge itself (`kosbridge mcp`, started by
Claude Code through `--mcp-config`; nothing is added to your Claude Code settings): `list_tasks`, `add_task`,
`complete_task`, `list_events`, `add_event`, `list_notes`, `read_note`, `add_note`, `append_to_note`,
`make_background` (Claude draws an SVG, the Kindle turns it into a lock screen picture and shows it first),
`calculate` (sums and equations, on the Kindle's own calculator) and `plot` (a graph in the reply).

Your data stays on the Kindle. A call goes from `kosbridge mcp` to the running bridge (`POST /kos/call`, from this
computer only, with the hook secret), which lists it in `/state` for the Kindle's Claude app. The app answers a
read from the Kindle's data and shows a confirm dialog for a change, then posts the answer. If the Claude app isn't
open, Claude is told at once that the Kindle isn't connected. A change that isn't answered within 5 minutes is
dropped, and so are open ones when you stop the answer. Set `no_kindle_tools` to `true` in `config.json` to leave
the tools out.

## Away mode and approvals

When you are at your desk, Claude Code asks for permissions on the computer's screen as usual.

Turn on **Away** on the Kindle to answer permission requests there instead. The bridge holds each request for up to
`hold` seconds (600 by default) and waits for **Allow** or **Deny** from the Kindle. If nobody answers in time, or
you turn Away off, Claude Code asks on the screen again.

Work you handed over from the Kindle always asks the Kindle, Away or not, because no screen is waiting for it.

## Projects and handing work over

Add your project folders to `config.json`, then restart the bridge (log out and in, or stop it and run `kosbridge run`):

```json
{
  "projects": {
    "myapp": "C:\\Users\\me\\code\\myapp",
    "blog": "~/sites/blog"
  }
}
```

The chat can read these folders but can't change them. When you ask for work to be done, Claude ends its answer
with a line like `DELEGATE myapp: run the tests and fix what fails`. The bridge removes that line from the answer and
starts a separate `claude -p` session in that folder, which you see under Tasks. At most two tasks run at once, and
each is stopped after one hour. The Kindle can also start a task directly.

Other settings in `config.json`:

| key | default | meaning |
| --- | --- | --- |
| `port`, `listen` | `8018`, `0.0.0.0` | where the bridge listens. After changing `port`, run `kosbridge install` again |
| `hold` | `600` | seconds a permission request waits for the Kindle |
| `claude` | `""` | path to `claude`. Empty means search PATH and the usual install places |
| `chat_model`, `task_model` | `"sonnet"` | `--model` for the chat and for tasks. Empty uses Claude Code's default |
| `chat_tools` | WebSearch, WebFetch, Read, Glob, Grep | tools the chat may use without asking |
| `allow_remote_approve` | `false` | see below |

## Security

- The Kindle connects over **plain HTTP**. On your home network, anyone who can read your Wi-Fi traffic could see
  the chat and the token. Use the bridge only on networks you trust.
- Every request needs the token, which the Kindle receives when it pairs. Hooks are accepted only from this
  computer (127.0.0.1), and they use a separate secret.
- The chat can't edit files, run commands or start other agents. Work in a project goes through a separate session,
  and its permission requests come to you.
- **Away from home:** install [Tailscale](https://tailscale.com) on the computer and the Kindle (or the Kindle's
  network), and connect to the computer's `100.x.y.z` address. Don't open the port to the internet.
- Requests that come through a proxy (`X-Forwarded-For`, Tailscale Funnel and similar) may chat and deny, but they
  can't allow tool use, turn Away on or hand work over. Set `allow_remote_approve` to `true` only if you know why you need it.
- To lock out every paired Kindle, delete `token` from `config.json` and restart the bridge. A new token is made,
  and each Kindle has to pair again.

## Uninstall

```
kosbridge uninstall            # removes its hooks and the autostart, stops the bridge
kosbridge uninstall --purge    # also deletes ~/.kindleos-bridge and the installed program
```

## Making apps: kosbridge dev

```sh
kosbridge dev path/to/your-app
```

serves an app folder (it needs a `manifest.json` with an id such as `com.you.app`, and an
`index.html` that loads `/sdk/kos-sdk.js`) to the paired Kindle. On the Kindle, open
Store › ⋯ › Live from your computer and turn on Live reload: the Kindle asks every two
seconds, installs the folder when it changed and reloads the app if it is open. What the
app logs (`console.log`, `warn`, `error`, and uncaught errors) prints in this terminal.
Ctrl+C stops serving. Live reload turns itself off on the Kindle after two hours.
Hidden files and `node_modules` are left out; at most 400 files, 4 MB each, 16 MB in all.

## The remote test lab: kosbridge lab

```sh
kosbridge lab status
kosbridge lab screenshot name=home-paper note="Home, first page"
kosbridge lab selftest suites=Notes,To-Do
kosbridge lab install dist/KindleOS-0.5.0.zip
kosbridge lab sheet
```

lets this computer test the paired Kindle. On the Kindle, open Self-test › Remote testing
and turn it on (for 4 hours, or 8, or 12 for a night; an antenna by the clock shows it). The Kindle then asks the
running bridge for work (a long poll on `GET /lab/next`) and posts each result back, so
nothing listens on the Kindle. `kosbridge lab help` lists every command:

- `facts`, `log [lines=200]`, `kv app= key=`: what the Kindle knows, its `kosd.log`, a stored value;
- `screenshot name= [note=]`: the E-Ink framebuffer (fbgrab) as a PNG, with a caption
  (theme, app, text size, time) beside it in `~/.kindleos-bridge/lab/<date>/` (or `--out`);
- `shell op=…`: drive the shell the way the self-test does: `launch app=`, `home`, `back`,
  `tap label=…` (or `match=<regexp>`, `sel=<css>`, `x= y=`), `hold`, `type text=`,
  `theme value=paper|ink|contrast`, `textscale value=`, `page dir=`, `where`, `text`, `eval js=`;
- `touch x= y= [ms=]`, `swipe x1= y1= x2= y2= [ms=]`: real touches written to the
  touchscreen's input device (screen pixels), for long presses, drags and gestures;
- `lock [wake=<seconds>]`, `wake`: the lock screen, and an RTC wake to time it;
- `device [ids=a,b]`: the self-test's *On this Kindle* checks (the automatic ones by default);
- `selftest [suites=A,B]`: starts a run on the Kindle and waits for its report;
- `install <zip|folder>`: stages the build here; the Kindle fetches only the files that differ,
  checks each one's SHA-256, swaps them in and restarts kosd. If the new kosd doesn't answer
  with the new build within 60 s, the old files go back and the old kosd starts again. The
  person's own folders (config, data, logs, cache, apps, backups) are never sent or touched;
- `sheet [folder]`: writes `index.html`, a contact sheet of the pictures, to look through.

Only this computer can send commands (loopback and the hook secret); the Kindle's own token
only lets it ask for work and answer. Over USB (USBNetwork), pair with the computer's USB
address and everything works the same.

## A folder for the Kindle: kosbridge folder

```sh
kosbridge folder path/to/a/folder    # start (remembered; it is made when it isn't there)
kosbridge folder                     # which folder
kosbridge folder --off               # stop; all files stay, here and on the Kindle
```

The window does the same with **Set up the folder**, and shows every file: on the Kindle, being made ready, or why not. What lies in the
folder goes to the Kindle, each kind to the place chosen for it (KindleOS's own `kindleos/user` unless you say otherwise); what is made on
the Kindle comes into `From the Kindle/` in it.

- **Files in it are only read.** What is made of them lies in `~/.kindleos-bridge/prepared/`. The one thing that moves a file of
  yours is **Delete it here too**, and it moves it into `.kindleos-trash/`.
- **Books**: `prep/` takes page numbers, page headings and a conversion's broken lines out of the text, finds missing chapters, and makes a book of
  a text, Word, RTF, FictionBook, Markdown or web page file. Lines the rules aren't sure of are asked of the local AI, if there is one, as a
  numbered list; it answers with numbers and never writes a word. A well-made book, a PDF, a MOBI or a comic goes as it is. A locked one (DRM) stays.
- **Pictures**: upright, the screen's size, 16 grays. Plain code; no AI is asked.
- A folder that isn't there (a stick), or is another one of the same name, changes nothing on the Kindle.

`folder.json` in `~/.kindleos-bridge/` holds the choices the window offers.

## Notes and tasks with a Markdown folder: kosbridge sync

```sh
kosbridge sync path/to/your/vault    # start (remembered)
kosbridge sync                       # which folder
kosbridge sync --off                 # stop; the files stay
```

The Kindle (Settings › Markdown folder, Sync on) keeps its notes and tasks in step with
the folder's `.md` files: a note a file, the tasks in `KindleOS Tasks.md`. The bridge only
lists, writes and puts aside files; it never deletes one: a file the Kindle removes goes
into `.kindleos-trash/` in the folder. Hidden files and folders (`.obsidian`, `.git`) are
left alone; at most 2000 files, 512 KB each.

## Protocol, for the Kindle app

All requests and responses are JSON. Every request needs the header `X-Bridge-Token: <token>`, except `GET /` and `POST /pair`.

| request | body | response |
| --- | --- | --- |
| `GET /` | | `{"name","version","paired"}` |
| `POST /pair` | `{"code","device"}` | `{"token"}`, or 403 |
| `GET /state?since=<v>&wait=<s>` | | the full state. It waits up to `wait` seconds (50 at most) until the state version `v` is past `since` |
| `POST /chat` | `{"text"}` | 202, or 409 while Claude is answering |
| `POST /chat/new` | | clears the chat, or 409 while busy |
| `POST /chat/stop` | | `{"stopped":bool}` |
| `POST /ask` | `{"text","system"}` | 202 `{"id"}`: one question to Claude without tools, sessions or settings (Translate, Ask and drawings on the Kindle); 409 when two are being answered |
| `GET /ask?id=&from=<n>&wait=<s>` | | `{"text","length","done","error"}`: what has come after `from` |
| `POST /ask/stop` | `{"id"}` | ends one |
| `POST /away` | `{"on":bool}` | `{"away":bool}` |
| `POST /approve` | `{"id","decision":"allow"\|"deny"}` | 200, or 404 if the request was already answered or timed out |
| `POST /delegate` | `{"project","task"}` | 202 `{"id"}`, 404 for an unknown project, 409 when two tasks are already running |
| `GET /dev/app?have=<hash>` | | `{"id","name","hash"}` with `files` (`{path: base64}`) when the hash differs, else `"same":true`; 404 when nothing is served |
| `POST /dev/log` | `{"app","level","text"}` | 200: the line is printed by `kosbridge dev` |
| `GET /sync/files` | | `{"folder","files":[{"path","text","mtime"}]}`, every `.md` file; 404 when no folder is set |
| `POST /sync/put` | `{"path","text"}` | 200; 400 for a path outside the folder, hidden, or not `.md` |
| `POST /sync/delete` | `{"path"}` | 200: the file moved into `.kindleos-trash/` |
| `POST /sync/append` | `{"path","text","head"}` | `{"ok","made"}`: the text added at the end of the file, one blank line before it; a new file starts with `head`. A highlight sent from the Kindle lands in `Highlights/<book>.md` this way |
| `POST /folder/ask` | `{"kindle","digest","whole","files","mine","done","wait"}`: who asks, what it has, what became of the last orders | `{"on","folder","again","do":[{"i","do":"put"\|"move"\|"remove","p","s","h","n"}],"up":[path],"waiting","trouble","asks"}`. It waits up to `wait` seconds for something to do. `again`: say it whole. The header `X-Kindle-Id` tells Kindles apart |
| `GET /folder/get?i=&h=` | with `Range` | a piece of a file, by its id and SHA-256; 410 when it has changed since |
| `GET /folder/up?p=&s=&m=&h=` | | `{"have":n}`: how much of a file of the Kindle's is here |
| `POST /folder/up?…&at=<n>` | the bytes from `at` on | 200, or 409 when a piece before is missing |
| `POST /kos/answer` | `{"id","ok","text","done"}` | 200, or 404 if the call already ended. `text` goes to Claude, `done` is the line the chat shows ("Added the task “Milk”") |
| `GET /lab/next?wait=<s>&device=` | | the next lab job `{"id","cmd","args"}`, or 204 after `wait` seconds (25, at most 50) |
| `POST /lab/result` | `{"id","ok","error","data","file"}` | 200. `file` is base64 (a screenshot); up to 48 MB. An install reports again as `<id>.done` once the restarted kosd is up |
| `GET /lab/build` | | the staged build `{"build","files":{path:{"sha","size"}}}`, or 404 |
| `GET /lab/build/file?path=` | | one file of the staged build |

The lab's own routes (`POST /lab/run`, `/lab/await`, `/lab/stage`, `GET /lab/status`) answer only on this computer, with the hook secret: `kosbridge lab` uses them.

A KindleOS tool call waiting for the Kindle shows in the state as `calls: [{"id","tool","args","write","doing","at"}]`.
A chat message from Claude may carry `tools: ["Added the task “Milk”"]`, the changes made while answering.

`POST /hook` is used by Claude Code only, and `POST /kos/call` by `kosbridge mcp` only. `POST /admin/shutdown` works only from this computer.

// kosbridge lets a Kindle running KindleOS chat with Claude and look after Claude Code sessions on
// this computer, over the local network. It uses the signed-in `claude` command (no API key) and
// Claude Code's HTTP hooks. Inspired by the bridge of github.com/philffm/kindle-palmos.
package main

import (
	"fmt"
	"os"
	"strings"
)

// Version can be set at build time with -ldflags "-X main.Version=...".
var Version = "0.2.0-dev"

const usage = `kosbridge - the KindleOS Claude bridge

Usage:
  kosbridge             open its window: set up, the pairing code, Claude, start with the computer
  kosbridge run         run the bridge in the foreground
  kosbridge install     set up without the window: config, Claude Code hooks, start at login, start now;
                        prints a pairing code
  kosbridge uninstall   remove the hooks and the autostart (--purge also deletes the data folder)
  kosbridge pair        print a new pairing code (valid 10 minutes, once)
  kosbridge status      show what is set up and running
  kosbridge mcp         the KindleOS tools for the chat (an MCP server on stdio; Claude Code starts it)
  kosbridge dev <folder>  serve an app folder to the Kindle, which reloads it on every save,
                        and print the app's console here (Ctrl+C stops)
  kosbridge sync <folder>  keep a folder of Markdown files (an Obsidian vault) in step with the
                        Kindle's notes and tasks; --off stops, no folder says which
  kosbridge folder <folder>  what lies in this folder goes to the Kindle, made ready for it, and
                        what is made there comes here; --off stops, no folder says which
  kosbridge lab <command>  the remote test lab: run tests on the Kindle, take E-Ink screenshots,
                        install a build (the Kindle needs Self-test › Remote testing on);
                        kosbridge lab help lists the commands
  kosbridge version

Options:
  --settings <file>     Claude Code settings file to put the hooks in (default ~/.claude/settings.json;
                        also $KOSBRIDGE_CLAUDE_SETTINGS)
  --no-autostart        install: don't set up starting at login
  --no-start            install: don't start the bridge now
  --purge               uninstall: also delete the data folder and the installed program

The data folder is ~/.kindleos-bridge ($KOSBRIDGE_HOME moves it).
`

func main() {
	attachConsole()
	cmd, arg, trial := "", "", ""
	flags := map[string]bool{}
	args := os.Args[1:]
	var labWords []string
	for i := 0; i < len(args); i++ {
		a := args[i]
		switch {
		case cmd == "lab":
			labWords = append(labWords, a) // the lab reads its own words (labcli.go)
		case a == "--settings" || a == "-settings":
			if i+1 >= len(args) {
				fatal("--settings needs a file")
			}
			settingsOverride = args[i+1]
			i++
		case strings.HasPrefix(a, "--settings="):
			settingsOverride = strings.TrimPrefix(a, "--settings=")
		case a == "--trial" || strings.HasPrefix(a, "--trial="):
			// without its folder this would be the real window, whose Set up
			// changes the real autostart and Claude Code's settings
			trial = strings.TrimPrefix(a, "--trial=")
			if a == "--trial" {
				trial = ""
				if i++; i < len(args) {
					trial = args[i]
				}
			}
			if trial == "" || strings.HasPrefix(trial, "-") {
				fatal("--trial needs a folder")
			}
		case strings.HasPrefix(a, "-psn"): // macOS adds this to what is opened by a click
		case strings.HasPrefix(a, "-"):
			flags[strings.TrimLeft(a, "-")] = true
		case cmd == "":
			cmd = a
		case (cmd == "dev" || cmd == "sync" || cmd == "folder") && arg == "":
			arg = a
		default:
			fatal("unexpected argument " + a)
		}
	}
	if flags["h"] || flags["help"] {
		cmd = "help"
	}
	if flags["version"] || flags["v"] {
		cmd = "version"
	}
	var err error
	switch cmd {
	case "", "window":
		err = cmdWindow(trial)
	case "run":
		err = runServer()
	case "install":
		err = cmdInstall(flags["no-autostart"], flags["no-start"])
	case "uninstall":
		err = cmdUninstall(flags["purge"])
	case "pair":
		err = cmdPair()
	case "status":
		err = cmdStatus()
	case "mcp":
		err = cmdMCP()
	case "dev":
		err = runDev(arg)
	case "sync":
		err = cmdSync(arg, flags["off"])
	case "folder":
		if flags["off"] {
			arg = "--off"
		}
		err = cmdFolder(arg, os.Stdout)
	case "lab":
		err = cmdLab(labWords, os.Stdout)
	case "version":
		fmt.Println("kosbridge " + Version)
	case "help":
		fmt.Print(usage)
	default:
		fmt.Fprint(os.Stderr, usage)
		fatal("unknown command " + cmd)
	}
	atEnd()
	if err != nil {
		if cmd == "" || cmd == "window" {
			tellInWindow(err.Error())
		}
		fatal(err.Error())
	}
}

func fatal(msg string) {
	fmt.Fprintln(os.Stderr, "kosbridge: "+msg)
	os.Exit(1)
}

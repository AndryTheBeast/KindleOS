package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Tools that reach other sessions or start work without asking: neither the chat nor handed-over
// work gets them, or anyone with the token could use them to get around the approvals.
var spawnTools = []string{"SendMessage", "Agent", "Task", "Workflow", "CronCreate", "CronDelete",
	"ScheduleWakeup", "RemoteTrigger", "PushNotification"}

// Tools that change things; the chat never gets them (work goes through DELEGATE instead).
var writeTools = []string{"Edit", "MultiEdit", "Write", "NotebookEdit", "Bash", "PowerShell"}

// claudeCandidates are the usual install locations, for when PATH is short (autostart, launchd).
func claudeCandidates() []string {
	home := homeDir()
	if runtime.GOOS == "windows" {
		var c []string
		c = append(c, filepath.Join(home, ".local", "bin", "claude.exe"))
		if ad := os.Getenv("APPDATA"); ad != "" {
			c = append(c, filepath.Join(ad, "npm", "claude.cmd"))
		}
		if la := os.Getenv("LOCALAPPDATA"); la != "" {
			c = append(c, filepath.Join(la, "Programs", "claude", "claude.exe"),
				filepath.Join(la, "AnthropicClaude", "claude.exe"))
		}
		c = append(c, filepath.Join(home, ".claude", "local", "claude.exe"),
			filepath.Join(home, "scoop", "shims", "claude.exe"))
		return c
	}
	return []string{
		filepath.Join(home, ".local", "bin", "claude"),
		filepath.Join(home, ".claude", "local", "claude"),
		"/opt/homebrew/bin/claude",
		"/usr/local/bin/claude",
		"/usr/bin/claude",
		filepath.Join(home, ".npm-global", "bin", "claude"),
		filepath.Join(home, ".bun", "bin", "claude"),
	}
}

// findClaude returns the path of the claude CLI: the configured one, then PATH, then the usual places.
func findClaude(configured string) (string, error) {
	if configured != "" {
		p := expandHome(configured)
		if exists(p) {
			return p, nil
		}
		if lp, err := exec.LookPath(p); err == nil {
			return lp, nil
		}
		return "", errors.New("claude not found at " + configured + " (the \"claude\" setting in config.json)")
	}
	if lp, err := exec.LookPath("claude"); err == nil {
		if abs, err := filepath.Abs(lp); err == nil {
			return abs, nil
		}
		return lp, nil
	}
	for _, c := range claudeCandidates() {
		if exists(c) {
			return c, nil
		}
	}
	return "", errors.New("claude (Claude Code) not found: install it, or set \"claude\" in " + configPath())
}

// childEnv is our environment minus what would make claude think it runs inside another Claude Code.
func childEnv() []string {
	var env []string
	for _, kv := range os.Environ() {
		k, _, _ := strings.Cut(kv, "=")
		switch strings.ToUpper(k) {
		case "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT":
			continue
		}
		env = append(env, kv)
	}
	return env
}

// claudeCmd builds `claude -p <prompt> <args...>` to run in dir, with no console window on Windows.
//
// On Windows an npm install gives claude.cmd; batch files mangle arguments, so the bridge runs the
// package's cli.js with node directly when it can, and otherwise goes through cmd.exe with the
// prompt on stdin (claude -p reads it from there) and the remaining arguments made cmd-safe.
func claudeCmd(cfg *Config, prompt string, args []string, dir string) (*exec.Cmd, error) {
	bin, err := findClaude(cfg.Claude)
	if err != nil {
		return nil, err
	}
	viaStdin := strings.HasPrefix(prompt, "-") // would be taken for an option
	var cmd *exec.Cmd
	ext := strings.ToLower(filepath.Ext(bin))
	if runtime.GOOS == "windows" && (ext == ".cmd" || ext == ".bat") {
		pkg := filepath.Join(filepath.Dir(bin), "node_modules", "@anthropic-ai", "claude-code")
		node, nerr := exec.LookPath("node")
		if nerr != nil && exists(filepath.Join(filepath.Dir(bin), "node.exe")) {
			node, nerr = filepath.Join(filepath.Dir(bin), "node.exe"), nil
		}
		switch {
		case exists(filepath.Join(pkg, "bin", "claude.exe")):
			bin = filepath.Join(pkg, "bin", "claude.exe")
		case nerr == nil && exists(filepath.Join(pkg, "cli.js")):
			cmd = exec.Command(node, append([]string{filepath.Join(pkg, "cli.js"), "-p"}, promptArgs(prompt, viaStdin, args)...)...)
			hideChild(cmd, "")
		default:
			comspec := os.Getenv("ComSpec")
			if comspec == "" {
				comspec = `C:\Windows\System32\cmd.exe`
			}
			var b strings.Builder
			b.WriteString(`cmd.exe /d /s /c ""` + bin + `" -p`)
			for _, a := range args {
				b.WriteString(` "` + cmdSafe(a) + `"`)
			}
			b.WriteString(`"`)
			cmd = exec.Command(comspec)
			hideChild(cmd, b.String())
			viaStdin = true
		}
	}
	if cmd == nil {
		cmd = exec.Command(bin, append([]string{"-p"}, promptArgs(prompt, viaStdin, args)...)...)
		hideChild(cmd, "")
	}
	if viaStdin {
		cmd.Stdin = strings.NewReader(prompt)
	}
	cmd.Dir = dir
	cmd.Env = childEnv()
	return cmd, nil
}

func promptArgs(prompt string, viaStdin bool, args []string) []string {
	if viaStdin {
		return args
	}
	return append([]string{prompt}, args...)
}

// cmdSafe makes an argument survive cmd.exe inside double quotes.
func cmdSafe(s string) string {
	return strings.NewReplacer(`"`, `'`, "%", " percent", "\r", " ", "\n", " ").Replace(s)
}

package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

const launchLabel = "com.andrythebeast.kosbridge"

// ---------------------------------------------------------------- talking to the running bridge

func localURL(cfg *Config, path string) string {
	return fmt.Sprintf("http://127.0.0.1:%d%s", cfg.Port, path)
}

// serverInfo returns GET / of the bridge on this computer, or nil if none answers.
func serverInfo(cfg *Config) map[string]any {
	c := &http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(localURL(cfg, "/"))
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var m map[string]any
	if json.NewDecoder(resp.Body).Decode(&m) != nil || m["name"] == nil {
		return nil
	}
	return m
}

// stopServer asks a running bridge to quit and waits until it has.
func stopServer(cfg *Config) bool {
	if serverInfo(cfg) == nil {
		return false
	}
	req, _ := http.NewRequest("POST", localURL(cfg, "/admin/shutdown"), nil)
	req.Header.Set("X-Bridge-Token", cfg.Token)
	c := &http.Client{Timeout: 3 * time.Second}
	if resp, err := c.Do(req); err == nil {
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
	}
	for i := 0; i < 50; i++ {
		time.Sleep(100 * time.Millisecond)
		if serverInfo(cfg) == nil {
			time.Sleep(300 * time.Millisecond) // let the process exit and release its exe
			return true
		}
	}
	return true
}

func waitForServer(cfg *Config, d time.Duration) bool {
	for end := time.Now().Add(d); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
		if serverInfo(cfg) != nil {
			return true
		}
	}
	return false
}

// startDetached runs `exe run` in the background, without a window.
func startDetached(exe string) error {
	cmd := exec.Command(exe, "run")
	detach(cmd)
	cmd.Env = os.Environ()
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

// ---------------------------------------------------------------- addresses

// lanAddresses lists this computer's non-loopback IPv4 addresses, Tailscale (100.64/10) first.
func lanAddresses() []string {
	var ts, lan []string
	_, cgnat, _ := net.ParseCIDR("100.64.0.0/10")
	ifs, _ := net.Interfaces()
	for _, ifc := range ifs {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipn.IP.To4()
			if ip == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
				continue
			}
			if cgnat.Contains(ip) {
				ts = append(ts, ip.String())
			} else {
				lan = append(lan, ip.String())
			}
		}
	}
	return append(ts, lan...)
}

func printAddresses(cfg *Config) {
	addrs := lanAddresses()
	if len(addrs) == 0 {
		fmt.Println("  (no network address found: connect this computer to the Kindle's Wi-Fi)")
	}
	_, cgnat, _ := net.ParseCIDR("100.64.0.0/10")
	for _, a := range addrs {
		note := ""
		if cgnat.Contains(net.ParseIP(a)) {
			note = "   (Tailscale)"
		}
		fmt.Printf("  Address:  %s:%d%s\n", a, cfg.Port, note)
	}
}

// ---------------------------------------------------------------- autostart

func startupVBS() string {
	return filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "KindleOS bridge.vbs")
}

func launchAgentPlist() string {
	return filepath.Join(homeDir(), "Library", "LaunchAgents", launchLabel+".plist")
}

func systemdUnit() string {
	base := os.Getenv("XDG_CONFIG_HOME")
	if base == "" {
		base = filepath.Join(homeDir(), ".config")
	}
	return filepath.Join(base, "systemd", "user", "kosbridge.service")
}

func autostartPath() string {
	switch runtime.GOOS {
	case "windows":
		return startupVBS()
	case "darwin":
		return launchAgentPlist()
	default:
		return systemdUnit()
	}
}

var xmlEscape = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;").Replace

// installAutostart makes the bridge start at login and starts it now. It reports whether the
// service manager started it (otherwise the caller starts it itself).
func installAutostart(exe string) (started bool, err error) {
	switch runtime.GOOS {
	case "windows":
		// A script in the Startup folder, run hidden by Windows Script Host: no admin rights needed.
		// UTF-16 with BOM so paths with non-ASCII user names survive.
		script := "' Starts the KindleOS Claude bridge at login, without a window.\r\n" +
			"CreateObject(\"WScript.Shell\").Run \"\"\"" + exe + "\"\" run\", 0, False\r\n"
		u := utf16.Encode([]rune(script))
		b := []byte{0xFF, 0xFE}
		for _, c := range u {
			b = append(b, byte(c), byte(c>>8))
		}
		if err := os.MkdirAll(filepath.Dir(startupVBS()), 0o755); err != nil {
			return false, err
		}
		return false, os.WriteFile(startupVBS(), b, 0o644)
	case "darwin":
		plist := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>` + launchLabel + `</string>
  <key>ProgramArguments</key><array><string>` + xmlEscape(exe) + `</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>` + xmlEscape(os.Getenv("PATH")) + `</string></dict>
  <key>StandardOutPath</key><string>/dev/null</string>
  <key>StandardErrorPath</key><string>` + xmlEscape(filepath.Join(dataDir(), "launchd.err")) + `</string>
</dict>
</plist>
`
		if err := os.MkdirAll(filepath.Dir(launchAgentPlist()), 0o755); err != nil {
			return false, err
		}
		_ = exec.Command("launchctl", "unload", launchAgentPlist()).Run()
		if err := os.WriteFile(launchAgentPlist(), []byte(plist), 0o644); err != nil {
			return false, err
		}
		if out, err := exec.Command("launchctl", "load", "-w", launchAgentPlist()).CombinedOutput(); err != nil {
			fmt.Printf("  (launchctl load: %v %s)\n", err, strings.TrimSpace(string(out)))
			return false, nil
		}
		return true, nil
	default:
		unit := "[Unit]\nDescription=KindleOS Claude bridge\nAfter=network-online.target\n\n" +
			"[Service]\nExecStart=" + strconv.Quote(exe) + " run\nRestart=on-failure\nRestartSec=5\n" +
			"Environment=" + strconv.Quote("PATH="+os.Getenv("PATH")) + "\n\n" +
			"[Install]\nWantedBy=default.target\n"
		if err := os.MkdirAll(filepath.Dir(systemdUnit()), 0o755); err != nil {
			return false, err
		}
		if err := os.WriteFile(systemdUnit(), []byte(unit), 0o644); err != nil {
			return false, err
		}
		_ = exec.Command("systemctl", "--user", "daemon-reload").Run()
		if out, err := exec.Command("systemctl", "--user", "enable", "--now", "kosbridge.service").CombinedOutput(); err != nil {
			fmt.Printf("  (systemctl --user enable: %v %s)\n", err, strings.TrimSpace(string(out)))
			fmt.Println("  Without systemd, start it at login yourself: " + exe + " run")
			return false, nil
		}
		return true, nil
	}
}

func removeAutostart() {
	switch runtime.GOOS {
	case "darwin":
		_ = exec.Command("launchctl", "unload", "-w", launchAgentPlist()).Run()
	case "windows":
	default:
		_ = exec.Command("systemctl", "--user", "disable", "--now", "kosbridge.service").Run()
	}
	if err := os.Remove(autostartPath()); err == nil {
		fmt.Println("Removed autostart: " + autostartPath())
	}
	if runtime.GOOS == "linux" {
		_ = exec.Command("systemctl", "--user", "daemon-reload").Run()
	}
}

// ---------------------------------------------------------------- copying ourselves

func copySelf() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(self); err == nil {
		self = r
	}
	dst := installedExe()
	if samePath(self, dst) {
		return dst, nil
	}
	if err := os.MkdirAll(installDir(), 0o755); err != nil {
		return "", err
	}
	b, err := os.ReadFile(self)
	if err != nil {
		return "", err
	}
	tmp := dst + ".new"
	if err := os.WriteFile(tmp, b, 0o755); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, dst); err != nil {
		os.Remove(tmp)
		return "", fmt.Errorf("replacing %s: %w (is an old bridge still running? stop it in Task Manager)", dst, err)
	}
	return dst, nil
}

// ---------------------------------------------------------------- commands

func cmdInstall(noAutostart, noStart bool) error {
	cfg, err := loadConfig(true)
	if err != nil {
		return err
	}
	fmt.Println("Data folder:  " + dataDir())
	if stopServer(cfg) {
		fmt.Println("Stopped the running bridge.")
	}
	exe, err := copySelf()
	if err != nil {
		return err
	}
	fmt.Println("Program:      " + exe)

	settings := claudeSettingsPath()
	if _, err := editHooks(settings, cfg); err != nil {
		return err
	}
	fmt.Println("Hooks:        added to " + settings)
	if exists(settings + ".kindleos-backup") {
		fmt.Println("              (your original is in " + settings + ".kindleos-backup)")
	}

	started := false
	if noAutostart {
		fmt.Println("Autostart:    skipped (--no-autostart)")
	} else {
		if started, err = installAutostart(exe); err != nil {
			return fmt.Errorf("setting up autostart: %w", err)
		}
		fmt.Println("Autostart:    " + autostartPath())
	}
	if !noStart {
		if !started {
			if err := startDetached(exe); err != nil {
				return fmt.Errorf("starting the bridge: %w", err)
			}
		}
		if waitForServer(cfg, 8*time.Second) {
			fmt.Printf("Bridge:       running on port %d\n", cfg.Port)
		} else {
			fmt.Printf("Bridge:       did not answer yet; see %s\n", logPath())
		}
	}
	if bin, err := findClaude(cfg.Claude); err != nil {
		fmt.Println("\nWarning: " + err.Error())
	} else {
		fmt.Println("Claude Code:  " + bin)
	}

	code, exp, err := newPairCode()
	if err != nil {
		return err
	}
	fmt.Println("\nOn the Kindle, open Claude > Connect and enter:")
	printAddresses(cfg)
	fmt.Printf("  Code:     %s   (valid until %s; `kosbridge pair` makes a new one)\n", code, exp.Format("15:04"))
	fmt.Println("\nClaude Code sessions started from now on report to the bridge (restart running ones).")
	if runtime.GOOS == "windows" {
		fmt.Println("If Windows Firewall asks, allow kosbridge on private networks.")
	}
	return nil
}

func cmdUninstall(purge bool) error {
	cfg, err := loadConfig(false)
	if err != nil {
		cfg = defaultConfig() // no config: still remove hooks and autostart
	}
	if stopServer(cfg) {
		fmt.Println("Stopped the bridge.")
	}
	n, err := editHooks(claudeSettingsPath(), nil)
	if err != nil {
		return err
	}
	fmt.Printf("Removed %d hook(s) from %s\n", n, claudeSettingsPath())
	removeAutostart()
	if !purge {
		fmt.Println("Kept " + dataDir() + " (chat, token). `kosbridge uninstall --purge` deletes it.")
		return nil
	}
	for _, d := range []string{installDir(), dataDir()} {
		if err := os.RemoveAll(d); err != nil {
			fmt.Printf("Could not delete all of %s: %v\n", d, err)
		} else {
			fmt.Println("Deleted " + d)
		}
	}
	return nil
}

func cmdPair() error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	code, exp, err := newPairCode()
	if err != nil {
		return err
	}
	fmt.Println("On the Kindle, open Claude > Connect and enter:")
	printAddresses(cfg)
	fmt.Printf("  Code:     %s   (valid until %s, once)\n", code, exp.Format("15:04"))
	if serverInfo(cfg) == nil {
		fmt.Println("\nNote: the bridge isn't running. Start it with `kosbridge run` (or log in again).")
	}
	return nil
}

func cmdStatus() error {
	fmt.Println("kosbridge " + Version + " (" + runtime.GOOS + "/" + runtime.GOARCH + ")")
	fmt.Println("Data folder:  " + dataDir())
	cfg, err := loadConfig(false)
	if err != nil {
		fmt.Println("Not installed: " + err.Error())
		return nil
	}
	if info := serverInfo(cfg); info != nil {
		fmt.Printf("Bridge:       running on port %d (version %v)\n", cfg.Port, info["version"])
	} else {
		fmt.Printf("Bridge:       not running (port %d)\n", cfg.Port)
	}
	fmt.Printf("Hooks:        %d of %d in %s\n", hooksInstalled(claudeSettingsPath()), len(hookEvents(cfg.Hold)), claudeSettingsPath())
	if exists(autostartPath()) {
		fmt.Println("Autostart:    " + autostartPath())
	} else {
		fmt.Println("Autostart:    not set up")
	}
	if bin, err := findClaude(cfg.Claude); err != nil {
		fmt.Println("Claude Code:  " + err.Error())
	} else {
		fmt.Println("Claude Code:  " + bin)
	}
	fmt.Printf("Devices:      %d paired\n", len(cfg.Devices))
	for _, d := range cfg.Devices {
		fmt.Printf("  - %s (%s)\n", d.Name, time.UnixMilli(d.Paired).Format("2006-01-02 15:04"))
	}
	if len(cfg.Projects) > 0 {
		fmt.Println("Projects:")
		for _, n := range cfg.projectNames() {
			fmt.Printf("  - %s: %s\n", n, cfg.Projects[n])
		}
	}
	printAddresses(cfg)
	return nil
}
